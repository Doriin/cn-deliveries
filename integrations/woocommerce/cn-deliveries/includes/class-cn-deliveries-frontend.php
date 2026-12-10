<?php
/**
 * Tracking for the customer: the order view in My account / order received, and the order emails.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Customer-facing tracking line.
 */
final class CN_Deliveries_Frontend {

	/**
	 * Registers the hooks.
	 */
	public static function init() {
		add_action( 'woocommerce_order_details_after_order_table', array( __CLASS__, 'order_details' ), 20 );
		add_action( 'woocommerce_email_order_meta', array( __CLASS__, 'email_order_meta' ), 20, 4 );
	}

	/**
	 * Tracking section under the order table.
	 *
	 * @param WC_Order $order Order.
	 */
	public static function order_details( $order ) {
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		$tracking_no = CN_Deliveries_Orders::tracking_no( $order );
		if ( '' === $tracking_no ) {
			return;
		}
		$tracking_url = CN_Deliveries_Orders::tracking_url( $order );
		$label        = CN_Deliveries_Orders::status_label( $order, determine_locale() );
		?>
		<section class="woocommerce-cn-deliveries">
			<h2 class="woocommerce-column__title"><?php esc_html_e( 'Parcel tracking', 'cn-deliveries' ); ?></h2>
			<p>
				<?php
				/* translators: %s: tracking number */
				printf( esc_html__( 'Tracking number: %s', 'cn-deliveries' ), '<strong>' . esc_html( $tracking_no ) . '</strong>' );
				?>
				<?php if ( '' !== $label ) : ?>
					<br />
					<?php
					/* translators: %s: parcel status */
					printf( esc_html__( 'Status: %s', 'cn-deliveries' ), esc_html( $label ) );
					?>
				<?php endif; ?>
			</p>
			<?php if ( '' !== $tracking_url ) : ?>
				<p><a class="button" href="<?php echo esc_url( $tracking_url ); ?>" target="_blank" rel="noopener noreferrer"><?php esc_html_e( 'Track your parcel', 'cn-deliveries' ); ?></a></p>
			<?php endif; ?>
		</section>
		<?php
	}

	/**
	 * Tracking line in the order emails (HTML and plain text).
	 *
	 * @param WC_Order      $order         Order.
	 * @param bool          $sent_to_admin Whether the email goes to the shop.
	 * @param bool          $plain_text    Whether the email is plain text.
	 * @param WC_Email|null $email         Email object.
	 */
	public static function email_order_meta( $order, $sent_to_admin = false, $plain_text = false, $email = null ) {
		if ( ! $order instanceof WC_Order ) {
			return;
		}
		$tracking_no = CN_Deliveries_Orders::tracking_no( $order );
		if ( '' === $tracking_no ) {
			return;
		}
		$tracking_url = CN_Deliveries_Orders::tracking_url( $order );

		if ( $plain_text ) {
			/* translators: %s: tracking number */
			echo "\n" . esc_html( sprintf( __( 'Tracking number: %s', 'cn-deliveries' ), $tracking_no ) ) . "\n";
			if ( '' !== $tracking_url ) {
				echo esc_html__( 'Track your parcel', 'cn-deliveries' ) . ': ' . esc_url_raw( $tracking_url ) . "\n";
			}
			echo "\n";
			return;
		}
		?>
		<h2><?php esc_html_e( 'Parcel tracking', 'cn-deliveries' ); ?></h2>
		<p style="margin:0 0 16px;">
			<?php
			/* translators: %s: tracking number */
			printf( esc_html__( 'Tracking number: %s', 'cn-deliveries' ), '<strong>' . esc_html( $tracking_no ) . '</strong>' );
			?>
			<?php if ( '' !== $tracking_url ) : ?>
				<br />
				<a href="<?php echo esc_url( $tracking_url ); ?>"><?php esc_html_e( 'Track your parcel', 'cn-deliveries' ); ?></a>
			<?php endif; ?>
		</p>
		<?php
	}
}
