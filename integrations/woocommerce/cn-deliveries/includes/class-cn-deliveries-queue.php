<?php
/**
 * Background sending and cancelling with Action Scheduler (bundled with WooCommerce).
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Order status hooks and Action Scheduler jobs.
 */
final class CN_Deliveries_Queue {

	const GROUP       = 'cn-deliveries';
	const HOOK_SEND   = 'cn_deliveries_send_order';
	const HOOK_CANCEL = 'cn_deliveries_cancel_order';
	const HOOK_UPDATE = 'cn_deliveries_update_order';

	/**
	 * Seconds a change waits, so an order edited in several steps is sent once.
	 */
	const UPDATE_DELAY = MINUTE_IN_SECONDS;

	/**
	 * Delay before the next try, by the number of the try that failed. No entry: stop trying.
	 *
	 * @return array<int, int>
	 */
	public static function retry_delays() {
		return array(
			1 => 5 * MINUTE_IN_SECONDS,
			2 => 30 * MINUTE_IN_SECONDS,
			3 => 2 * HOUR_IN_SECONDS,
		);
	}

	/**
	 * Registers the hooks.
	 */
	public static function init() {
		add_action( 'woocommerce_order_status_changed', array( __CLASS__, 'on_status_changed' ), 20, 4 );
		add_action( 'woocommerce_order_status_cancelled', array( __CLASS__, 'on_cancelled' ), 20, 2 );
		add_action( 'woocommerce_update_order', array( __CLASS__, 'on_updated' ), 20, 2 );
		add_action( self::HOOK_UPDATE, array( __CLASS__, 'run_update' ), 10, 2 );
		add_action( self::HOOK_SEND, array( __CLASS__, 'run_send' ), 10, 2 );
		add_action( self::HOOK_CANCEL, array( __CLASS__, 'run_cancel' ), 10, 2 );
	}

	/**
	 * Queues orders with the CN Deliveries shipping method when they reach a send status.
	 * Only queues: the request runs in the background, so checkout is never slowed or broken.
	 *
	 * @param int           $order_id Order id.
	 * @param string        $from     Old status.
	 * @param string        $to       New status.
	 * @param WC_Order|null $order    Order.
	 */
	public static function on_status_changed( $order_id, $from, $to, $order = null ) {
		try {
			if ( ! in_array( CN_Deliveries_Status_Map::clean_order_status( $to ), CN_Deliveries_Settings::send_statuses(), true ) ) {
				return;
			}
			$order = $order instanceof WC_Order ? $order : CN_Deliveries_Orders::get_order( $order_id );
			if ( ! $order || CN_Deliveries_Orders::is_sent( $order ) || ! CN_Deliveries_Orders::uses_cn_shipping( $order ) ) {
				return;
			}
			self::enqueue_send( $order->get_id() );
		} catch ( \Throwable $e ) {
			CN_Deliveries_Orders::log( sprintf( 'Order %d not queued: %s', (int) $order_id, $e->getMessage() ) );
		}
	}

	/**
	 * Queues the cancel request when a sent order is cancelled. It runs in the background, so whoever
	 * cancels (shop or customer) never waits for CN Deliveries.
	 *
	 * @param int           $order_id Order id.
	 * @param WC_Order|null $order    Order.
	 */
	public static function on_cancelled( $order_id, $order = null ) {
		try {
			$order = $order instanceof WC_Order ? $order : CN_Deliveries_Orders::get_order( $order_id );
			if ( ! $order || ! CN_Deliveries_Orders::is_sent( $order ) || ! function_exists( 'as_enqueue_async_action' ) ) {
				return;
			}
			if ( ! self::is_queued( self::HOOK_CANCEL, $order->get_id() ) ) {
				as_enqueue_async_action( self::HOOK_CANCEL, self::args( $order->get_id(), 1 ), self::GROUP );
			}
		} catch ( \Throwable $e ) {
			CN_Deliveries_Orders::log( sprintf( 'Order %d cancel not queued: %s', (int) $order_id, $e->getMessage() ) );
		}
	}

	/**
	 * Queues the change of an order that was already sent. Runs on every save of an order, most of which change nothing
	 * about the delivery.
	 *
	 * @param int           $order_id Order id.
	 * @param WC_Order|null $order    Order.
	 */
	public static function on_updated( $order_id, $order = null ) {
		try {
			$order = $order instanceof WC_Order ? $order : CN_Deliveries_Orders::get_order( $order_id );
			if ( ! $order || ! function_exists( 'as_schedule_single_action' ) || ! CN_Deliveries_Orders::has_changes( $order ) || self::is_waiting( self::HOOK_UPDATE, $order->get_id() ) ) {
				return;
			}
			as_schedule_single_action( time() + self::UPDATE_DELAY, self::HOOK_UPDATE, self::args( $order->get_id(), 1 ), self::GROUP );
		} catch ( \Throwable $e ) {
			CN_Deliveries_Orders::log( sprintf( 'Order %d change not queued: %s', (int) $order_id, $e->getMessage() ) );
		}
	}

	/**
	 * Queues sending of one order (no-op when it is already queued).
	 *
	 * @param int $order_id Order id.
	 * @return bool True when the order is queued.
	 */
	public static function enqueue_send( $order_id ) {
		$order_id = absint( $order_id );
		if ( ! $order_id || ! function_exists( 'as_enqueue_async_action' ) ) {
			return false;
		}
		if ( ! self::is_queued( self::HOOK_SEND, $order_id ) ) {
			as_enqueue_async_action( self::HOOK_SEND, self::args( $order_id, 1 ), self::GROUP );
		}
		return true;
	}

	/**
	 * True when a job of this kind is pending for the order.
	 *
	 * @param string $hook     Job hook.
	 * @param int    $order_id Order id.
	 * @return bool
	 */
	public static function is_queued( $hook, $order_id ) {
		if ( ! function_exists( 'as_has_scheduled_action' ) ) {
			return false;
		}
		$attempts = count( self::retry_delays() ) + 1;
		for ( $attempt = 1; $attempt <= $attempts; $attempt++ ) {
			if ( as_has_scheduled_action( $hook, self::args( $order_id, $attempt ), self::GROUP ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * True when a job of this kind has yet to start: one already running may have read the order before its last change.
	 *
	 * @param string $hook     Job hook.
	 * @param int    $order_id Order id.
	 * @return bool
	 */
	private static function is_waiting( $hook, $order_id ) {
		$attempts = count( self::retry_delays() ) + 1;
		for ( $attempt = 1; $attempt <= $attempts; $attempt++ ) {
			if ( is_int( as_next_scheduled_action( $hook, self::args( $order_id, $attempt ), self::GROUP ) ) ) {
				return true;
			}
		}
		return false;
	}

	/**
	 * Job: tell CN Deliveries about a change to a sent order (first try and retries).
	 *
	 * @param int $order_id Order id.
	 * @param int $attempt  Number of this try, from 1.
	 */
	public static function run_update( $order_id, $attempt = 1 ) {
		$order   = CN_Deliveries_Orders::get_order( $order_id );
		$attempt = max( 1, (int) $attempt );
		if ( ! $order || ! CN_Deliveries_Orders::has_changes( $order ) ) {
			return;
		}
		try {
			$result = CN_Deliveries_Orders::update( $order );
		} catch ( \Throwable $e ) {
			$result = new WP_Error( 'cn_deliveries_exception', $e->getMessage(), array( 'retryable' => false ) );
		}
		if ( true !== $result ) {
			CN_Deliveries_Orders::record_update_error( $order, $result, self::schedule_retry( self::HOOK_UPDATE, $order->get_id(), $attempt, $result ) );
		}
	}

	/**
	 * Job: send one order. On a temporary failure it schedules the next try (5 min, 30 min, 2 h), then stops
	 * and leaves the error on the order.
	 *
	 * @param int $order_id Order id.
	 * @param int $attempt  Number of this try, from 1.
	 */
	public static function run_send( $order_id, $attempt = 1 ) {
		$order   = CN_Deliveries_Orders::get_order( $order_id );
		$attempt = max( 1, (int) $attempt );
		if ( ! $order || CN_Deliveries_Orders::is_sent( $order ) || ! CN_Deliveries_Orders::can_send( $order ) ) {
			return;
		}

		try {
			$result = CN_Deliveries_Orders::send( $order );
		} catch ( \Throwable $e ) {
			$result = new WP_Error( 'cn_deliveries_exception', $e->getMessage(), array( 'retryable' => false ) );
		}
		if ( true === $result ) {
			return;
		}

		CN_Deliveries_Orders::record_send_error( $order, $result, self::schedule_retry( self::HOOK_SEND, $order->get_id(), $attempt, $result ) );
	}

	/**
	 * Job: cancel the shipment of a cancelled order (first try and retries).
	 *
	 * @param int $order_id Order id.
	 * @param int $attempt  Number of this try, from 1.
	 */
	public static function run_cancel( $order_id, $attempt = 1 ) {
		$order = CN_Deliveries_Orders::get_order( $order_id );
		if ( ! $order || 'cancelled' !== $order->get_status() ) {
			return;
		}
		self::cancel_now( $order, max( 1, (int) $attempt ) );
	}

	/**
	 * Cancels the shipment; keeps the outcome as a note and schedules a retry for temporary errors.
	 *
	 * @param WC_Order $order   Order.
	 * @param int      $attempt Number of this try, from 1.
	 */
	private static function cancel_now( WC_Order $order, $attempt ) {
		try {
			$result = CN_Deliveries_Orders::cancel( $order );
		} catch ( \Throwable $e ) {
			$result = new WP_Error( 'cn_deliveries_exception', $e->getMessage(), array( 'retryable' => false ) );
		}
		if ( true === $result ) {
			return;
		}
		CN_Deliveries_Orders::record_cancel_error( $order, $result, self::schedule_retry( self::HOOK_CANCEL, $order->get_id(), $attempt, $result ) );
	}

	/**
	 * Schedules the next try for a temporary error.
	 *
	 * @param string   $hook     Job hook.
	 * @param int      $order_id Order id.
	 * @param int      $attempt  Try that failed.
	 * @param WP_Error $error    Error.
	 * @return int Seconds until the next try, 0 when there is none.
	 */
	private static function schedule_retry( $hook, $order_id, $attempt, $error ) {
		$delays = self::retry_delays();
		if ( ! CN_Deliveries_API::is_retryable( $error ) || ! isset( $delays[ $attempt ] ) || ! function_exists( 'as_schedule_single_action' ) ) {
			return 0;
		}
		as_schedule_single_action( time() + $delays[ $attempt ], $hook, self::args( $order_id, $attempt + 1 ), self::GROUP );
		return $delays[ $attempt ];
	}

	/**
	 * Job arguments (passed to the callbacks as order id, attempt).
	 *
	 * @param int $order_id Order id.
	 * @param int $attempt  Try number.
	 * @return array
	 */
	private static function args( $order_id, $attempt ) {
		return array(
			'order_id' => (int) $order_id,
			'attempt'  => (int) $attempt,
		);
	}
}
