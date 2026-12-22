<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

/**
 * HTTP client for the CN Deliveries API (plain PHP, no PrestaShop classes).
 */
class CnDeliveriesApiClient
{
    const API_PATH = '/api/v1';
    const MAX_BODY = 2097152;

    /** @var string */
    private $baseUrl;

    /** @var string */
    private $apiKey;

    /** @var int */
    private $timeout;

    /** @var int */
    private $connectTimeout;

    /** @var string */
    private $userAgent;

    /**
     * @param string $baseUrl
     * @param string $apiKey
     * @param int $timeout seconds for the whole request
     * @param string $userAgent
     */
    public function __construct($baseUrl, $apiKey, $timeout = 15, $userAgent = 'CNDeliveries-PrestaShop')
    {
        $this->baseUrl = self::normalizeBaseUrl($baseUrl);
        $this->apiKey = trim((string) $apiKey);
        $this->timeout = max(1, (int) $timeout);
        $this->connectTimeout = min($this->timeout, 5);
        $this->userAgent = (string) $userAgent;
    }

    /**
     * Base URL without trailing slash; a value still holding the download placeholder counts as empty.
     *
     * @param string $url
     *
     * @return string
     */
    public static function normalizeBaseUrl($url)
    {
        $url = trim((string) $url);
        if ($url === '' || strpos($url, '__') === 0) {
            return '';
        }
        $url = rtrim($url, '/');
        if (strtolower(substr($url, -strlen(self::API_PATH))) === self::API_PATH) {
            $url = rtrim(substr($url, 0, -strlen(self::API_PATH)), '/');
        }

        return $url;
    }

    /**
     * @return array
     */
    public function me()
    {
        return $this->request('GET', '/me');
    }

    /**
     * @param array $body platform, shopUrl, webhookUrl, version
     *
     * @return array
     */
    public function connect(array $body)
    {
        return $this->request('POST', '/connect', $body);
    }

    /**
     * @param array $body
     *
     * @return array
     */
    public function createShipment(array $body)
    {
        return $this->request('POST', '/shipments', $body);
    }

    /**
     * The order as it is now.
     *
     * @param string $trackingNo
     * @param array $body
     *
     * @return array
     */
    public function updateShipment($trackingNo, array $body)
    {
        return $this->request('PUT', '/shipments/' . rawurlencode((string) $trackingNo), $body);
    }

    /**
     * @param string $trackingNo
     *
     * @return array
     */
    public function getShipment($trackingNo)
    {
        return $this->request('GET', '/shipments/' . rawurlencode((string) $trackingNo));
    }

    /**
     * @param string $externalRef
     *
     * @return array
     */
    public function findShipmentByExternalRef($externalRef)
    {
        return $this->request('GET', '/shipments?externalRef=' . rawurlencode((string) $externalRef));
    }

    /**
     * @param string $trackingNo
     *
     * @return array
     */
    public function cancelShipment($trackingNo)
    {
        return $this->request('POST', '/shipments/' . rawurlencode((string) $trackingNo) . '/cancel', []);
    }

    /**
     * @param string $method
     * @param string $path
     * @param array|null $body
     *
     * @return array decoded JSON of a 2xx answer
     *
     * @throws CnDeliveriesApiException
     */
    public function request($method, $path, ?array $body = null)
    {
        if ($this->baseUrl === '' || $this->apiKey === '') {
            throw new CnDeliveriesApiException('The CN Deliveries address or API key is not set.', 0, 'notConfigured');
        }
        if (!preg_match('#^https?://#i', $this->baseUrl)) {
            throw new CnDeliveriesApiException('The CN Deliveries address must start with http:// or https://.', 0, 'notConfigured');
        }

        $url = $this->baseUrl . self::API_PATH . $path;
        $headers = [
            'Authorization: Bearer ' . $this->apiKey,
            'Accept: application/json',
            'User-Agent: ' . $this->userAgent,
        ];
        $payload = null;
        if ($body !== null) {
            $payload = self::encodeJson($body);
            $headers[] = 'Content-Type: application/json';
        }

        if (function_exists('curl_init')) {
            list($status, $raw) = $this->sendWithCurl($method, $url, $headers, $payload);
        } else {
            list($status, $raw) = $this->sendWithStream($method, $url, $headers, $payload);
        }

        return self::parseResponse($status, $raw);
    }

    /**
     * @param array $data
     *
     * @return string
     */
    public static function encodeJson(array $data)
    {
        if ($data === []) {
            return '{}';
        }
        $flags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;
        if (defined('JSON_INVALID_UTF8_SUBSTITUTE')) {
            $flags |= JSON_INVALID_UTF8_SUBSTITUTE;
        }
        if (defined('JSON_PRESERVE_ZERO_FRACTION')) {
            $flags |= JSON_PRESERVE_ZERO_FRACTION;
        }
        $json = json_encode($data, $flags);

        return $json === false ? '{}' : $json;
    }

    /**
     * @param int $status
     * @param string $raw
     *
     * @return array
     *
     * @throws CnDeliveriesApiException
     */
    public static function parseResponse($status, $raw)
    {
        $status = (int) $status;
        $data = json_decode((string) $raw, true);

        if ($status >= 200 && $status < 300) {
            if (!is_array($data)) {
                throw new CnDeliveriesApiException('CN Deliveries sent an answer that could not be read.', $status, 'badResponse');
            }

            return $data;
        }
        if ($status >= 300 && $status < 400) {
            throw new CnDeliveriesApiException('CN Deliveries answered with a redirect (HTTP ' . $status . ').', $status, 'redirect');
        }

        $code = 'http' . $status;
        $message = 'HTTP ' . $status;
        if (is_array($data) && isset($data['error']) && is_array($data['error'])) {
            if (isset($data['error']['code']) && is_string($data['error']['code']) && $data['error']['code'] !== '') {
                $code = $data['error']['code'];
            }
            if (isset($data['error']['message']) && is_string($data['error']['message']) && trim($data['error']['message']) !== '') {
                $message = trim($data['error']['message']);
            }
        }

        throw new CnDeliveriesApiException($message, $status, $code);
    }

    /**
     * @return array [status, body]
     *
     * @throws CnDeliveriesApiException
     */
    private function sendWithCurl($method, $url, array $headers, $payload)
    {
        $ch = curl_init($url);
        $options = [
            CURLOPT_CUSTOMREQUEST => $method,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HEADER => false,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_TIMEOUT => $this->timeout,
            CURLOPT_CONNECTTIMEOUT => $this->connectTimeout,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ];
        if ($payload !== null) {
            $options[CURLOPT_POSTFIELDS] = $payload;
        }
        curl_setopt_array($ch, $options);

        $raw = curl_exec($ch);
        $errno = curl_errno($ch);
        $error = curl_error($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if (PHP_VERSION_ID < 80000) {
            curl_close($ch);
        }
        unset($ch);

        if ($raw === false || $errno !== 0) {
            throw new CnDeliveriesApiException($error !== '' ? $error : 'connection failed', 0, 'network');
        }

        return [$status, substr((string) $raw, 0, self::MAX_BODY)];
    }

    /**
     * @return array [status, body]
     *
     * @throws CnDeliveriesApiException
     */
    private function sendWithStream($method, $url, array $headers, $payload)
    {
        $context = stream_context_create([
            'http' => [
                'method' => $method,
                'header' => implode("\r\n", $headers),
                'content' => $payload === null ? '' : $payload,
                'timeout' => $this->timeout,
                'ignore_errors' => true,
                'follow_location' => 0,
                'protocol_version' => 1.1,
            ],
            'ssl' => [
                'verify_peer' => true,
                'verify_peer_name' => true,
            ],
        ]);

        $handle = @fopen($url, 'rb', false, $context);
        if ($handle === false) {
            $last = error_get_last();
            throw new CnDeliveriesApiException(isset($last['message']) ? $last['message'] : 'connection failed', 0, 'network');
        }
        $meta = stream_get_meta_data($handle);
        $raw = stream_get_contents($handle, self::MAX_BODY);
        fclose($handle);

        $status = 0;
        $lines = isset($meta['wrapper_data']) && is_array($meta['wrapper_data']) ? $meta['wrapper_data'] : [];
        foreach ($lines as $line) {
            if (preg_match('#^HTTP/\S+\s+(\d{3})#', (string) $line, $m)) {
                $status = (int) $m[1];
            }
        }
        if ($status === 0) {
            throw new CnDeliveriesApiException('no HTTP status received', 0, 'network');
        }

        return [$status, $raw === false ? '' : $raw];
    }
}
