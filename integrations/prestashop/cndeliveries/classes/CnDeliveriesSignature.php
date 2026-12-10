<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

/**
 * Webhook signature: X-CN-Signature = "sha256=" + hex HMAC-SHA256(secret, timestamp + "." + raw body).
 */
class CnDeliveriesSignature
{
    const OK = 'ok';
    const MISSING = 'missingSignature';
    const BAD_SIGNATURE = 'invalidSignature';
    const EXPIRED = 'expiredTimestamp';
    const MAX_AGE = 600;

    /**
     * @param string $secret
     * @param int|string $timestamp
     * @param string $rawBody
     *
     * @return string
     */
    public static function sign($secret, $timestamp, $rawBody)
    {
        return 'sha256=' . hash_hmac('sha256', $timestamp . '.' . $rawBody, (string) $secret);
    }

    /**
     * @param string $secret
     * @param string $timestamp X-CN-Timestamp header (unix seconds)
     * @param string $signature X-CN-Signature header
     * @param string $rawBody
     * @param int|null $now
     *
     * @return string one of the class constants
     */
    public static function check($secret, $timestamp, $signature, $rawBody, $now = null)
    {
        $secret = (string) $secret;
        $timestamp = trim((string) $timestamp);
        $signature = strtolower(trim((string) $signature));
        if ($secret === '' || $timestamp === '' || $signature === '') {
            return self::MISSING;
        }
        if (!ctype_digit($timestamp)) {
            return self::EXPIRED;
        }
        $now = $now === null ? time() : (int) $now;
        if (abs($now - (int) $timestamp) > self::MAX_AGE) {
            return self::EXPIRED;
        }
        if (!hash_equals(self::sign($secret, $timestamp, (string) $rawBody), $signature)) {
            return self::BAD_SIGNATURE;
        }

        return self::OK;
    }

    /**
     * @return bool
     */
    public static function verify($secret, $timestamp, $signature, $rawBody, $now = null)
    {
        return self::check($secret, $timestamp, $signature, $rawBody, $now) === self::OK;
    }
}
