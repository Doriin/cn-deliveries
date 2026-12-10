<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

/**
 * Builds the POST /shipments body from plain order values (no PrestaShop classes).
 *
 * Input keys: id_order, reference, total_paid, currency, payment_module, cod_modules[], weight_unit,
 * products[] (name, quantity, weight), delivery_address / invoice_address (firstname, lastname, company,
 * address1, address2, city, phone, phone_mobile) or null, customer (firstname, lastname), message.
 */
class CnDeliveriesRequestBuilder
{
    const MAX_TEXT = 500;
    const ELLIPSIS = "\xE2\x80\xA6";

    /**
     * @param array $order
     *
     * @return array
     */
    public static function build(array $order)
    {
        $delivery = self::address(self::get($order, 'delivery_address'));
        $invoice = self::address(self::get($order, 'invoice_address'));
        $recipient = $delivery !== null ? $delivery : ($invoice !== null ? $invoice : self::address([]));
        $customer = is_array(self::get($order, 'customer')) ? $order['customer'] : [];
        $phones = self::phones($delivery, $invoice);
        $products = is_array(self::get($order, 'products')) ? $order['products'] : [];
        $unit = (string) self::get($order, 'weight_unit', 'kg');

        $ref = (string) (int) self::get($order, 'id_order', 0);
        $reference = self::clean(self::get($order, 'reference', ''));
        $contents = self::contents($products);
        $notes = self::cut(self::clean(self::get($order, 'message', ''), true), self::MAX_TEXT);

        return [
            'externalRef' => $ref,
            'externalNumber' => $reference !== '' ? $reference : '#' . $ref,
            'recipient' => [
                'name' => self::recipientName($recipient, $customer),
                'phone' => $phones[0],
                'backupPhone' => $phones[1],
                'locality' => $recipient['city'],
                'address' => self::street($recipient),
            ],
            'parcel' => [
                'weightKg' => self::totalWeightKg($products, $unit),
                'pieces' => 1,
                'type' => 'PARCEL',
                'contents' => $contents !== '' ? $contents : null,
            ],
            'codAmount' => self::isCod($order) ? round((float) self::get($order, 'total_paid', 0), 2) : 0,
            'currency' => strtoupper(self::clean(self::get($order, 'currency', ''))),
            'desiredDate' => null,
            'pickupAddress' => null,
            'notes' => $notes !== '' ? $notes : null,
        ];
    }

    /**
     * @param array $order
     *
     * @return bool
     */
    public static function isCod(array $order)
    {
        $module = strtolower(trim((string) self::get($order, 'payment_module', '')));
        if ($module === '') {
            return false;
        }
        $list = self::get($order, 'cod_modules', []);
        foreach (is_array($list) ? $list : [] as $cod) {
            if (strtolower(trim((string) $cod)) === $module) {
                return true;
            }
        }

        return false;
    }

    /**
     * Kilograms per one unit of the shop weight unit (PS_WEIGHT_UNIT is free text); unknown units count as kg.
     *
     * @param string $unit
     *
     * @return float
     */
    public static function unitFactor($unit)
    {
        $u = trim(rtrim(trim((string) $unit), '.'));
        $u = function_exists('mb_strtolower') ? mb_strtolower($u, 'UTF-8') : strtolower($u);
        $map = [
            'g' => 0.001, 'gr' => 0.001, 'grs' => 0.001, 'gram' => 0.001, 'grams' => 0.001, 'gramme' => 0.001,
            'grammes' => 0.001, 'г' => 0.001, 'гр' => 0.001, 'грамм' => 0.001,
            'mg' => 0.000001, 'мг' => 0.000001,
            'lb' => 0.45359237, 'lbs' => 0.45359237, 'pound' => 0.45359237, 'pounds' => 0.45359237,
            'oz' => 0.028349523125, 'ounce' => 0.028349523125, 'ounces' => 0.028349523125,
            't' => 1000.0, 'ton' => 1000.0, 'tons' => 1000.0, 'tonne' => 1000.0, 'tonnes' => 1000.0, 'т' => 1000.0,
        ];

        return isset($map[$u]) ? $map[$u] : 1.0;
    }

    /**
     * @param array $products
     * @param string $unit
     *
     * @return float
     */
    public static function totalWeightKg(array $products, $unit)
    {
        $total = 0.0;
        foreach ($products as $p) {
            if (!is_array($p)) {
                continue;
            }
            $qty = (int) self::get($p, 'quantity', 0);
            $weight = (float) self::get($p, 'weight', 0);
            if ($qty > 0 && $weight > 0) {
                $total += $weight * $qty;
            }
        }

        return round($total * self::unitFactor($unit), 3);
    }

    /**
     * "qty x name" joined with ", ", cut to 500 characters.
     *
     * @param array $products
     *
     * @return string
     */
    public static function contents(array $products)
    {
        $parts = [];
        foreach ($products as $p) {
            if (!is_array($p)) {
                continue;
            }
            $qty = (int) self::get($p, 'quantity', 0);
            $name = self::clean(self::get($p, 'name', ''));
            if ($qty > 0 && $name !== '') {
                $parts[] = $qty . ' x ' . $name;
            }
        }

        return self::cut(implode(', ', $parts), self::MAX_TEXT);
    }

    /**
     * Shipping phones first, then billing phones; mobile before landline; the same number twice is skipped.
     *
     * @param array|null $delivery
     * @param array|null $invoice
     *
     * @return array [phone, backupPhone or null]
     */
    public static function phones($delivery, $invoice)
    {
        $found = [];
        foreach ([$delivery, $invoice] as $address) {
            if (!is_array($address)) {
                continue;
            }
            foreach (['phone_mobile', 'phone'] as $field) {
                $value = self::clean(self::get($address, $field, ''));
                $digits = preg_replace('/\D+/', '', $value);
                if ($digits === '') {
                    continue;
                }
                $key = 'n' . substr($digits, -8);
                if (!isset($found[$key])) {
                    $found[$key] = $value;
                }
            }
        }
        $list = array_values($found);

        return [isset($list[0]) ? $list[0] : '', isset($list[1]) ? $list[1] : null];
    }

    /**
     * @param string $text
     * @param int $max
     *
     * @return string
     */
    public static function cut($text, $max)
    {
        $text = (string) $text;
        if (self::length($text) <= $max) {
            return $text;
        }
        $short = rtrim(self::substr($text, 0, $max - 1), " \t\n\r,;");

        return $short . self::ELLIPSIS;
    }

    /**
     * Plain text: tags removed, HTML entities decoded, spaces collapsed (line breaks kept when $multiline).
     *
     * @param mixed $value
     * @param bool $multiline
     *
     * @return string
     */
    public static function clean($value, $multiline = false)
    {
        if (!is_scalar($value)) {
            return '';
        }
        $text = preg_replace('#<br\s*/?>#i', "\n", (string) $value);
        $text = strip_tags((string) $text);
        $text = html_entity_decode($text, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $text = str_replace(["\r\n", "\r"], "\n", $text);
        if ($multiline) {
            $text = preg_replace('/[^\S\n]+/u', ' ', $text);
            $text = preg_replace('/ *\n */u', "\n", (string) $text);
            $text = preg_replace('/\n{3,}/u', "\n\n", (string) $text);
        } else {
            $text = preg_replace('/\s+/u', ' ', $text);
        }

        return trim((string) $text);
    }

    /**
     * @param mixed $address
     *
     * @return array|null
     */
    private static function address($address)
    {
        if (!is_array($address)) {
            return null;
        }
        $out = [];
        foreach (['firstname', 'lastname', 'company', 'address1', 'address2', 'city', 'phone', 'phone_mobile'] as $field) {
            $out[$field] = self::clean(self::get($address, $field, ''));
        }

        return $out;
    }

    /**
     * @param array $address
     * @param array $customer
     *
     * @return string
     */
    private static function recipientName(array $address, array $customer)
    {
        $name = trim($address['firstname'] . ' ' . $address['lastname']);
        if ($name === '') {
            $name = trim(self::clean(self::get($customer, 'firstname', '')) . ' ' . self::clean(self::get($customer, 'lastname', '')));
        }
        if ($address['company'] !== '') {
            $name = $name === '' ? $address['company'] : $name . ' (' . $address['company'] . ')';
        }

        return $name;
    }

    /**
     * @param array $address
     *
     * @return string
     */
    private static function street(array $address)
    {
        return implode(', ', array_values(array_filter([$address['address1'], $address['address2']], 'strlen')));
    }

    /**
     * @return mixed
     */
    private static function get(array $data, $key, $default = null)
    {
        return array_key_exists($key, $data) && $data[$key] !== null ? $data[$key] : $default;
    }

    private static function length($text)
    {
        if (function_exists('mb_strlen')) {
            return mb_strlen($text, 'UTF-8');
        }

        return (int) preg_match_all('/./us', $text);
    }

    private static function substr($text, $start, $length)
    {
        if (function_exists('mb_substr')) {
            return mb_substr($text, $start, $length, 'UTF-8');
        }
        preg_match_all('/./us', $text, $chars);

        return implode('', array_slice($chars[0], $start, $length));
    }
}
