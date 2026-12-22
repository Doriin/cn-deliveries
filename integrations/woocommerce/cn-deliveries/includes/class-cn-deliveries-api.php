<?php
/**
 * Client for the CN Deliveries API (v1).
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * HTTP calls to {address}/api/v1.
 */
final class CN_Deliveries_API {

	/**
	 * Request timeout in seconds.
	 */
	const TIMEOUT = 15;

	/**
	 * Base URL without a trailing slash.
	 *
	 * @var string
	 */
	private $base_url;

	/**
	 * API key.
	 *
	 * @var string
	 */
	private $api_key;

	/**
	 * Uses the saved settings unless an address and key are given.
	 *
	 * @param string|null $base_url CN Deliveries address.
	 * @param string|null $api_key  API key.
	 */
	public function __construct( $base_url = null, $api_key = null ) {
		$this->base_url = null === $base_url ? CN_Deliveries_Settings::api_url() : CN_Deliveries_Settings::normalize_url( $base_url );
		$this->api_key  = null === $api_key ? CN_Deliveries_Settings::api_key() : trim( (string) $api_key );
	}

	/**
	 * GET /me.
	 *
	 * @return array|WP_Error
	 */
	public function me() {
		return $this->request( 'GET', '/me' );
	}

	/**
	 * POST /connect with the shop address and the status endpoint.
	 *
	 * @return array|WP_Error
	 */
	public function connect() {
		return $this->request(
			'POST',
			'/connect',
			array(
				'platform'   => 'woocommerce',
				'shopUrl'    => untrailingslashit( home_url() ),
				'webhookUrl' => CN_Deliveries_Webhook::url(),
				'version'    => CN_DELIVERIES_VERSION,
			)
		);
	}

	/**
	 * POST /shipments.
	 *
	 * @param array $body Request body from CN_Deliveries_Request_Builder.
	 * @return array|WP_Error
	 */
	public function create_shipment( array $body ) {
		return $this->request( 'POST', '/shipments', $body );
	}

	/**
	 * PUT /shipments/{trackingNo}: the order as it is now.
	 *
	 * @param string $tracking_no Tracking number.
	 * @param array  $body        Request body from CN_Deliveries_Request_Builder.
	 * @return array|WP_Error
	 */
	public function update_shipment( $tracking_no, array $body ) {
		return $this->request( 'PUT', '/shipments/' . rawurlencode( (string) $tracking_no ), $body );
	}

	/**
	 * GET /shipments/{trackingNo}.
	 *
	 * @param string $tracking_no Tracking number.
	 * @return array|WP_Error
	 */
	public function get_shipment( $tracking_no ) {
		return $this->request( 'GET', '/shipments/' . rawurlencode( (string) $tracking_no ) );
	}

	/**
	 * POST /shipments/{trackingNo}/cancel.
	 *
	 * @param string $tracking_no Tracking number.
	 * @return array|WP_Error
	 */
	public function cancel_shipment( $tracking_no ) {
		return $this->request( 'POST', '/shipments/' . rawurlencode( (string) $tracking_no ) . '/cancel', array() );
	}

	/**
	 * Sends a request and returns the decoded JSON, or a WP_Error carrying the API error message.
	 *
	 * Error data: status (HTTP code, 0 for network errors) and retryable (network, 429 and 5xx).
	 *
	 * @param string     $method HTTP method.
	 * @param string     $path   Path under /api/v1.
	 * @param array|null $body   JSON body.
	 * @return array|WP_Error
	 */
	public function request( $method, $path, $body = null ) {
		if ( '' === $this->base_url ) {
			return new WP_Error(
				'cn_deliveries_no_address',
				__( 'Fill in the CN Deliveries address in WooCommerce > Settings > CN Deliveries.', 'cn-deliveries' ),
				array(
					'status'    => 0,
					'retryable' => false,
				)
			);
		}
		if ( '' === $this->api_key ) {
			return new WP_Error(
				'cn_deliveries_no_key',
				__( 'Fill in the CN Deliveries API key in WooCommerce > Settings > CN Deliveries.', 'cn-deliveries' ),
				array(
					'status'    => 0,
					'retryable' => false,
				)
			);
		}

		$args = array(
			'method'      => $method,
			'timeout'     => self::TIMEOUT,
			'redirection' => 0,
			'user-agent'  => 'CN-Deliveries-WooCommerce/' . CN_DELIVERIES_VERSION,
			'headers'     => array(
				'Authorization' => 'Bearer ' . $this->api_key,
				'Accept'        => 'application/json',
			),
		);
		if ( null !== $body ) {
			$args['headers']['Content-Type'] = 'application/json; charset=utf-8';
			$args['body']                    = empty( $body ) ? '{}' : wp_json_encode( $body );
		}

		$response = wp_remote_request( $this->base_url . '/api/v1' . $path, $args );

		if ( is_wp_error( $response ) ) {
			return new WP_Error(
				'cn_deliveries_network',
				/* translators: %s: error message from WordPress */
				sprintf( __( 'Could not reach CN Deliveries: %s', 'cn-deliveries' ), $response->get_error_message() ),
				array(
					'status'    => 0,
					'retryable' => true,
				)
			);
		}

		$code = (int) wp_remote_retrieve_response_code( $response );
		$data = json_decode( (string) wp_remote_retrieve_body( $response ), true );

		if ( $code >= 200 && $code < 300 ) {
			if ( is_array( $data ) ) {
				return $data;
			}
			return new WP_Error(
				'cn_deliveries_bad_response',
				__( 'CN Deliveries sent an answer that could not be read.', 'cn-deliveries' ),
				array(
					'status'    => $code,
					'retryable' => true,
				)
			);
		}

		$api_code = '';
		$message  = '';
		if ( is_array( $data ) && isset( $data['error'] ) && is_array( $data['error'] ) ) {
			$api_code = isset( $data['error']['code'] ) && is_scalar( $data['error']['code'] ) ? (string) $data['error']['code'] : '';
			$message  = isset( $data['error']['message'] ) && is_scalar( $data['error']['message'] ) ? trim( (string) $data['error']['message'] ) : '';
		}
		if ( '' === $message ) {
			/* translators: %d: HTTP status code */
			$message = sprintf( __( 'CN Deliveries answered with HTTP status %d.', 'cn-deliveries' ), $code );
		}

		return new WP_Error(
			'' !== $api_code ? $api_code : 'cn_deliveries_http_' . $code,
			$message,
			array(
				'status'    => $code,
				'retryable' => 429 === $code || $code >= 500,
			)
		);
	}

	/**
	 * True when trying again later can help (network error, 429, 5xx).
	 *
	 * @param WP_Error $error Error.
	 * @return bool
	 */
	public static function is_retryable( $error ) {
		if ( ! is_wp_error( $error ) ) {
			return false;
		}
		$data = $error->get_error_data();
		return is_array( $data ) && ! empty( $data['retryable'] );
	}

	/**
	 * HTTP status of an API error (0 when there was no answer).
	 *
	 * @param WP_Error $error Error.
	 * @return int
	 */
	public static function http_status( $error ) {
		if ( ! is_wp_error( $error ) ) {
			return 0;
		}
		$data = $error->get_error_data();
		return is_array( $data ) && isset( $data['status'] ) ? (int) $data['status'] : 0;
	}
}
