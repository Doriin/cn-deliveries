<?php
namespace Cndeliveries;

/**
 * Sending, refreshing and cancelling shipments for shop orders. Shared by the admin and the storefront;
 * the OpenCart side only adds the order history lines and the texts.
 */
class Service {
	const PREFIX = 'shipping_cndeliveries_';
	const ROUTE = 'extension/shipping/cndeliveries';
	const WEBHOOK_ROUTE = 'extension/shipping/cndeliveries/status';

	private $store;
	private $settings;

	public function __construct(Store $store, array $settings) {
		$this->store = $store;
		$this->settings = self::normalize($settings);
	}

	/** Defaults: send at Pending (1) and Processing (2), cancel at Canceled (7), COD module "cod", Shipped (3), Complete (5), returned keeps the status. */
	public static function defaults() {
		return array(
			'url'            => '',
			'api_key'        => '',
			'webhook_secret' => '',
			'send_status'    => array(1, 2),
			'cancel_status'  => array(7),
			'cod'            => 'cod',
			'map_shipped'    => 3,
			'map_delivered'  => 5,
			'map_returned'   => 0
		);
	}

	/** Reads every setting through $get('shipping_cndeliveries_<name>'), e.g. the OpenCart config. */
	public static function settingsFrom(callable $get) {
		$settings = array();

		foreach (array_keys(self::defaults()) as $key) {
			$settings[$key] = $get(self::PREFIX . $key);
		}

		return $settings;
	}

	public static function normalize(array $raw) {
		$settings = self::defaults();

		foreach ($settings as $key => $default) {
			if (!array_key_exists($key, $raw) || $raw[$key] === null) {
				continue;
			}

			if (is_array($default)) {
				$settings[$key] = is_array($raw[$key]) ? self::ids($raw[$key]) : $default;
			} elseif (is_int($default)) {
				$settings[$key] = max(0, (int)$raw[$key]);
			} else {
				$settings[$key] = trim((string)$raw[$key]);
			}
		}

		return $settings;
	}

	public static function ids(array $values) {
		$ids = array();

		foreach ($values as $value) {
			if ((int)$value > 0) {
				$ids[] = (int)$value;
			}
		}

		return array_values(array_unique($ids));
	}

	/** "cod, cash_on_delivery" => array('cod', 'cash_on_delivery') */
	public static function codes($value) {
		$codes = array();

		foreach (preg_split('/[\s,;]+/', strtolower((string)$value)) as $code) {
			$code = preg_replace('/[^a-z0-9_.\-]/', '', $code);

			if ($code !== '') {
				$codes[] = $code;
			}
		}

		return array_values(array_unique($codes));
	}

	public static function isCnOrder(array $order) {
		return isset($order['shipping_code']) && strpos((string)$order['shipping_code'], 'cndeliveries.') === 0;
	}

	public function setting($key) {
		return isset($this->settings[$key]) ? $this->settings[$key] : null;
	}

	public function store() {
		return $this->store;
	}

	public function baseUrl() {
		return Client::resolveBaseUrl($this->settings['url']);
	}

	public function isConfigured() {
		return Client::isValidBaseUrl($this->baseUrl()) && $this->settings['api_key'] !== '';
	}

	public function client($timeout = 15) {
		return new Client($this->baseUrl(), $this->settings['api_key'], $timeout);
	}

	public function isSendStatus($order_status_id) {
		return in_array((int)$order_status_id, $this->settings['send_status'], true);
	}

	public function isCancelStatus($order_status_id) {
		return in_array((int)$order_status_id, $this->settings['cancel_status'], true);
	}

	public function map() {
		return array(
			'shipped'   => $this->settings['map_shipped'],
			'delivered' => $this->settings['map_delivered'],
			'returned'  => $this->settings['map_returned']
		);
	}

	/** The request body for an order, built from the database. */
	public function payload($order_id) {
		$order = $this->store->getOrder($order_id);

		if (!$order) {
			throw new ApiError('Order not found.', 0, 'orderNotFound');
		}

		return Payload::build(
			$order,
			$this->store->getOrderLines($order_id),
			$this->store->getWeightClasses(),
			self::codes($this->settings['cod']),
			$this->store->getCustomerTelephone(isset($order['customer_id']) ? $order['customer_id'] : 0)
		);
	}

	/**
	 * Creates (or, for an order sent before, finds) the shipment and stores it on the order.
	 * Any failure is kept on the order and thrown as ApiError.
	 *
	 * @return array order, shipment, decision
	 */
	public function send($order_id, $timeout = 15) {
		$order_id = (int)$order_id;
		$order = $this->store->getOrder($order_id);

		if (!$order) {
			throw new ApiError('Order not found.', 0, 'orderNotFound');
		}

		try {
			$body = $this->payload($order_id);
			$shipment = self::shipmentFrom($this->client($timeout)->createShipment($body));
		} catch (ApiError $e) {
			$this->store->saveError($order_id, $e->getMessage());

			throw $e;
		} catch (\Exception $e) {
			$this->store->saveError($order_id, $e->getMessage());

			throw new ApiError($e->getMessage(), 0, 'internal');
		}

		$decision = $this->apply($order_id, $shipment, (int)$order['order_status_id']);
		$this->store->saveSent($order_id, self::hash($body));

		return array(
			'order'    => $order,
			'shipment' => $shipment,
			'decision' => $decision
		);
	}

	/**
	 * Tells CN Deliveries how a sent order looks now, when it differs from what was last sent. Until pickup the shipment
	 * follows the order; after that their office decides. A failure is kept on the order and tried again at the next change
	 * or with "Refresh".
	 *
	 * @return array result: none (nothing new), applied, review (already picked up), failed; tracking; message; repeated
	 */
	public function update($order_id, $timeout = 15) {
		$row = $this->store->getRow($order_id);
		$tracking = $row ? trim((string)$row['tracking_no']) : '';
		$answer = array('result' => 'none', 'tracking' => $tracking, 'message' => '', 'repeated' => false);
		$order = $tracking === '' || Sync::isFinal($row['status']) ? null : $this->store->getOrder($order_id);

		if (!$order || $this->isCancelStatus($order['order_status_id'])) {
			return $answer;
		}

		try {
			$body = $this->payload($order_id);
			$hash = self::hash($body);

			if (isset($row['sent_hash']) && $row['sent_hash'] === $hash) {
				return $answer;
			}

			$result = $this->client($timeout)->updateShipment($tracking, $body);
			$this->store->saveSent($order_id, $hash);

			if (isset($result['change']) && in_array($result['change'], array('applied', 'review'), true)) {
				$answer['result'] = $result['change'];
			}
		} catch (\Exception $e) {
			$this->store->saveError($order_id, $e->getMessage());

			$answer['result'] = 'failed';
			$answer['message'] = $e->getMessage();
			$answer['repeated'] = (string)$row['error'] === $e->getMessage();
		}

		return $answer;
	}

	private static function hash(array $body) {
		return md5((string)json_encode($body));
	}

	/**
	 * Sends a change that could not be sent before, then reads the shipment again (by tracking number, else by order id)
	 * and stores it.
	 *
	 * @return array order, shipment, decision
	 */
	public function refresh($order_id, $timeout = 15) {
		$order_id = (int)$order_id;
		$order = $this->store->getOrder($order_id);

		if (!$order) {
			throw new ApiError('Order not found.', 0, 'orderNotFound');
		}

		$change = $this->update($order_id, $timeout);

		if ($change['result'] === 'failed') {
			throw new ApiError($change['message'], 0, 'changeNotSent');
		}

		$tracking = $change['tracking'];
		$client = $this->client($timeout);

		$answer = $tracking !== '' ? $client->getShipment($tracking) : $client->findShipment((string)$order_id);
		$shipment = self::shipmentFrom($answer);

		return array(
			'order'    => $order,
			'shipment' => $shipment,
			'decision' => $this->apply($order_id, $shipment, (int)$order['order_status_id'])
		);
	}

	/**
	 * Cancels the order's shipment.
	 *
	 * @return array result: none (nothing to cancel), cancelled, too_late (409), failed; tracking; message
	 */
	public function cancel($order_id, $timeout = 15) {
		$row = $this->store->getRow($order_id);
		$tracking = $row ? trim((string)$row['tracking_no']) : '';

		if ($tracking === '' || Sync::isFinal($row['status'])) {
			return array('result' => 'none', 'tracking' => $tracking, 'message' => '');
		}

		try {
			$shipment = self::shipmentFrom($this->client($timeout)->cancelShipment($tracking));
			$this->store->saveShipment($order_id, $shipment);

			return array('result' => 'cancelled', 'tracking' => $tracking, 'message' => '');
		} catch (ApiError $e) {
			if ($e->getStatus() === 409) {
				return array('result' => 'too_late', 'tracking' => $tracking, 'message' => $e->getMessage());
			}

			$this->store->saveError($order_id, $e->getMessage());

			return array('result' => 'failed', 'tracking' => $tracking, 'message' => $e->getMessage());
		}
	}

	/** Stores a shipment on the order unless it is older than what is stored, and says what it changes. */
	public function apply($order_id, array $shipment, $current_status_id) {
		$decision = Sync::decide($shipment, $this->store->getRow($order_id), $current_status_id, $this->map());

		if (!$decision['ignore']) {
			$this->store->saveShipment($order_id, $shipment);
		}

		return $decision;
	}

	/**
	 * A status push for an order found with Store::findPushOrderId(): same as apply(), but the stored
	 * tracking number is kept as it is.
	 */
	public function applyPush($order_id, array $shipment, $current_status_id) {
		$row = $this->store->getRow($order_id);

		if (!$row || trim((string)$row['tracking_no']) === '' || trim((string)$row['tracking_no']) !== trim(isset($shipment['trackingNo']) ? (string)$shipment['trackingNo'] : '')) {
			throw new ApiError('The shipment does not belong to this order.', 0, 'notFound');
		}

		$decision = Sync::decide($shipment, $row, $current_status_id, $this->map());

		if (!$decision['ignore']) {
			$this->store->saveStatus($order_id, $shipment);
		}

		return $decision;
	}

	/**
	 * The order history entry for a decision (plain text comment) or null.
	 * Lines the customer sees use the order's language, private lines the admin language.
	 *
	 * @param callable $strings function ($languageDirectory) returning the comment patterns
	 */
	public function plan(array $order, array $shipment, array $decision, callable $strings, $adminLanguage) {
		if (!Sync::needsHistory($decision)) {
			return null;
		}

		$directory = (string)$adminLanguage;

		if (Sync::notifies($decision) && !empty($order['language_code'])) {
			$directory = (string)$order['language_code'];
		}

		return Sync::plan($shipment, $decision, $strings($directory), Sync::langCode($directory));
	}

	public static function shipmentFrom($answer) {
		if (!is_array($answer) || !isset($answer['shipment']) || !is_array($answer['shipment']) || empty($answer['shipment']['trackingNo'])) {
			throw new ApiError('CN Deliveries sent an answer without a shipment.', 0, 'badResponse');
		}

		return $answer['shipment'];
	}

	/** The connect body for this shop. */
	public static function connectBody($catalogUrl) {
		$catalogUrl = (string)$catalogUrl;

		return array(
			'platform'   => 'opencart',
			'shopUrl'    => rtrim($catalogUrl, '/'),
			'webhookUrl' => $catalogUrl !== '' ? self::webhookUrl($catalogUrl) : null,
			'version'    => Client::VERSION
		);
	}

	public static function webhookUrl($catalogUrl) {
		return rtrim((string)$catalogUrl, '/') . '/index.php?route=' . self::WEBHOOK_ROUTE;
	}
}
