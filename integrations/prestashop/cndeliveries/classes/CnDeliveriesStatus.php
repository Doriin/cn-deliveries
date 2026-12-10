<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

/**
 * Shipment status rules (no PrestaShop classes).
 */
class CnDeliveriesStatus
{
    /** Statuses reached once the courier has the parcel. */
    const AFTER_PICKUP = [
        'PICKED_UP', 'AT_WAREHOUSE', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED_ATTEMPT',
        'POSTPONED', 'ON_HOLD', 'REFUSED', 'RETURNING', 'RETURNED',
    ];

    /** Statuses that can repeat with a newer date (each is a new event). */
    const REPEATABLE = ['FAILED_ATTEMPT', 'POSTPONED', 'ON_HOLD'];

    const FINAL_STATUSES = ['DELIVERED', 'RETURNED', 'CANCELLED'];

    /**
     * Shop order state to apply for a shipment status, 0 for none.
     *
     * @param string $status new shipment status
     * @param string $previous status stored before this update ('' when none)
     * @param int $shippedState state for picked up or later (first time)
     * @param int $deliveredState
     * @param int $returnedState
     *
     * @return int
     */
    public static function targetState($status, $previous, $shippedState, $deliveredState, $returnedState)
    {
        $status = strtoupper((string) $status);
        $previous = strtoupper((string) $previous);
        if ($status === 'DELIVERED' && (int) $deliveredState > 0) {
            return (int) $deliveredState;
        }
        if ($status === 'RETURNED' && (int) $returnedState > 0) {
            return (int) $returnedState;
        }
        if ((int) $shippedState > 0 && in_array($status, self::AFTER_PICKUP, true) && !in_array($previous, self::AFTER_PICKUP, true)) {
            return (int) $shippedState;
        }

        return 0;
    }

    /**
     * True when $incoming is strictly older than $stored (both ISO 8601); unknown dates are never older.
     *
     * @param string $incoming
     * @param string $stored
     *
     * @return bool
     */
    public static function isOlder($incoming, $stored)
    {
        $in = self::toMillis($incoming);
        $st = self::toMillis($stored);

        return $in !== null && $st !== null && $in < $st;
    }

    /**
     * @param string $iso
     *
     * @return int|null
     */
    public static function toMillis($iso)
    {
        $iso = trim((string) $iso);
        if ($iso === '') {
            return null;
        }
        try {
            $date = new DateTimeImmutable($iso);
        } catch (Exception $e) {
            return null;
        }

        return ((int) $date->format('U')) * 1000 + (int) $date->format('v');
    }

    /**
     * Whether an update deserves an order note: a different status, or a repeatable status with a newer date.
     *
     * @return bool
     */
    public static function shouldNote($status, $previous, $incomingUpdatedAt, $storedUpdatedAt)
    {
        $status = strtoupper((string) $status);
        if ($status === '') {
            return false;
        }
        if ($status !== strtoupper((string) $previous)) {
            return true;
        }
        $in = self::toMillis($incomingUpdatedAt);
        $st = self::toMillis($storedUpdatedAt);

        return in_array($status, self::REPEATABLE, true) && $in !== null && ($st === null || $in > $st);
    }

    /**
     * Label in ro or ru when asked, else en.
     *
     * @param mixed $labels {"ro": "...", "ru": "...", "en": "..."}
     * @param string $iso
     * @param string $fallback
     *
     * @return string
     */
    public static function label($labels, $iso, $fallback = '')
    {
        if (!is_array($labels)) {
            return (string) $fallback;
        }
        $iso = strtolower((string) $iso);
        $first = in_array($iso, ['ro', 'ru'], true) ? $iso : 'en';
        foreach ([$first, 'en', 'ro', 'ru'] as $key) {
            if (isset($labels[$key]) && is_string($labels[$key]) && trim($labels[$key]) !== '') {
                return trim($labels[$key]);
            }
        }

        return (string) $fallback;
    }

    /**
     * Keeps only the ro / ru / en string labels.
     *
     * @param mixed $labels
     *
     * @return array
     */
    public static function cleanLabels($labels)
    {
        $out = [];
        if (!is_array($labels)) {
            return $out;
        }
        foreach (['ro', 'ru', 'en'] as $key) {
            if (isset($labels[$key]) && is_string($labels[$key]) && trim($labels[$key]) !== '') {
                $out[$key] = function_exists('mb_substr') ? mb_substr(trim($labels[$key]), 0, 200, 'UTF-8') : substr(trim($labels[$key]), 0, 200);
            }
        }

        return $out;
    }
}
