<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

/**
 * Status push (webhook) from CN Deliveries: POST, JSON, signed with X-CN-Signature.
 * URL: $link->getModuleLink('cndeliveries', 'status').
 */
class CnDeliveriesStatusModuleFrontController extends ModuleFrontController
{
    public function init()
    {
        $this->ajax = true;
        $this->ssl = (bool) Tools::usingSecureMode();

        // Server-to-server call: answered here, before FrontController::init(), so there is no customer
        // session, cart, maintenance page, geolocation block or protocol redirect.
        if (!isset($this->context->link) || !$this->context->link) {
            $this->context->link = new Link();
        }
        if (!isset($this->context->currency) || !Validate::isLoadedObject($this->context->currency)) {
            $this->context->currency = new Currency((int) Configuration::get('PS_CURRENCY_DEFAULT'));
        }
        if (!isset($this->context->customer) || !$this->context->customer) {
            $this->context->customer = new Customer();
        }

        if (!isset($_SERVER['REQUEST_METHOD']) || strtoupper($_SERVER['REQUEST_METHOD']) !== 'POST') {
            $this->sendJson(405, ['error' => ['code' => 'methodNotAllowed', 'message' => 'Use POST.']]);
        }
        if (!($this->module instanceof CnDeliveries)) {
            $this->sendJson(503, ['error' => ['code' => 'unavailable', 'message' => 'Module not available.']]);
        }

        $raw = (string) file_get_contents('php://input', false, null, 0, 1048576);
        try {
            list($status, $body) = $this->module->handleWebhook(
                $raw,
                $this->requestHeader('X-CN-Timestamp'),
                $this->requestHeader('X-CN-Signature')
            );
        } catch (Throwable $e) {
            $status = 500;
            $body = ['error' => ['code' => 'serverError', 'message' => 'The update could not be processed.']];
        }
        $this->sendJson($status, $body);
    }

    public function initContent()
    {
    }

    /**
     * @param string $name
     *
     * @return string
     */
    private function requestHeader($name)
    {
        $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
        if (isset($_SERVER[$key])) {
            return (string) $_SERVER[$key];
        }
        if (function_exists('getallheaders')) {
            foreach ((array) getallheaders() as $header => $value) {
                if (strcasecmp((string) $header, $name) === 0) {
                    return (string) $value;
                }
            }
        }

        return '';
    }

    /**
     * @param int $status
     * @param array $body
     */
    private function sendJson($status, array $body)
    {
        if (!headers_sent()) {
            http_response_code((int) $status);
            header('Content-Type: application/json; charset=utf-8');
            header('Cache-Control: no-store');
        }
        echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
}
