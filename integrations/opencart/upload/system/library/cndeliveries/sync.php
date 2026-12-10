<?php
namespace Cndeliveries;

/**
 * What a shipment update means for a shop order: ignore it, store it, which order status to set,
 * whether to tell the customer, and the order history comment. Plain PHP, no OpenCart classes.
 */
class Sync {
	/** Statuses that mean the courier has the parcel (or had it), except the final ones. */
	private static $pickedUp = array('PICKED_UP', 'AT_WAREHOUSE', 'OUT_FOR_DELIVERY', 'FAILED_ATTEMPT', 'POSTPONED', 'REFUSED', 'RETURNING');

	/** Once a shipment reaches one of these, cancelling it is pointless. */
	private static $final = array('DELIVERED', 'RETURNED', 'CANCELLED');

	public static function isFinal($status) {
		return in_array(strtoupper((string)$status), self::$final, true);
	}

	/**
	 * @param array      $shipment        Shipment from the API
	 * @param array|null $row             stored row for the order (status, updated_at, tracking_no) or null
	 * @param int        $currentStatusId the order's current order_status_id
	 * @param array      $map             shipped, delivered, returned => order_status_id (0 = keep the current status)
	 * @return array ignore, changed, new_tracking, status, order_status_id, notify
	 */
	public static function decide(array $shipment, $row, $currentStatusId, array $map) {
		$status = strtoupper(trim(isset($shipment['status']) ? (string)$shipment['status'] : ''));
		$current = (int)$currentStatusId;
		$previous = $row && isset($row['status']) ? strtoupper((string)$row['status']) : '';
		$storedAt = $row && isset($row['updated_at']) ? (string)$row['updated_at'] : '';
		$updatedAt = isset($shipment['updatedAt']) ? (string)$shipment['updatedAt'] : '';
		$storedTracking = $row && isset($row['tracking_no']) ? trim((string)$row['tracking_no']) : '';

		$result = array(
			'ignore'          => false,
			'changed'         => false,
			'new_tracking'    => false,
			'status'          => $status,
			'order_status_id' => $current,
			'notify'          => false
		);

		if ($storedAt !== '' && $updatedAt !== '' && self::isOlder($updatedAt, $storedAt)) {
			$result['ignore'] = true;

			return $result;
		}

		$result['new_tracking'] = $storedTracking === '' && !empty($shipment['trackingNo']);

		if ($status === '' || $status === $previous) {
			return $result;
		}

		$result['changed'] = true;

		$shipped = isset($map['shipped']) ? (int)$map['shipped'] : 0;
		$delivered = isset($map['delivered']) ? (int)$map['delivered'] : 0;
		$returned = isset($map['returned']) ? (int)$map['returned'] : 0;

		$target = $current;

		if ($status === 'DELIVERED') {
			if ($delivered > 0) {
				$target = $delivered;
			}
		} elseif ($status === 'RETURNED') {
			if ($returned > 0) {
				$target = $returned;
			}
		} elseif (in_array($status, self::$pickedUp, true) && !in_array($previous, self::$pickedUp, true) && !in_array($previous, self::$final, true)) {
			// First time the parcel is with the courier.
			if ($shipped > 0 && $current !== $shipped && $current !== $delivered) {
				$target = $shipped;
			}
		}

		$result['order_status_id'] = $target;
		$result['notify'] = $target !== $current && ($target === $shipped || $target === $delivered);

		return $result;
	}

	/** True when the decision needs a line in the order history. */
	public static function needsHistory(array $decision) {
		return empty($decision['ignore']) && (!empty($decision['changed']) || !empty($decision['new_tracking']));
	}

	/** The customer is told about a new tracking link and about the Shipped / Complete status. */
	public static function notifies(array $decision) {
		return !empty($decision['notify']) || !empty($decision['new_tracking']);
	}

	/**
	 * The order history entry for a decision, or null when nothing has to be written.
	 * The comment is plain text (not HTML-escaped).
	 *
	 * @param array  $strings text_comment_created, text_comment_status, text_comment_track (sprintf patterns)
	 * @param string $lang    ro, ru or en: the language of the status label
	 */
	public static function plan(array $shipment, array $decision, array $strings, $lang) {
		if (!self::needsHistory($decision)) {
			return null;
		}

		$lines = array();
		$tracking = isset($shipment['trackingNo']) ? trim((string)$shipment['trackingNo']) : '';

		if (!empty($decision['new_tracking']) && $tracking !== '') {
			$lines[] = sprintf(self::pattern($strings, 'text_comment_created'), $tracking);
		}

		$justCreated = !empty($decision['new_tracking']) && in_array($decision['status'], array('NEW', 'CONFIRMED'), true);

		if (!empty($decision['changed']) && !$justCreated) {
			$label = self::label(isset($shipment['statusLabel']) ? $shipment['statusLabel'] : null, $lang, $decision['status']);
			$reason = self::label(isset($shipment['reasonLabel']) ? $shipment['reasonLabel'] : null, $lang, '');

			$lines[] = sprintf(self::pattern($strings, 'text_comment_status'), $reason !== '' ? $label . ' (' . $reason . ')' : $label);
		}

		$url = self::safeUrl(isset($shipment['trackingUrl']) ? $shipment['trackingUrl'] : '');

		if ($url !== '') {
			$lines[] = sprintf(self::pattern($strings, 'text_comment_track'), $url);
		}

		if (!$lines) {
			return null;
		}

		return array(
			'order_status_id' => (int)$decision['order_status_id'],
			'comment'         => implode("\n", $lines),
			'notify'          => self::notifies($decision) ? 1 : 0
		);
	}

	/** Is the ISO 8601 time $incoming strictly older than $stored? Unreadable times never count as older. */
	public static function isOlder($incoming, $stored) {
		$a = self::time($incoming);
		$b = self::time($stored);

		if ($a === null || $b === null) {
			return false;
		}

		return $a < $b;
	}

	/**
	 * A label in the wanted language from {"ro": "...", "ru": "...", "en": "..."} (array or JSON),
	 * falling back to English, then any language, then $fallback.
	 */
	public static function label($labels, $lang, $fallback = '') {
		if (is_string($labels)) {
			$labels = json_decode($labels, true);
		}

		if (!is_array($labels)) {
			return (string)$fallback;
		}

		foreach (array((string)$lang, 'en', 'ro', 'ru') as $key) {
			if (isset($labels[$key]) && is_string($labels[$key]) && trim($labels[$key]) !== '') {
				return trim($labels[$key]);
			}
		}

		return (string)$fallback;
	}

	/** OpenCart language directory (ro-ro, ru-ru, en-gb...) to the API label language. */
	public static function langCode($directory) {
		$prefix = strtolower(substr(trim((string)$directory), 0, 2));

		return in_array($prefix, array('ro', 'ru'), true) ? $prefix : 'en';
	}

	/** Only http(s) links are shown or written anywhere. */
	public static function safeUrl($url) {
		$url = trim((string)$url);

		return preg_match('#^https?://[^\s"\'<>`]+$#i', $url) ? $url : '';
	}

	private static function pattern(array $strings, $key) {
		return isset($strings[$key]) && is_string($strings[$key]) && strpos($strings[$key], '%s') !== false ? $strings[$key] : $key . ': %s';
	}

	private static function time($value) {
		$value = trim((string)$value);

		if ($value === '') {
			return null;
		}

		try {
			return new \DateTime($value);
		} catch (\Exception $e) {
			return null;
		}
	}
}
