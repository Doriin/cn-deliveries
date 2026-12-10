{*
 * @author CN Deliveries
 *}
<section id="cndeliveries-tracking" class="box">
  <h3>{l s='Track your parcel' mod='cndeliveries'}</h3>
  <p>
    {l s='Tracking number' mod='cndeliveries'}:
    <a href="{$cnd_track.url|escape:'html':'UTF-8' nofilter}" target="_blank" rel="noopener noreferrer">{$cnd_track.number|escape:'html':'UTF-8' nofilter}</a>
  </p>
  {if $cnd_track.status}
    <p>{l s='Status' mod='cndeliveries'}: {$cnd_track.status|escape:'html':'UTF-8' nofilter}</p>
  {/if}
</section>
