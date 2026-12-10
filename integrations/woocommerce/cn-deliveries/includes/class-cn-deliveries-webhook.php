<?php
/**
 * Receives status pushes from CN Deliveries: POST /wp-json/cn-deliveries/v1/status.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * REST endpoint for shipment.updated pushes.
 */
final class CN_Deliveries_Webhook {

	const API_NAMESPACE = 'cn-deliveries/v1';
	const ROUTE         = '/status';

	/**
	 * Registers the hooks.
	 */
	public static function init() {
		add_action( 'rest_api_init', array( __CLASS__, 'register_routes' ) );
	}

	/**
	 * Full URL of the endpoint, sent to CN Deliveries as webhookUrl.
	 *
	 * @return string
	 */
	public static function url() {
		return rest_url( self::API_NAMESPACE . self::ROUTE );
	}

	/**
	 * Registers the route.
	 */
	public static function register_routes() {
		register_rest_route(
			self::API_NAMESPACE,
			self::ROUTE,
			array(
				'methods'             => 'POST',
				'callback'            => array( __CLASS__, 'handle' ),
				'permission_callback' => array( __CLASS__, 'check_signature' ),
			)
		);
	}

	/**
	 * Public endpoint: the caller is allowed when the body is signed with the stored webhook secret.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return true|WP_Error
	 */
	public static function check_signature( WP_REST_Request $request ) {
		$result = CN_Deliveries_Signature::check(
			CN_Deliveries_Settings::webhook_secret(),
			(string) $request->get_header( 'X-CN-Timestamp' ),
			(string) $request->get_header( 'X-CN-Signature' ),
			$request->get_body(),
			time()
		);
		if ( CN_Deliveries_Signature::OK === $result ) {
			return true;
		}
		$messages = array(
			CN_Deliveries_Signature::MISSING => 'Missing signature, timestamp or webhook secret.',
			CN_Deliveries_Signature::EXPIRED => 'Timestamp is more than 600 seconds away from the shop clock.',
			CN_Deliveries_Signature::INVALID => 'Invalid signature.',
		);
		return new WP_Error(
			'invalidSignature',
			isset( $messages[ $result ] ) ? $messages[ $result ] : 'Invalid signature.',
			array( 'status' => 401 )
		);
	}

	/**
	 * Applies a pushed shipment to its order.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response
	 */
	public static function handle( WP_REST_Request $request ) {
		$data = json_decode( $request->get_body(), true );
		if ( ! is_array( $data ) || ! isset( $data['shipment'] ) || ! is_array( $data['shipment'] ) ) {
			return self::error( 400, 'invalidBody', 'The body must be JSON with a shipment.' );
		}
		if ( isset( $data['event'] ) && 'shipment.updated' !== $data['event'] ) {
			return new WP_REST_Response( array( 'ok' => true ), 200 );
		}

		$order = CN_Deliveries_Orders::find_for_shipment( $data['shipment'] );
		if ( ! $order ) {
			return self::error( 404, 'notFound', 'No order matches this shipment.' );
		}

		try {
			CN_Deliveries_Orders::apply_shipment( $order, $data['shipment'], true );
		} catch ( \Throwable $e ) {
			CN_Deliveries_Orders::log( sprintf( 'Status push for order %d failed: %s', $order->get_id(), $e->getMessage() ) );
			return self::error( 500, 'serverError', 'The shop could not store the status.' );
		}

		return new WP_REST_Response( array( 'ok' => true ), 200 );
	}

	/**
	 * Error answer in the CN Deliveries format.
	 *
	 * @param int    $status  HTTP status.
	 * @param string $code    Error code.
	 * @param string $message Message for CN Deliveries (not shown to people in the shop).
	 * @return WP_REST_Response
	 */
	private static function error( $status, $code, $message ) {
		return new WP_REST_Response(
			array(
				'error' => array(
					'code'    => $code,
					'message' => $message,
				),
			),
			$status
		);
	}
}
