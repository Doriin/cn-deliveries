<?php

// Heading
$_['heading_title']             = 'CN Deliveries';

// Tab
$_['tab_connection']            = 'Connection';
$_['tab_orders']                = 'Orders';
$_['tab_checkout']              = 'Checkout';

// Text
$_['text_extension']            = 'Extensions';
$_['text_edit']                 = 'Edit CN Deliveries';
$_['text_success']              = 'Success: You have modified CN Deliveries!';
$_['text_success_connected']    = 'Success: Settings saved. Connected to CN Deliveries as %s.';
$_['text_connected']            = 'The connection works. Connected to CN Deliveries as %s.';
$_['text_webhook_on']           = 'Connected: CN Deliveries sends parcel status changes to this link.';
$_['text_webhook_off']          = 'Not connected yet: save the settings with an API key.';
$_['text_key_saved']            = 'A key ending in …%s is saved. Leave the field empty to keep it; enter it again if you change the address.';
$_['text_installed_payments']   = 'Installed payment methods:';
$_['text_mapping']              = 'Order status when the parcel is';
$_['text_no_change']            = '--- Keep the current status ---';
$_['text_none']                 = ' --- None --- ';
$_['text_all_zones']            = 'All Zones';
$_['text_loading']              = 'Please wait...';
$_['text_tracking_no']          = 'Tracking number';
$_['text_parcel_status']        = 'Parcel status';
$_['text_updated']              = 'changed';
$_['text_last_error']           = 'Last error';
$_['text_not_sent']             = 'Not sent to CN Deliveries yet.';
$_['text_other_method']         = 'This order uses another shipping method. You can still send it to CN Deliveries by hand.';
$_['text_not_configured']       = 'Enter the CN Deliveries address and API key in Extensions > Extensions > Shipping > CN Deliveries.';
$_['text_sent']                 = 'Sent to CN Deliveries. Tracking number: %s (%s).';
$_['text_refreshed']            = 'Parcel status: %s.';
$_['text_history_saved']        = 'Saved in the order history.';

// Order history lines (the customer sees them when they are notified)
$_['text_comment_created']      = 'Your order will be delivered by CN Deliveries. Tracking number: %s';
$_['text_comment_status']       = 'CN Deliveries: %s';
$_['text_comment_track']        = 'Track your parcel: %s';

// Entry
$_['entry_url']                 = 'CN Deliveries address';
$_['entry_key']                 = 'API key';
$_['entry_webhook']             = 'Status link';
$_['entry_send_status']         = 'Send automatically at';
$_['entry_cancel_status']       = 'Cancel the shipment at';
$_['entry_cod']                 = 'Cash on delivery payment methods';
$_['entry_map_shipped']         = 'Picked up by the courier';
$_['entry_map_delivered']       = 'Delivered';
$_['entry_map_returned']        = 'Returned to the shop';
$_['entry_cost']                = 'Cost';
$_['entry_tax_class']           = 'Tax Class';
$_['entry_geo_zone']            = 'Geo Zone';
$_['entry_status']              = 'Status';
$_['entry_sort_order']          = 'Sort Order';

// Help
$_['help_url']                  = 'Filled in when you download the extension from CN Deliveries. Change it only if CN Deliveries asks you to.';
$_['help_key']                  = 'Create a key in the CN Deliveries client portal and paste it here. It starts with cnd_.';
$_['help_webhook']              = 'CN Deliveries sends parcel status changes to this link. It is registered when you save the settings with an API key.';
$_['help_send_status']          = 'Orders shipped with CN Deliveries are sent when they reach one of these statuses. Any other order can be sent by hand from its page.';
$_['help_cancel_status']        = 'When an order that was sent gets one of these statuses, its shipment is cancelled at CN Deliveries. This works until the courier picks the parcel up.';
$_['help_cod']                  = 'Payment method codes, separated by commas. For these orders the courier collects the order total from the recipient; for all other orders nothing is collected.';
$_['help_mapping']              = 'The order gets this status when CN Deliveries reports the step. "Picked up" also covers any later step reported for the first time. Every change is also written in the order history.';
$_['help_cost']                 = 'The price the customer pays at checkout. CN Deliveries does not calculate it.';

// Button
$_['button_test']               = 'Test connection';
$_['button_send']               = 'Send to CN Deliveries';
$_['button_send_again']         = 'Send again';
$_['button_refresh']            = 'Refresh status';

// Error
$_['error_permission']          = 'Warning: You do not have permission to modify CN Deliveries!';
$_['error_warning']             = 'Warning: Please check the form carefully for errors!';
$_['error_url']                 = 'Enter the CN Deliveries address, starting with https:// or http://.';
$_['error_key']                 = 'The API key starts with cnd_ followed by letters and digits.';
$_['error_key_missing']         = 'Enter the API key.';
$_['error_key_again']           = 'The address changed: enter the API key again.';
$_['error_cost']                = 'Enter a price, for example 50 or 49.90.';
$_['error_connect']             = 'Settings saved, but the connection to CN Deliveries failed: %s';
$_['error_test']                = 'Connection failed: %s';
$_['error_request']             = 'Invalid request.';
$_['error_order']               = 'Order not found.';
$_['error_order_cancelled']     = 'This order is cancelled. Change its status before sending it.';
$_['error_not_configured']      = 'Enter the CN Deliveries address and API key in the extension settings first.';
$_['error_send']                = 'The order was not sent: %s';
$_['error_refresh']             = 'The status could not be refreshed: %s';
$_['error_not_found']           = 'CN Deliveries has no shipment for this order.';
$_['error_history']             = 'There is nothing to save in the order history.';
