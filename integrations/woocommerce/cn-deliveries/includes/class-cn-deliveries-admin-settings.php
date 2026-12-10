<?php
/**
 * WooCommerce > Settings > CN Deliveries tab, "Test connection" and the /connect call on save.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Settings tab.
 */
final class CN_Deliveries_Admin_Settings {

	const TAB          = 'cn_deliveries';
	const AJAX_ACTION  = 'cn_deliveries_test_connection';
	const NONCE_ACTION = 'cn_deliveries_test_connection';

	/**
	 * Registers the hooks.
	 */
	public static function init() {
		add_filter( 'woocommerce_settings_tabs_array', array( __CLASS__, 'add_tab' ), 50 );
		add_action( 'woocommerce_settings_' . self::TAB, array( __CLASS__, 'output' ) );
		add_action( 'woocommerce_settings_save_' . self::TAB, array( __CLASS__, 'save' ) );
		add_action( 'woocommerce_admin_field_cn_deliveries_connection', array( __CLASS__, 'output_connection_field' ) );
		add_action( 'woocommerce_admin_field_cn_deliveries_api_key', array( __CLASS__, 'output_api_key_field' ) );
		add_filter( 'woocommerce_admin_settings_sanitize_option_' . CN_Deliveries_Settings::OPTION_API_URL, array( __CLASS__, 'sanitize_url' ) );
		add_action( 'wp_ajax_' . self::AJAX_ACTION, array( __CLASS__, 'ajax_test_connection' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'enqueue_scripts' ) );
	}

	/**
	 * Link to the tab.
	 *
	 * @return string
	 */
	public static function url() {
		return admin_url( 'admin.php?page=wc-settings&tab=' . self::TAB );
	}

	/**
	 * Adds the tab.
	 *
	 * @param array $tabs Tabs.
	 * @return array
	 */
	public static function add_tab( $tabs ) {
		$tabs[ self::TAB ] = __( 'CN Deliveries', 'cn-deliveries' );
		return $tabs;
	}

	/**
	 * Settings fields.
	 *
	 * @return array
	 */
	public static function get_fields() {
		$statuses  = self::order_status_options();
		$no_change = array( '' => __( 'No change (note only)', 'cn-deliveries' ) ) + $statuses;

		return array(
			array(
				'title' => __( 'CN Deliveries', 'cn-deliveries' ),
				'type'  => 'title',
				'desc'  => __( 'Connect the shop to CN Deliveries with the API key from the CN Deliveries client portal.', 'cn-deliveries' ),
				'id'    => 'cn_deliveries_connection_options',
			),
			array(
				'title'       => __( 'CN Deliveries address', 'cn-deliveries' ),
				'desc_tip'    => __( 'The web address of CN Deliveries, for example https://example.com, without a slash at the end.', 'cn-deliveries' ),
				'id'          => CN_Deliveries_Settings::OPTION_API_URL,
				'type'        => 'text',
				'default'     => CN_Deliveries_Settings::default_api_url(),
				'placeholder' => 'https://',
				'css'         => 'min-width:350px;',
			),
			array(
				'title'     => __( 'API key', 'cn-deliveries' ),
				'desc_tip'  => __( 'Starts with cnd_. Find it in the CN Deliveries client portal.', 'cn-deliveries' ),
				'id'        => CN_Deliveries_Settings::OPTION_API_KEY,
				'type'      => 'cn_deliveries_api_key',
				'is_option' => false,
			),
			array(
				'title'     => __( 'Connection', 'cn-deliveries' ),
				'id'        => 'cn_deliveries_connection',
				'type'      => 'cn_deliveries_connection',
				'is_option' => false,
			),
			array(
				'type' => 'sectionend',
				'id'   => 'cn_deliveries_connection_options',
			),
			array(
				'title' => __( 'Sending orders', 'cn-deliveries' ),
				'type'  => 'title',
				'id'    => 'cn_deliveries_sending_options',
			),
			array(
				'title'    => __( 'Send automatically when the order is', 'cn-deliveries' ),
				'desc_tip' => __( 'Orders with the CN Deliveries shipping method are sent when they reach one of these statuses. Any other order can be sent with the "Send to CN Deliveries" button on the order page.', 'cn-deliveries' ),
				'id'       => CN_Deliveries_Settings::OPTION_SEND_STATUSES,
				'type'     => 'multiselect',
				'class'    => 'wc-enhanced-select',
				'css'      => 'min-width:350px;',
				'options'  => $statuses,
				'default'  => array( 'processing' ),
			),
			array(
				'title'    => __( 'Cash on delivery payment methods', 'cn-deliveries' ),
				'desc_tip' => __( 'For orders paid with these methods the courier collects the order total from the customer. Other orders are sent as prepaid.', 'cn-deliveries' ),
				'id'       => CN_Deliveries_Settings::OPTION_COD_GATEWAYS,
				'type'     => 'multiselect',
				'class'    => 'wc-enhanced-select',
				'css'      => 'min-width:350px;',
				'options'  => self::gateway_options(),
				'default'  => array( 'cod' ),
			),
			array(
				'type' => 'sectionend',
				'id'   => 'cn_deliveries_sending_options',
			),
			array(
				'title' => __( 'Order status updates', 'cn-deliveries' ),
				'type'  => 'title',
				'desc'  => __( 'Every CN Deliveries status change adds a private note to the order. Choose the order status to set for these events.', 'cn-deliveries' ),
				'id'    => 'cn_deliveries_mapping_options',
			),
			array(
				'title'   => __( 'Delivered', 'cn-deliveries' ),
				'id'      => CN_Deliveries_Settings::OPTION_STATUS_DELIVERED,
				'type'    => 'select',
				'class'   => 'wc-enhanced-select',
				'options' => $no_change,
				'default' => 'completed',
			),
			array(
				'title'    => __( 'Picked up by the courier', 'cn-deliveries' ),
				'desc_tip' => __( 'WooCommerce has no "Shipped" status, so by default only a note is added. A status chosen here is set once, the first time the parcel is with the courier.', 'cn-deliveries' ),
				'id'       => CN_Deliveries_Settings::OPTION_STATUS_PICKED_UP,
				'type'     => 'select',
				'class'    => 'wc-enhanced-select',
				'options'  => $no_change,
				'default'  => '',
			),
			array(
				'title'   => __( 'Returned to the shop', 'cn-deliveries' ),
				'id'      => CN_Deliveries_Settings::OPTION_STATUS_RETURNED,
				'type'    => 'select',
				'class'   => 'wc-enhanced-select',
				'options' => $no_change,
				'default' => '',
			),
			array(
				'type' => 'sectionend',
				'id'   => 'cn_deliveries_mapping_options',
			),
		);
	}

	/**
	 * Prints the tab.
	 */
	public static function output() {
		WC_Admin_Settings::output_fields( self::get_fields() );
	}

	/**
	 * Saves the tab, then calls /connect when a key is set.
	 */
	public static function save() {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			return;
		}
		$old_url = CN_Deliveries_Settings::api_url();
		$old_key = CN_Deliveries_Settings::api_key();

		WC_Admin_Settings::save_fields( self::get_fields() );

		// The key field is always shown empty; an empty field keeps the saved key.
		$typed_key = isset( $_POST[ CN_Deliveries_Settings::OPTION_API_KEY ] ) ? self::sanitize_key_value( wp_unslash( $_POST[ CN_Deliveries_Settings::OPTION_API_KEY ] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- WooCommerce checked the woocommerce-settings nonce before this action; sanitized by sanitize_key_value().
		if ( '' !== $typed_key ) {
			update_option( CN_Deliveries_Settings::OPTION_API_KEY, $typed_key, false );
		}

		$url = CN_Deliveries_Settings::api_url();
		$key = CN_Deliveries_Settings::api_key();
		if ( $url !== $old_url || $key !== $old_key || '' === $key ) {
			CN_Deliveries_Settings::forget_connection();
		}
		if ( '' === $key ) {
			return;
		}
		if ( '' === $url ) {
			WC_Admin_Settings::add_error( __( 'Fill in the CN Deliveries address.', 'cn-deliveries' ) );
			return;
		}

		$result = self::connect( new CN_Deliveries_API( $url, $key ), false );
		if ( is_wp_error( $result ) ) {
			/* translators: %s: error message */
			WC_Admin_Settings::add_error( sprintf( __( 'Could not connect to CN Deliveries: %s', 'cn-deliveries' ), $result->get_error_message() ) );
			return;
		}
		CN_Deliveries_Settings::store_connection( $result['name'], $result['secret'] );
		/* translators: %s: client name */
		WC_Admin_Settings::add_message( sprintf( __( 'Connected to CN Deliveries as %s.', 'cn-deliveries' ), $result['name'] ) );
	}

	/**
	 * Sanitizes the address field.
	 *
	 * @param mixed $value Value.
	 * @return string
	 */
	public static function sanitize_url( $value ) {
		return esc_url_raw( CN_Deliveries_Settings::normalize_url( $value ), array( 'http', 'https' ) );
	}

	/**
	 * Sanitizes the API key field.
	 *
	 * @param mixed $value Value.
	 * @return string
	 */
	public static function sanitize_key_value( $value ) {
		return trim( sanitize_text_field( is_scalar( $value ) ? (string) $value : '' ) );
	}

	/**
	 * API key row. The saved key is never printed: the field is always empty and only the last
	 * characters of the saved key are shown.
	 *
	 * @param array $field Field.
	 */
	public static function output_api_key_field( $field ) {
		$saved = CN_Deliveries_Settings::api_key();
		$id    = isset( $field['id'] ) ? $field['id'] : CN_Deliveries_Settings::OPTION_API_KEY;
		?>
		<tr valign="top">
			<th scope="row" class="titledesc">
				<label for="<?php echo esc_attr( $id ); ?>"><?php echo esc_html( isset( $field['title'] ) ? $field['title'] : '' ); ?></label>
				<?php
				if ( ! empty( $field['desc_tip'] ) && function_exists( 'wc_help_tip' ) ) {
					echo wc_help_tip( $field['desc_tip'] ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- wc_help_tip() escapes the text.
				}
				?>
			</th>
			<td class="forminp forminp-password">
				<input type="password" name="<?php echo esc_attr( $id ); ?>" id="<?php echo esc_attr( $id ); ?>" value="" placeholder="cnd_" autocomplete="new-password" style="min-width:350px;" />
				<?php if ( '' !== $saved ) : ?>
					<p class="description">
						<?php
						/* translators: %s: last four characters of the saved API key */
						printf( esc_html__( 'A key ending in …%s is saved. Leave the field empty to keep it.', 'cn-deliveries' ), '<code>' . esc_html( substr( $saved, -4 ) ) . '</code>' );
						?>
					</p>
				<?php endif; ?>
			</td>
		</tr>
		<?php
	}

	/**
	 * Connection row: "Test connection" button, state and the status endpoint address.
	 *
	 * @param array $field Field.
	 */
	public static function output_connection_field( $field ) {
		$client_name = CN_Deliveries_Settings::client_name();
		$connected   = '' !== $client_name && '' !== CN_Deliveries_Settings::webhook_secret();
		?>
		<tr valign="top">
			<th scope="row" class="titledesc"><?php echo esc_html( isset( $field['title'] ) ? $field['title'] : '' ); ?></th>
			<td class="forminp">
				<button type="button" class="button" id="cn-deliveries-test-connection"><?php esc_html_e( 'Test connection', 'cn-deliveries' ); ?></button>
				<span id="cn-deliveries-test-result" role="status" aria-live="polite" style="margin-left:8px;"></span>
				<p class="description">
					<?php
					if ( $connected ) {
						/* translators: %s: client name */
						printf( esc_html__( 'Connected as %s.', 'cn-deliveries' ), '<strong>' . esc_html( $client_name ) . '</strong>' );
					} else {
						esc_html_e( 'Not connected yet. Save the settings with an API key or press "Test connection".', 'cn-deliveries' );
					}
					?>
				</p>
				<p class="description">
					<?php
					/* translators: %s: URL of the status endpoint */
					printf( esc_html__( 'Status updates are received at %s', 'cn-deliveries' ), '<code>' . esc_html( CN_Deliveries_Webhook::url() ) . '</code>' );
					?>
				</p>
			</td>
		</tr>
		<?php
	}

	/**
	 * AJAX "Test connection": GET /me, then POST /connect, with the address and key typed in the form.
	 */
	public static function ajax_test_connection() {
		check_ajax_referer( self::NONCE_ACTION, 'nonce' );
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_send_json_error( array( 'message' => __( 'You are not allowed to do this.', 'cn-deliveries' ) ), 403 );
		}

		$credentials = self::test_credentials(
			isset( $_POST['url'] ) ? self::sanitize_url( wp_unslash( $_POST['url'] ) ) : '', // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- sanitized by sanitize_url().
			isset( $_POST['key'] ) ? self::sanitize_key_value( wp_unslash( $_POST['key'] ) ) : '' // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- sanitized by sanitize_key_value().
		);
		if ( is_wp_error( $credentials ) ) {
			wp_send_json_error( array( 'message' => $credentials->get_error_message() ) );
		}
		$url = $credentials['url'];
		$key = $credentials['key'];

		$result = self::connect( new CN_Deliveries_API( $url, $key ), true );
		if ( is_wp_error( $result ) ) {
			wp_send_json_error( array( 'message' => $result->get_error_message() ) );
		}

		/* translators: %s: client name */
		$message = sprintf( __( 'Connected to CN Deliveries as %s.', 'cn-deliveries' ), $result['name'] );
		if ( CN_Deliveries_Settings::api_url() === $url && CN_Deliveries_Settings::api_key() === $key ) {
			CN_Deliveries_Settings::store_connection( $result['name'], $result['secret'] );
		} else {
			$message .= ' ' . __( 'Save the settings to start using this key.', 'cn-deliveries' );
		}
		wp_send_json_success( array( 'message' => $message ) );
	}

	/**
	 * Address and key for "Test connection". An empty address means the saved one. The saved key is used
	 * only with the saved address, so it is never sent to an address that was typed but not saved.
	 *
	 * @param string $typed_url Sanitized address from the form.
	 * @param string $typed_key Sanitized key from the form.
	 * @return array|WP_Error array( url, key ).
	 */
	public static function test_credentials( $typed_url, $typed_key ) {
		$saved_url = CN_Deliveries_Settings::api_url();
		$url       = '' !== $typed_url ? $typed_url : $saved_url;
		if ( '' === $url ) {
			return new WP_Error( 'cn_deliveries_no_address', __( 'Fill in the CN Deliveries address.', 'cn-deliveries' ) );
		}

		$key = $typed_key;
		if ( '' === $key ) {
			if ( $url !== $saved_url ) {
				return new WP_Error( 'cn_deliveries_key_needed', __( 'Type the API key to test a different address.', 'cn-deliveries' ) );
			}
			$key = CN_Deliveries_Settings::api_key();
		}
		if ( '' === $key ) {
			return new WP_Error( 'cn_deliveries_no_key', __( 'Fill in the API key.', 'cn-deliveries' ) );
		}
		return array(
			'url' => $url,
			'key' => $key,
		);
	}

	/**
	 * Loads the script on the tab.
	 *
	 * @param string $hook_suffix Admin page.
	 */
	public static function enqueue_scripts( $hook_suffix ) {
		$tab = isset( $_GET['tab'] ) ? sanitize_key( wp_unslash( $_GET['tab'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- only selects the page.
		if ( 'woocommerce_page_wc-settings' !== $hook_suffix || self::TAB !== $tab ) {
			return;
		}
		wp_enqueue_script( 'cn-deliveries-admin', CN_DELIVERIES_URL . 'assets/js/cn-deliveries-admin.js', array( 'jquery' ), CN_DELIVERIES_VERSION, true );
		wp_localize_script(
			'cn-deliveries-admin',
			'cnDeliveriesAdmin',
			array(
				'ajaxUrl' => admin_url( 'admin-ajax.php' ),
				'action'  => self::AJAX_ACTION,
				'nonce'   => wp_create_nonce( self::NONCE_ACTION ),
				'i18n'    => array(
					'checking' => __( 'Checking…', 'cn-deliveries' ),
					'failed'   => __( 'The check failed. Try again.', 'cn-deliveries' ),
				),
			)
		);
	}

	/**
	 * Calls CN Deliveries and returns the client name and webhook secret.
	 *
	 * @param CN_Deliveries_API $api     Client.
	 * @param bool              $call_me Whether to call GET /me first.
	 * @return array|WP_Error array( name, secret ).
	 */
	private static function connect( CN_Deliveries_API $api, $call_me ) {
		$name = '';
		if ( $call_me ) {
			$me = $api->me();
			if ( is_wp_error( $me ) ) {
				return $me;
			}
			$name = isset( $me['client']['name'] ) && is_string( $me['client']['name'] ) ? $me['client']['name'] : '';
		}

		$connected = $api->connect();
		if ( is_wp_error( $connected ) ) {
			return $connected;
		}
		$secret = isset( $connected['webhookSecret'] ) && is_string( $connected['webhookSecret'] ) ? trim( $connected['webhookSecret'] ) : '';
		if ( isset( $connected['client']['name'] ) && is_string( $connected['client']['name'] ) && '' !== $connected['client']['name'] ) {
			$name = $connected['client']['name'];
		}
		if ( '' === $secret ) {
			return new WP_Error( 'cn_deliveries_bad_response', __( 'CN Deliveries sent an answer that could not be read.', 'cn-deliveries' ) );
		}
		return array(
			'name'   => sanitize_text_field( $name ),
			'secret' => $secret,
		);
	}

	/**
	 * Order statuses without the "wc-" prefix.
	 *
	 * @return array<string, string>
	 */
	private static function order_status_options() {
		$options = array();
		foreach ( wc_get_order_statuses() as $slug => $label ) {
			$slug = CN_Deliveries_Status_Map::clean_order_status( $slug );
			if ( '' !== $slug && 'checkout-draft' !== $slug ) {
				$options[ $slug ] = $label;
			}
		}
		return $options;
	}

	/**
	 * Payment methods of the shop.
	 *
	 * @return array<string, string>
	 */
	private static function gateway_options() {
		$options = array();
		if ( function_exists( 'WC' ) && WC()->payment_gateways() ) {
			foreach ( WC()->payment_gateways()->payment_gateways() as $id => $gateway ) {
				$title          = method_exists( $gateway, 'get_method_title' ) ? $gateway->get_method_title() : '';
				$options[ $id ] = '' !== $title ? wp_strip_all_tags( $title ) : $id;
			}
		}
		if ( ! isset( $options['cod'] ) ) {
			$options['cod'] = __( 'Cash on delivery', 'cn-deliveries' );
		}
		return $options;
	}
}
