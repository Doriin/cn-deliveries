<?php
/**
 * Checks the signature of a status push from CN Deliveries.
 *
 * X-CN-Signature: sha256=<lowercase hex of HMAC-SHA256(webhookSecret, timestamp + "." + raw body)>
 * X-CN-Timestamp: unix seconds, refused when more than 600 s away from now.
 *
 * Plain PHP only (no WordPress or WooCommerce functions), so it can be tested on its own.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Webhook signature check.
 */
final class CN_Deliveries_Signature {

	/**
	 * Largest allowed distance between the push timestamp and now, in seconds.
	 */
	const TOLERANCE = 600;

	const OK      = 'ok';
	const MISSING = 'missing';
	const EXPIRED = 'expired';
	const INVALID = 'invalid';

	/**
	 * Signature header value for a body.
	 *
	 * @param string     $secret    Webhook secret.
	 * @param string|int $timestamp Unix seconds, exactly as sent in X-CN-Timestamp.
	 * @param string     $body      Raw request body.
	 * @return string
	 */
	public static function sign( $secret, $timestamp, $body ) {
		return 'sha256=' . hash_hmac( 'sha256', $timestamp . '.' . $body, (string) $secret );
	}

	/**
	 * Checks a push and tells why it is refused.
	 *
	 * @param string $secret    Stored webhook secret.
	 * @param string $timestamp X-CN-Timestamp header.
	 * @param string $signature X-CN-Signature header.
	 * @param string $body      Raw request body.
	 * @param int    $now       Current unix time.
	 * @param int    $tolerance Allowed clock distance in seconds.
	 * @return string One of the OK, MISSING, EXPIRED, INVALID constants.
	 */
	public static function check( $secret, $timestamp, $signature, $body, $now, $tolerance = self::TOLERANCE ) {
		$secret    = (string) $secret;
		$timestamp = trim( (string) $timestamp );
		$signature = strtolower( trim( (string) $signature ) );

		if ( '' === $secret || '' === $timestamp || '' === $signature ) {
			return self::MISSING;
		}
		if ( ! preg_match( '/^\d{1,12}$/', $timestamp ) ) {
			return self::INVALID;
		}
		if ( abs( (int) $now - (int) $timestamp ) > (int) $tolerance ) {
			return self::EXPIRED;
		}
		if ( ! hash_equals( self::sign( $secret, $timestamp, (string) $body ), $signature ) ) {
			return self::INVALID;
		}
		return self::OK;
	}

	/**
	 * True when the push is signed with the secret and recent.
	 *
	 * @param string $secret    Stored webhook secret.
	 * @param string $timestamp X-CN-Timestamp header.
	 * @param string $signature X-CN-Signature header.
	 * @param string $body      Raw request body.
	 * @param int    $now       Current unix time.
	 * @return bool
	 */
	public static function verify( $secret, $timestamp, $signature, $body, $now ) {
		return self::OK === self::check( $secret, $timestamp, $signature, $body, $now );
	}
}
