<?php
use Cndeliveries\ApiError;
use Cndeliveries\Service;
use Cndeliveries\Signature;
use Cndeliveries\Store;

class ControllerExtensionShippingCndeliveries extends Controller {
	/** order_id => 'send' | 'update' | 'cancel', handled once the storefront answer has been sent. */
	private static $queue = array();
	private static $deferred = false;

	/**
	 * Status push from CN Deliveries:
	 * POST index.php?route=extension/shipping/cndeliveries/status
	 */
	public function status() {
		$method = isset($this->request->server['REQUEST_METHOD']) ? strtoupper((string)$this->request->server['REQUEST_METHOD']) : '';

		if ($method !== 'POST') {
			$this->reply(405, 'methodNotAllowed', 'Use POST.');

			return;
		}

		$raw = (string)file_get_contents('php://input');
		$service = $this->service();

		$check = Signature::verify(
			(string)$service->setting('webhook_secret'),
			$this->header('HTTP_X_CN_TIMESTAMP'),
			$raw,
			$this->header('HTTP_X_CN_SIGNATURE'),
			time()
		);

		if ($check !== true) {
			$messages = array(
				'notConnected'     => 'The shop is not connected to CN Deliveries.',
				'invalidTimestamp' => 'Missing or invalid timestamp.',
				'staleTimestamp'   => 'The timestamp is too far from the current time.',
				'invalidSignature' => 'Invalid signature.'
			);

			$this->reply(401, $check, isset($messages[$check]) ? $messages[$check] : 'Invalid signature.');

			return;
		}

		$payload = json_decode($raw, true);

		if (!is_array($payload) || !isset($payload['shipment']) || !is_array($payload['shipment'])) {
			$this->reply(400, 'invalidBody', 'The body must be JSON with a shipment.');

			return;
		}

		if (isset($payload['event']) && $payload['event'] !== 'shipment.updated') {
			$this->reply(200);

			return;
		}

		$shipment = $payload['shipment'];

		try {
			$store = $service->store();
			// Only an order this shop sent, with this tracking number (never by order id alone).
			$order_id = $store->findPushOrderId(
				isset($shipment['trackingNo']) && is_scalar($shipment['trackingNo']) ? (string)$shipment['trackingNo'] : '',
				isset($shipment['externalRef']) && is_scalar($shipment['externalRef']) ? (string)$shipment['externalRef'] : ''
			);

			$order = $order_id ? $store->getOrder($order_id) : null;

			if (!$order) {
				$this->reply(404, 'notFound', 'No order of this shop has this shipment.');

				return;
			}

			$decision = $service->applyPush($order_id, $shipment, (int)$order['order_status_id']);

			$this->addHistory($service, $order, $shipment, $decision);
		} catch (\Throwable $e) {
			$this->log->write('CN Deliveries status push: ' . $e->getMessage());

			$this->reply(500, 'serverError', 'The shop could not save the update.');

			return;
		}

		$this->reply(200);
	}

	/**
	 * Event catalog/model/checkout/order/addOrderHistory/after, which also follows every edit of an order.
	 * Only notes the order here; the API is called after the answer has gone to the browser.
	 */
	public function eventOrderHistory($route, $args, $output) {
		try {
			if (Store::$silent > 0) {
				return;
			}

			$order_id = isset($args[0]) ? (int)$args[0] : 0;
			$order_status_id = isset($args[1]) ? (int)$args[1] : 0;

			if ($order_id <= 0 || $order_status_id <= 0) {
				return;
			}

			$service = $this->service();

			if (!$service->isConfigured()) {
				return;
			}

			if ($service->isCancelStatus($order_status_id)) {
				// Only a real change to a cancelled status, not a comment added to an order that is already cancelled.
				if ($service->store()->getPreviousStatusId($order_id) !== $order_status_id) {
					$this->defer($order_id, 'cancel');
				}
			} elseif (($row = $service->store()->getRow($order_id)) && trim((string)$row['tracking_no']) !== '') {
				$this->defer($order_id, 'update');
			} elseif ($service->isSendStatus($order_status_id)) {
				$this->defer($order_id, 'send');
			}
		} catch (\Throwable $e) {
			$this->log->write('CN Deliveries: ' . $e->getMessage());
		}
	}

	private function defer($order_id, $action) {
		self::$queue[(int)$order_id] = $action;

		if (!self::$deferred) {
			self::$deferred = true;

			register_shutdown_function(function () {
				$this->runQueue();
			});
		}
	}

	private function runQueue() {
		$queue = self::$queue;
		self::$queue = array();

		if (!$queue) {
			return;
		}

		ignore_user_abort(true);

		// Let the customer's browser go first where PHP allows it (PHP-FPM, LiteSpeed).
		$finished = false;

		try {
			if (function_exists('fastcgi_finish_request')) {
				$finished = (bool)fastcgi_finish_request();
			} elseif (function_exists('litespeed_finish_request')) {
				$finished = (bool)litespeed_finish_request();
			}
		} catch (\Throwable $e) {
			$finished = false;
		}

		// Without that the browser waits: keep it short. A send that times out keeps its error for "Send again".
		$timeout = $finished ? 15 : 3;

		foreach ($queue as $order_id => $action) {
			try {
				if ($action === 'cancel') {
					$this->cancelOrder($order_id, $timeout);
				} elseif ($action === 'update') {
					$this->updateOrder($order_id, $timeout);
				} else {
					$this->sendOrder($order_id, $timeout);
				}
			} catch (\Throwable $e) {
				$this->log->write('CN Deliveries order ' . (int)$order_id . ': ' . $e->getMessage());
			}
		}
	}

	private function sendOrder($order_id, $timeout) {
		$service = $this->service();
		$store = $service->store();
		$order = $store->getOrder($order_id);

		if (!$order || !Service::isCnOrder($order) || !$service->isSendStatus($order['order_status_id'])) {
			return;
		}

		$row = $store->getRow($order_id);

		if ($row && trim((string)$row['tracking_no']) !== '') {
			return;
		}

		try {
			$result = $service->send($order_id, $timeout);
		} catch (ApiError $e) {
			// Kept on the order: the admin sees it in the CN Deliveries panel and can send again.
			return;
		}

		$this->addHistory($service, $result['order'], $result['shipment'], $result['decision']);
	}

	private function updateOrder($order_id, $timeout) {
		$service = $this->service();
		$result = $service->update($order_id, $timeout);

		if ($result['result'] === 'none' || $result['repeated']) {
			return;
		}

		$order = $service->store()->getOrder($order_id);
		$texts = $this->texts($this->config->get('config_admin_language'));

		if ($result['result'] === 'applied') {
			$note = $texts['text_note_change_sent'];
		} elseif ($result['result'] === 'review') {
			$note = sprintf($texts['text_note_change_review'], $result['tracking']);
		} else {
			$note = sprintf($texts['text_note_change_failed'], $result['message']);
		}

		$this->writeHistory((int)$order['order_id'], (int)$order['order_status_id'], $note, 0);
	}

	private function cancelOrder($order_id, $timeout) {
		$service = $this->service();
		$store = $service->store();
		$order = $store->getOrder($order_id);

		if (!$order || !$service->isCancelStatus($order['order_status_id'])) {
			return;
		}

		$result = $service->cancel($order_id, $timeout);

		if ($result['result'] === 'none') {
			return;
		}

		$texts = $this->texts($this->config->get('config_admin_language'));

		if ($result['result'] === 'cancelled') {
			$note = sprintf($texts['text_note_cancelled'], $result['tracking']);
		} elseif ($result['result'] === 'too_late') {
			$note = sprintf($texts['text_note_too_late'], $result['tracking']);
		} else {
			$note = sprintf($texts['text_note_cancel_failed'], $result['tracking'], $result['message']);
		}

		$this->writeHistory((int)$order['order_id'], (int)$order['order_status_id'], $note, 0);
	}

	private function addHistory(Service $service, array $order, array $shipment, array $decision) {
		$plan = $service->plan($order, $shipment, $decision, function ($directory) {
			return $this->texts($directory);
		}, $this->config->get('config_admin_language'));

		if ($plan) {
			$this->writeHistory((int)$order['order_id'], $plan['order_status_id'], $plan['comment'], $plan['notify']);
		}
	}

	/** Through OpenCart's own model, so stock, e-mails and other extensions work as usual. */
	private function writeHistory($order_id, $order_status_id, $comment, $notify) {
		$this->load->model('checkout/order');

		Store::$silent++;

		try {
			$this->model_checkout_order->addOrderHistory((int)$order_id, (int)$order_status_id, htmlspecialchars((string)$comment, ENT_QUOTES, 'UTF-8'), (bool)$notify);
		} finally {
			Store::$silent--;
		}
	}

	private function texts($directory) {
		$directory = preg_replace('/[^a-zA-Z0-9_\-]/', '', (string)$directory);

		$language = new Language($directory !== '' ? $directory : 'en-gb');
		$language->load('extension/shipping/cndeliveries');

		$texts = array();

		foreach (array('text_comment_created', 'text_comment_status', 'text_comment_track', 'text_note_cancelled', 'text_note_too_late', 'text_note_cancel_failed', 'text_note_change_sent', 'text_note_change_review', 'text_note_change_failed') as $key) {
			$texts[$key] = $language->get($key);
		}

		return $texts;
	}

	private function service() {
		$config = $this->config;

		return new Service(new Store($this->db, DB_PREFIX), Service::settingsFrom(function ($key) use ($config) {
			return $config->get($key);
		}));
	}

	private function header($name) {
		return isset($this->request->server[$name]) ? trim((string)$this->request->server[$name]) : '';
	}

	private function reply($status, $code = '', $message = '') {
		http_response_code((int)$status);

		$body = $code === '' ? array('ok' => true) : array('error' => array('code' => $code, 'message' => $message));

		$this->response->addHeader('Content-Type: application/json');
		$this->response->addHeader('Cache-Control: no-store');
		$this->response->setOutput(json_encode($body));
	}
}
