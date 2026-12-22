<?php
/**
 * Shop orders and CN Deliveries shipments: send, refresh, cancel, store tracking and status.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Order operations. Uses the WC_Order CRUD API only (works with HPOS and the posts table).
 */
final class CN_Deliveries_Orders {

	const SHIPPING_METHOD_ID = 'cn_deliveries';

	const META_TRACKING_NO   = '_cn_tracking_no';
	const META_TRACKING_URL  = '_cn_tracking_url';
	const META_STATUS        = '_cn_status';
	const META_STATUS_LABEL  = '_cn_status_label';
	const META_UPDATED_AT    = '_cn_updated_at';
	const META_ERROR         = '_cn_error';
	const META_PICKUP_MAPPED = '_cn_pickup_mapped';
	const META_SENT_HASH     = '_cn_sent_hash';

	/**
	 * Order statuses that are never sent.
	 */
	const NOT_SENDABLE = array( 'cancelled', 'refunded', 'failed', 'trash', 'draft', 'auto-draft', 'checkout-draft' );

	/**
	 * Loads a shop order (not a refund).
	 *
	 * @param int $order_id Order id.
	 * @return WC_Order|null
	 */
	public static function get_order( $order_id ) {
		$order = $order_id ? wc_get_order( absint( $order_id ) ) : false;
		return $order instanceof WC_Order ? $order : null;
	}

	/**
	 * True when the customer chose the CN Deliveries shipping method.
	 *
	 * @param WC_Order $order Order.
	 * @return bool
	 */
	public static function uses_cn_shipping( WC_Order $order ) {
		foreach ( $order->get_shipping_methods() as $item ) {
			if ( self::SHIPPING_METHOD_ID === $item->get_method_id() ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Stored tracking number, '' when the order was not sent.
	 *
	 * @param WC_Order $order Order.
	 * @return string
	 */
	public static function tracking_no( WC_Order $order ) {
		return (string) $order->get_meta( self::META_TRACKING_NO );
	}

	/**
	 * Stored public tracking link.
	 *
	 * @param WC_Order $order Order.
	 * @return string
	 */
	public static function tracking_url( WC_Order $order ) {
		return (string) $order->get_meta( self::META_TRACKING_URL );
	}

	/**
	 * True when the order already has a CN Deliveries tracking number.
	 *
	 * @param WC_Order $order Order.
	 * @return bool
	 */
	public static function is_sent( WC_Order $order ) {
		return '' !== self::tracking_no( $order );
	}

	/**
	 * True when the order status allows sending.
	 *
	 * @param WC_Order $order Order.
	 * @return bool
	 */
	public static function can_send( WC_Order $order ) {
		return ! in_array( $order->get_status(), self::NOT_SENDABLE, true );
	}

	/**
	 * Last send error, '' when none.
	 *
	 * @param WC_Order $order Order.
	 * @return string
	 */
	public static function last_error( WC_Order $order ) {
		return (string) $order->get_meta( self::META_ERROR );
	}

	/**
	 * Stored status label in the language of a locale.
	 *
	 * @param WC_Order    $order  Order.
	 * @param string|null $locale Locale; the admin's language when null.
	 * @return string
	 */
	public static function status_label( WC_Order $order, $locale = null ) {
		$labels = json_decode( (string) $order->get_meta( self::META_STATUS_LABEL ), true );
		return CN_Deliveries_Status_Map::label( $labels, null === $locale ? self::admin_locale() : $locale, (string) $order->get_meta( self::META_STATUS ) );
	}

	/**
	 * Locale of the shop admin: the logged-in user's language in the admin, else the site language.
	 *
	 * @return string
	 */
	public static function admin_locale() {
		return ( is_admin() && is_user_logged_in() ) ? get_user_locale() : get_locale();
	}

	/**
	 * Plain order values for CN_Deliveries_Request_Builder.
	 *
	 * @param WC_Order $order Order.
	 * @return array
	 */
	public static function order_values( WC_Order $order ) {
		$items = array();
		foreach ( $order->get_items( 'line_item' ) as $item_id => $item ) {
			if ( ! $item instanceof WC_Order_Item_Product ) {
				continue;
			}
			$product = $item->get_product();
			if ( $product && $product->is_virtual() ) {
				continue;
			}
			$qty = (float) $item->get_quantity() + (float) $order->get_qty_refunded_for_item( $item_id );
			if ( $qty <= 0 ) {
				continue;
			}
			$items[] = array(
				'name'   => $item->get_name(),
				'qty'    => $qty,
				'weight' => $product ? $product->get_weight() : '',
			);
		}

		return array(
			'id'             => $order->get_id(),
			'number'         => $order->get_order_number(),
			'currency'       => $order->get_currency(),
			'total'          => $order->get_total(),
			'payment_method' => $order->get_payment_method(),
			'cod_methods'    => CN_Deliveries_Settings::cod_gateways(),
			'weight_unit'    => get_option( 'woocommerce_weight_unit', 'kg' ),
			'customer_note'  => $order->get_customer_note(),
			'items'          => $items,
			'shipping'       => array(
				'first_name' => $order->get_shipping_first_name(),
				'last_name'  => $order->get_shipping_last_name(),
				'company'    => $order->get_shipping_company(),
				'address_1'  => $order->get_shipping_address_1(),
				'address_2'  => $order->get_shipping_address_2(),
				'city'       => $order->get_shipping_city(),
				'state'      => self::state_name( $order->get_shipping_country(), $order->get_shipping_state() ),
				'phone'      => $order->get_shipping_phone(),
			),
			'billing'        => array(
				'first_name' => $order->get_billing_first_name(),
				'last_name'  => $order->get_billing_last_name(),
				'company'    => $order->get_billing_company(),
				'address_1'  => $order->get_billing_address_1(),
				'address_2'  => $order->get_billing_address_2(),
				'city'       => $order->get_billing_city(),
				'state'      => self::state_name( $order->get_billing_country(), $order->get_billing_state() ),
				'phone'      => $order->get_billing_phone(),
			),
		);
	}

	/**
	 * Creates the shipment at CN Deliveries and stores the tracking on the order.
	 * Does nothing when the order already has a tracking number.
	 *
	 * @param WC_Order $order Order.
	 * @return true|WP_Error
	 */
	public static function send( WC_Order $order ) {
		if ( self::is_sent( $order ) ) {
			return true;
		}

		$api    = new CN_Deliveries_API();
		$body   = CN_Deliveries_Request_Builder::build( self::order_values( $order ) );
		$result = $api->create_shipment( $body );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		$shipment = isset( $result['shipment'] ) && is_array( $result['shipment'] ) ? $result['shipment'] : array();
		if ( empty( $shipment['trackingNo'] ) || ! is_scalar( $shipment['trackingNo'] ) ) {
			return new WP_Error(
				'cn_deliveries_bad_response',
				__( 'CN Deliveries sent an answer that could not be read.', 'cn-deliveries' ),
				array(
					'status'    => 200,
					'retryable' => true,
				)
			);
		}

		$order->delete_meta_data( self::META_ERROR );
		$order->delete_meta_data( self::META_UPDATED_AT );
		$order->update_meta_data( self::META_SENT_HASH, self::hash( $body ) );
		self::apply_shipment( $order, $shipment, false );
		$order->add_order_note(
			/* translators: %s: tracking number */
			sprintf( __( 'Sent to CN Deliveries. Tracking number: %s', 'cn-deliveries' ), sanitize_text_field( (string) $shipment['trackingNo'] ) )
		);
		return true;
	}

	/**
	 * True when a sent order differs from what CN Deliveries was last told about it.
	 *
	 * @param WC_Order $order Order.
	 * @return bool
	 */
	public static function has_changes( WC_Order $order ) {
		return self::is_sent( $order ) && self::can_send( $order )
			&& ! CN_Deliveries_Status_Map::is_final( (string) $order->get_meta( self::META_STATUS ) )
			&& self::hash( CN_Deliveries_Request_Builder::build( self::order_values( $order ) ) ) !== (string) $order->get_meta( self::META_SENT_HASH );
	}

	/**
	 * Tells CN Deliveries how a sent order looks now. Until pickup the shipment follows it; after that their office decides.
	 *
	 * @param WC_Order $order Order.
	 * @return true|WP_Error
	 */
	public static function update( WC_Order $order ) {
		$api    = new CN_Deliveries_API();
		$body   = CN_Deliveries_Request_Builder::build( self::order_values( $order ) );
		$result = $api->update_shipment( self::tracking_no( $order ), $body );
		if ( is_wp_error( $result ) ) {
			return $result;
		}

		$order->update_meta_data( self::META_SENT_HASH, self::hash( $body ) );
		$order->delete_meta_data( self::META_ERROR );
		$order->save();

		$change = isset( $result['change'] ) ? $result['change'] : '';
		if ( 'applied' === $change ) {
			$order->add_order_note( __( 'The change was sent to CN Deliveries.', 'cn-deliveries' ) );
		} elseif ( 'review' === $change ) {
			$order->add_order_note( __( 'The parcel is already with the courier, so the change was not applied by itself. CN Deliveries was told about it; call them if it is urgent.', 'cn-deliveries' ) );
		}
		return true;
	}

	/**
	 * Keeps an error about a change on the order (meta and private note). Without a next try, the same version of the
	 * order is not sent again: the next change to it is.
	 *
	 * @param WC_Order $order    Order.
	 * @param WP_Error $error    Error.
	 * @param int      $retry_in Seconds until the next automatic try, 0 when none.
	 */
	public static function record_update_error( WC_Order $order, WP_Error $error, $retry_in = 0 ) {
		$message = self::error_text( $error );
		if ( $retry_in <= 0 ) {
			$order->update_meta_data( self::META_SENT_HASH, self::hash( CN_Deliveries_Request_Builder::build( self::order_values( $order ) ) ) );
		}
		/* translators: %s: error message */
		$note = sprintf( __( 'Could not send the change to CN Deliveries: %s', 'cn-deliveries' ), $message );
		if ( $retry_in > 0 ) {
			/* translators: %s: time such as "5 mins" */
			$note .= ' ' . sprintf( __( 'Trying again in %s.', 'cn-deliveries' ), human_time_diff( 0, $retry_in ) );
		}
		$order->update_meta_data( self::META_ERROR, $message );
		$order->save();
		$order->add_order_note( $note );
		self::log( sprintf( 'Order %d change not sent: %s', $order->get_id(), $message ) );
	}

	/**
	 * Fingerprint of a request body.
	 *
	 * @param array $body Request body.
	 * @return string
	 */
	private static function hash( array $body ) {
		return md5( (string) wp_json_encode( $body ) );
	}

	/**
	 * Keeps a send error on the order (meta and private note).
	 *
	 * @param WC_Order $order    Order.
	 * @param WP_Error $error    Error.
	 * @param int      $retry_in Seconds until the next automatic try, 0 when none.
	 */
	public static function record_send_error( WC_Order $order, WP_Error $error, $retry_in = 0 ) {
		$message = self::error_text( $error );
		$order->update_meta_data( self::META_ERROR, $message );
		$order->save();

		/* translators: %s: error message */
		$note = sprintf( __( 'Could not send the order to CN Deliveries: %s', 'cn-deliveries' ), $message );
		if ( $retry_in > 0 ) {
			/* translators: %s: time such as "5 mins" */
			$note .= ' ' . sprintf( __( 'Trying again in %s.', 'cn-deliveries' ), human_time_diff( 0, $retry_in ) );
		}
		$order->add_order_note( $note );
		self::log( sprintf( 'Order %d not sent: %s', $order->get_id(), $message ) );
	}

	/**
	 * Reads the shipment again from CN Deliveries and applies it.
	 *
	 * @param WC_Order $order Order.
	 * @return string|WP_Error "updated" or "ignored" (nothing new).
	 */
	public static function refresh( WC_Order $order ) {
		$tracking_no = self::tracking_no( $order );
		if ( '' === $tracking_no ) {
			return new WP_Error( 'cn_deliveries_not_sent', __( 'This order was not sent to CN Deliveries yet.', 'cn-deliveries' ) );
		}

		$api    = new CN_Deliveries_API();
		$result = $api->get_shipment( $tracking_no );
		if ( is_wp_error( $result ) ) {
			return $result;
		}
		if ( empty( $result['shipment'] ) || ! is_array( $result['shipment'] ) ) {
			return new WP_Error( 'cn_deliveries_bad_response', __( 'CN Deliveries sent an answer that could not be read.', 'cn-deliveries' ) );
		}
		return self::apply_shipment( $order, $result['shipment'], true );
	}

	/**
	 * Cancels the shipment at CN Deliveries after the shop cancelled the order.
	 *
	 * @param WC_Order $order Order.
	 * @return true|WP_Error True when done or nothing to do (a 409 adds its note and returns true).
	 */
	public static function cancel( WC_Order $order ) {
		$tracking_no = self::tracking_no( $order );
		if ( '' === $tracking_no || CN_Deliveries_Status_Map::is_final( (string) $order->get_meta( self::META_STATUS ) ) ) {
			return true;
		}

		$api    = new CN_Deliveries_API();
		$result = $api->cancel_shipment( $tracking_no );

		if ( is_wp_error( $result ) ) {
			if ( 409 === CN_Deliveries_API::http_status( $result ) ) {
				$order->add_order_note(
					/* translators: %s: tracking number */
					sprintf( __( 'CN Deliveries shipment %s was not cancelled: the parcel is already with the courier. Contact CN Deliveries.', 'cn-deliveries' ), $tracking_no )
				);
				return true;
			}
			return $result;
		}

		if ( isset( $result['shipment'] ) && is_array( $result['shipment'] ) ) {
			self::apply_shipment( $order, $result['shipment'], false );
		}
		/* translators: %s: tracking number */
		$order->add_order_note( sprintf( __( 'CN Deliveries shipment %s was cancelled.', 'cn-deliveries' ), $tracking_no ) );
		return true;
	}

	/**
	 * Keeps a cancel error as a private note.
	 *
	 * @param WC_Order $order    Order.
	 * @param WP_Error $error    Error.
	 * @param int      $retry_in Seconds until the next automatic try, 0 when none.
	 */
	public static function record_cancel_error( WC_Order $order, WP_Error $error, $retry_in = 0 ) {
		$message = self::error_text( $error );
		/* translators: 1: tracking number, 2: error message */
		$note = sprintf( __( 'Could not cancel CN Deliveries shipment %1$s: %2$s', 'cn-deliveries' ), self::tracking_no( $order ), $message );
		if ( $retry_in > 0 ) {
			/* translators: %s: time such as "5 mins" */
			$note .= ' ' . sprintf( __( 'Trying again in %s.', 'cn-deliveries' ), human_time_diff( 0, $retry_in ) );
		}
		$order->add_order_note( $note );
		self::log( sprintf( 'Order %d not cancelled: %s', $order->get_id(), $message ) );
	}

	/**
	 * Stores a shipment on the order, adds the status note and applies the status mapping.
	 * A shipment older than (or as old as) the stored one is ignored.
	 *
	 * @param WC_Order $order    Order.
	 * @param array    $shipment Shipment from the API or a status push.
	 * @param bool     $add_note Whether to add the private status note.
	 * @return string "updated" or "ignored".
	 */
	public static function apply_shipment( WC_Order $order, array $shipment, $add_note = true ) {
		$stored_at = (string) $order->get_meta( self::META_UPDATED_AT );
		$new_at    = isset( $shipment['updatedAt'] ) && is_string( $shipment['updatedAt'] ) ? $shipment['updatedAt'] : '';
		if ( '' !== $stored_at && ! CN_Deliveries_Status_Map::is_newer( $new_at, $stored_at ) ) {
			return 'ignored';
		}

		$status = isset( $shipment['status'] ) && is_string( $shipment['status'] ) ? strtoupper( sanitize_key( $shipment['status'] ) ) : '';

		$tracking_no = isset( $shipment['trackingNo'] ) && is_scalar( $shipment['trackingNo'] ) ? sanitize_text_field( (string) $shipment['trackingNo'] ) : '';
		if ( '' !== $tracking_no ) {
			$order->update_meta_data( self::META_TRACKING_NO, $tracking_no );
		}
		if ( ! empty( $shipment['trackingUrl'] ) && is_string( $shipment['trackingUrl'] ) ) {
			$order->update_meta_data( self::META_TRACKING_URL, esc_url_raw( $shipment['trackingUrl'], array( 'http', 'https' ) ) );
		}
		if ( '' !== $status ) {
			$order->update_meta_data( self::META_STATUS, $status );
		}
		if ( isset( $shipment['statusLabel'] ) && is_array( $shipment['statusLabel'] ) ) {
			$order->update_meta_data( self::META_STATUS_LABEL, self::labels_json( $shipment['statusLabel'] ) );
		}
		if ( '' !== $new_at ) {
			$order->update_meta_data( self::META_UPDATED_AT, sanitize_text_field( $new_at ) );
		}

		$note = '';
		if ( $add_note && '' !== $status ) {
			$locale = self::admin_locale();
			$label  = CN_Deliveries_Status_Map::label( isset( $shipment['statusLabel'] ) ? $shipment['statusLabel'] : null, $locale, $status );
			$reason = CN_Deliveries_Status_Map::label(
				isset( $shipment['reasonLabel'] ) ? $shipment['reasonLabel'] : null,
				$locale,
				isset( $shipment['reason'] ) && is_string( $shipment['reason'] ) ? $shipment['reason'] : ''
			);
			if ( '' !== $reason ) {
				/* translators: 1: status, 2: reason */
				$note = sprintf( __( 'CN Deliveries status: %1$s (%2$s).', 'cn-deliveries' ), $label, $reason );
			} else {
				/* translators: %s: status */
				$note = sprintf( __( 'CN Deliveries status: %s.', 'cn-deliveries' ), $label );
			}
			if ( 'DELIVERED' === $status && ! empty( $shipment['receivedBy'] ) && is_string( $shipment['receivedBy'] ) ) {
				/* translators: %s: name of the person who received the parcel */
				$note .= ' ' . sprintf( __( 'Received by: %s.', 'cn-deliveries' ), $shipment['receivedBy'] );
			}
			$note = sanitize_text_field( $note );
		}

		$pickup_mapped = 'yes' === $order->get_meta( self::META_PICKUP_MAPPED );
		$target        = CN_Deliveries_Status_Map::target_status( $status, CN_Deliveries_Settings::mapping(), $pickup_mapped );
		if ( CN_Deliveries_Status_Map::is_after_pickup( $status ) && ! $pickup_mapped ) {
			$order->update_meta_data( self::META_PICKUP_MAPPED, 'yes' );
		}

		$order_statuses = wc_get_order_statuses();
		if ( '' !== $target && $target !== $order->get_status() && isset( $order_statuses[ 'wc-' . $target ] ) ) {
			$order->set_status( $target, $note );
			$order->save();
		} else {
			$order->save();
			if ( '' !== $note ) {
				$order->add_order_note( $note );
			}
		}
		return 'updated';
	}

	/**
	 * Finds the order of a pushed shipment: by externalRef, else by the stored tracking number.
	 * Only an order that was sent from this shop and stores the same tracking number is accepted,
	 * so a push for another copy of the shop (same key, order ids restarted) never changes an order here.
	 *
	 * @param array $shipment Shipment.
	 * @return WC_Order|null
	 */
	public static function find_for_shipment( array $shipment ) {
		$ref         = isset( $shipment['externalRef'] ) && is_scalar( $shipment['externalRef'] ) ? trim( (string) $shipment['externalRef'] ) : '';
		$tracking_no = isset( $shipment['trackingNo'] ) && is_scalar( $shipment['trackingNo'] ) ? trim( (string) $shipment['trackingNo'] ) : '';
		if ( '' === $tracking_no ) {
			return null;
		}

		if ( '' !== $ref && ctype_digit( $ref ) ) {
			$order = self::get_order( (int) $ref );
			if ( $order && self::tracking_no( $order ) === $tracking_no ) {
				return $order;
			}
		}

		// phpcs:disable WordPress.DB.SlowDBQuery
		$ids = wc_get_orders(
			array(
				'type'       => 'shop_order',
				'limit'      => 1,
				'return'     => 'ids',
				'meta_key'   => self::META_TRACKING_NO,
				'meta_value' => $tracking_no,
				'meta_query' => array(
					array(
						'key'   => self::META_TRACKING_NO,
						'value' => $tracking_no,
					),
				),
			)
		);
		// phpcs:enable WordPress.DB.SlowDBQuery
		if ( empty( $ids ) ) {
			return null;
		}
		$order = self::get_order( (int) reset( $ids ) );
		return ( $order && self::tracking_no( $order ) === $tracking_no ) ? $order : null;
	}

	/**
	 * Writes to the WooCommerce log (WooCommerce > Status > Logs, source cn-deliveries).
	 *
	 * @param string $message Message.
	 */
	public static function log( $message ) {
		if ( function_exists( 'wc_get_logger' ) ) {
			wc_get_logger()->warning( $message, array( 'source' => 'cn-deliveries' ) );
		}
	}

	/**
	 * Error message, cut to a sensible length.
	 *
	 * @param WP_Error $error Error.
	 * @return string
	 */
	private static function error_text( WP_Error $error ) {
		$message = sanitize_text_field( $error->get_error_message() );
		if ( '' === $message ) {
			$message = $error->get_error_code();
		}
		return CN_Deliveries_Request_Builder::cut( $message, 300 );
	}

	/**
	 * Labels as JSON (ro, ru, en). Quotes and backslashes are dropped so the JSON survives meta storage.
	 *
	 * @param array $labels Labels from the API.
	 * @return string
	 */
	private static function labels_json( array $labels ) {
		$clean = array();
		foreach ( array( 'ro', 'ru', 'en' ) as $lang ) {
			if ( isset( $labels[ $lang ] ) && is_string( $labels[ $lang ] ) ) {
				$clean[ $lang ] = str_replace( array( '"', '\\' ), '', sanitize_text_field( $labels[ $lang ] ) );
			}
		}
		return (string) wp_json_encode( (object) $clean, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
	}

	/**
	 * State name for a state code.
	 *
	 * @param string $country Country code.
	 * @param string $state   State code.
	 * @return string
	 */
	private static function state_name( $country, $state ) {
		if ( '' === (string) $state || ! function_exists( 'WC' ) || ! WC()->countries ) {
			return (string) $state;
		}
		$states = WC()->countries->get_states( $country );
		return is_array( $states ) && isset( $states[ $state ] ) ? html_entity_decode( (string) $states[ $state ], ENT_QUOTES, 'UTF-8' ) : (string) $state;
	}
}
