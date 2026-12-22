<?php
namespace Cndeliveries;

/**
 * Database access shared by the admin and the storefront. Works with the OpenCart DB object
 * (query(), escape()) given to the constructor.
 */
class Store {
	/** Above 0 while the extension itself writes order history, so its own event ignores those writes. */
	public static $silent = 0;

	private $db;
	private $prefix;

	public function __construct($db, $prefix) {
		$this->db = $db;
		$this->prefix = (string)$prefix;
	}

	public function install() {
		$this->db->query("CREATE TABLE IF NOT EXISTS `" . $this->table() . "` (
			`order_id` INT(11) NOT NULL,
			`tracking_no` VARCHAR(64) NOT NULL DEFAULT '',
			`tracking_url` VARCHAR(255) NOT NULL DEFAULT '',
			`status` VARCHAR(32) NOT NULL DEFAULT '',
			`status_label` TEXT NULL,
			`updated_at` VARCHAR(40) NOT NULL DEFAULT '',
			`error` TEXT NULL,
			`sent_hash` VARCHAR(32) NOT NULL DEFAULT '',
			`date_added` DATETIME NOT NULL,
			`date_modified` DATETIME NOT NULL,
			PRIMARY KEY (`order_id`),
			KEY `tracking_no` (`tracking_no`)
		) ENGINE=InnoDB DEFAULT CHARSET=utf8");
	}

	public function uninstall() {
		$this->db->query("DROP TABLE IF EXISTS `" . $this->table() . "`");
	}

	public function getOrder($order_id) {
		$query = $this->db->query("SELECT o.*, l.code AS language_code FROM `" . $this->prefix . "order` o LEFT JOIN `" . $this->prefix . "language` l ON (o.language_id = l.language_id) WHERE o.order_id = '" . (int)$order_id . "'");

		return $query->num_rows ? $query->row : null;
	}

	/** Ordered products with their current weight (options included) and shipping flag. */
	public function getOrderLines($order_id) {
		$options = array();

		$query = $this->db->query("SELECT oo.order_product_id, pov.weight, pov.weight_prefix FROM `" . $this->prefix . "order_option` oo LEFT JOIN `" . $this->prefix . "product_option_value` pov ON (oo.product_option_value_id = pov.product_option_value_id) WHERE oo.order_id = '" . (int)$order_id . "'");

		foreach ($query->rows as $row) {
			$id = (int)$row['order_product_id'];
			$weight = (float)$row['weight'];

			if (!isset($options[$id])) {
				$options[$id] = 0.0;
			}

			$options[$id] += $row['weight_prefix'] === '-' ? -$weight : $weight;
		}

		$lines = array();

		$query = $this->db->query("SELECT op.order_product_id, op.name, op.quantity, p.product_id AS found, p.weight, p.weight_class_id, p.shipping FROM `" . $this->prefix . "order_product` op LEFT JOIN `" . $this->prefix . "product` p ON (op.product_id = p.product_id) WHERE op.order_id = '" . (int)$order_id . "' ORDER BY op.order_product_id ASC");

		foreach ($query->rows as $row) {
			$found = $row['found'] !== null;
			$id = (int)$row['order_product_id'];

			$lines[] = array(
				'name'            => $row['name'],
				'quantity'        => (int)$row['quantity'],
				'weight'          => $found ? max(0.0, (float)$row['weight'] + (isset($options[$id]) ? $options[$id] : 0.0)) : 0.0,
				'weight_class_id' => $found ? (int)$row['weight_class_id'] : 0,
				'shipping'        => $found ? (int)$row['shipping'] : 1
			);
		}

		return $lines;
	}

	/** weight_class_id => array('value' => float, 'units' => unit and title in every language). */
	public function getWeightClasses() {
		$classes = array();

		$query = $this->db->query("SELECT wc.weight_class_id, wc.value, wcd.unit, wcd.title FROM `" . $this->prefix . "weight_class` wc LEFT JOIN `" . $this->prefix . "weight_class_description` wcd ON (wc.weight_class_id = wcd.weight_class_id)");

		foreach ($query->rows as $row) {
			$id = (int)$row['weight_class_id'];

			if (!isset($classes[$id])) {
				$classes[$id] = array('value' => (float)$row['value'], 'units' => array());
			}

			foreach (array('unit', 'title') as $key) {
				if (isset($row[$key]) && $row[$key] !== '') {
					$classes[$id]['units'][] = $row[$key];
				}
			}
		}

		return $classes;
	}

	public function getCustomerTelephone($customer_id) {
		if ((int)$customer_id <= 0) {
			return '';
		}

		$query = $this->db->query("SELECT telephone FROM `" . $this->prefix . "customer` WHERE customer_id = '" . (int)$customer_id . "'");

		return $query->num_rows ? (string)$query->row['telephone'] : '';
	}

	/** Status of the history line before the latest one (0 when there is none). */
	public function getPreviousStatusId($order_id) {
		$query = $this->db->query("SELECT order_status_id FROM `" . $this->prefix . "order_history` WHERE order_id = '" . (int)$order_id . "' ORDER BY order_history_id DESC LIMIT 1, 1");

		return $query->num_rows ? (int)$query->row['order_status_id'] : 0;
	}

	public function getRow($order_id) {
		$query = $this->db->query("SELECT * FROM `" . $this->table() . "` WHERE order_id = '" . (int)$order_id . "'");

		return $query->num_rows ? $query->row : null;
	}

	/**
	 * The shop order a status push belongs to: only an order this shop sent, whose stored tracking number is the
	 * pushed one (and, when the push names an order id, that same order). Order ids alone are not trusted: another
	 * shop or a staging copy using the same key can have an order with the same id.
	 */
	public function findPushOrderId($trackingNo, $externalRef) {
		$tracking = trim((string)$trackingNo);

		if ($tracking === '' || strlen($tracking) > 64) {
			return 0;
		}

		$query = $this->db->query("SELECT r.order_id FROM `" . $this->table() . "` r INNER JOIN `" . $this->prefix . "order` o ON (o.order_id = r.order_id) WHERE r.tracking_no = '" . $this->db->escape($tracking) . "' LIMIT 1");

		if (!$query->num_rows) {
			return 0;
		}

		$order_id = (int)$query->row['order_id'];
		$ref = trim((string)$externalRef);

		if ($ref !== '' && $ref !== (string)$order_id) {
			return 0;
		}

		return $order_id;
	}

	/** Stores tracking number, link, status, labels and updatedAt, and clears the last error. */
	public function saveShipment($order_id, array $shipment) {
		$labels = isset($shipment['statusLabel']) && is_array($shipment['statusLabel']) ? json_encode($shipment['statusLabel'], JSON_UNESCAPED_UNICODE) : '';

		$set = "tracking_no = '" . $this->db->escape($this->cut(isset($shipment['trackingNo']) ? $shipment['trackingNo'] : '', 64)) . "', "
			. "tracking_url = '" . $this->db->escape($this->cut(Sync::safeUrl(isset($shipment['trackingUrl']) ? $shipment['trackingUrl'] : ''), 255)) . "', "
			. "status = '" . $this->db->escape($this->cut(strtoupper(isset($shipment['status']) ? (string)$shipment['status'] : ''), 32)) . "', "
			. "status_label = '" . $this->db->escape((string)$labels) . "', "
			. "updated_at = '" . $this->db->escape($this->cut(isset($shipment['updatedAt']) ? $shipment['updatedAt'] : '', 40)) . "', "
			. "error = '', date_modified = NOW()";

		$this->db->query("INSERT INTO `" . $this->table() . "` SET order_id = '" . (int)$order_id . "', " . $set . ", date_added = NOW() ON DUPLICATE KEY UPDATE " . $set);
	}

	/**
	 * Status update from a push: link, status, labels and updatedAt of the order's own shipment.
	 * The tracking number is never changed here.
	 */
	public function saveStatus($order_id, array $shipment) {
		$labels = isset($shipment['statusLabel']) && is_array($shipment['statusLabel']) ? json_encode($shipment['statusLabel'], JSON_UNESCAPED_UNICODE) : '';
		$tracking = isset($shipment['trackingNo']) ? trim((string)$shipment['trackingNo']) : '';

		$this->db->query("UPDATE `" . $this->table() . "` SET "
			. "tracking_url = '" . $this->db->escape($this->cut(Sync::safeUrl(isset($shipment['trackingUrl']) ? $shipment['trackingUrl'] : ''), 255)) . "', "
			. "status = '" . $this->db->escape($this->cut(strtoupper(isset($shipment['status']) ? (string)$shipment['status'] : ''), 32)) . "', "
			. "status_label = '" . $this->db->escape((string)$labels) . "', "
			. "updated_at = '" . $this->db->escape($this->cut(isset($shipment['updatedAt']) ? $shipment['updatedAt'] : '', 40)) . "', "
			. "error = '', date_modified = NOW() "
			. "WHERE order_id = '" . (int)$order_id . "' AND tracking_no = '" . $this->db->escape($tracking) . "'");
	}

	public function saveError($order_id, $message) {
		$error = $this->db->escape($this->cut($message, 1000));

		$this->db->query("INSERT INTO `" . $this->table() . "` SET order_id = '" . (int)$order_id . "', status_label = '', error = '" . $error . "', date_added = NOW(), date_modified = NOW() ON DUPLICATE KEY UPDATE error = '" . $error . "', date_modified = NOW()");
	}

	/**
	 * Keeps the fingerprint of what CN Deliveries was last told about an order, and clears the last error.
	 * Tables made before 1.1.0 get the column the first time.
	 */
	public function saveSent($order_id, $hash) {
		if (!$this->db->query("SHOW COLUMNS FROM `" . $this->table() . "` LIKE 'sent_hash'")->num_rows) {
			$this->db->query("ALTER TABLE `" . $this->table() . "` ADD `sent_hash` VARCHAR(32) NOT NULL DEFAULT '' AFTER `error`");
		}

		$this->db->query("UPDATE `" . $this->table() . "` SET sent_hash = '" . $this->db->escape((string)$hash) . "', error = '' WHERE order_id = '" . (int)$order_id . "'");
	}

	/**
	 * Writes an order history line (and the order status) directly. Used by the admin when the
	 * storefront API cannot be used; it sends no e-mail. $comment must already be HTML-escaped.
	 */
	public function addHistory($order_id, $order_status_id, $comment, $notify) {
		$this->db->query("UPDATE `" . $this->prefix . "order` SET order_status_id = '" . (int)$order_status_id . "', date_modified = NOW() WHERE order_id = '" . (int)$order_id . "'");
		$this->db->query("INSERT INTO `" . $this->prefix . "order_history` SET order_id = '" . (int)$order_id . "', order_status_id = '" . (int)$order_status_id . "', notify = '" . ($notify ? 1 : 0) . "', comment = '" . $this->db->escape((string)$comment) . "', date_added = NOW()");
	}

	private function table() {
		return $this->prefix . 'cndeliveries_order';
	}

	private function cut($value, $length) {
		$value = trim((string)$value);

		if (function_exists('mb_substr')) {
			return mb_substr($value, 0, $length, 'UTF-8');
		}

		return substr($value, 0, $length);
	}
}
