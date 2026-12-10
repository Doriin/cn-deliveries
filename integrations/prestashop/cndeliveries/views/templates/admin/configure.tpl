{*
 * @author CN Deliveries
 *}
<div class="panel">
  <div class="panel-heading"><i class="icon-truck"></i> CN Deliveries</div>

  {if $cnd_info.carrier_missing}
    <div class="alert alert-warning">{l s='The CN Deliveries carrier was not found. Reset the module to create it again.' mod='cndeliveries'}</div>
  {/if}

  <p>
    <strong>{l s='Connection' mod='cndeliveries'}:</strong>
    {if $cnd_info.client_name}
      {l s='Connected as' mod='cndeliveries'} {$cnd_info.client_name|escape:'html':'UTF-8'}
    {else}
      {l s='Not connected yet. Enter the address and the API key, then click Test connection.' mod='cndeliveries'}
    {/if}
  </p>

  <p>
    <strong>{l s='Status updates address' mod='cndeliveries'}:</strong>
    <code>{$cnd_info.webhook_url|escape:'html':'UTF-8'}</code>
  </p>
  <p class="help-block">{l s='CN Deliveries sends status updates to this address. It is registered automatically when you save the settings with an API key.' mod='cndeliveries'}</p>

  <p>
    {l s='Customers pay the delivery price you set for the CN Deliveries carrier. CN Deliveries is not called at checkout.' mod='cndeliveries'}
    <a href="{$cnd_info.carriers_url|escape:'html':'UTF-8'}">{l s='Open the carriers page' mod='cndeliveries'}</a>
  </p>
</div>
