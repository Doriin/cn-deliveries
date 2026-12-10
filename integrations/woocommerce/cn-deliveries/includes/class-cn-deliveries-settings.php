<?php
/**
 * Stored settings and their defaults.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Settings access.
 */
final class CN_Deliveries_Settings {

	/**
	 * Default CN Deliveries address. The download replaces this token with the real address.
	 */
	const DEFAULT_API_URL = '__CN_API_URL__';

	const OPTION_API_URL          = 'cn_deliveries_api_url';
	const OPTION_API_KEY          = 'cn_deliveries_api_key';
	const OPTION_SEND_STATUSES    = 'cn_deliveries_send_statuses';
	const OPTION_COD_GATEWAYS     = 'cn_deliveries_cod_gateways';
	const OPTION_STATUS_DELIVERED = 'cn_deliveries_status_delivered';
	const OPTION_STATUS_PICKED_UP = 'cn_deliveries_status_picked_up';
	const OPTION_STATUS_RETURNED  = 'cn_deliveries_status_returned';
	const OPTION_WEBHOOK_SECRET   = 'cn_deliveries_webhook_secret';
	const OPTION_CLIENT_NAME      = 'cn_deliveries_client_name';

	/**
	 * All options of the plugin (used by uninstall.php).
	 *
	 * @return string[]
	 */
	public static function option_names() {
		return array(
			self::OPTION_API_URL,
			self::OPTION_API_KEY,
			self::OPTION_SEND_STATUSES,
			self::OPTION_COD_GATEWAYS,
			self::OPTION_STATUS_DELIVERED,
			self::OPTION_STATUS_PICKED_UP,
			self::OPTION_STATUS_RETURNED,
			self::OPTION_WEBHOOK_SECRET,
			self::OPTION_CLIENT_NAME,
		);
	}

	/**
	 * Base URL without a trailing slash; '' while the download token was not replaced.
	 *
	 * @param mixed $value Raw value.
	 * @return string
	 */
	public static function normalize_url( $value ) {
		$value = trim( is_scalar( $value ) ? (string) $value : '' );
		if ( '' === $value || 0 === strpos( $value, '__' ) ) {
			return '';
		}
		$value = rtrim( $value, '/' );
		if ( '/api/v1' === strtolower( substr( $value, -7 ) ) ) {
			$value = rtrim( substr( $value, 0, -7 ), '/' );
		}
		return $value;
	}

	/**
	 * Default address shipped with the download.
	 *
	 * @return string
	 */
	public static function default_api_url() {
		return self::normalize_url( self::DEFAULT_API_URL );
	}

	/**
	 * CN Deliveries address in use.
	 *
	 * @return string
	 */
	public static function api_url() {
		$url = self::normalize_url( get_option( self::OPTION_API_URL, self::DEFAULT_API_URL ) );
		return '' !== $url ? $url : self::default_api_url();
	}

	/**
	 * API key.
	 *
	 * @return string
	 */
	public static function api_key() {
		return trim( (string) get_option( self::OPTION_API_KEY, '' ) );
	}

	/**
	 * Order statuses (without "wc-") that send orders with the CN Deliveries shipping method.
	 *
	 * @return string[]
	 */
	public static function send_statuses() {
		return self::status_list( get_option( self::OPTION_SEND_STATUSES, array( 'processing' ) ) );
	}

	/**
	 * Payment gateway ids treated as cash on delivery.
	 *
	 * @return string[]
	 */
	public static function cod_gateways() {
		$value = get_option( self::OPTION_COD_GATEWAYS, array( 'cod' ) );
		return array_values( array_filter( array_map( 'wc_clean', (array) $value ) ) );
	}

	/**
	 * Status mapping: delivered, picked_up, returned => order status (without "wc-") or '' for no change.
	 *
	 * @return array<string, string>
	 */
	public static function mapping() {
		return array(
			'delivered' => CN_Deliveries_Status_Map::clean_order_status( get_option( self::OPTION_STATUS_DELIVERED, 'completed' ) ),
			'picked_up' => CN_Deliveries_Status_Map::clean_order_status( get_option( self::OPTION_STATUS_PICKED_UP, '' ) ),
			'returned'  => CN_Deliveries_Status_Map::clean_order_status( get_option( self::OPTION_STATUS_RETURNED, '' ) ),
		);
	}

	/**
	 * Secret used to check status pushes.
	 *
	 * @return string
	 */
	public static function webhook_secret() {
		return (string) get_option( self::OPTION_WEBHOOK_SECRET, '' );
	}

	/**
	 * Client name returned by CN Deliveries for the key.
	 *
	 * @return string
	 */
	public static function client_name() {
		return (string) get_option( self::OPTION_CLIENT_NAME, '' );
	}

	/**
	 * True when an address and a key are set.
	 *
	 * @return bool
	 */
	public static function is_configured() {
		return '' !== self::api_url() && '' !== self::api_key();
	}

	/**
	 * Stores the result of POST /connect.
	 *
	 * @param string $client_name Client name.
	 * @param string $secret      Webhook secret.
	 */
	public static function store_connection( $client_name, $secret ) {
		update_option( self::OPTION_CLIENT_NAME, sanitize_text_field( $client_name ), false );
		update_option( self::OPTION_WEBHOOK_SECRET, sanitize_text_field( $secret ), false );
	}

	/**
	 * Forgets the connection (key changed or removed).
	 */
	public static function forget_connection() {
		delete_option( self::OPTION_CLIENT_NAME );
		delete_option( self::OPTION_WEBHOOK_SECRET );
	}

	/**
	 * Order statuses without the "wc-" prefix.
	 *
	 * @param mixed $value Stored value.
	 * @return string[]
	 */
	private static function status_list( $value ) {
		return array_values( array_filter( array_map( array( 'CN_Deliveries_Status_Map', 'clean_order_status' ), (array) $value ) ) );
	}
}
