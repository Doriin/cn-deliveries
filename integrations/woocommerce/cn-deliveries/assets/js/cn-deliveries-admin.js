/* global jQuery, cnDeliveriesAdmin */
( function ( $ ) {
	'use strict';

	$( function () {
		var $button = $( '#cn-deliveries-test-connection' );
		var $result = $( '#cn-deliveries-test-result' );

		if ( ! $button.length || 'undefined' === typeof cnDeliveriesAdmin ) {
			return;
		}

		function show( message, ok ) {
			$result.text( message ).css( 'color', ok ? '#007017' : '#b32d2e' );
		}

		$button.on( 'click', function ( event ) {
			event.preventDefault();
			$button.prop( 'disabled', true );
			$result.text( cnDeliveriesAdmin.i18n.checking ).css( 'color', '' );

			$.post( cnDeliveriesAdmin.ajaxUrl, {
				action: cnDeliveriesAdmin.action,
				nonce: cnDeliveriesAdmin.nonce,
				url: $( '#cn_deliveries_api_url' ).val() || '',
				key: $( '#cn_deliveries_api_key' ).val() || ''
			} )
				.done( function ( response ) {
					var message = response && response.data && response.data.message ? response.data.message : cnDeliveriesAdmin.i18n.failed;
					show( message, !! ( response && response.success ) );
				} )
				.fail( function ( xhr ) {
					var data = xhr && xhr.responseJSON && xhr.responseJSON.data ? xhr.responseJSON.data : null;
					show( data && data.message ? data.message : cnDeliveriesAdmin.i18n.failed, false );
				} )
				.always( function () {
					$button.prop( 'disabled', false );
				} );
		} );
	} );
}( jQuery ) );
