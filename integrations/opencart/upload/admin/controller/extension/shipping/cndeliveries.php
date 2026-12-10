<?php
use Cndeliveries\ApiError;
use Cndeliveries\Client;
use Cndeliveries\Html;
use Cndeliveries\Service;
use Cndeliveries\Store;
use Cndeliveries\Sync;

class ControllerExtensionShippingCndeliveries extends Controller {
	const ROUTE = 'extension/shipping/cndeliveries';
	const CODE = 'shipping_cndeliveries';

	private $error = array();

	/** Settings page. */
	public function index() {
		$this->load->language(self::ROUTE);

		$this->document->setTitle($this->language->get('heading_title'));

		$this->load->model('setting/setting');

		$posted = $this->request->server['REQUEST_METHOD'] == 'POST';

		if ($posted && $this->validate()) {
			$settings = $this->collect();
			$secret = (string)$this->config->get(self::CODE . '_webhook_secret');
			$message = $this->language->get('text_success');

			$service = new Service($this->store(), Service::normalize($this->plain($settings)));

			if ($settings[self::CODE . '_api_key'] !== '') {
				try {
					$answer = $service->client()->connect(Service::connectBody($this->catalogUrl()));

					if (!empty($answer['webhookSecret']) && is_string($answer['webhookSecret'])) {
						$secret = $answer['webhookSecret'];
					}

					$message = sprintf($this->language->get('text_success_connected'), $this->clientName($answer));
				} catch (ApiError $e) {
					$this->session->data['cndeliveries_warning'] = sprintf($this->language->get('error_connect'), $e->getMessage());
				}
			}

			$settings[self::CODE . '_webhook_secret'] = $secret;

			$this->model_setting_setting->editSetting(self::CODE, $settings);

			$this->session->data['success'] = $message;

			$this->response->redirect($this->link(self::ROUTE));
		}

		if ($posted) {
			$values = $this->plain($this->collect());
			$values['cost'] = isset($this->request->post[self::CODE . '_cost']) && !is_array($this->request->post[self::CODE . '_cost']) ? trim($this->decode($this->request->post[self::CODE . '_cost'])) : '';
		} else {
			$values = $this->current();
		}

		$data['breadcrumbs'] = array(
			array('text' => $this->language->get('text_home'), 'href' => $this->link('common/dashboard')),
			array('text' => $this->language->get('text_extension'), 'href' => $this->link('marketplace/extension', 'type=shipping')),
			array('text' => $this->language->get('heading_title'), 'href' => $this->link(self::ROUTE))
		);

		$data['action'] = $this->link(self::ROUTE);
		$data['cancel'] = $this->link('marketplace/extension', 'type=shipping');
		$data['test_url'] = $this->link(self::ROUTE . '/test');

		$data['error_warning'] = isset($this->error['warning']) ? $this->error['warning'] : '';
		$data['error_url'] = isset($this->error['url']) ? $this->error['url'] : '';
		$data['error_key'] = isset($this->error['key']) ? $this->error['key'] : '';
		$data['error_cost'] = isset($this->error['cost']) ? $this->error['cost'] : '';

		$data['success'] = '';
		$data['warning'] = '';

		if (isset($this->session->data['success'])) {
			$data['success'] = $this->session->data['success'];

			unset($this->session->data['success']);
		}

		if (isset($this->session->data['cndeliveries_warning'])) {
			$data['warning'] = $this->session->data['cndeliveries_warning'];

			unset($this->session->data['cndeliveries_warning']);
		}

		$data['form'] = array(
			'url'           => $values['url'],
			'cod'           => $values['cod'],
			'map_shipped'   => (int)$values['map_shipped'],
			'map_delivered' => (int)$values['map_delivered'],
			'map_returned'  => (int)$values['map_returned'],
			'cost'          => $values['cost'],
			'tax_class_id'  => (int)$values['tax_class_id'],
			'geo_zone_id'   => (int)$values['geo_zone_id'],
			'status'        => (int)$values['status'],
			'sort_order'    => $values['sort_order']
		);

		// The saved key is never printed: only its last characters, as a hint.
		$saved_key = $this->savedKey();
		$data['key_hint'] = $saved_key !== '' ? sprintf($this->language->get('text_key_saved'), substr($saved_key, -4)) : '';

		$data['connected'] = (string)$this->config->get(self::CODE . '_webhook_secret') !== '';
		$data['webhook_url'] = Service::webhookUrl($this->catalogUrl());

		$this->load->model('localisation/order_status');

		$data['order_statuses'] = array();
		$data['send_statuses'] = array();
		$data['cancel_statuses'] = array();

		foreach ($this->model_localisation_order_status->getOrderStatuses() as $order_status) {
			$id = (int)$order_status['order_status_id'];
			$name = $this->decode($order_status['name']);

			$data['order_statuses'][] = array('id' => $id, 'name' => $name);
			$data['send_statuses'][] = array('id' => $id, 'name' => $name, 'checked' => in_array($id, $values['send_status'], true));
			$data['cancel_statuses'][] = array('id' => $id, 'name' => $name, 'checked' => in_array($id, $values['cancel_status'], true));
		}

		$this->load->model('localisation/tax_class');

		$data['tax_classes'] = array();

		foreach ($this->model_localisation_tax_class->getTaxClasses() as $tax_class) {
			$data['tax_classes'][] = array('id' => (int)$tax_class['tax_class_id'], 'title' => $this->decode($tax_class['title']));
		}

		$this->load->model('localisation/geo_zone');

		$data['geo_zones'] = array();

		foreach ($this->model_localisation_geo_zone->getGeoZones() as $geo_zone) {
			$data['geo_zones'][] = array('id' => (int)$geo_zone['geo_zone_id'], 'name' => $this->decode($geo_zone['name']));
		}

		$data['payment_methods'] = $this->paymentMethods();

		$data['header'] = $this->load->controller('common/header');
		$data['column_left'] = $this->load->controller('common/column_left');
		$data['footer'] = $this->load->controller('common/footer');

		$this->response->setOutput($this->load->view(self::ROUTE, $data));
	}

	/** "Test connection": GET /me then POST /connect with the address and key typed in the form. */
	public function test() {
		$this->load->language(self::ROUTE);

		$json = array();

		if (!$this->canModify()) {
			$json['error'] = $this->language->get('error_permission');
		} elseif ($this->request->server['REQUEST_METHOD'] != 'POST') {
			$json['error'] = $this->language->get('error_request');
		} else {
			$url = isset($this->request->post['url']) && !is_array($this->request->post['url']) ? rtrim(trim($this->decode($this->request->post['url'])), '/') : '';
			$key = isset($this->request->post['key']) && !is_array($this->request->post['key']) ? preg_replace('/\s+/', '', $this->decode($this->request->post['key'])) : '';
			$base = Client::resolveBaseUrl($url);
			$key_error = '';

			if ($key === '') {
				$key = $this->keepKey($url, $key_error);
			}

			if ($base === '' || !Client::isValidBaseUrl($base)) {
				$json['error'] = $this->language->get('error_url');
			} elseif ($key_error !== '') {
				$json['error'] = $this->language->get($key_error);
			} elseif ($key === '') {
				$json['error'] = $this->language->get('error_key_missing');
			} else {
				try {
					$client = new Client($base, $key, 15);

					$me = $client->me();
					$answer = $client->connect(Service::connectBody($this->catalogUrl()));

					// The secret belongs to the key: keep it only for the key that is saved.
					if ($key === (string)$this->config->get(self::CODE . '_api_key') && !empty($answer['webhookSecret']) && is_string($answer['webhookSecret'])) {
						$this->load->model(self::ROUTE);

						$this->model_extension_shipping_cndeliveries->saveWebhookSecret($answer['webhookSecret']);
					}

					$json['success'] = sprintf($this->language->get('text_connected'), $this->clientName($me));
				} catch (ApiError $e) {
					$json['error'] = sprintf($this->language->get('error_test'), $e->getMessage());
				}
			}
		}

		$this->json($json);
	}

	/** "Send to CN Deliveries" / "Send again" on the order page. */
	public function send() {
		$this->orderAction('send');
	}

	/** "Refresh status" on the order page. */
	public function refresh() {
		$this->orderAction('refresh');
	}

	/**
	 * Writes the order history line prepared by send() or refresh() directly, when the browser could not
	 * add it through the storefront API (no API user, IP not allowed...). No e-mail is sent this way.
	 */
	public function history() {
		$this->load->language(self::ROUTE);

		$json = array();
		$order_id = isset($this->request->get['order_id']) ? (int)$this->request->get['order_id'] : 0;

		if (!$this->canModify()) {
			$json['error'] = $this->language->get('error_permission');
		} elseif ($this->request->server['REQUEST_METHOD'] != 'POST') {
			$json['error'] = $this->language->get('error_request');
		} elseif (!isset($this->session->data['cndeliveries_history'][$order_id])) {
			$json['error'] = $this->language->get('error_history');
		} else {
			$plan = $this->session->data['cndeliveries_history'][$order_id];

			unset($this->session->data['cndeliveries_history'][$order_id]);

			$this->store()->addHistory($order_id, (int)$plan['order_status_id'], htmlspecialchars((string)$plan['comment'], ENT_QUOTES, 'UTF-8'), !empty($plan['notify']));

			$json['success'] = $this->language->get('text_history_saved');
		}

		$this->json($json);
	}

	public function install() {
		if (!$this->user->hasPermission('modify', 'extension/extension/shipping')) {
			return;
		}

		$this->load->model(self::ROUTE);
		$this->model_extension_shipping_cndeliveries->install();

		$this->load->model('setting/setting');

		$defaults = Service::defaults();
		$settings = array();

		foreach ($defaults as $key => $value) {
			$settings[self::CODE . '_' . $key] = $value;
		}

		$settings[self::CODE . '_cost'] = '0';
		$settings[self::CODE . '_tax_class_id'] = 0;
		$settings[self::CODE . '_geo_zone_id'] = 0;
		$settings[self::CODE . '_status'] = 0;
		$settings[self::CODE . '_sort_order'] = 0;

		$this->model_setting_setting->editSetting(self::CODE, $settings);
	}

	public function uninstall() {
		if (!$this->user->hasPermission('modify', 'extension/extension/shipping')) {
			return;
		}

		$this->load->model(self::ROUTE);
		$this->model_extension_shipping_cndeliveries->uninstall();
	}

	/** Event admin/view/sale/order_info/after: adds the CN Deliveries panel to the order page. */
	public function eventOrderInfo(&$route, &$data, &$output) {
		try {
			if (!is_string($output) || $output === '') {
				return;
			}

			$order_id = isset($data['order_id']) ? (int)$data['order_id'] : (isset($this->request->get['order_id']) ? (int)$this->request->get['order_id'] : 0);

			if ($order_id <= 0) {
				return;
			}

			$panel = $this->panel($order_id, is_array($data) ? $data : array());

			if ($panel !== '') {
				$output = Html::inject($output, $panel);
			}
		} catch (\Throwable $e) {
			$this->log->write('CN Deliveries order panel: ' . $e->getMessage());
		}
	}

	private function panel($order_id, array $page) {
		$service = $this->service();
		$store = $service->store();
		$order = $store->getOrder($order_id);

		if (!$order) {
			return '';
		}

		$admin = (string)$this->config->get('config_admin_language');
		$language = new Language($admin !== '' ? $admin : 'en-gb');
		$language->load(self::ROUTE);

		$keys = array(
			'heading_title', 'text_tracking_no', 'text_parcel_status', 'text_updated', 'text_last_error', 'text_not_sent',
			'text_other_method', 'text_not_configured', 'text_loading', 'button_send', 'button_send_again', 'button_refresh'
		);

		$panel = array();

		foreach ($keys as $key) {
			$panel[$key] = $language->get($key);
		}

		$row = $store->getRow($order_id);

		$panel['order_id'] = $order_id;
		$panel['configured'] = $service->isConfigured();
		$panel['is_cn'] = Service::isCnOrder($order);
		$panel['can_modify'] = $this->canModify();
		$panel['tracking_no'] = $row ? (string)$row['tracking_no'] : '';
		$panel['tracking_url'] = $row ? Sync::safeUrl($row['tracking_url']) : '';
		$panel['status_label'] = $row && $row['status'] !== '' ? Sync::label($row['status_label'], Sync::langCode($admin), $row['status']) : '';
		$panel['error'] = $row && !empty($row['error']) ? (string)$row['error'] : '';
		$panel['updated'] = '';

		if ($row && $row['updated_at'] !== '' && strtotime($row['updated_at'])) {
			$panel['updated'] = date($this->language->get('datetime_format') ?: 'd/m/Y H:i', strtotime($row['updated_at']));
		}

		$token = 'order_id=' . $order_id;

		$panel['send_url'] = $this->link(self::ROUTE . '/send', $token);
		$panel['refresh_url'] = $this->link(self::ROUTE . '/refresh', $token);
		$panel['history_url'] = $this->link(self::ROUTE . '/history', $token);
		$panel['api_url'] = '';

		// The same storefront API call the order page uses for "Add History", so the customer gets the e-mail.
		if (!empty($page['api_token']) && !empty($page['catalog']) && is_string($page['catalog'])) {
			$store_id = isset($page['store_id']) ? (int)$page['store_id'] : (int)$order['store_id'];

			$panel['api_url'] = $page['catalog'] . 'index.php?route=api/order/history&api_token=' . rawurlencode((string)$page['api_token']) . '&store_id=' . $store_id . '&order_id=' . $order_id;
		}

		return $this->load->view(self::ROUTE . '_order', $panel);
	}

	private function orderAction($action) {
		$this->load->language(self::ROUTE);

		$json = array();
		$order_id = isset($this->request->get['order_id']) ? (int)$this->request->get['order_id'] : 0;

		unset($this->session->data['cndeliveries_history'][$order_id]);

		$service = $this->service();
		$order = $order_id > 0 ? $service->store()->getOrder($order_id) : null;

		if (!$this->canModify()) {
			$json['error'] = $this->language->get('error_permission');
		} elseif ($this->request->server['REQUEST_METHOD'] != 'POST') {
			$json['error'] = $this->language->get('error_request');
		} elseif (!$order) {
			$json['error'] = $this->language->get('error_order');
		} elseif (!$service->isConfigured()) {
			$json['error'] = $this->language->get('error_not_configured');
		} elseif ($action === 'send' && $service->isCancelStatus($order['order_status_id'])) {
			$json['error'] = $this->language->get('error_order_cancelled');
		} else {
			try {
				$result = $action === 'send' ? $service->send($order_id, 15) : $service->refresh($order_id, 15);

				$label = Sync::label(
					isset($result['shipment']['statusLabel']) ? $result['shipment']['statusLabel'] : null,
					Sync::langCode($this->config->get('config_admin_language')),
					isset($result['shipment']['status']) ? (string)$result['shipment']['status'] : ''
				);

				if ($action === 'send') {
					$json['success'] = sprintf($this->language->get('text_sent'), (string)$result['shipment']['trackingNo'], $label);
				} else {
					$json['success'] = sprintf($this->language->get('text_refreshed'), $label);
				}

				$plan = $service->plan($result['order'], $result['shipment'], $result['decision'], function ($directory) {
					return $this->texts($directory);
				}, $this->config->get('config_admin_language'));

				if ($plan) {
					$this->session->data['cndeliveries_history'][$order_id] = $plan;

					$json['history'] = $plan;
				}
			} catch (ApiError $e) {
				if ($action === 'refresh' && $e->getStatus() === 404) {
					$json['error'] = $this->language->get('error_not_found');
				} else {
					$json['error'] = sprintf($this->language->get($action === 'send' ? 'error_send' : 'error_refresh'), $e->getMessage());
				}
			}
		}

		$this->json($json);
	}

	protected function validate() {
		if (!$this->canModify()) {
			$this->error['warning'] = $this->language->get('error_permission');
		}

		$values = $this->collect();
		$url = $values[self::CODE . '_url'];

		if ($url !== '' && (strpos($url, '__') === 0 || !Client::isValidBaseUrl($url))) {
			$this->error['url'] = $this->language->get('error_url');
		}

		$key_error = '';

		if ($this->postedKey() === '') {
			$this->keepKey($url, $key_error);
		}

		if ($key_error !== '') {
			$this->error['key'] = $this->language->get($key_error);
		} elseif ($values[self::CODE . '_api_key'] !== '' && !preg_match('/^cnd_[A-Za-z0-9]+$/', $values[self::CODE . '_api_key'])) {
			$this->error['key'] = $this->language->get('error_key');
		}

		$cost = isset($this->request->post[self::CODE . '_cost']) && !is_array($this->request->post[self::CODE . '_cost']) ? trim(str_replace(',', '.', $this->decode($this->request->post[self::CODE . '_cost']))) : '';

		if ($cost !== '' && (!is_numeric($cost) || (float)$cost < 0)) {
			$this->error['cost'] = $this->language->get('error_cost');
		}

		if ($this->error && !isset($this->error['warning'])) {
			$this->error['warning'] = $this->language->get('error_warning');
		}

		return !$this->error;
	}

	/** Posted settings, decoded and sanitized, keyed like the setting table. */
	private function collect() {
		$post = $this->request->post;
		$get = function ($key) use ($post) {
			return isset($post[self::CODE . '_' . $key]) && !is_array($post[self::CODE . '_' . $key]) ? trim($this->decode($post[self::CODE . '_' . $key])) : '';
		};
		$ids = function ($key) use ($post) {
			return isset($post[self::CODE . '_' . $key]) && is_array($post[self::CODE . '_' . $key]) ? Service::ids($post[self::CODE . '_' . $key]) : array();
		};

		$cost = str_replace(',', '.', $get('cost'));
		$url = rtrim($get('url'), '/');
		$key = $this->postedKey();

		if ($key === '') {
			$ignored = '';
			$key = $this->keepKey($url, $ignored);
		}

		return array(
			self::CODE . '_url'           => $url,
			self::CODE . '_api_key'       => $key,
			self::CODE . '_send_status'   => $ids('send_status'),
			self::CODE . '_cancel_status' => $ids('cancel_status'),
			self::CODE . '_cod'           => implode(', ', Service::codes($get('cod'))),
			self::CODE . '_map_shipped'   => max(0, (int)$get('map_shipped')),
			self::CODE . '_map_delivered' => max(0, (int)$get('map_delivered')),
			self::CODE . '_map_returned'  => max(0, (int)$get('map_returned')),
			self::CODE . '_cost'          => is_numeric($cost) ? (string)(float)$cost : '0',
			self::CODE . '_tax_class_id'  => max(0, (int)$get('tax_class_id')),
			self::CODE . '_geo_zone_id'   => max(0, (int)$get('geo_zone_id')),
			self::CODE . '_status'        => $get('status') ? 1 : 0,
			self::CODE . '_sort_order'    => (int)$get('sort_order')
		);
	}

	/** Saved settings with defaults, keyed by short name. */
	private function current() {
		$values = Service::normalize(Service::settingsFrom(function ($key) {
			return $this->config->get($key);
		}));

		if ($values['url'] === '') {
			$values['url'] = Client::resolveBaseUrl('');
		}

		$values['cost'] = (string)$this->config->get(self::CODE . '_cost');
		$values['tax_class_id'] = (int)$this->config->get(self::CODE . '_tax_class_id');
		$values['geo_zone_id'] = (int)$this->config->get(self::CODE . '_geo_zone_id');
		$values['status'] = (int)$this->config->get(self::CODE . '_status');
		$values['sort_order'] = (string)$this->config->get(self::CODE . '_sort_order');

		return $values;
	}

	private function savedKey() {
		return trim((string)$this->config->get(self::CODE . '_api_key'));
	}

	private function postedKey() {
		$name = self::CODE . '_api_key';

		return isset($this->request->post[$name]) && !is_array($this->request->post[$name]) ? preg_replace('/\s+/', '', $this->decode($this->request->post[$name])) : '';
	}

	/**
	 * The saved key, used when the key field is left empty. It is only reused for the saved address:
	 * with another address the key must be typed again, so it cannot be sent somewhere else unseen.
	 */
	private function keepKey($url, &$error) {
		$error = '';
		$saved = $this->savedKey();

		if ($saved === '') {
			return '';
		}

		if (Client::resolveBaseUrl($url) !== Client::resolveBaseUrl($this->config->get(self::CODE . '_url'))) {
			$error = 'error_key_again';

			return '';
		}

		return $saved;
	}

	/** shipping_cndeliveries_x => x */
	private function plain(array $settings) {
		$values = array();

		foreach ($settings as $key => $value) {
			$values[substr($key, strlen(self::CODE) + 1)] = $value;
		}

		return $values;
	}

	private function paymentMethods() {
		$this->load->model('setting/extension');

		$admin = (string)$this->config->get('config_admin_language');
		$methods = array();

		foreach ($this->model_setting_extension->getInstalled('payment') as $code) {
			$code = preg_replace('/[^a-zA-Z0-9_\-]/', '', (string)$code);

			if ($code === '') {
				continue;
			}

			$language = new Language($admin !== '' ? $admin : 'en-gb');
			$language->load('extension/payment/' . $code);

			$name = trim(strip_tags($this->decode($language->get('heading_title'))));

			$methods[] = array('code' => $code, 'name' => $name !== '' && $name !== 'heading_title' ? $name : $code);
		}

		return $methods;
	}

	private function texts($directory) {
		$directory = preg_replace('/[^a-zA-Z0-9_\-]/', '', (string)$directory);

		$language = new Language($directory !== '' ? $directory : 'en-gb');
		$language->load(self::ROUTE);

		$texts = array();

		foreach (array('text_comment_created', 'text_comment_status', 'text_comment_track') as $key) {
			$texts[$key] = $language->get($key);
		}

		return $texts;
	}

	private function clientName($answer) {
		if (is_array($answer) && isset($answer['client']['name']) && is_string($answer['client']['name']) && trim($answer['client']['name']) !== '') {
			return trim($answer['client']['name']);
		}

		return 'CN Deliveries';
	}

	private function catalogUrl() {
		if (defined('HTTPS_CATALOG') && HTTPS_CATALOG) {
			return HTTPS_CATALOG;
		}

		return defined('HTTP_CATALOG') ? HTTP_CATALOG : '';
	}

	private function service() {
		$config = $this->config;

		return new Service($this->store(), Service::settingsFrom(function ($key) use ($config) {
			return $config->get($key);
		}));
	}

	private function store() {
		return new Store($this->db, DB_PREFIX);
	}

	private function canModify() {
		return $this->user->hasPermission('modify', self::ROUTE);
	}

	/** Admin link with the user token, with plain "&" (the template escapes it). */
	private function link($route, $args = '') {
		$args = 'user_token=' . $this->session->data['user_token'] . ($args !== '' ? '&' . $args : '');

		return str_replace('&amp;', '&', $this->url->link($route, $args, true));
	}

	/** OpenCart escapes request values and stores text escaped; work with the plain text. */
	private function decode($value) {
		return html_entity_decode((string)$value, ENT_QUOTES, 'UTF-8');
	}

	private function json(array $json) {
		$this->response->addHeader('Content-Type: application/json');
		$this->response->setOutput(json_encode($json));
	}
}
