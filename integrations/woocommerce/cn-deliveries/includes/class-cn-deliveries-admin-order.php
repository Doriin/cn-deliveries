<?php
/**
 * Admin order page box, its buttons (sent as POST), and the "Send to CN Deliveries" bulk action (HPOS and legacy screens).
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Order admin.
 */
final class CN_Deliveries_Admin_Order {

	const POST_ACTION = 'cn_deliveries_order_action';
	const BULK_ACTION = 'cn_deliveries_send';
	const CAPABILITY  = 'edit_shop_orders';

	/**
	 * Registers the hooks.
	 */
	public static function init() {
		add_action( 'add_meta_boxes', array( __CLASS__, 'add_meta_box' ) );
		add_action( 'admin_post_' . self::POST_ACTION, array( __CLASS__, 'handle_action' ) );
		add_action( 'admin_notices', array( __CLASS__, 'show_notices' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue_scripts' ) );
		foreach ( array( 'edit-shop_order', 'woocommerce_page_wc-orders' ) as $screen_id ) {
			add_filter( 'bulk_actions-' . $screen_id, array( __CLASS__, 'add_bulk_action' ) );
			add_filter( 'handle_bulk_actions-' . $screen_id, array( __CLASS__, 'handle_bulk_action' ), 10, 3 );
		}
	}

	/**
	 * Adds the box to the order edit screen (HPOS screen and posts screen).
	 */
	public static function add_meta_box() {
		add_meta_box(
			'cn-deliveries',
			__( 'CN Deliveries', 'cn-deliveries' ),
			array( __CLASS__, 'render_meta_box' ),
			self::order_screen_ids(),
			'side',
			'high'
		);
	}

	/**
	 * Order edit screens: HPOS (wc_get_page_screen_id) and posts (shop_order).
	 *
	 * @return string[]
	 */
	private static function order_screen_ids() {
		$screens = array( 'shop_order' );
		if ( function_exists( 'wc_get_page_screen_id' ) ) {
			$screens[] = wc_get_page_screen_id( 'shop-order' );
		}
		return array_values( array_unique( array_filter( $screens ) ) );
	}

	/**
	 * Loads the script that submits the box buttons as POST requests.
	 */
	public static function enqueue_scripts() {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || ! in_array( $screen->id, self::order_screen_ids(), true ) ) {
			return;
		}
		wp_enqueue_script( 'cn-deliveries-order', CN_DELIVERIES_URL . 'assets/js/cn-deliveries-order.js', array(), CN_DELIVERIES_VERSION, true );
	}

	/**
	 * Box content: tracking, status, last error and the buttons.
	 *
	 * @param WP_Post|WC_Order $post_or_order Post (legacy screen) or order (HPOS screen).
	 */
	public static function render_meta_box( $post_or_order ) {
		$order = $post_or_order instanceof WC_Order ? $post_or_order : CN_Deliveries_Orders::get_order( isset( $post_or_order->ID ) ? $post_or_order->ID : 0 );
		if ( ! $order ) {
			return;
		}

		$tracking_no  = CN_Deliveries_Orders::tracking_no( $order );
		$tracking_url = CN_Deliveries_Orders::tracking_url( $order );
		$error        = CN_Deliveries_Orders::last_error( $order );

		if ( '' !== $tracking_no ) {
			$label      = CN_Deliveries_Orders::status_label( $order, get_user_locale() );
			$updated_at = CN_Deliveries_Status_Map::microseconds( (string) $order->get_meta( CN_Deliveries_Orders::META_UPDATED_AT ) );
			?>
			<p>
				<?php esc_html_e( 'Tracking number:', 'cn-deliveries' ); ?>
				<?php if ( '' !== $tracking_url ) : ?>
					<a href="<?php echo esc_url( $tracking_url ); ?>" target="_blank" rel="noopener noreferrer"><strong><?php echo esc_html( $tracking_no ); ?></strong></a>
				<?php else : ?>
					<strong><?php echo esc_html( $tracking_no ); ?></strong>
				<?php endif; ?>
			</p>
			<?php if ( '' !== $label ) : ?>
				<p>
					<?php
					/* translators: %s: parcel status */
					printf( esc_html__( 'Status: %s', 'cn-deliveries' ), '<strong>' . esc_html( $label ) . '</strong>' );
					?>
				</p>
			<?php endif; ?>
			<?php if ( null !== $updated_at ) : ?>
				<p class="description">
					<?php
					/* translators: %s: date and time */
					printf( esc_html__( 'Updated: %s', 'cn-deliveries' ), esc_html( wp_date( get_option( 'date_format' ) . ' ' . get_option( 'time_format' ), (int) floor( $updated_at / 1000000 ) ) ) );
					?>
				</p>
			<?php endif; ?>
			<?php
		} elseif ( CN_Deliveries_Queue::is_queued( CN_Deliveries_Queue::HOOK_SEND, $order->get_id() ) ) {
			echo '<p>' . esc_html__( 'Queued for sending to CN Deliveries.', 'cn-deliveries' ) . '</p>';
		} else {
			echo '<p>' . esc_html__( 'Not sent to CN Deliveries yet.', 'cn-deliveries' ) . '</p>';
		}

		if ( '' !== $error && '' === $tracking_no ) {
			?>
			<p style="color:#b32d2e;">
				<?php
				/* translators: %s: error message */
				printf( esc_html__( 'Last error: %s', 'cn-deliveries' ), esc_html( $error ) );
				?>
			</p>
			<?php
		}

		if ( ! current_user_can( self::CAPABILITY ) || ( '' === $tracking_no && ! CN_Deliveries_Orders::can_send( $order ) ) ) {
			return;
		}
		if ( '' !== $tracking_no ) {
			$button = __( 'Refresh status', 'cn-deliveries' );
			$do     = 'refresh';
		} else {
			$button = '' !== $error ? __( 'Send again', 'cn-deliveries' ) : __( 'Send to CN Deliveries', 'cn-deliveries' );
			$do     = 'send';
		}
		?>
		<p>
			<button type="button" class="button cn-deliveries-order-action"
				data-url="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>"
				data-action="<?php echo esc_attr( self::POST_ACTION ); ?>"
				data-do="<?php echo esc_attr( $do ); ?>"
				data-order-id="<?php echo esc_attr( (string) $order->get_id() ); ?>"
				data-nonce="<?php echo esc_attr( wp_create_nonce( self::nonce_action( $do, $order->get_id() ) ) ); ?>"><?php echo esc_html( $button ); ?></button>
		</p>
		<?php
	}

	/**
	 * Handles the box buttons (admin-post.php): POST only, capability and nonce checked.
	 */
	public static function handle_action() {
		$method = isset( $_SERVER['REQUEST_METHOD'] ) ? strtoupper( sanitize_key( wp_unslash( $_SERVER['REQUEST_METHOD'] ) ) ) : '';
		if ( 'POST' !== $method ) {
			wp_die( esc_html__( 'Use the button on the order page.', 'cn-deliveries' ), '', array( 'response' => 405 ) );
		}
		if ( ! current_user_can( self::CAPABILITY ) ) {
			wp_die( esc_html__( 'You are not allowed to do this.', 'cn-deliveries' ), '', array( 'response' => 403 ) );
		}

		// phpcs:disable WordPress.Security.NonceVerification.Missing -- the nonce is verified right below.
		$order_id = isset( $_POST['order_id'] ) ? absint( wp_unslash( $_POST['order_id'] ) ) : 0;
		$do       = isset( $_POST['do'] ) ? sanitize_key( wp_unslash( $_POST['do'] ) ) : '';
		$nonce    = isset( $_POST['_wpnonce'] ) ? sanitize_text_field( wp_unslash( $_POST['_wpnonce'] ) ) : '';
		// phpcs:enable WordPress.Security.NonceVerification.Missing
		if ( ! wp_verify_nonce( $nonce, self::nonce_action( $do, $order_id ) ) ) {
			wp_die( esc_html__( 'You are not allowed to do this.', 'cn-deliveries' ), '', array( 'response' => 403 ) );
		}

		$order = CN_Deliveries_Orders::get_order( $order_id );
		if ( ! $order || ! in_array( $do, array( 'send', 'refresh' ), true ) ) {
			wp_die( esc_html__( 'Order not found.', 'cn-deliveries' ), '', array( 'response' => 404 ) );
		}

		if ( 'send' === $do ) {
			self::do_send( $order );
		} else {
			self::do_refresh( $order );
		}

		wp_safe_redirect( $order->get_edit_order_url() );
		exit;
	}

	/**
	 * Adds the bulk action.
	 *
	 * @param array $actions Actions.
	 * @return array
	 */
	public static function add_bulk_action( $actions ) {
		if ( current_user_can( self::CAPABILITY ) ) {
			$actions[ self::BULK_ACTION ] = __( 'Send to CN Deliveries', 'cn-deliveries' );
		}
		return $actions;
	}

	/**
	 * Queues the selected orders that have no tracking number yet (the list screen checks its own nonce).
	 *
	 * @param string $redirect_to Redirect URL.
	 * @param string $action      Bulk action.
	 * @param array  $ids         Order ids.
	 * @return string
	 */
	public static function handle_bulk_action( $redirect_to, $action, $ids ) {
		if ( self::BULK_ACTION !== $action || ! current_user_can( self::CAPABILITY ) ) {
			return $redirect_to;
		}
		$queued = 0;
		foreach ( array_map( 'absint', (array) $ids ) as $order_id ) {
			$order = CN_Deliveries_Orders::get_order( $order_id );
			if ( ! $order || CN_Deliveries_Orders::is_sent( $order ) || ! CN_Deliveries_Orders::can_send( $order ) ) {
				continue;
			}
			if ( CN_Deliveries_Queue::enqueue_send( $order_id ) ) {
				++$queued;
			}
		}
		return add_query_arg( 'cn_deliveries_queued', $queued, remove_query_arg( 'cn_deliveries_queued', $redirect_to ) );
	}

	/**
	 * Shows the result of a button (stored per user) or of the bulk action.
	 */
	public static function show_notices() {
		if ( ! current_user_can( self::CAPABILITY ) ) {
			return;
		}

		$key    = self::notice_key();
		$notice = get_transient( $key );
		if ( is_array( $notice ) && isset( $notice['type'], $notice['message'] ) ) {
			delete_transient( $key );
			printf(
				'<div class="notice notice-%1$s is-dismissible"><p>%2$s</p></div>',
				esc_attr( in_array( $notice['type'], array( 'success', 'error', 'info' ), true ) ? $notice['type'] : 'info' ),
				esc_html( $notice['message'] )
			);
		}

		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- only shows a count after the bulk action redirect.
		if ( isset( $_GET['cn_deliveries_queued'] ) ) {
			$count = absint( wp_unslash( $_GET['cn_deliveries_queued'] ) ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended
			printf(
				'<div class="notice notice-success is-dismissible"><p>%s</p></div>',
				esc_html(
					sprintf(
						/* translators: %d: number of orders */
						_n( '%d order was queued for sending to CN Deliveries.', '%d orders were queued for sending to CN Deliveries.', $count, 'cn-deliveries' ),
						$count
					)
				)
			);
		}
	}

	/**
	 * "Send to CN Deliveries" / "Send again".
	 *
	 * @param WC_Order $order Order.
	 */
	private static function do_send( WC_Order $order ) {
		if ( CN_Deliveries_Orders::is_sent( $order ) ) {
			self::set_notice( 'info', __( 'This order was already sent to CN Deliveries.', 'cn-deliveries' ) );
			return;
		}
		try {
			$result = CN_Deliveries_Orders::send( $order );
		} catch ( \Throwable $e ) {
			$result = new WP_Error( 'cn_deliveries_exception', $e->getMessage() );
		}
		if ( true === $result ) {
			/* translators: %s: tracking number */
			self::set_notice( 'success', sprintf( __( 'Sent to CN Deliveries. Tracking number: %s', 'cn-deliveries' ), CN_Deliveries_Orders::tracking_no( $order ) ) );
			return;
		}
		CN_Deliveries_Orders::record_send_error( $order, $result );
		/* translators: %s: error message */
		self::set_notice( 'error', sprintf( __( 'Could not send the order to CN Deliveries: %s', 'cn-deliveries' ), $result->get_error_message() ) );
	}

	/**
	 * "Refresh status".
	 *
	 * @param WC_Order $order Order.
	 */
	private static function do_refresh( WC_Order $order ) {
		try {
			$result = CN_Deliveries_Orders::refresh( $order );
		} catch ( \Throwable $e ) {
			$result = new WP_Error( 'cn_deliveries_exception', $e->getMessage() );
		}
		if ( is_wp_error( $result ) ) {
			/* translators: %s: error message */
			self::set_notice( 'error', sprintf( __( 'Could not refresh the CN Deliveries status: %s', 'cn-deliveries' ), $result->get_error_message() ) );
			return;
		}
		if ( 'ignored' === $result ) {
			self::set_notice( 'info', __( 'The CN Deliveries status is up to date.', 'cn-deliveries' ) );
			return;
		}
		/* translators: %s: parcel status */
		self::set_notice( 'success', sprintf( __( 'CN Deliveries status: %s.', 'cn-deliveries' ), CN_Deliveries_Orders::status_label( $order ) ) );
	}

	/**
	 * Nonce action for one button of one order.
	 *
	 * @param string $do       send or refresh.
	 * @param int    $order_id Order id.
	 * @return string
	 */
	private static function nonce_action( $do, $order_id ) {
		return 'cn_deliveries_' . $do . '_' . (int) $order_id;
	}

	/**
	 * Stores a notice for the current user.
	 *
	 * @param string $type    success, error or info.
	 * @param string $message Message.
	 */
	private static function set_notice( $type, $message ) {
		set_transient(
			self::notice_key(),
			array(
				'type'    => $type,
				'message' => $message,
			),
			MINUTE_IN_SECONDS
		);
	}

	/**
	 * Transient name of the current user's notice.
	 *
	 * @return string
	 */
	private static function notice_key() {
		return 'cn_deliveries_notice_' . get_current_user_id();
	}
}
