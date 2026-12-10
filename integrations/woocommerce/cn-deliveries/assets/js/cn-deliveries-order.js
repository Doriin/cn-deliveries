/**
 * CN Deliveries box on the order page: sends "Send to CN Deliveries", "Send again" and "Refresh status"
 * as a POST request. The box sits inside the order form, so a separate form is built outside it.
 */
( function () {
	'use strict';

	document.addEventListener( 'click', function ( event ) {
		var button = event.target && event.target.closest ? event.target.closest( '.cn-deliveries-order-action' ) : null;
		if ( ! button ) {
			return;
		}
		event.preventDefault();
		if ( button.disabled ) {
			return;
		}
		button.disabled = true;

		var form = document.createElement( 'form' );
		form.setAttribute( 'method', 'post' );
		form.setAttribute( 'action', button.getAttribute( 'data-url' ) );
		form.style.display = 'none';

		var fields = {
			action: button.getAttribute( 'data-action' ),
			'do': button.getAttribute( 'data-do' ),
			order_id: button.getAttribute( 'data-order-id' ),
			_wpnonce: button.getAttribute( 'data-nonce' )
		};
		Object.keys( fields ).forEach( function ( name ) {
			var input = document.createElement( 'input' );
			input.type = 'hidden';
			input.name = name;
			input.value = fields[ name ] || '';
			form.appendChild( input );
		} );

		document.body.appendChild( form );
		HTMLFormElement.prototype.submit.call( form );
	} );
}() );
