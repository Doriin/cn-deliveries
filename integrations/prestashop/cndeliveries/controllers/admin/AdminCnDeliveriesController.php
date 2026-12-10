<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

/**
 * Buttons of the CN Deliveries panel on the order page: send / send again, refresh status.
 */
class AdminCnDeliveriesController extends ModuleAdminController
{
    public function __construct()
    {
        $this->bootstrap = true;
        parent::__construct();
    }

    public function postProcess()
    {
        $idOrder = (int) Tools::getValue('id_order');
        $action = (string) Tools::getValue('cnd_action');
        if ($idOrder <= 0 || !in_array($action, ['send', 'refresh'], true) || !($this->module instanceof CnDeliveries)) {
            Tools::redirectAdmin($this->context->link->getAdminLink('AdminOrders'));
        }

        $token = (string) Tools::getValue('token');
        if (!isset($_SERVER['REQUEST_METHOD']) || strtoupper($_SERVER['REQUEST_METHOD']) !== 'POST'
            || !hash_equals(Tools::getAdminTokenLite('AdminCnDeliveries'), $token)) {
            $result = 'token';
        } elseif (!Validate::isLoadedObject($this->context->employee) || !$this->context->employee->can('edit', 'AdminOrders')) {
            $result = 'denied';
        } elseif ($action === 'send') {
            $result = $this->module->sendOrderById($idOrder);
        } else {
            $result = $this->module->refreshOrderById($idOrder);
        }

        Tools::redirectAdmin($this->module->getAdminOrderUrl($idOrder, $result));
    }

    public function initContent()
    {
        Tools::redirectAdmin($this->context->link->getAdminLink('AdminModules', true, [], ['configure' => 'cndeliveries']));
    }
}
