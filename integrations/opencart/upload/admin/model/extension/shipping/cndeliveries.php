<?php
class ModelExtensionShippingCndeliveries extends Model {
	const EVENT_CODE = 'cndeliveries';

	public function install() {
		$this->store()->install();

		$this->load->model('setting/event');

		$this->model_setting_event->deleteEventByCode(self::EVENT_CODE);
		$this->model_setting_event->addEvent(self::EVENT_CODE, 'catalog/model/checkout/order/addOrderHistory/after', 'extension/shipping/cndeliveries/eventOrderHistory');
		$this->model_setting_event->addEvent(self::EVENT_CODE, 'admin/view/sale/order_info/after', 'extension/shipping/cndeliveries/eventOrderInfo');
	}

	public function uninstall() {
		$this->load->model('setting/event');

		$this->model_setting_event->deleteEventByCode(self::EVENT_CODE);

		$this->store()->uninstall();
	}

	/** Keeps the secret CN Deliveries signs status pushes with, without touching the other settings. */
	public function saveWebhookSecret($secret) {
		$this->db->query("DELETE FROM `" . DB_PREFIX . "setting` WHERE store_id = '0' AND `code` = 'shipping_cndeliveries' AND `key` = 'shipping_cndeliveries_webhook_secret'");
		$this->db->query("INSERT INTO `" . DB_PREFIX . "setting` SET store_id = '0', `code` = 'shipping_cndeliveries', `key` = 'shipping_cndeliveries_webhook_secret', `value` = '" . $this->db->escape((string)$secret) . "', serialized = '0'");
	}

	public function store() {
		return new \Cndeliveries\Store($this->db, DB_PREFIX);
	}
}
