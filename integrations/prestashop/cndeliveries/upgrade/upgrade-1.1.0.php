<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

/**
 * Changes to orders already sent are now sent too.
 *
 * @param CnDeliveries $module
 *
 * @return bool
 */
function upgrade_module_1_1_0($module)
{
    return CnDeliveriesOrderStore::addSentHash() && $module->registerHook('actionObjectOrderUpdateAfter');
}
