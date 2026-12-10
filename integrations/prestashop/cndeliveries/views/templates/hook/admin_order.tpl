{*
 * @author CN Deliveries
 *}
{if $cnd_panel.legacy}
<div class="panel" id="cndeliveries-panel">
  <div class="panel-heading"><i class="icon-truck"></i> CN Deliveries</div>
{else}
<div class="card mt-2" id="cndeliveries-panel">
  <div class="card-header">
    <h3 class="card-header-title">CN Deliveries</h3>
  </div>
  <div class="card-body">
{/if}

  {if $cnd_panel.notice}
    <div class="alert alert-{$cnd_panel.notice_type|escape:'html':'UTF-8'}" role="alert">
      <p class="alert-text">{$cnd_panel.notice|escape:'html':'UTF-8'}</p>
    </div>
  {/if}

  {if !$cnd_panel.configured}
    <div class="alert alert-warning" role="alert">
      <p class="alert-text">
        {l s='The module is not configured yet.' mod='cndeliveries'}
        <a href="{$cnd_panel.settings_url|escape:'html':'UTF-8'}">{l s='Open the settings' mod='cndeliveries'}</a>
      </p>
    </div>
  {/if}

  {if $cnd_panel.tracking_no}
    <p>
      <strong>{l s='Tracking number' mod='cndeliveries'}:</strong>
      {if $cnd_panel.tracking_url}
        <a href="{$cnd_panel.tracking_url|escape:'html':'UTF-8'}" target="_blank" rel="noopener noreferrer">{$cnd_panel.tracking_no|escape:'html':'UTF-8'}</a>
      {else}
        {$cnd_panel.tracking_no|escape:'html':'UTF-8'}
      {/if}
    </p>
    {if $cnd_panel.status}
      <p>
        <strong>{l s='Status' mod='cndeliveries'}:</strong>
        {$cnd_panel.status|escape:'html':'UTF-8'}{if $cnd_panel.reason} ({$cnd_panel.reason|escape:'html':'UTF-8'}){/if}
      </p>
    {/if}
    {if $cnd_panel.updated}
      <p><strong>{l s='Last update' mod='cndeliveries'}:</strong> {$cnd_panel.updated|escape:'html':'UTF-8'}</p>
    {/if}
  {else}
    <p>{l s='This order has not been sent to CN Deliveries yet.' mod='cndeliveries'}</p>
  {/if}

  {if $cnd_panel.error}
    <div class="alert alert-danger" role="alert">
      <p class="alert-text"><strong>{l s='Last error' mod='cndeliveries'}:</strong> {$cnd_panel.error|escape:'html':'UTF-8'}</p>
    </div>
  {/if}

  <form method="post" action="{$cnd_panel.action_url|escape:'html':'UTF-8'}">
    <input type="hidden" name="token" value="{$cnd_panel.token|escape:'html':'UTF-8'}">
    <input type="hidden" name="id_order" value="{$cnd_panel.id_order|escape:'html':'UTF-8'}">
    {if !$cnd_panel.tracking_no}
      <button type="submit" name="cnd_action" value="send" class="btn btn-primary">
        {if $cnd_panel.error}{l s='Send again' mod='cndeliveries'}{else}{l s='Send to CN Deliveries' mod='cndeliveries'}{/if}
      </button>
    {else}
      <button type="submit" name="cnd_action" value="refresh" class="btn {if $cnd_panel.legacy}btn-default{else}btn-outline-secondary{/if}">
        {l s='Refresh status' mod='cndeliveries'}
      </button>
    {/if}
  </form>

{if $cnd_panel.legacy}
</div>
{else}
  </div>
</div>
{/if}
