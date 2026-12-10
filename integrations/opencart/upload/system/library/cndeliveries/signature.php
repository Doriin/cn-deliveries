<?php
namespace Cndeliveries;

/**
 * Status push signature: X-CN-Signature = "sha256=" + hex HMAC-SHA256(webhookSecret, timestamp + "." + raw body).
 * Plain PHP, no OpenCart classes.
 */
class Signature {
	const TOLERANCE = 600;

	public static function sign($secret, $timestamp, $body) {
		return 'sha256=' . hash_hmac('sha256', (string)$timestamp . '.' . (string)$body, (string)$secret);
	}

	/**
	 * @param string $secret    the stored webhookSecret
	 * @param string $timestamp X-CN-Timestamp (unix seconds)
	 * @param string $body      the raw request body, exactly as received
	 * @param string $header    X-CN-Signature
	 * @param int    $now       current unix time
	 * @return true|string true when valid, otherwise an error key: notConnected, invalidSignature, invalidTimestamp, staleTimestamp
	 */
	public static function verify($secret, $timestamp, $body, $header, $now = null, $tolerance = self::TOLERANCE) {
		if ((string)$secret === '') {
			return 'notConnected';
		}

		$timestamp = trim((string)$timestamp);
		$header = strtolower(trim((string)$header));

		if (!preg_match('/^sha256=[0-9a-f]{64}$/', $header)) {
			return 'invalidSignature';
		}

		if (!preg_match('/^[0-9]{1,12}$/', $timestamp)) {
			return 'invalidTimestamp';
		}

		if (!hash_equals(self::sign($secret, $timestamp, $body), $header)) {
			return 'invalidSignature';
		}

		$now = $now === null ? time() : (int)$now;

		if (abs($now - (int)$timestamp) > (int)$tolerance) {
			return 'staleTimestamp';
		}

		return true;
	}
}
