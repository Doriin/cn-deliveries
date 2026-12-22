<?php
namespace Cndeliveries;

/**
 * HTTP client for the CN Deliveries API v1. Plain PHP and cURL, no OpenCart classes.
 */
class Client {
	/** Replaced with the real address when the extension is downloaded from CN Deliveries. */
	const DEFAULT_URL = '__CN_API_URL__';
	const VERSION = '1.1.0';

	private $base;
	private $key;
	private $timeout;

	public function __construct($baseUrl, $apiKey, $timeout = 15) {
		$this->base = rtrim(trim((string)$baseUrl), '/');
		$this->key = trim((string)$apiKey);
		$this->timeout = max(1, (int)$timeout);
	}

	/**
	 * The address to use: the saved setting, else the built-in default.
	 * A value that still starts with "__" was never filled in and counts as empty.
	 */
	public static function resolveBaseUrl($value) {
		$url = trim((string)$value);

		if ($url === '') {
			$url = self::DEFAULT_URL;
		}

		if (strpos($url, '__') === 0) {
			return '';
		}

		return rtrim($url, '/');
	}

	public static function isValidBaseUrl($url) {
		return (bool)preg_match('#^https?://[^\s/?\#]+[^\s]*$#i', (string)$url);
	}

	public function me() {
		return $this->request('GET', '/me');
	}

	public function connect(array $body) {
		return $this->request('POST', '/connect', $body);
	}

	public function createShipment(array $body) {
		return $this->request('POST', '/shipments', $body);
	}

	/** The order as it is now. */
	public function updateShipment($trackingNo, array $body) {
		return $this->request('PUT', '/shipments/' . rawurlencode((string)$trackingNo), $body);
	}

	public function getShipment($trackingNo) {
		return $this->request('GET', '/shipments/' . rawurlencode((string)$trackingNo));
	}

	public function findShipment($externalRef) {
		return $this->request('GET', '/shipments?externalRef=' . rawurlencode((string)$externalRef));
	}

	public function cancelShipment($trackingNo) {
		return $this->request('POST', '/shipments/' . rawurlencode((string)$trackingNo) . '/cancel', array());
	}

	/**
	 * @return array the decoded JSON answer of a 2xx response
	 * @throws ApiError on a non-2xx answer (with the API message), a network failure or an unreadable answer
	 */
	public function request($method, $path, $body = null) {
		if ($this->base === '' || !self::isValidBaseUrl($this->base)) {
			throw new ApiError('The CN Deliveries address is not set.', 0, 'notConfigured');
		}

		if ($this->key === '') {
			throw new ApiError('The API key is not set.', 0, 'notConfigured');
		}

		if (!function_exists('curl_init')) {
			throw new ApiError('The PHP cURL extension is not available on this server.', 0, 'noCurl');
		}

		$headers = array(
			'Accept: application/json',
			'Authorization: Bearer ' . $this->key,
			'User-Agent: CN-Deliveries-OpenCart/' . self::VERSION
		);

		$options = array(
			CURLOPT_RETURNTRANSFER => true,
			CURLOPT_CUSTOMREQUEST  => $method,
			CURLOPT_TIMEOUT        => $this->timeout,
			CURLOPT_CONNECTTIMEOUT => min(5, $this->timeout),
			CURLOPT_FOLLOWLOCATION => false,
			CURLOPT_SSL_VERIFYPEER => true,
			CURLOPT_SSL_VERIFYHOST => 2
		);

		if ($body !== null) {
			$headers[] = 'Content-Type: application/json; charset=utf-8';
			$options[CURLOPT_POSTFIELDS] = $body ? self::encode($body) : '{}';
		}

		$options[CURLOPT_HTTPHEADER] = $headers;

		$curl = curl_init($this->base . '/api/v1' . $path);
		curl_setopt_array($curl, $options);

		$raw = curl_exec($curl);
		$errno = curl_errno($curl);
		$error = curl_error($curl);
		$status = (int)curl_getinfo($curl, CURLINFO_RESPONSE_CODE);

		if (PHP_VERSION_ID < 80000) {
			curl_close($curl);
		}

		if ($raw === false || $errno) {
			throw new ApiError('Could not reach CN Deliveries: ' . ($error !== '' ? $error : 'connection failed') . '.', 0, 'network');
		}

		$data = json_decode((string)$raw, true);

		if ($status < 200 || $status >= 300) {
			$code = 'http' . $status;
			$message = 'CN Deliveries answered with HTTP ' . $status . '.';

			if (is_array($data) && isset($data['error']) && is_array($data['error'])) {
				if (!empty($data['error']['code']) && is_string($data['error']['code'])) {
					$code = $data['error']['code'];
				}

				if (!empty($data['error']['message']) && is_string($data['error']['message'])) {
					$message = $data['error']['message'];
				}
			}

			throw new ApiError($message, $status, $code);
		}

		if (!is_array($data)) {
			throw new ApiError('CN Deliveries sent an answer that could not be read.', $status, 'badResponse');
		}

		return $data;
	}

	/** JSON with plain UTF-8 and short float notation, whatever serialize_precision the host uses. */
	public static function encode($data) {
		$precision = ini_get('serialize_precision');
		@ini_set('serialize_precision', '-1');

		$json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_INVALID_UTF8_SUBSTITUTE);

		if ($precision !== false) {
			@ini_set('serialize_precision', $precision);
		}

		if ($json === false) {
			throw new ApiError('Could not encode the request: ' . json_last_error_msg(), 0, 'encode');
		}

		return $json;
	}
}
