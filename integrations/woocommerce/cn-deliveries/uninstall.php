<?php
/**
 * Removes the plugin's options when it is deleted. Order data (tracking, status) stays on the orders.
 *
 * @package CN_Deliveries
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

require_once __DIR__ . '/includes/class-cn-deliveries-settings.php';

foreach ( CN_Deliveries_Settings::option_names() as $cn_deliveries_option ) {
	delete_option( $cn_deliveries_option );
}

// Settings of the "CN Deliveries" shipping method in each shipping zone.
global $wpdb;
$cn_deliveries_like = $wpdb->esc_like( 'woocommerce_cn_deliveries_' ) . '%' . $wpdb->esc_like( '_settings' );
// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- one-time cleanup on uninstall.
$cn_deliveries_names = $wpdb->get_col( $wpdb->prepare( "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s", $cn_deliveries_like ) );
foreach ( $cn_deliveries_names as $cn_deliveries_option ) {
	delete_option( $cn_deliveries_option );
}
