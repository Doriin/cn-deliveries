<?php
/**
 * "CN Deliveries" shipping method with a flat cost set by the shop. It does not call CN Deliveries.
 *
 * @package CN_Deliveries
 */

defined( 'ABSPATH' ) || exit;

/**
 * Shipping method for shipping zones.
 */
class CN_Deliveries_Shipping_Method extends WC_Shipping_Method {

	/**
	 * Flat cost.
	 *
	 * @var string
	 */
	public $cost = '';

	/**
	 * Constructor.
	 *
	 * @param int $instance_id Shipping method instance id.
	 */
	public function __construct( $instance_id = 0 ) {
		$this->id                 = CN_Deliveries_Orders::SHIPPING_METHOD_ID;
		$this->instance_id        = absint( $instance_id );
		$this->method_title       = __( 'CN Deliveries', 'cn-deliveries' );
		$this->method_description = __( 'Courier delivery by CN Deliveries. You set the price the customer pays; CN Deliveries does not calculate it at checkout.', 'cn-deliveries' );
		$this->supports           = array(
			'shipping-zones',
			'instance-settings',
			'instance-settings-modal',
		);
		$this->init();
	}

	/**
	 * Loads the settings.
	 */
	public function init() {
		$this->instance_form_fields = array(
			'title'      => array(
				'title'       => __( 'Title', 'cn-deliveries' ),
				'type'        => 'text',
				'description' => __( 'The name customers see at checkout.', 'cn-deliveries' ),
				'default'     => __( 'Courier delivery (CN Deliveries)', 'cn-deliveries' ),
				'desc_tip'    => true,
			),
			'tax_status' => array(
				'title'   => __( 'Tax status', 'cn-deliveries' ),
				'type'    => 'select',
				'class'   => 'wc-enhanced-select',
				'default' => 'taxable',
				'options' => array(
					'taxable' => __( 'Taxable', 'cn-deliveries' ),
					'none'    => __( 'None', 'cn-deliveries' ),
				),
			),
			'cost'       => array(
				'title'             => __( 'Cost', 'cn-deliveries' ),
				'type'              => 'text',
				'placeholder'       => '0',
				'description'       => __( 'Flat price the customer pays for delivery, without tax.', 'cn-deliveries' ),
				'default'           => '0',
				'desc_tip'          => true,
				'sanitize_callback' => array( $this, 'sanitize_cost' ),
			),
		);

		$this->title      = $this->get_option( 'title' );
		$this->tax_status = $this->get_option( 'tax_status' );
		$this->cost       = $this->get_option( 'cost' );

		add_action( 'woocommerce_update_options_shipping_' . $this->id, array( $this, 'process_admin_options' ) );
	}

	/**
	 * Keeps the cost a non-negative decimal number.
	 *
	 * @param string $value Value.
	 * @return string
	 */
	public function sanitize_cost( $value ) {
		$value = wc_format_decimal( trim( wp_strip_all_tags( (string) $value ) ) );
		if ( '' === $value || ! is_numeric( $value ) || (float) $value < 0 ) {
			return '0';
		}
		return $value;
	}

	/**
	 * Adds the flat rate.
	 *
	 * @param array $package Package.
	 */
	public function calculate_shipping( $package = array() ) {
		$cost = is_numeric( $this->cost ) ? (float) $this->cost : 0.0;
		$this->add_rate(
			array(
				'id'      => $this->get_rate_id(),
				'label'   => $this->title,
				'cost'    => $cost,
				'package' => $package,
			)
		);
	}
}
