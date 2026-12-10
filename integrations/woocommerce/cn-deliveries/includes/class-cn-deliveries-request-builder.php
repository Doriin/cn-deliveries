<?php
/**
 * Builds the POST /api/v1/shipments body from plain order values.
 *
 * Plain PHP only (no WordPress or WooCommerce functions), so it can be tested on its own.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Order values to shipment request.
 */
final class CN_Deliveries_Request_Builder {

	/**
	 * Longest text the API accepts for contents and notes.
	 */
	const MAX_TEXT = 500;

	/**
	 * Weight units WooCommerce offers, as kilograms per unit.
	 *
	 * @var array<string, float>
	 */
	const KG_PER_UNIT = array(
		'kg'  => 1.0,
		'g'   => 0.001,
		'lbs' => 0.45359237,
		'oz'  => 0.028349523125,
	);

	/**
	 * Builds the request body.
	 *
	 * Expected keys of $order:
	 *   id, number, currency, total, payment_method, cod_methods (string[]), weight_unit, customer_note,
	 *   shipping and billing: first_name, last_name, company, address_1, address_2, city, state (name), phone,
	 *   items: list of array( name, qty, weight ) with the weight of one unit in the shop's weight unit.
	 *
	 * @param array $order Plain order values.
	 * @return array
	 */
	public static function build( array $order ) {
		$shipping = self::address( isset( $order['shipping'] ) ? $order['shipping'] : array() );
		$billing  = self::address( isset( $order['billing'] ) ? $order['billing'] : array() );
		$items    = isset( $order['items'] ) && is_array( $order['items'] ) ? $order['items'] : array();

		$has_shipping = '' !== $shipping['address_1'] || '' !== $shipping['address_2'] || '' !== $shipping['city'];
		$place        = $has_shipping ? $shipping : $billing;

		$name = self::person_name( $place );
		if ( '' === $name ) {
			$name = self::person_name( $has_shipping ? $billing : $shipping );
		}

		$phone        = '' !== $shipping['phone'] ? $shipping['phone'] : $billing['phone'];
		$backup_phone = null;
		if ( '' !== $shipping['phone'] && '' !== $billing['phone'] && self::digits( $shipping['phone'] ) !== self::digits( $billing['phone'] ) ) {
			$backup_phone = $billing['phone'];
		}

		$locality = '' !== $place['city'] ? $place['city'] : $place['state'];
		$address  = implode( ', ', array_values( array_filter( array( $place['address_1'], $place['address_2'] ), 'strlen' ) ) );

		$payment_method = isset( $order['payment_method'] ) ? (string) $order['payment_method'] : '';
		$cod_methods    = isset( $order['cod_methods'] ) && is_array( $order['cod_methods'] ) ? array_map( 'strval', $order['cod_methods'] ) : array();
		$is_cod         = '' !== $payment_method && in_array( $payment_method, $cod_methods, true );

		$number   = isset( $order['number'] ) ? self::clean( $order['number'] ) : '';
		$contents = self::contents( $items );
		$notes    = self::cut( self::clean( isset( $order['customer_note'] ) ? $order['customer_note'] : '' ), self::MAX_TEXT );

		return array(
			'externalRef'    => (string) ( isset( $order['id'] ) ? $order['id'] : '' ),
			'externalNumber' => '' !== $number ? '#' . ltrim( $number, '#' ) : null,
			'recipient'      => array(
				'name'        => $name,
				'phone'       => $phone,
				'backupPhone' => $backup_phone,
				'locality'    => $locality,
				'address'     => $address,
			),
			'parcel'         => array(
				'weightKg' => self::weight_kg( $items, isset( $order['weight_unit'] ) ? $order['weight_unit'] : 'kg' ),
				'pieces'   => 1,
				'type'     => 'PARCEL',
				'contents' => '' !== $contents ? $contents : null,
			),
			'codAmount'      => $is_cod ? round( self::number( isset( $order['total'] ) ? $order['total'] : 0 ), 2 ) : 0.0,
			'currency'       => strtoupper( self::clean( isset( $order['currency'] ) ? $order['currency'] : '' ) ),
			'desiredDate'    => null,
			'pickupAddress'  => null,
			'notes'          => '' !== $notes ? $notes : null,
		);
	}

	/**
	 * Sum of weight x quantity, in kilograms (3 decimals). 0 when no product has a weight.
	 *
	 * @param array  $items Order items.
	 * @param string $unit  Shop weight unit: kg, g, lbs or oz.
	 * @return float
	 */
	public static function weight_kg( array $items, $unit ) {
		$unit   = strtolower( trim( (string) $unit ) );
		$factor = isset( self::KG_PER_UNIT[ $unit ] ) ? self::KG_PER_UNIT[ $unit ] : 1.0;
		$total  = 0.0;
		foreach ( $items as $item ) {
			$qty    = self::number( isset( $item['qty'] ) ? $item['qty'] : 0 );
			$weight = self::number( isset( $item['weight'] ) ? $item['weight'] : 0 );
			if ( $qty > 0 && $weight > 0 ) {
				$total += $weight * $qty;
			}
		}
		return round( $total * $factor, 3 );
	}

	/**
	 * "qty x name" for each item, joined with ", " and cut to 500 characters.
	 *
	 * @param array $items Order items.
	 * @return string
	 */
	public static function contents( array $items ) {
		$parts = array();
		foreach ( $items as $item ) {
			$qty  = self::number( isset( $item['qty'] ) ? $item['qty'] : 0 );
			$name = self::clean( isset( $item['name'] ) ? $item['name'] : '' );
			if ( $qty <= 0 || '' === $name ) {
				continue;
			}
			$qty_text = floor( $qty ) === $qty ? (string) (int) $qty : rtrim( rtrim( number_format( $qty, 3, '.', '' ), '0' ), '.' );
			$parts[]  = $qty_text . ' x ' . $name;
		}
		return self::cut( implode( ', ', $parts ), self::MAX_TEXT );
	}

	/**
	 * Cuts a UTF-8 text to at most $max characters; a cut text ends with "…".
	 *
	 * @param string $text Text.
	 * @param int    $max  Maximum characters.
	 * @return string
	 */
	public static function cut( $text, $max ) {
		$text = (string) $text;
		if ( self::length( $text ) <= $max ) {
			return $text;
		}
		return rtrim( self::substring( $text, $max - 1 ) ) . '…';
	}

	/**
	 * Normalizes an address array.
	 *
	 * @param mixed $address Address values.
	 * @return array<string, string>
	 */
	private static function address( $address ) {
		$address = is_array( $address ) ? $address : array();
		$clean   = array();
		foreach ( array( 'first_name', 'last_name', 'company', 'address_1', 'address_2', 'city', 'state', 'phone' ) as $key ) {
			$clean[ $key ] = self::clean( isset( $address[ $key ] ) ? $address[ $key ] : '' );
		}
		return $clean;
	}

	/**
	 * First and last name, else the company.
	 *
	 * @param array $address Normalized address.
	 * @return string
	 */
	private static function person_name( array $address ) {
		$name = trim( $address['first_name'] . ' ' . $address['last_name'] );
		return '' !== $name ? $name : $address['company'];
	}

	/**
	 * Text without tags, entities and repeated whitespace.
	 *
	 * @param mixed $value Value.
	 * @return string
	 */
	private static function clean( $value ) {
		if ( ! is_scalar( $value ) ) {
			return '';
		}
		$text = html_entity_decode( strip_tags( (string) $value ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ); // phpcs:ignore WordPress.WP.AlternativeFunctions.strip_tags_strip_tags -- plain PHP on purpose (no WordPress here).
		$text = preg_replace( '/\s+/u', ' ', $text );
		return trim( null === $text ? '' : $text );
	}

	/**
	 * Number from a value that may use a decimal comma.
	 *
	 * @param mixed $value Value.
	 * @return float
	 */
	private static function number( $value ) {
		if ( is_int( $value ) || is_float( $value ) ) {
			return (float) $value;
		}
		$value = str_replace( array( ' ', ',' ), array( '', '.' ), trim( (string) $value ) );
		return is_numeric( $value ) ? (float) $value : 0.0;
	}

	/**
	 * Digits of a phone number, used to compare two numbers.
	 *
	 * @param string $phone Phone.
	 * @return string
	 */
	private static function digits( $phone ) {
		return (string) preg_replace( '/\D+/', '', $phone );
	}

	/**
	 * UTF-8 length.
	 *
	 * @param string $text Text.
	 * @return int
	 */
	private static function length( $text ) {
		if ( function_exists( 'mb_strlen' ) ) {
			return mb_strlen( $text, 'UTF-8' );
		}
		return (int) preg_match_all( '/./us', $text );
	}

	/**
	 * First $length UTF-8 characters.
	 *
	 * @param string $text   Text.
	 * @param int    $length Characters.
	 * @return string
	 */
	private static function substring( $text, $length ) {
		if ( function_exists( 'mb_substr' ) ) {
			return mb_substr( $text, 0, $length, 'UTF-8' );
		}
		preg_match_all( '/./us', $text, $chars );
		return implode( '', array_slice( $chars[0], 0, $length ) );
	}
}
