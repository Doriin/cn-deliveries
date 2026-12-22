<?php
/**
 * CN Deliveries for PrestaShop.
 *
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

require_once __DIR__ . '/classes/CnDeliveriesApiException.php';
require_once __DIR__ . '/classes/CnDeliveriesApiClient.php';
require_once __DIR__ . '/classes/CnDeliveriesRequestBuilder.php';
require_once __DIR__ . '/classes/CnDeliveriesSignature.php';
require_once __DIR__ . '/classes/CnDeliveriesStatus.php';
require_once __DIR__ . '/classes/CnDeliveriesOrderStore.php';

class CnDeliveries extends CarrierModule
{
    /** Replaced with the real address when the module zip is downloaded from CN Deliveries. */
    const DEFAULT_API_URL = '__CN_API_URL__';

    /** Automatic send after the response was flushed (fastcgi_finish_request). */
    const BACKGROUND_TIMEOUT = 15;
    /** Automatic send at the end of a request whose response could not be flushed first. */
    const INLINE_TIMEOUT = 3;
    const MANUAL_TIMEOUT = 15;

    const CONF_URL = 'CNDELIVERIES_API_URL';
    const CONF_KEY = 'CNDELIVERIES_API_KEY';
    const CONF_SECRET = 'CNDELIVERIES_WEBHOOK_SECRET';
    const CONF_CLIENT = 'CNDELIVERIES_CLIENT_NAME';
    const CONF_SEND_STATES = 'CNDELIVERIES_SEND_STATES';
    const CONF_COD_MODULES = 'CNDELIVERIES_COD_MODULES';
    const CONF_MAP_SHIPPED = 'CNDELIVERIES_MAP_SHIPPED';
    const CONF_MAP_DELIVERED = 'CNDELIVERIES_MAP_DELIVERED';
    const CONF_MAP_RETURNED = 'CNDELIVERIES_MAP_RETURNED';
    const CONF_CARRIER_REF = 'CNDELIVERIES_CARRIER_REF';
    const CONF_CARRIER_ID = 'CNDELIVERIES_CARRIER_ID';

    const FIELD_SEND_STATE = 'CNDELIVERIES_SEND_STATES';
    const FIELD_COD = 'CNDELIVERIES_COD';

    const ADMIN_CONTROLLER = 'AdminCnDeliveries';

    /** @var bool true while this module changes an order state itself */
    private static $applyingRemoteState = false;

    /** @var bool */
    private static $computingCost = false;

    /** @var array order ids to send, or whose change to send, at the end of the request */
    private static $pendingSends = [];

    /** @var bool */
    private static $shutdownRegistered = false;

    public function __construct()
    {
        $this->name = 'cndeliveries';
        $this->tab = 'shipping_logistics';
        $this->version = '1.1.0';
        $this->author = 'CN Deliveries';
        $this->need_instance = 0;
        $this->bootstrap = true;
        $this->ps_versions_compliancy = ['min' => '1.7.8.0', 'max' => '9.99.99'];
        $this->tabs = [
            [
                'name' => 'CN Deliveries',
                'class_name' => self::ADMIN_CONTROLLER,
                'visible' => false,
                'parent_class_name' => 'AdminParentShipping',
            ],
        ];

        parent::__construct();

        $this->displayName = $this->l('CN Deliveries');
        $this->description = $this->l('Sends orders to the CN Deliveries courier, adds the tracking link to the order and keeps the delivery status up to date.');
        $this->confirmUninstall = $this->l('The CN Deliveries carrier and the stored tracking data will be removed. Continue?');
    }

    /* ------------------------------------------------------------------ install */

    public function install()
    {
        if (!parent::install()) {
            return false;
        }
        if (!CnDeliveriesOrderStore::createTable() || !$this->createCarrier()) {
            return false;
        }
        $this->installSettings();
        $this->copyOrderPermissions();

        return $this->registerHook([
            'actionOrderStatusPostUpdate',
            'actionObjectOrderUpdateAfter',
            'actionCarrierUpdate',
            'displayAdminOrderMain',
            'displayAdminOrder',
            'displayOrderDetail',
        ]);
    }

    public function uninstall()
    {
        $this->deleteCarrier();
        CnDeliveriesOrderStore::dropTable();
        foreach ([
            self::CONF_URL, self::CONF_KEY, self::CONF_SECRET, self::CONF_CLIENT, self::CONF_SEND_STATES,
            self::CONF_COD_MODULES, self::CONF_MAP_SHIPPED, self::CONF_MAP_DELIVERED, self::CONF_MAP_RETURNED,
            self::CONF_CARRIER_REF, self::CONF_CARRIER_ID,
        ] as $key) {
            Configuration::deleteByName($key);
        }

        return parent::uninstall();
    }

    private function installSettings()
    {
        $sendStates = [(int) Configuration::get('PS_OS_PAYMENT'), (int) Configuration::get('PS_OS_PREPARATION')];
        $codState = (int) Configuration::get('PS_OS_COD_VALIDATION');
        if ($codState > 0) {
            $state = new OrderState($codState);
            if (Validate::isLoadedObject($state) && !$state->deleted) {
                $sendStates[] = $codState;
            }
        }

        Configuration::updateValue(self::CONF_URL, CnDeliveriesApiClient::normalizeBaseUrl(self::DEFAULT_API_URL));
        Configuration::updateValue(self::CONF_KEY, '');
        Configuration::updateValue(self::CONF_SECRET, '');
        Configuration::updateValue(self::CONF_CLIENT, '');
        Configuration::updateValue(self::CONF_SEND_STATES, implode(',', array_unique(array_filter($sendStates))));
        Configuration::updateValue(self::CONF_COD_MODULES, 'ps_cashondelivery');
        Configuration::updateValue(self::CONF_MAP_SHIPPED, (int) Configuration::get('PS_OS_SHIPPING'));
        Configuration::updateValue(self::CONF_MAP_DELIVERED, (int) Configuration::get('PS_OS_DELIVERED'));
        Configuration::updateValue(self::CONF_MAP_RETURNED, 0);
    }

    /**
     * @return bool
     */
    private function createCarrier()
    {
        if ($this->getCarrier()) {
            return true;
        }

        $carrier = new Carrier();
        $carrier->name = 'CN Deliveries';
        $carrier->active = true;
        $carrier->deleted = false;
        $carrier->is_module = true;
        $carrier->external_module_name = $this->name;
        $carrier->shipping_external = false;
        $carrier->need_range = true;
        $carrier->shipping_handling = true;
        $carrier->range_behavior = 0;
        $carrier->is_free = false;
        $carrier->shipping_method = Carrier::SHIPPING_METHOD_PRICE;
        $carrier->url = $this->trackingUrlTemplate($this->getApiUrl());
        $delays = [
            'ro' => 'Livrare prin curier în Moldova',
            'ru' => 'Курьерская доставка по Молдове',
            'en' => 'Courier delivery in Moldova',
        ];
        foreach (Language::getLanguages(false) as $language) {
            $iso = strtolower($language['iso_code']);
            $carrier->delay[(int) $language['id_lang']] = isset($delays[$iso]) ? $delays[$iso] : $delays['en'];
        }

        if (!$carrier->add()) {
            return false;
        }

        $groupIds = [];
        foreach (Group::getGroups((int) Configuration::get('PS_LANG_DEFAULT')) as $group) {
            $groupIds[] = (int) $group['id_group'];
        }
        if ($groupIds) {
            $carrier->setGroups($groupIds);
        }

        foreach (Zone::getZones(false) as $zone) {
            $carrier->addZone((int) $zone['id_zone']);
        }

        // One price range for every order total; the price per zone is set in Shipping > Carriers.
        $range = new RangePrice();
        $range->id_carrier = (int) $carrier->id;
        $range->delimiter1 = 0;
        $range->delimiter2 = 1000000;
        $range->add();

        Configuration::updateGlobalValue(self::CONF_CARRIER_REF, (int) $carrier->id);
        Configuration::updateGlobalValue(self::CONF_CARRIER_ID, (int) $carrier->id);

        return true;
    }

    private function deleteCarrier()
    {
        $carrier = $this->getCarrier();
        if (!$carrier) {
            return;
        }
        if ((int) Configuration::get('PS_CARRIER_DEFAULT') === (int) $carrier->id) {
            $carriers = Carrier::getCarriers((int) Configuration::get('PS_LANG_DEFAULT'), true, false, false, null, Carrier::ALL_CARRIERS);
            foreach ($carriers as $other) {
                if ((int) $other['id_carrier'] !== (int) $carrier->id) {
                    Configuration::updateValue('PS_CARRIER_DEFAULT', (int) $other['id_carrier']);
                    break;
                }
            }
        }
        $carrier->deleted = true;
        $carrier->update();
    }

    /**
     * Employees allowed to edit orders may use the order panel buttons.
     */
    private function copyOrderPermissions()
    {
        $roles = [];
        foreach (['CREATE', 'READ', 'UPDATE', 'DELETE'] as $action) {
            $roles[] = '\'ROLE_MOD_TAB_' . strtoupper(self::ADMIN_CONTROLLER) . '_' . $action . '\'';
        }
        try {
            Db::getInstance()->execute(
                'INSERT IGNORE INTO `' . _DB_PREFIX_ . 'access` (`id_profile`, `id_authorization_role`)
                SELECT a.`id_profile`, r2.`id_authorization_role`
                FROM `' . _DB_PREFIX_ . 'access` a
                INNER JOIN `' . _DB_PREFIX_ . 'authorization_role` r1 ON r1.`id_authorization_role` = a.`id_authorization_role`
                INNER JOIN `' . _DB_PREFIX_ . 'authorization_role` r2 ON r2.`slug` IN (' . implode(', ', $roles) . ')
                WHERE r1.`slug` = \'ROLE_MOD_TAB_ADMINORDERS_UPDATE\''
            );
        } catch (Exception $e) {
            $this->writeLog('could not copy order permissions: ' . $e->getMessage());
        }
    }

    /* ------------------------------------------------------------------ carrier */

    /**
     * Current CN Deliveries carrier (carriers get a new id when edited; the reference stays).
     *
     * @return Carrier|null
     */
    public function getCarrier()
    {
        $reference = (int) Configuration::getGlobalValue(self::CONF_CARRIER_REF);
        if ($reference <= 0) {
            return null;
        }
        $carrier = Carrier::getCarrierByReference($reference);

        return $carrier instanceof Carrier && Validate::isLoadedObject($carrier) && !$carrier->deleted ? $carrier : null;
    }

    /**
     * @param int $idCarrier
     *
     * @return bool
     */
    public function isCnCarrier($idCarrier)
    {
        $reference = (int) Configuration::getGlobalValue(self::CONF_CARRIER_REF);
        if ($reference <= 0 || (int) $idCarrier <= 0) {
            return false;
        }
        $carrierReference = (int) Db::getInstance()->getValue(
            'SELECT `id_reference` FROM `' . _DB_PREFIX_ . 'carrier` WHERE `id_carrier` = ' . (int) $idCarrier
        );

        return $carrierReference === $reference;
    }

    public function hookActionCarrierUpdate($params)
    {
        if (!isset($params['id_carrier'], $params['carrier']) || !($params['carrier'] instanceof Carrier)) {
            return;
        }
        $reference = (int) Configuration::getGlobalValue(self::CONF_CARRIER_REF);
        $newCarrier = $params['carrier'];
        if ((int) $params['id_carrier'] === (int) Configuration::getGlobalValue(self::CONF_CARRIER_ID)
            || ($reference > 0 && (int) $newCarrier->id_reference === $reference)) {
            Configuration::updateGlobalValue(self::CONF_CARRIER_ID, (int) $newCarrier->id);
            if ((int) $newCarrier->id_reference > 0) {
                Configuration::updateGlobalValue(self::CONF_CARRIER_REF, (int) $newCarrier->id_reference);
            }
        }
    }

    /**
     * The carrier uses the shop's own price ranges (shipping_external is off); CN Deliveries is never called here.
     */
    public function getOrderShippingCost($params, $shipping_cost)
    {
        return $shipping_cost;
    }

    public function getOrderShippingCostExternal($params)
    {
        $carrier = $this->getCarrier();
        if (!$carrier || !($params instanceof Cart) || self::$computingCost) {
            return false;
        }
        self::$computingCost = true;
        try {
            $cost = $params->getPackageShippingCost((int) $carrier->id, true);
        } finally {
            self::$computingCost = false;
        }

        return $cost;
    }

    /**
     * @param string $apiUrl
     *
     * @return string
     */
    private function trackingUrlTemplate($apiUrl)
    {
        return $apiUrl === '' ? '' : $apiUrl . '/track/@';
    }

    private function updateCarrierUrl($apiUrl)
    {
        $carrier = $this->getCarrier();
        $url = $this->trackingUrlTemplate($apiUrl);
        if (!$carrier || $carrier->url === $url) {
            return;
        }
        try {
            $carrier->url = $url;
            $carrier->update();
        } catch (Exception $e) {
            $this->writeLog('could not update the carrier tracking URL: ' . $e->getMessage());
        }
    }

    /* ------------------------------------------------------------------ settings */

    /**
     * @param int|null $idShop
     *
     * @return string
     */
    public function getApiUrl($idShop = null)
    {
        return CnDeliveriesApiClient::normalizeBaseUrl((string) $this->readSetting(self::CONF_URL, $idShop));
    }

    /**
     * @param int|null $idShop
     *
     * @return int[]
     */
    public function getSendStates($idShop = null)
    {
        return $this->parseIdList($this->readSetting(self::CONF_SEND_STATES, $idShop));
    }

    /**
     * @param int|null $idShop
     *
     * @return string[]
     */
    public function getCodModules($idShop = null)
    {
        $out = [];
        foreach (explode(',', (string) $this->readSetting(self::CONF_COD_MODULES, $idShop)) as $name) {
            $name = trim($name);
            if ($name !== '' && Validate::isModuleName($name)) {
                $out[] = $name;
            }
        }

        return $out;
    }

    /**
     * @param int|null $idShop
     *
     * @return bool
     */
    public function isCnConfigured($idShop = null)
    {
        return $this->getApiUrl($idShop) !== '' && (string) $this->readSetting(self::CONF_KEY, $idShop) !== '';
    }

    /**
     * @return string
     */
    public function getWebhookUrl()
    {
        return $this->context->link->getModuleLink($this->name, 'status', [], true, (int) Configuration::get('PS_LANG_DEFAULT'));
    }

    /**
     * @return mixed
     */
    private function readSetting($key, $idShop = null)
    {
        return $idShop ? Configuration::get($key, null, null, (int) $idShop) : Configuration::get($key);
    }

    /**
     * @return int[]
     */
    private function parseIdList($value)
    {
        $out = [];
        foreach (explode(',', (string) $value) as $part) {
            if ((int) $part > 0) {
                $out[] = (int) $part;
            }
        }

        return array_values(array_unique($out));
    }

    /**
     * @param int|null $idShop
     * @param int $timeout
     *
     * @return CnDeliveriesApiClient|null
     */
    private function buildApiClient($idShop = null, $timeout = self::MANUAL_TIMEOUT)
    {
        if (!$this->isCnConfigured($idShop)) {
            return null;
        }

        return new CnDeliveriesApiClient($this->getApiUrl($idShop), (string) $this->readSetting(self::CONF_KEY, $idShop), $timeout, $this->apiUserAgent());
    }

    /**
     * @return string
     */
    private function apiUserAgent()
    {
        return 'CNDeliveries-PrestaShop/' . $this->version . ' (PrestaShop ' . _PS_VERSION_ . ')';
    }

    /* ------------------------------------------------------------------ configuration page */

    public function getContent()
    {
        return $this->handleSettingsSubmit() . $this->renderConnectionInfo() . $this->renderSettingsForm();
    }

    /**
     * Saves (and tests) the settings only from a POST of the form.
     *
     * @return string HTML messages
     */
    private function handleSettingsSubmit()
    {
        if (!Tools::isSubmit('submitCndeliveries') && !Tools::isSubmit('submitCndeliveriesTest')) {
            return '';
        }
        if (!$this->isPostRequest()) {
            return $this->displayError($this->l('The settings can only be saved from the form.'));
        }

        return $this->saveSettings(isset($_POST['submitCndeliveriesTest']));
    }

    /**
     * @return bool
     */
    private function isPostRequest()
    {
        return isset($_SERVER['REQUEST_METHOD']) && strtoupper((string) $_SERVER['REQUEST_METHOD']) === 'POST';
    }

    /**
     * A field of the submitted form, read from POST only.
     *
     * @param string $name
     *
     * @return string
     */
    private function postedValue($name)
    {
        if (!$this->isPostRequest() || !isset($_POST[$name]) || !is_scalar($_POST[$name])) {
            return '';
        }

        return trim(str_replace("\0", '', (string) $_POST[$name]));
    }

    /**
     * @param bool $test
     *
     * @return string HTML messages
     */
    private function saveSettings($test)
    {
        $errors = [];
        $url = CnDeliveriesApiClient::normalizeBaseUrl($this->postedValue(self::CONF_URL));
        if ($url !== '' && (!preg_match('#^https?://[^\s/?\#]+#i', $url) || !Validate::isAbsoluteUrl($url))) {
            $errors[] = $this->l('The CN Deliveries address is not valid. Example: https://example.com');
        }
        $key = $this->postedValue(self::CONF_KEY);
        if ($key !== '' && !preg_match('/^[A-Za-z0-9_\-]{8,200}$/', $key)) {
            $errors[] = $this->l('The API key is not valid. Copy it again from the CN Deliveries client portal.');
        }
        $oldKey = (string) Configuration::get(self::CONF_KEY);
        $oldUrl = $this->getApiUrl();
        if ($key === '' && $oldKey !== '' && $url !== $oldUrl) {
            $errors[] = $this->l('Enter the API key again when you change the CN Deliveries address.');
        }
        if ($errors) {
            return $this->displayError(implode('<br>', $errors));
        }

        $stateIds = [];
        $sendStates = [];
        foreach ($this->getOrderStateOptions() as $state) {
            $stateIds[] = (int) $state['id_order_state'];
            if ($this->postedValue(self::FIELD_SEND_STATE . '_' . (int) $state['id_order_state']) !== '') {
                $sendStates[] = (int) $state['id_order_state'];
            }
        }
        $codModules = [];
        foreach ($this->getPaymentModuleOptions() as $module) {
            if ($this->postedValue(self::FIELD_COD . '_' . $module['name']) !== '') {
                $codModules[] = $module['name'];
            }
        }
        $mapping = [];
        foreach ([self::CONF_MAP_SHIPPED, self::CONF_MAP_DELIVERED, self::CONF_MAP_RETURNED] as $field) {
            $value = (int) $this->postedValue($field);
            $mapping[$field] = in_array($value, $stateIds, true) ? $value : 0;
        }

        if ($key === '') {
            $key = $oldKey;
        }
        if ($key !== $oldKey || $url !== $oldUrl) {
            Configuration::updateValue(self::CONF_SECRET, '');
            Configuration::updateValue(self::CONF_CLIENT, '');
        }
        Configuration::updateValue(self::CONF_URL, $url);
        Configuration::updateValue(self::CONF_KEY, $key);
        Configuration::updateValue(self::CONF_SEND_STATES, implode(',', $sendStates));
        Configuration::updateValue(self::CONF_COD_MODULES, implode(',', $codModules));
        foreach ($mapping as $field => $value) {
            Configuration::updateValue($field, $value);
        }
        $this->updateCarrierUrl($url);

        $output = $this->displayConfirmation($this->l('Settings saved.'));
        if ($url === '' || $key === '') {
            if ($test) {
                $output .= $this->displayError($this->l('Enter the CN Deliveries address and the API key first.'));
            }

            return $output;
        }

        $client = new CnDeliveriesApiClient($url, $key, self::MANUAL_TIMEOUT, $this->apiUserAgent());
        try {
            $name = '';
            if ($test) {
                $me = $client->me();
                $name = isset($me['client']['name']) && is_string($me['client']['name']) ? $me['client']['name'] : '';
            }
            $connected = $this->connectShop($client);
            if ($connected !== '') {
                $name = $connected;
            }
            $output .= $this->displayConfirmation(sprintf($this->l('Connected to CN Deliveries as %s.'), htmlspecialchars($name, ENT_QUOTES, 'UTF-8')));
        } catch (CnDeliveriesApiException $e) {
            $output .= $this->displayError(sprintf($this->l('Connection test failed: %s'), htmlspecialchars($this->describeApiError($e), ENT_QUOTES, 'UTF-8')));
        }

        return $output;
    }

    /**
     * POST /connect; stores the webhook secret and the client name.
     *
     * @return string client name
     *
     * @throws CnDeliveriesApiException
     */
    private function connectShop(CnDeliveriesApiClient $client)
    {
        $answer = $client->connect([
            'platform' => 'prestashop',
            'shopUrl' => rtrim(Tools::getShopDomainSsl(true) . __PS_BASE_URI__, '/'),
            'webhookUrl' => $this->getWebhookUrl(),
            'version' => $this->version,
        ]);
        $secret = isset($answer['webhookSecret']) && is_string($answer['webhookSecret']) ? trim($answer['webhookSecret']) : '';
        if ($secret === '' || !preg_match('/^[A-Za-z0-9_\-]{8,256}$/', $secret)) {
            throw new CnDeliveriesApiException('CN Deliveries sent an answer that could not be read.', 200, 'badResponse');
        }
        $name = isset($answer['client']['name']) && is_string($answer['client']['name']) ? trim($answer['client']['name']) : '';
        Configuration::updateValue(self::CONF_SECRET, $secret);
        Configuration::updateValue(self::CONF_CLIENT, $name);

        return $name;
    }

    /**
     * @return string
     */
    private function renderConnectionInfo()
    {
        $carrier = $this->getCarrier();
        $this->context->smarty->assign('cnd_info', [
            'client_name' => (string) Configuration::get(self::CONF_CLIENT),
            'webhook_url' => $this->getWebhookUrl(),
            'carriers_url' => $this->context->link->getAdminLink('AdminCarriers'),
            'carrier_missing' => $carrier === null,
        ]);

        return $this->context->smarty->fetch($this->local_path . 'views/templates/admin/configure.tpl');
    }

    /**
     * @return string
     */
    private function renderSettingsForm()
    {
        $idLang = (int) $this->context->language->id;
        $states = [];
        foreach ($this->getOrderStateOptions() as $state) {
            $states[] = ['id' => (int) $state['id_order_state'], 'name' => $this->escapeHtml($state['name'])];
        }
        $mappingOptions = array_merge([['id' => 0, 'name' => $this->escapeHtml($this->plainText($this->l('No change')))]], $states);
        $modules = [];
        foreach ($this->getPaymentModuleOptions() as $module) {
            $modules[] = ['id' => $module['name'], 'name' => $this->escapeHtml($module['display'])];
        }
        $keyHelp = $this->l('Create the key in the CN Deliveries client portal and paste it here.');
        $savedKey = (string) Configuration::get(self::CONF_KEY);
        if ($savedKey !== '') {
            $keyHelp .= ' ' . sprintf($this->l('A key ending in %s is saved; leave the field empty to keep it while the address stays the same.'), $this->escapeHtml(substr($savedKey, -4)));
        }

        $form = [
            'form' => [
                'legend' => ['title' => $this->l('Settings'), 'icon' => 'icon-cogs'],
                'input' => [
                    [
                        'type' => 'text',
                        'label' => $this->l('CN Deliveries address'),
                        'name' => self::CONF_URL,
                        'required' => true,
                        'desc' => $this->l('Filled in already when the module was downloaded from the CN Deliveries client portal.'),
                    ],
                    [
                        'type' => 'password',
                        'label' => $this->l('API key'),
                        'name' => self::CONF_KEY,
                        'desc' => $keyHelp,
                    ],
                    [
                        'type' => 'checkbox',
                        'label' => $this->l('Send automatically when the order status becomes'),
                        'name' => self::FIELD_SEND_STATE,
                        'values' => ['query' => $states, 'id' => 'id', 'name' => 'name'],
                        'desc' => $this->l('Only orders with the CN Deliveries carrier are sent automatically. Any order can be sent with the button on the order page.'),
                    ],
                    [
                        'type' => 'checkbox',
                        'label' => $this->l('Cash on delivery payment methods'),
                        'name' => self::FIELD_COD,
                        'values' => ['query' => $modules, 'id' => 'id', 'name' => 'name'],
                        'desc' => $this->l('For these payment methods the courier collects the order total from the recipient.'),
                    ],
                    [
                        'type' => 'select',
                        'label' => $this->l('Order status when the courier picks the parcel up'),
                        'name' => self::CONF_MAP_SHIPPED,
                        'options' => ['query' => $mappingOptions, 'id' => 'id', 'name' => 'name'],
                        'desc' => $this->l('Applied once, the first time the parcel is picked up or reaches a later status.'),
                    ],
                    [
                        'type' => 'select',
                        'label' => $this->l('Order status when the parcel is delivered'),
                        'name' => self::CONF_MAP_DELIVERED,
                        'options' => ['query' => $mappingOptions, 'id' => 'id', 'name' => 'name'],
                    ],
                    [
                        'type' => 'select',
                        'label' => $this->l('Order status when the parcel is returned to the shop'),
                        'name' => self::CONF_MAP_RETURNED,
                        'options' => ['query' => $mappingOptions, 'id' => 'id', 'name' => 'name'],
                    ],
                ],
                'submit' => ['title' => $this->l('Save'), 'name' => 'submitCndeliveries'],
                'buttons' => [
                    [
                        'type' => 'submit',
                        'title' => $this->l('Test connection'),
                        'name' => 'submitCndeliveriesTest',
                        'icon' => 'process-icon-refresh',
                        'class' => 'btn btn-default pull-right',
                    ],
                ],
            ],
        ];

        $values = [
            self::CONF_URL => $this->postedValue(self::CONF_URL) !== '' ? $this->postedValue(self::CONF_URL) : $this->getApiUrl(),
            self::CONF_KEY => '',
            self::CONF_MAP_SHIPPED => (int) Configuration::get(self::CONF_MAP_SHIPPED),
            self::CONF_MAP_DELIVERED => (int) Configuration::get(self::CONF_MAP_DELIVERED),
            self::CONF_MAP_RETURNED => (int) Configuration::get(self::CONF_MAP_RETURNED),
        ];
        $sendStates = $this->getSendStates();
        foreach ($states as $state) {
            $values[self::FIELD_SEND_STATE . '_' . $state['id']] = in_array((int) $state['id'], $sendStates, true);
        }
        $codModules = $this->getCodModules();
        foreach ($modules as $module) {
            $values[self::FIELD_COD . '_' . $module['id']] = in_array($module['id'], $codModules, true);
        }

        $helper = new HelperForm();
        $helper->module = $this;
        $helper->name_controller = $this->name;
        $helper->identifier = 'id_configuration';
        $helper->token = Tools::getAdminTokenLite('AdminModules');
        $helper->currentIndex = $this->context->link->getAdminLink('AdminModules', false)
            . '&configure=' . $this->name . '&tab_module=' . $this->tab . '&module_name=' . $this->name;
        $helper->default_form_language = $idLang;
        $helper->allow_employee_form_lang = (int) Configuration::get('PS_BO_ALLOW_EMPLOYEE_FORM_LANG');
        $helper->show_toolbar = false;
        $helper->submit_action = 'submitCndeliveries';
        $helper->tpl_vars = [
            'fields_value' => $values,
            'languages' => $this->context->controller->getLanguages(),
            'id_language' => $idLang,
        ];

        return $helper->generateForm([$form]);
    }

    /**
     * @return array rows with id_order_state and name
     */
    private function getOrderStateOptions()
    {
        $states = OrderState::getOrderStates((int) $this->context->language->id);

        return is_array($states) ? $states : [];
    }

    /**
     * @return array rows with name and display
     */
    private function getPaymentModuleOptions()
    {
        $out = [];
        foreach (PaymentModule::getInstalledPaymentModules() as $row) {
            $name = (string) $row['name'];
            if (!Validate::isModuleName($name)) {
                continue;
            }
            $display = $name;
            try {
                $instance = Module::getInstanceByName($name);
                if ($instance && !empty($instance->displayName)) {
                    $display = $this->plainText($instance->displayName) . ' (' . $name . ')';
                }
            } catch (Exception $e) {
                $display = $name;
            }
            $out[] = ['name' => $name, 'display' => $display];
        }

        return $out;
    }

    /* ------------------------------------------------------------------ automatic sending and cancelling */

    public function hookActionOrderStatusPostUpdate($params)
    {
        if (self::$applyingRemoteState) {
            return;
        }
        try {
            $idOrder = isset($params['id_order']) ? (int) $params['id_order'] : 0;
            $newState = isset($params['newOrderStatus']) ? $params['newOrderStatus'] : null;
            $idState = is_object($newState) ? (int) $newState->id : (int) $newState;
            if ($idOrder <= 0 || $idState <= 0) {
                return;
            }
            $order = new Order($idOrder);
            if (!Validate::isLoadedObject($order)) {
                return;
            }
            if ($idState === (int) Configuration::get('PS_OS_CANCELED')) {
                $this->cancelCnShipment($order);

                return;
            }
            if (!in_array($idState, $this->getSendStates((int) $order->id_shop), true) || !$this->isCnCarrier((int) $order->id_carrier)) {
                return;
            }
            $row = CnDeliveriesOrderStore::get($idOrder);
            if ($row && $row['tracking_no'] !== '') {
                return;
            }
            // Only remembered here: this hook also runs while the customer's order is being created.
            $this->sendAfterRequest($idOrder);
        } catch (Throwable $e) {
            $this->writeLog('order status hook failed: ' . $e->getMessage(), isset($idOrder) ? $idOrder : 0, 3);
        }
    }

    /**
     * An order was saved: when it was already sent, its change is sent too.
     */
    public function hookActionObjectOrderUpdateAfter($params)
    {
        $order = isset($params['object']) ? $params['object'] : null;
        if (!($order instanceof Order) || (int) $order->id <= 0) {
            return;
        }
        try {
            if ($this->isOnItsWay(CnDeliveriesOrderStore::get($order->id))) {
                $this->sendAfterRequest((int) $order->id);
            }
        } catch (Throwable $e) {
            $this->writeLog('order update hook failed: ' . $e->getMessage(), (int) $order->id, 3);
        }
    }

    /**
     * @param int $idOrder
     */
    private function sendAfterRequest($idOrder)
    {
        self::$pendingSends[(int) $idOrder] = true;
        if (!self::$shutdownRegistered) {
            self::$shutdownRegistered = true;
            register_shutdown_function([$this, 'runPendingSends']);
        }
    }

    /**
     * @param array|null $row
     *
     * @return bool true for an order that was sent and is not finished
     */
    private function isOnItsWay($row)
    {
        return $row && $row['tracking_no'] !== '' && !in_array($row['status'], CnDeliveriesStatus::FINAL_STATUSES, true);
    }

    /**
     * Shutdown function: sends the orders and changes remembered by the hooks, after the response was sent to the
     * browser when PHP-FPM allows it (fastcgi_finish_request), else with a short timeout. Never throws.
     */
    public function runPendingSends()
    {
        $ids = array_keys(self::$pendingSends);
        self::$pendingSends = [];
        if (!$ids) {
            return;
        }
        try {
            $flushed = false;
            if (function_exists('fastcgi_finish_request')) {
                $flushed = (bool) @fastcgi_finish_request();
            }
            if ($flushed) {
                @ignore_user_abort(true);
                if (function_exists('set_time_limit')) {
                    @set_time_limit(30 + self::BACKGROUND_TIMEOUT * count($ids));
                }
            }
            $timeout = $flushed ? self::BACKGROUND_TIMEOUT : self::INLINE_TIMEOUT;
            foreach ($ids as $idOrder) {
                try {
                    $order = new Order((int) $idOrder);
                    $row = CnDeliveriesOrderStore::get((int) $idOrder);
                    if (!Validate::isLoadedObject($order)) {
                        continue;
                    }
                    if ($row && $row['tracking_no'] !== '') {
                        $this->sendChange($order, $timeout);
                    } else {
                        $this->sendOrder($order, $timeout);
                    }
                } catch (Throwable $e) {
                    $this->writeLog('automatic sending failed: ' . $e->getMessage(), (int) $idOrder, 3);
                }
            }
        } catch (Throwable $e) {
            $this->writeLog('automatic sending failed: ' . $e->getMessage(), 0, 3);
        }
    }

    /**
     * @param int $idOrder
     *
     * @return string result code for the order page (sent, error, config)
     */
    public function sendOrderById($idOrder)
    {
        $order = new Order((int) $idOrder);
        if (!Validate::isLoadedObject($order)) {
            return 'error';
        }

        return $this->sendOrder($order, self::MANUAL_TIMEOUT);
    }

    /**
     * Creates the shipment (idempotent on the order id). Never throws.
     *
     * @param Order $order
     * @param int $timeout seconds
     *
     * @return string sent, error or config
     */
    public function sendOrder(Order $order, $timeout = self::MANUAL_TIMEOUT)
    {
        $client = $this->buildApiClient((int) $order->id_shop, (int) $timeout);
        if (!$client) {
            CnDeliveriesOrderStore::save($order->id, ['error' => $this->plainText($this->l('Fill in the CN Deliveries address and API key in the module settings.'))]);

            return 'config';
        }
        try {
            $body = CnDeliveriesRequestBuilder::build($this->collectOrderData($order));
            $answer = $client->createShipment($body);
            $this->applyShipment($order, $this->extractShipment($answer), true);
            CnDeliveriesOrderStore::save($order->id, ['sent_hash' => $this->bodyHash($body)]);

            return 'sent';
        } catch (CnDeliveriesApiException $e) {
            $message = $this->describeApiError($e);
        } catch (Throwable $e) {
            $message = sprintf($this->plainText($this->l('Unexpected error: %s')), $e->getMessage());
        }
        CnDeliveriesOrderStore::save($order->id, ['error' => $message]);
        $this->writeLog('sending order failed: ' . $message, (int) $order->id, 2);

        return 'error';
    }

    /**
     * Tells CN Deliveries how a sent order looks now, when it differs from what was last sent. Until pickup the shipment
     * follows the order; after that their office decides. Never throws.
     *
     * @param Order $order
     * @param int $timeout seconds
     *
     * @return string none (nothing new), sent, error or config
     */
    private function sendChange(Order $order, $timeout)
    {
        $row = CnDeliveriesOrderStore::get($order->id);
        if (!$this->isOnItsWay($row) || (int) $order->current_state === (int) Configuration::get('PS_OS_CANCELED')) {
            return 'none';
        }
        try {
            $body = CnDeliveriesRequestBuilder::build($this->collectOrderData($order));
            $hash = $this->bodyHash($body);
            if (isset($row['sent_hash']) && $row['sent_hash'] === $hash) {
                return 'none';
            }
            $client = $this->buildApiClient((int) $order->id_shop, (int) $timeout);
            if (!$client) {
                return 'config';
            }
            $answer = $client->updateShipment($row['tracking_no'], $body);
            CnDeliveriesOrderStore::save($order->id, ['sent_hash' => $hash, 'error' => '']);
            $change = isset($answer['change']) ? $answer['change'] : '';
            if ($change === 'applied') {
                $this->addOrderNote($order, $this->plainText($this->l('CN Deliveries: the change to the order was sent.')));
            } elseif ($change === 'review') {
                $this->addOrderNote($order, sprintf($this->plainText($this->l('CN Deliveries: the parcel %s is already with the courier, so the change was not applied by itself. CN Deliveries was told about it; call them if it is urgent.')), $row['tracking_no']));
            }

            return 'sent';
        } catch (CnDeliveriesApiException $e) {
            $message = $this->describeApiError($e);
        } catch (Throwable $e) {
            $message = $e->getMessage();
        }
        $note = sprintf($this->plainText($this->l('CN Deliveries: the change to the order could not be sent: %s')), $message);
        // Tried again at the next change or with the button, and said once.
        if ((string) $row['error'] !== $note) {
            CnDeliveriesOrderStore::save($order->id, ['error' => $note]);
            $this->addOrderNote($order, $note);
        }
        $this->writeLog('sending a change failed: ' . $message, (int) $order->id, 2);

        return 'error';
    }

    /**
     * @return string
     */
    private function bodyHash(array $body)
    {
        return md5(CnDeliveriesApiClient::encodeJson($body));
    }

    /**
     * Sends a change that could not be sent before, then GET /shipments/{trackingNo} and apply it. Never throws.
     *
     * @param int $idOrder
     *
     * @return string refreshed, error or config
     */
    public function refreshOrderById($idOrder)
    {
        $order = new Order((int) $idOrder);
        $row = Validate::isLoadedObject($order) ? CnDeliveriesOrderStore::get($order->id) : null;
        if (!$row || $row['tracking_no'] === '') {
            return 'error';
        }
        $client = $this->buildApiClient((int) $order->id_shop, self::MANUAL_TIMEOUT);
        if (!$client) {
            return 'config';
        }
        if ($this->sendChange($order, self::MANUAL_TIMEOUT) === 'error') {
            return 'error';
        }
        try {
            $this->applyShipment($order, $this->extractShipment($client->getShipment($row['tracking_no'])), true);

            return 'refreshed';
        } catch (CnDeliveriesApiException $e) {
            $message = $this->describeApiError($e);
        } catch (Throwable $e) {
            $message = sprintf($this->plainText($this->l('Unexpected error: %s')), $e->getMessage());
        }
        CnDeliveriesOrderStore::save($order->id, ['error' => $message]);

        return 'error';
    }

    /**
     * Shop cancelled an order that was sent: cancel the shipment and note the outcome.
     */
    private function cancelCnShipment(Order $order)
    {
        $row = CnDeliveriesOrderStore::get($order->id);
        if (!$row || $row['tracking_no'] === '' || in_array($row['status'], CnDeliveriesStatus::FINAL_STATUSES, true)) {
            return;
        }
        $trackingNo = $row['tracking_no'];
        $client = $this->buildApiClient((int) $order->id_shop, self::MANUAL_TIMEOUT);
        if (!$client) {
            $note = sprintf($this->plainText($this->l('CN Deliveries: the shipment %s could not be cancelled because the module is not configured.')), $trackingNo);
            CnDeliveriesOrderStore::save($order->id, ['error' => $note]);
            $this->addOrderNote($order, $note);

            return;
        }
        try {
            $this->applyShipment($order, $this->extractShipment($client->cancelShipment($trackingNo)), false);
            $this->addOrderNote($order, sprintf($this->plainText($this->l('CN Deliveries: the shipment %s was cancelled.')), $trackingNo));

            return;
        } catch (CnDeliveriesApiException $e) {
            if ($e->getHttpStatus() === 409) {
                $note = sprintf($this->plainText($this->l('CN Deliveries: the parcel %s is already with the courier, so the shipment could not be cancelled. Please contact CN Deliveries.')), $trackingNo);
            } else {
                $note = sprintf($this->plainText($this->l('CN Deliveries: cancelling the shipment %1$s failed: %2$s')), $trackingNo, $this->describeApiError($e));
            }
        } catch (Throwable $e) {
            $note = sprintf($this->plainText($this->l('CN Deliveries: cancelling the shipment %1$s failed: %2$s')), $trackingNo, $e->getMessage());
        }
        CnDeliveriesOrderStore::save($order->id, ['error' => $note]);
        $this->addOrderNote($order, $note);
        $this->writeLog($note, (int) $order->id, 2);
    }

    /**
     * Plain values of an order for CnDeliveriesRequestBuilder.
     *
     * @return array
     */
    private function collectOrderData(Order $order)
    {
        $products = [];
        $rows = Db::getInstance()->executeS(
            'SELECT `product_name`, `product_quantity`, `product_weight` FROM `' . _DB_PREFIX_ . 'order_detail`
            WHERE `id_order` = ' . (int) $order->id . ' ORDER BY `id_order_detail` ASC'
        );
        foreach (is_array($rows) ? $rows : [] as $row) {
            $products[] = [
                'name' => (string) $row['product_name'],
                'quantity' => (int) $row['product_quantity'],
                'weight' => (float) $row['product_weight'],
            ];
        }
        $customer = new Customer((int) $order->id_customer);
        $currency = new Currency((int) $order->id_currency);

        return [
            'id_order' => (int) $order->id,
            'reference' => (string) $order->reference,
            'total_paid' => (float) $order->total_paid_tax_incl,
            'currency' => Validate::isLoadedObject($currency) ? (string) $currency->iso_code : '',
            'payment_module' => (string) $order->module,
            'cod_modules' => $this->getCodModules((int) $order->id_shop),
            'weight_unit' => (string) Configuration::get('PS_WEIGHT_UNIT'),
            'products' => $products,
            'delivery_address' => $this->addressValues((int) $order->id_address_delivery),
            'invoice_address' => $this->addressValues((int) $order->id_address_invoice),
            'customer' => [
                'firstname' => Validate::isLoadedObject($customer) ? (string) $customer->firstname : '',
                'lastname' => Validate::isLoadedObject($customer) ? (string) $customer->lastname : '',
            ],
            'message' => $this->getCustomerComment($order),
        ];
    }

    /**
     * @param int $idAddress
     *
     * @return array|null
     */
    private function addressValues($idAddress)
    {
        if ($idAddress <= 0) {
            return null;
        }
        $address = new Address($idAddress);
        if (!Validate::isLoadedObject($address)) {
            return null;
        }

        return [
            'firstname' => (string) $address->firstname,
            'lastname' => (string) $address->lastname,
            'company' => (string) $address->company,
            'address1' => (string) $address->address1,
            'address2' => (string) $address->address2,
            'city' => (string) $address->city,
            'phone' => (string) $address->phone,
            'phone_mobile' => (string) $address->phone_mobile,
        ];
    }

    /**
     * The comment the customer wrote at checkout.
     *
     * @return string
     */
    private function getCustomerComment(Order $order)
    {
        $message = Db::getInstance()->getValue(
            'SELECT `message` FROM `' . _DB_PREFIX_ . 'message`
            WHERE `id_cart` = ' . (int) $order->id_cart . ' AND `private` = 0 AND `id_employee` = 0
            ORDER BY `id_message` ASC',
            false
        );
        if (!is_string($message) || trim($message) === '') {
            $message = Db::getInstance()->getValue(
                'SELECT cm.`message` FROM `' . _DB_PREFIX_ . 'customer_message` cm
                INNER JOIN `' . _DB_PREFIX_ . 'customer_thread` ct ON ct.`id_customer_thread` = cm.`id_customer_thread`
                WHERE ct.`id_order` = ' . (int) $order->id . ' AND cm.`id_employee` = 0 AND cm.`private` = 0
                ORDER BY cm.`id_customer_message` ASC',
                false
            );
        }

        return is_string($message) ? $message : '';
    }

    /* ------------------------------------------------------------------ status updates */

    /**
     * @param mixed $answer decoded API answer
     *
     * @return array
     *
     * @throws CnDeliveriesApiException
     */
    private function extractShipment($answer)
    {
        if (!is_array($answer) || !isset($answer['shipment']) || !is_array($answer['shipment'])) {
            throw new CnDeliveriesApiException('CN Deliveries sent an answer that could not be read.', 200, 'badResponse');
        }

        return $answer['shipment'];
    }

    /**
     * Stores a shipment on the order, writes the tracking number, adds a note and (optionally) applies the status mapping.
     *
     * @param Order $order
     * @param array $shipment
     * @param bool $applyMapping
     *
     * @return string ok or stale
     */
    public function applyShipment(Order $order, array $shipment, $applyMapping)
    {
        $row = CnDeliveriesOrderStore::get($order->id);
        $previousStatus = $row ? (string) $row['status'] : '';
        $storedUpdatedAt = $row ? (string) $row['updated_at'] : '';
        $updatedAt = isset($shipment['updatedAt']) && is_string($shipment['updatedAt']) ? trim($shipment['updatedAt']) : '';
        if ($row && CnDeliveriesStatus::isOlder($updatedAt, $storedUpdatedAt)) {
            return 'stale';
        }

        $status = isset($shipment['status']) && is_string($shipment['status']) && preg_match('/^[A-Z_]{1,32}$/', $shipment['status']) ? $shipment['status'] : '';
        $trackingNo = isset($shipment['trackingNo']) && is_string($shipment['trackingNo']) && preg_match('/^[A-Za-z0-9._\-]{1,64}$/', $shipment['trackingNo'])
            ? $shipment['trackingNo'] : ($row ? (string) $row['tracking_no'] : '');
        $trackingUrl = isset($shipment['trackingUrl']) && is_string($shipment['trackingUrl']) && preg_match('#^https?://\S+$#i', $shipment['trackingUrl'])
            ? $shipment['trackingUrl'] : ($row ? (string) $row['tracking_url'] : '');
        $labels = CnDeliveriesStatus::cleanLabels(isset($shipment['statusLabel']) ? $shipment['statusLabel'] : null);
        $reasonLabels = CnDeliveriesStatus::cleanLabels(isset($shipment['reasonLabel']) ? $shipment['reasonLabel'] : null);

        CnDeliveriesOrderStore::save($order->id, [
            'tracking_no' => $trackingNo,
            'tracking_url' => $trackingUrl,
            'status' => $status !== '' ? $status : $previousStatus,
            'status_label' => $labels ? json_encode($labels, JSON_UNESCAPED_UNICODE) : ($row ? (string) $row['status_label'] : ''),
            'reason_label' => $reasonLabels ? json_encode($reasonLabels, JSON_UNESCAPED_UNICODE) : '',
            'updated_at' => $updatedAt !== '' ? $updatedAt : $storedUpdatedAt,
            'error' => '',
        ]);

        if ($trackingNo !== '') {
            $this->setOrderTrackingNumber($order, $trackingNo);
        }

        if (CnDeliveriesStatus::shouldNote($status, $previousStatus, $updatedAt, $storedUpdatedAt)) {
            $iso = $this->noteIso();
            $text = CnDeliveriesStatus::label($labels, $iso, $status);
            $reason = CnDeliveriesStatus::label($reasonLabels, $iso);
            $this->addOrderNote($order, 'CN Deliveries' . ($trackingNo !== '' ? ', ' . $trackingNo : '') . ': ' . $text . ($reason !== '' ? ' (' . $reason . ')' : ''));
        }

        if ($applyMapping && $status !== '') {
            $this->applyStatusMapping($order, $status, $previousStatus);
        }

        return 'ok';
    }

    private function applyStatusMapping(Order $order, $status, $previousStatus)
    {
        $idShop = (int) $order->id_shop;
        $shipped = (int) $this->readSetting(self::CONF_MAP_SHIPPED, $idShop);
        $delivered = (int) $this->readSetting(self::CONF_MAP_DELIVERED, $idShop);
        $returned = (int) $this->readSetting(self::CONF_MAP_RETURNED, $idShop);
        $target = CnDeliveriesStatus::targetState($status, $previousStatus, $shipped, $delivered, $returned);
        if ($target <= 0) {
            return;
        }

        $fresh = new Order((int) $order->id);
        $current = (int) $fresh->current_state;
        if ($current === $target) {
            return;
        }
        if (in_array($current, [(int) Configuration::get('PS_OS_CANCELED'), (int) Configuration::get('PS_OS_REFUND')], true)) {
            return;
        }
        if ($target === $shipped && $status !== 'DELIVERED' && $status !== 'RETURNED' && $fresh->hasBeenShipped()) {
            return;
        }
        $state = new OrderState($target);
        if (!Validate::isLoadedObject($state) || $state->deleted) {
            return;
        }

        $idEmployee = isset($this->context->employee) && Validate::isLoadedObject($this->context->employee) ? (int) $this->context->employee->id : 0;
        self::$applyingRemoteState = true;
        try {
            $fresh->setCurrentState($target, $idEmployee);
        } catch (Throwable $e) {
            $this->writeLog('could not change the order status: ' . $e->getMessage(), (int) $order->id, 3);
        } finally {
            self::$applyingRemoteState = false;
        }
    }

    /**
     * Writes the tracking number on the order carrier: PrestaShop then shows the carrier link to the customer and in emails.
     */
    private function setOrderTrackingNumber(Order $order, $trackingNo)
    {
        try {
            $idOrderCarrier = (int) $order->getIdOrderCarrier();
            if ($idOrderCarrier <= 0) {
                return;
            }
            $orderCarrier = new OrderCarrier($idOrderCarrier);
            if (!Validate::isLoadedObject($orderCarrier) || $orderCarrier->tracking_number === $trackingNo || !Validate::isTrackingNumber($trackingNo)) {
                return;
            }
            $orderCarrier->tracking_number = $trackingNo;
            $orderCarrier->update();
        } catch (Throwable $e) {
            $this->writeLog('could not save the tracking number: ' . $e->getMessage(), (int) $order->id, 2);
        }
    }

    /**
     * Private note in the order messages (not visible to the customer).
     */
    public function addOrderNote(Order $order, $text)
    {
        try {
            $customer = new Customer((int) $order->id_customer);
            if (!Validate::isLoadedObject($customer) || !Validate::isEmail($customer->email)) {
                return;
            }
            $idThread = (int) CustomerThread::getIdCustomerThreadByEmailAndIdOrder($customer->email, (int) $order->id);
            if ($idThread <= 0) {
                $thread = new CustomerThread();
                $thread->id_contact = 0;
                $thread->id_customer = (int) $order->id_customer;
                $thread->id_shop = (int) $order->id_shop;
                $thread->id_order = (int) $order->id;
                $thread->id_lang = (int) $order->id_lang;
                $thread->email = $customer->email;
                $thread->status = 'closed';
                $thread->token = Tools::passwdGen(12);
                if (!$thread->add()) {
                    return;
                }
                $idThread = (int) $thread->id;
            }
            $message = new CustomerMessage();
            $message->id_customer_thread = $idThread;
            $message->id_employee = isset($this->context->employee) && Validate::isLoadedObject($this->context->employee) ? (int) $this->context->employee->id : 0;
            $message->message = mb_substr(strip_tags((string) $text), 0, 1500, 'UTF-8');
            $message->private = 1;
            $message->read = 1;
            $message->add();
        } catch (Throwable $e) {
            $this->writeLog('could not add an order note: ' . $e->getMessage(), (int) $order->id, 2);
        }
    }

    /**
     * Language of notes: the employee's in the back office, else the shop default (ro / ru, else en).
     *
     * @return string
     */
    private function noteIso()
    {
        if (isset($this->context->employee) && Validate::isLoadedObject($this->context->employee) && isset($this->context->language->iso_code)) {
            return (string) $this->context->language->iso_code;
        }

        return (string) Language::getIsoById((int) Configuration::get('PS_LANG_DEFAULT'));
    }

    /* ------------------------------------------------------------------ webhook */

    /**
     * Handles a status push. Returns [HTTP status, JSON body].
     *
     * @param string $rawBody
     * @param string $timestamp
     * @param string $signature
     *
     * @return array
     */
    public function handleWebhook($rawBody, $timestamp, $signature)
    {
        $secret = (string) Configuration::get(self::CONF_SECRET);
        if ($secret === '') {
            return [401, ['error' => ['code' => 'notConnected', 'message' => 'The shop is not connected to CN Deliveries.']]];
        }
        $check = CnDeliveriesSignature::check($secret, $timestamp, $signature, $rawBody);
        if ($check !== CnDeliveriesSignature::OK) {
            return [401, ['error' => ['code' => $check, 'message' => 'Signature check failed.']]];
        }

        $data = json_decode($rawBody, true);
        if (!is_array($data) || !isset($data['shipment']) || !is_array($data['shipment'])) {
            return [400, ['error' => ['code' => 'badRequest', 'message' => 'The body has no shipment.']]];
        }
        if (isset($data['event']) && $data['event'] !== 'shipment.updated') {
            return [200, ['ok' => true, 'ignored' => 'event']];
        }

        $shipment = $data['shipment'];
        $order = $this->findOrderForShipment($shipment);
        if (!$order) {
            return [404, ['error' => ['code' => 'notFound', 'message' => 'No order for this shipment.']]];
        }

        try {
            $result = $this->applyShipment($order, $shipment, true);
        } catch (Throwable $e) {
            $this->writeLog('status update failed: ' . $e->getMessage(), (int) $order->id, 3);

            return [500, ['error' => ['code' => 'serverError', 'message' => 'The update could not be saved.']]];
        }

        return [200, $result === 'stale' ? ['ok' => true, 'ignored' => 'stale'] : ['ok' => true]];
    }

    /**
     * The order this shop sent the shipment for: a stored row with the same tracking number is required, so a push
     * for another shop that reuses the key (staging copy, reinstalled shop) never touches an order here.
     *
     * @return Order|null
     */
    private function findOrderForShipment(array $shipment)
    {
        $trackingNo = isset($shipment['trackingNo']) && is_string($shipment['trackingNo']) ? trim($shipment['trackingNo']) : '';
        if ($trackingNo === '') {
            return null;
        }
        $idOrder = CnDeliveriesOrderStore::findOrderIdByTracking($trackingNo);
        $row = $idOrder > 0 ? CnDeliveriesOrderStore::get($idOrder) : null;
        if (!$row || (string) $row['tracking_no'] !== $trackingNo) {
            return null;
        }
        $ref = isset($shipment['externalRef']) && (is_string($shipment['externalRef']) || is_int($shipment['externalRef'])) ? trim((string) $shipment['externalRef']) : '';
        if ($ref !== '' && $ref !== (string) $idOrder) {
            return null;
        }
        $order = new Order($idOrder);

        return Validate::isLoadedObject($order) ? $order : null;
    }

    /* ------------------------------------------------------------------ admin order page */

    public function hookDisplayAdminOrderMain($params)
    {
        return $this->renderOrderPanel(isset($params['id_order']) ? (int) $params['id_order'] : 0, false);
    }

    public function hookDisplayAdminOrder($params)
    {
        if (version_compare(_PS_VERSION_, '1.7.7.0', '>=')) {
            return '';
        }

        return $this->renderOrderPanel(isset($params['id_order']) ? (int) $params['id_order'] : 0, true);
    }

    /**
     * @param int $idOrder
     * @param bool $legacy PrestaShop before 1.7.7 (Bootstrap 3 order page)
     *
     * @return string
     */
    private function renderOrderPanel($idOrder, $legacy)
    {
        if ($idOrder <= 0) {
            return '';
        }
        try {
            $row = CnDeliveriesOrderStore::get($idOrder);
            $iso = isset($this->context->language->iso_code) ? (string) $this->context->language->iso_code : 'en';
            $status = $row ? (string) $row['status'] : '';
            $updated = '';
            $millis = $row ? CnDeliveriesStatus::toMillis($row['updated_at']) : null;
            if ($millis !== null) {
                $format = !empty($this->context->language->date_format_full) ? $this->context->language->date_format_full : 'Y-m-d H:i:s';
                $updated = date($format, (int) floor($millis / 1000));
            }

            $notices = [
                'sent' => ['success', $this->l('The order was sent to CN Deliveries.')],
                'refreshed' => ['success', $this->l('The status was refreshed.')],
                'error' => ['danger', $this->l('The request to CN Deliveries failed.')],
                'config' => ['warning', $this->l('Fill in the CN Deliveries address and API key in the module settings.')],
                'denied' => ['danger', $this->l('You do not have permission to edit orders.')],
                'token' => ['danger', $this->l('The security token is not valid. Reload the page and try again.')],
            ];
            $result = (string) Tools::getValue('cnd_result');
            $notice = isset($notices[$result]) ? $notices[$result] : null;

            $this->context->smarty->assign('cnd_panel', [
                'legacy' => (bool) $legacy,
                'id_order' => (int) $idOrder,
                'configured' => $this->isCnConfigured(),
                'settings_url' => $this->context->link->getAdminLink('AdminModules', true, [], ['configure' => $this->name]),
                'action_url' => $this->context->link->getAdminLink(self::ADMIN_CONTROLLER),
                'token' => Tools::getAdminTokenLite(self::ADMIN_CONTROLLER),
                'tracking_no' => $row ? (string) $row['tracking_no'] : '',
                'tracking_url' => $row ? (string) $row['tracking_url'] : '',
                'status' => $status !== '' ? CnDeliveriesStatus::label(json_decode((string) $row['status_label'], true), $iso, $status) : '',
                'reason' => $row ? CnDeliveriesStatus::label(json_decode((string) $row['reason_label'], true), $iso) : '',
                'updated' => $updated,
                'error' => $row ? (string) $row['error'] : '',
                'notice' => $notice ? $this->plainText($notice[1]) : '',
                'notice_type' => $notice ? $notice[0] : '',
            ]);

            return $this->context->smarty->fetch($this->local_path . 'views/templates/hook/admin_order.tpl');
        } catch (Throwable $e) {
            $this->writeLog('order panel failed: ' . $e->getMessage(), $idOrder, 2);

            return '';
        }
    }

    /**
     * Order page URL (with the result of a panel action).
     *
     * @param int $idOrder
     * @param string $result
     *
     * @return string
     */
    public function getAdminOrderUrl($idOrder, $result = '')
    {
        if (version_compare(_PS_VERSION_, '1.7.7.0', '>=')) {
            $url = $this->context->link->getAdminLink('AdminOrders', true, ['route' => 'admin_orders_view', 'orderId' => (int) $idOrder]);
        } else {
            $url = $this->context->link->getAdminLink('AdminOrders') . '&id_order=' . (int) $idOrder . '&vieworder';
        }
        if ($result !== '') {
            $url .= (strpos($url, '?') === false ? '?' : '&') . 'cnd_result=' . rawurlencode($result);
        }

        return $url . '#cndeliveries-panel';
    }

    /* ------------------------------------------------------------------ customer order page */

    public function hookDisplayOrderDetail($params)
    {
        $order = isset($params['order']) ? $params['order'] : null;
        if (!($order instanceof Order) || !Validate::isLoadedObject($order)) {
            return '';
        }
        $row = CnDeliveriesOrderStore::get($order->id);
        if (!$row || $row['tracking_no'] === '' || $row['tracking_url'] === '' || $row['status'] === 'CANCELLED') {
            return '';
        }
        $iso = isset($this->context->language->iso_code) ? (string) $this->context->language->iso_code : 'en';
        $this->context->smarty->assign('cnd_track', [
            'number' => (string) $row['tracking_no'],
            'url' => (string) $row['tracking_url'],
            'status' => CnDeliveriesStatus::label(json_decode((string) $row['status_label'], true), $iso),
        ]);

        return $this->display(__FILE__, 'views/templates/hook/order_detail.tpl');
    }

    /* ------------------------------------------------------------------ helpers */

    /**
     * Text for an API error, in the current language where it comes from the module.
     *
     * @return string plain text
     */
    public function describeApiError(CnDeliveriesApiException $e)
    {
        switch ($e->getErrorCode()) {
            case 'network':
                return sprintf($this->plainText($this->l('Could not reach CN Deliveries: %s')), $e->getMessage());
            case 'notConfigured':
                return $this->plainText($this->l('Fill in the CN Deliveries address and API key in the module settings.'));
            case 'redirect':
                return $this->plainText($this->l('The CN Deliveries address redirects to another address. Check it in the module settings.'));
            case 'badResponse':
                return $this->plainText($this->l('CN Deliveries sent an answer that could not be read.'));
            default:
                return sprintf($this->plainText($this->l('CN Deliveries answered: %s')), $e->getMessage() . ' (HTTP ' . $e->getHttpStatus() . ')');
        }
    }

    /**
     * Translations come HTML-escaped; this gives plain text.
     *
     * @param string $text
     *
     * @return string
     */
    private function plainText($text)
    {
        return html_entity_decode((string) $text, ENT_QUOTES, 'UTF-8');
    }

    /**
     * @param string $text
     *
     * @return string
     */
    private function escapeHtml($text)
    {
        return htmlspecialchars((string) $text, ENT_QUOTES, 'UTF-8');
    }

    private function writeLog($message, $idOrder = 0, $severity = 2)
    {
        try {
            $message = str_replace(['<', '>', '{', '}'], ' ', 'CN Deliveries: ' . $message);
            PrestaShopLogger::addLog(mb_substr($message, 0, 1000, 'UTF-8'), (int) $severity, null, $idOrder ? 'Order' : null, $idOrder ? (int) $idOrder : null, true);
        } catch (Throwable $e) {
        }
    }
}
