<?php
/**
 * Plugin Name:          CN Deliveries
 * Description:          Sends WooCommerce orders to the CN Deliveries courier and shows the parcel tracking to the shop and its customers.
 * Version:              1.0.0
 * Author:               CN Deliveries
 * Text Domain:          cn-deliveries
 * Domain Path:          /languages
 * Requires at least:    6.5
 * Requires PHP:         7.4
 * Requires Plugins:     woocommerce
 * WC requires at least: 8.0
 * License:              GPL-2.0-or-later
 * License URI:          https://www.gnu.org/licenses/gpl-2.0.html
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

define( 'CN_DELIVERIES_VERSION', '1.0.0' );
define( 'CN_DELIVERIES_FILE', __FILE__ );
define( 'CN_DELIVERIES_DIR', plugin_dir_path( __FILE__ ) );
define( 'CN_DELIVERIES_URL', plugin_dir_url( __FILE__ ) );

require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-request-builder.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-signature.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-status-map.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-settings.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-api.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-orders.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-queue.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-webhook.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-frontend.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-admin-settings.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-admin-order.php';
require_once CN_DELIVERIES_DIR . 'includes/class-cn-deliveries-plugin.php';

add_action( 'init', 'cn_deliveries_load_textdomain' );
add_action( 'before_woocommerce_init', 'cn_deliveries_declare_compatibility' );
add_action( 'plugins_loaded', 'cn_deliveries_bootstrap' );
register_deactivation_hook( __FILE__, array( 'CN_Deliveries_Plugin', 'deactivate' ) );

/**
 * Loads the ro_RO and ru_RU translations (languages/*.l10n.php).
 */
function cn_deliveries_load_textdomain() {
	load_plugin_textdomain( 'cn-deliveries', false, dirname( plugin_basename( CN_DELIVERIES_FILE ) ) . '/languages' );
}

/**
 * Declares compatibility with WooCommerce custom order tables (HPOS) and the block checkout.
 */
function cn_deliveries_declare_compatibility() {
	if ( class_exists( '\Automattic\WooCommerce\Utilities\FeaturesUtil' ) ) {
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', CN_DELIVERIES_FILE, true );
		\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'cart_checkout_blocks', CN_DELIVERIES_FILE, true );
	}
}

/**
 * Starts the plugin once WooCommerce is loaded.
 */
function cn_deliveries_bootstrap() {
	if ( ! class_exists( 'WooCommerce' ) ) {
		add_action( 'admin_notices', 'cn_deliveries_missing_woocommerce_notice' );
		return;
	}
	CN_Deliveries_Plugin::init();
}

/**
 * Shown when WooCommerce is not active.
 */
function cn_deliveries_missing_woocommerce_notice() {
	if ( ! current_user_can( 'activate_plugins' ) ) {
		return;
	}
	echo '<div class="notice notice-error"><p>' . esc_html__( 'CN Deliveries needs WooCommerce to be installed and active.', 'cn-deliveries' ) . '</p></div>';
}
