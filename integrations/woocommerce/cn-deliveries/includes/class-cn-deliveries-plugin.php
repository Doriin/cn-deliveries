<?php
/**
 * Wires the plugin parts together.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Plugin bootstrap.
 */
final class CN_Deliveries_Plugin {

	/**
	 * Registers all hooks. Called on plugins_loaded when WooCommerce is active.
	 */
	public static function init() {
		add_action( 'woocommerce_shipping_init', array( __CLASS__, 'load_shipping_method' ) );
		add_filter( 'woocommerce_shipping_methods', array( __CLASS__, 'register_shipping_method' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( CN_DELIVERIES_FILE ), array( __CLASS__, 'action_links' ) );

		CN_Deliveries_Queue::init();
		CN_Deliveries_Webhook::init();
		CN_Deliveries_Frontend::init();

		if ( is_admin() ) {
			CN_Deliveries_Admin_Settings::init();
			CN_Deliveries_Admin_Order::init();
		}
	}

	/**
	 * Loads the shipping method class once WooCommerce shipping is ready.
	 */
	public static function load_shipping_method() {
		require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-shipping-method.php';
	}

	/**
	 * Adds the shipping method.
	 *
	 * @param array $methods Shipping methods.
	 * @return array
	 */
	public static function register_shipping_method( $methods ) {
		$methods[ CN_Deliveries_Orders::SHIPPING_METHOD_ID ] = 'CN_Deliveries_Shipping_Method';
		return $methods;
	}

	/**
	 * "Settings" link on the Plugins screen.
	 *
	 * @param array $links Links.
	 * @return array
	 */
	public static function action_links( $links ) {
		array_unshift(
			$links,
			sprintf( '<a href="%s">%s</a>', esc_url( CN_Deliveries_Admin_Settings::url() ), esc_html__( 'Settings', 'cn-deliveries' ) )
		);
		return $links;
	}

	/**
	 * Removes the plugin's pending background jobs.
	 */
	public static function deactivate() {
		if ( function_exists( 'as_unschedule_all_actions' ) ) {
			as_unschedule_all_actions( '', array(), CN_Deliveries_Queue::GROUP );
		}
	}
}
