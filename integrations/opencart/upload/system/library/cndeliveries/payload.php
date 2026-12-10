<?php
namespace Cndeliveries;

/**
 * Builds the POST /shipments body from plain order values. Plain PHP, no OpenCart classes.
 *
 * $order: an OpenCart order row (order_id, firstname, lastname, telephone, comment, total, currency_code,
 *         currency_value, payment_code, shipping_* and payment_* address fields). Text may be HTML-escaped,
 *         as OpenCart stores it.
 * $lines: one entry per ordered product: name, quantity, weight (per unit, options included),
 *         weight_class_id, shipping (0 for products that are not shipped).
 * $weightClasses: weight_class_id => array('value' => OpenCart conversion value, 'units' => unit and title strings).
 */
class Payload {
	const MAX_TEXT = 500;

	private static $kgNames = array('kg', 'kgs', 'кг', 'kilogram', 'kilograms', 'kilogramm', 'килограмм', 'килограммы', 'килограмма', 'kilogramme');

	private static $unitFactors = array(
		'kg' => 1.0, 'кг' => 1.0, 'kilogram' => 1.0, 'kilograms' => 1.0, 'килограмм' => 1.0,
		'g' => 0.001, 'gr' => 0.001, 'gram' => 0.001, 'grams' => 0.001, 'г' => 0.001, 'гр' => 0.001, 'грамм' => 0.001,
		'lb' => 0.45359237, 'lbs' => 0.45359237, 'pound' => 0.45359237, 'pounds' => 0.45359237, 'фунт' => 0.45359237,
		'oz' => 0.028349523125, 'ounce' => 0.028349523125, 'ounces' => 0.028349523125, 'унция' => 0.028349523125
	);

	public static function build(array $order, array $lines, array $weightClasses, array $codCodes, $accountPhone = '') {
		$hasShipping = self::text(self::get($order, 'shipping_address_1')) !== '' || self::text(self::get($order, 'shipping_city')) !== '';
		$own = $hasShipping ? 'shipping_' : 'payment_';
		$other = $hasShipping ? 'payment_' : 'shipping_';

		$name = self::join(' ', array(self::get($order, $own . 'firstname'), self::get($order, $own . 'lastname')));

		if ($name === '') {
			$name = self::join(' ', array(self::get($order, $other . 'firstname'), self::get($order, $other . 'lastname')));
		}

		if ($name === '') {
			$name = self::join(' ', array(self::get($order, 'firstname'), self::get($order, 'lastname')));
		}

		$locality = self::text(self::get($order, $own . 'city'));

		if ($locality === '') {
			$locality = self::text(self::get($order, $own . 'zone'));
		}

		$phones = self::phones(array(
			self::get($order, 'shipping_telephone'),
			self::get($order, 'telephone'),
			self::get($order, 'payment_telephone'),
			$accountPhone
		));

		$isCod = self::isCod(self::get($order, 'payment_code'), $codCodes);

		$contents = self::contents($lines);
		$notes = self::cut(self::multiline(self::get($order, 'comment')), self::MAX_TEXT);

		return array(
			'externalRef'    => (string)(int)self::get($order, 'order_id'),
			'externalNumber' => '#' . (int)self::get($order, 'order_id'),
			'recipient'      => array(
				'name'        => $name,
				'phone'       => isset($phones[0]) ? $phones[0] : '',
				'backupPhone' => isset($phones[1]) ? $phones[1] : null,
				'locality'    => $locality,
				'address'     => self::join(', ', array(self::get($order, $own . 'address_1'), self::get($order, $own . 'address_2')))
			),
			'parcel'         => array(
				'weightKg' => self::weightKg($lines, $weightClasses),
				'pieces'   => 1,
				'type'     => 'PARCEL',
				'contents' => $contents !== '' ? $contents : null
			),
			'codAmount'      => $isCod ? self::orderTotal($order) : 0,
			'currency'       => strtoupper(self::text(self::get($order, 'currency_code'))),
			'desiredDate'    => null,
			'pickupAddress'  => null,
			'notes'          => $notes !== '' ? $notes : null
		);
	}

	/** Grand total in the order currency, 2 decimals (OpenCart keeps totals in the default currency). */
	public static function orderTotal(array $order) {
		$rate = (float)self::get($order, 'currency_value');

		if ($rate <= 0) {
			$rate = 1.0;
		}

		return round((float)self::get($order, 'total') * $rate, 2);
	}

	public static function isCod($paymentCode, array $codCodes) {
		$code = strtolower(trim((string)$paymentCode));

		if ($code === '') {
			return false;
		}

		$base = strpos($code, '.') !== false ? substr($code, 0, strpos($code, '.')) : $code;

		foreach ($codCodes as $cod) {
			$cod = strtolower(trim((string)$cod));

			if ($cod !== '' && ($cod === $code || $cod === $base)) {
				return true;
			}
		}

		return false;
	}

	/** "qty x name" of the shipped products, joined with ", " and cut to 500 characters. */
	public static function contents(array $lines) {
		$parts = array();

		foreach ($lines as $line) {
			if (!self::isShipped($line)) {
				continue;
			}

			$name = self::text(self::get($line, 'name'));

			if ($name === '') {
				continue;
			}

			$parts[] = max(1, (int)self::get($line, 'quantity')) . ' x ' . $name;
		}

		return self::cut(implode(', ', $parts), self::MAX_TEXT);
	}

	/** Sum of weight x quantity of the shipped products, in kg (0 when unknown). */
	public static function weightKg(array $lines, array $weightClasses) {
		$total = 0.0;

		foreach ($lines as $line) {
			if (!self::isShipped($line)) {
				continue;
			}

			$weight = (float)self::get($line, 'weight');
			$quantity = (int)self::get($line, 'quantity');

			if ($weight <= 0 || $quantity <= 0) {
				continue;
			}

			$total += $weight * $quantity * self::kgFactor((int)self::get($line, 'weight_class_id'), $weightClasses);
		}

		return round($total, 3);
	}

	/**
	 * Factor that turns a weight in the given class into kg. OpenCart converts with the classes' values
	 * (amount of the class unit in one default unit), so the factor is kg.value / class.value.
	 * Without a kg class, known unit names are used; an unknown class gives 0.
	 */
	public static function kgFactor($classId, array $weightClasses) {
		$kgId = null;

		foreach ($weightClasses as $id => $class) {
			foreach (self::units($class) as $unit) {
				if (in_array($unit, self::$kgNames, true)) {
					$kgId = $id;
					break 2;
				}
			}
		}

		if (!isset($weightClasses[$classId])) {
			return 0.0;
		}

		$value = isset($weightClasses[$classId]['value']) ? (float)$weightClasses[$classId]['value'] : 0.0;

		if ($kgId !== null && $value > 0) {
			$kgValue = isset($weightClasses[$kgId]['value']) ? (float)$weightClasses[$kgId]['value'] : 0.0;

			if ($kgValue > 0) {
				return $kgValue / $value;
			}
		}

		foreach (self::units($weightClasses[$classId]) as $unit) {
			if (isset(self::$unitFactors[$unit])) {
				return self::$unitFactors[$unit];
			}
		}

		return 0.0;
	}

	/**
	 * Distinct non-empty phone numbers, in order of preference (compared by digits).
	 */
	public static function phones(array $candidates) {
		$out = array();
		$seen = array();

		foreach ($candidates as $phone) {
			$phone = self::text($phone);
			$digits = preg_replace('/\D+/', '', $phone);

			if ($digits === '') {
				continue;
			}

			$key = strlen($digits) > 8 ? substr($digits, -8) : $digits;

			if (isset($seen[$key])) {
				continue;
			}

			$seen[$key] = true;
			$out[] = $phone;
		}

		return $out;
	}

	/** Decoded single-line text: OpenCart stores user input HTML-escaped. */
	public static function text($value) {
		$value = html_entity_decode(self::utf8($value), ENT_QUOTES | ENT_HTML5, 'UTF-8');
		$value = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $value);
		$value = preg_replace('/\s+/u', ' ', (string)$value);

		return trim((string)$value);
	}

	/** Decoded text that keeps its line breaks. */
	public static function multiline($value) {
		$value = html_entity_decode(self::utf8($value), ENT_QUOTES | ENT_HTML5, 'UTF-8');
		$value = str_replace(array("\r\n", "\r"), "\n", $value);
		$value = preg_replace('/[\x00-\x09\x0B-\x1F\x7F]+/u', ' ', $value);
		$value = preg_replace('/[ \t]+/u', ' ', (string)$value);
		$value = preg_replace('/\n{3,}/u', "\n\n", (string)$value);

		return trim((string)$value);
	}

	/** Cut to $max characters (not bytes), ending with an ellipsis when something was removed. */
	public static function cut($value, $max) {
		$value = (string)$value;

		if (self::length($value) <= $max) {
			return $value;
		}

		return rtrim(self::substr($value, $max - 1)) . '…';
	}

	private static function utf8($value) {
		$value = (string)$value;

		if ($value !== '' && !preg_match('//u', $value)) {
			$value = function_exists('mb_convert_encoding') ? mb_convert_encoding($value, 'UTF-8', 'UTF-8') : preg_replace('/[\x80-\xFF]/', '?', $value);
		}

		return (string)$value;
	}

	private static function join($glue, array $parts) {
		$clean = array();

		foreach ($parts as $part) {
			$part = self::text($part);

			if ($part !== '') {
				$clean[] = $part;
			}
		}

		return implode($glue, $clean);
	}

	private static function isShipped(array $line) {
		return !isset($line['shipping']) || $line['shipping'] === null || (int)$line['shipping'] !== 0;
	}

	private static function units($class) {
		$units = array();

		if (isset($class['units']) && is_array($class['units'])) {
			foreach ($class['units'] as $unit) {
				$unit = self::lower(self::text($unit));
				$unit = rtrim($unit, '.');

				if ($unit !== '') {
					$units[] = $unit;
				}
			}
		}

		return $units;
	}

	private static function get(array $data, $key) {
		return isset($data[$key]) ? $data[$key] : '';
	}

	private static function lower($value) {
		return function_exists('mb_strtolower') ? mb_strtolower($value, 'UTF-8') : strtolower($value);
	}

	private static function length($value) {
		if (function_exists('mb_strlen')) {
			return mb_strlen($value, 'UTF-8');
		}

		return (int)preg_match_all('/./us', $value);
	}

	private static function substr($value, $length) {
		if (function_exists('mb_substr')) {
			return mb_substr($value, 0, $length, 'UTF-8');
		}

		return preg_match('/^.{0,' . (int)$length . '}/us', $value, $match) ? $match[0] : '';
	}
}
