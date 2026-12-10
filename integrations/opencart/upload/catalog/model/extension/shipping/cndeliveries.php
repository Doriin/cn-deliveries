<?php
class ModelExtensionShippingCndeliveries extends Model {
	/** A flat price set by the shop; CN Deliveries is never called at checkout. */
	public function getQuote($address) {
		$this->load->language('extension/shipping/cndeliveries');

		$geo_zone_id = (int)$this->config->get('shipping_cndeliveries_geo_zone_id');

		if (!$geo_zone_id) {
			$status = true;
		} else {
			$country_id = isset($address['country_id']) ? (int)$address['country_id'] : 0;
			$zone_id = isset($address['zone_id']) ? (int)$address['zone_id'] : 0;

			$query = $this->db->query("SELECT * FROM " . DB_PREFIX . "zone_to_geo_zone WHERE geo_zone_id = '" . $geo_zone_id . "' AND country_id = '" . $country_id . "' AND (zone_id = '" . $zone_id . "' OR zone_id = '0')");

			$status = (bool)$query->num_rows;
		}

		$method_data = array();

		if ($status) {
			$cost = (float)$this->config->get('shipping_cndeliveries_cost');
			$tax_class_id = (int)$this->config->get('shipping_cndeliveries_tax_class_id');
			$currency = isset($this->session->data['currency']) ? $this->session->data['currency'] : $this->config->get('config_currency');

			$quote_data = array();

			$quote_data['cndeliveries'] = array(
				'code'         => 'cndeliveries.cndeliveries',
				'title'        => $this->language->get('text_description'),
				'cost'         => $cost,
				'tax_class_id' => $tax_class_id,
				'text'         => $this->currency->format($this->tax->calculate($cost, $tax_class_id, $this->config->get('config_tax')), $currency)
			);

			$method_data = array(
				'code'       => 'cndeliveries',
				'title'      => $this->language->get('text_title'),
				'quote'      => $quote_data,
				'sort_order' => $this->config->get('shipping_cndeliveries_sort_order'),
				'error'      => false
			);
		}

		return $method_data;
	}
}
