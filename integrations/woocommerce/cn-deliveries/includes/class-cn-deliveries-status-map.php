<?php
/**
 * CN Deliveries statuses: labels, order of pushes and the mapping to WooCommerce order statuses.
 *
 * Plain PHP only (no WordPress or WooCommerce functions), so it can be tested on its own.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Status helpers.
 */
final class CN_Deliveries_Status_Map {

	/**
	 * Statuses that mean the courier has the parcel (or had it). The "picked up" mapping is applied
	 * the first time one of them arrives. DELIVERED and RETURNED have their own mapping.
	 */
	const AFTER_PICKUP = array( 'PICKED_UP', 'AT_WAREHOUSE', 'OUT_FOR_DELIVERY', 'FAILED_ATTEMPT', 'POSTPONED', 'REFUSED', 'RETURNING' );

	/**
	 * Statuses after which nothing changes any more.
	 */
	const FINAL_STATUSES = array( 'DELIVERED', 'RETURNED', 'CANCELLED' );

	/**
	 * WooCommerce order status (without "wc-") to set for a CN Deliveries status, or '' for no change.
	 *
	 * @param string $cn_status     CN Deliveries status, e.g. DELIVERED.
	 * @param array  $mapping       Settings: delivered, picked_up, returned => order status or ''.
	 * @param bool   $pickup_mapped True when the "picked up" mapping was already applied to this order.
	 * @return string
	 */
	public static function target_status( $cn_status, array $mapping, $pickup_mapped ) {
		$cn_status = strtoupper( trim( (string) $cn_status ) );
		$key       = '';
		if ( 'DELIVERED' === $cn_status ) {
			$key = 'delivered';
		} elseif ( 'RETURNED' === $cn_status ) {
			$key = 'returned';
		} elseif ( ! $pickup_mapped && self::is_after_pickup( $cn_status ) ) {
			$key = 'picked_up';
		}
		return '' !== $key && isset( $mapping[ $key ] ) ? self::clean_order_status( $mapping[ $key ] ) : '';
	}

	/**
	 * True for statuses at or after the pickup (DELIVERED and RETURNED excluded).
	 *
	 * @param string $cn_status Status.
	 * @return bool
	 */
	public static function is_after_pickup( $cn_status ) {
		return in_array( strtoupper( (string) $cn_status ), self::AFTER_PICKUP, true );
	}

	/**
	 * True for DELIVERED, RETURNED and CANCELLED.
	 *
	 * @param string $cn_status Status.
	 * @return bool
	 */
	public static function is_final( $cn_status ) {
		return in_array( strtoupper( (string) $cn_status ), self::FINAL_STATUSES, true );
	}

	/**
	 * Order status slug without the "wc-" prefix.
	 *
	 * @param mixed $status Status.
	 * @return string
	 */
	public static function clean_order_status( $status ) {
		$status = strtolower( trim( is_scalar( $status ) ? (string) $status : '' ) );
		if ( 0 === strpos( $status, 'wc-' ) ) {
			$status = substr( $status, 3 );
		}
		return (string) preg_replace( '/[^a-z0-9_-]/', '', $status );
	}

	/**
	 * Label language for a WordPress locale: ro, ru, else en.
	 *
	 * @param string $locale Locale such as ro_RO.
	 * @return string
	 */
	public static function language( $locale ) {
		$lang = strtolower( substr( (string) $locale, 0, 2 ) );
		return in_array( $lang, array( 'ro', 'ru' ), true ) ? $lang : 'en';
	}

	/**
	 * Picks the label in the language of the locale, falling back to English, any label, then $fallback.
	 *
	 * @param mixed  $labels   Array such as array( 'ro' => 'Livrat', 'ru' => '…', 'en' => 'Delivered' ).
	 * @param string $locale   Locale.
	 * @param string $fallback Text when there is no label.
	 * @return string
	 */
	public static function label( $labels, $locale, $fallback = '' ) {
		if ( ! is_array( $labels ) ) {
			return (string) $fallback;
		}
		foreach ( array( self::language( $locale ), 'en' ) as $lang ) {
			if ( isset( $labels[ $lang ] ) && is_string( $labels[ $lang ] ) && '' !== trim( $labels[ $lang ] ) ) {
				return trim( $labels[ $lang ] );
			}
		}
		foreach ( $labels as $label ) {
			if ( is_string( $label ) && '' !== trim( $label ) ) {
				return trim( $label );
			}
		}
		return (string) $fallback;
	}

	/**
	 * True when $new is a later time than $stored. Nothing stored yet counts as older.
	 *
	 * @param string $new    ISO 8601 time of the incoming shipment (updatedAt).
	 * @param string $stored ISO 8601 time already stored on the order.
	 * @return bool
	 */
	public static function is_newer( $new, $stored ) {
		$stored_time = self::microseconds( $stored );
		if ( null === $stored_time ) {
			return true;
		}
		$new_time = self::microseconds( $new );
		return null !== $new_time && $new_time > $stored_time;
	}

	/**
	 * Unix time in microseconds, or null when the text is not a date.
	 *
	 * @param mixed $iso ISO 8601 time.
	 * @return int|null
	 */
	public static function microseconds( $iso ) {
		$iso = is_string( $iso ) ? trim( $iso ) : '';
		if ( '' === $iso || ! preg_match( '/^\d{4}-\d{2}-\d{2}/', $iso ) ) {
			return null;
		}
		try {
			$date = new DateTimeImmutable( $iso, new DateTimeZone( 'UTC' ) );
		} catch ( Exception $e ) {
			return null;
		}
		return (int) $date->format( 'U' ) * 1000000 + (int) $date->format( 'u' );
	}
}
