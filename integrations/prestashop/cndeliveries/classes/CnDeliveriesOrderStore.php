<?php
/**
 * @author CN Deliveries
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

/**
 * The {prefix}cndeliveries_order table: one row per shop order sent to CN Deliveries.
 */
class CnDeliveriesOrderStore
{
    const TABLE = 'cndeliveries_order';

    /** Writable columns and their maximum length (0 = TEXT). */
    const COLUMNS = [
        'tracking_no' => 64,
        'tracking_url' => 255,
        'status' => 32,
        'status_label' => 0,
        'reason_label' => 0,
        'updated_at' => 40,
        'error' => 0,
        'sent_hash' => 32,
    ];

    /**
     * @return bool
     */
    public static function createTable()
    {
        $sql = 'CREATE TABLE IF NOT EXISTS `' . _DB_PREFIX_ . self::TABLE . '` (
            `id_cndeliveries_order` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
            `id_order` INT(10) UNSIGNED NOT NULL,
            `tracking_no` VARCHAR(64) NOT NULL DEFAULT \'\',
            `tracking_url` VARCHAR(255) NOT NULL DEFAULT \'\',
            `status` VARCHAR(32) NOT NULL DEFAULT \'\',
            `status_label` TEXT NULL,
            `reason_label` TEXT NULL,
            `updated_at` VARCHAR(40) NOT NULL DEFAULT \'\',
            `error` TEXT NULL,
            `sent_hash` VARCHAR(32) NOT NULL DEFAULT \'\',
            `date_add` DATETIME NOT NULL,
            `date_upd` DATETIME NOT NULL,
            PRIMARY KEY (`id_cndeliveries_order`),
            UNIQUE KEY `id_order` (`id_order`),
            KEY `tracking_no` (`tracking_no`)
        ) ENGINE=' . _MYSQL_ENGINE_ . ' DEFAULT CHARSET=utf8mb4';

        return (bool) Db::getInstance()->execute($sql);
    }

    /**
     * The fingerprint of what CN Deliveries was last told about an order, for tables made before 1.1.0.
     *
     * @return bool
     */
    public static function addSentHash()
    {
        $table = '`' . _DB_PREFIX_ . self::TABLE . '`';
        if (Db::getInstance()->executeS('SHOW COLUMNS FROM ' . $table . ' LIKE \'sent_hash\'')) {
            return true;
        }

        return (bool) Db::getInstance()->execute('ALTER TABLE ' . $table . ' ADD `sent_hash` VARCHAR(32) NOT NULL DEFAULT \'\' AFTER `error`');
    }

    /**
     * @return bool
     */
    public static function dropTable()
    {
        return (bool) Db::getInstance()->execute('DROP TABLE IF EXISTS `' . _DB_PREFIX_ . self::TABLE . '`');
    }

    /**
     * @param int $idOrder
     *
     * @return array|null
     */
    public static function get($idOrder)
    {
        $row = Db::getInstance()->getRow(
            'SELECT * FROM `' . _DB_PREFIX_ . self::TABLE . '` WHERE `id_order` = ' . (int) $idOrder,
            false
        );

        return is_array($row) && $row ? $row : null;
    }

    /**
     * @param string $trackingNo
     *
     * @return int
     */
    public static function findOrderIdByTracking($trackingNo)
    {
        $trackingNo = trim((string) $trackingNo);
        if ($trackingNo === '') {
            return 0;
        }

        return (int) Db::getInstance()->getValue(
            'SELECT `id_order` FROM `' . _DB_PREFIX_ . self::TABLE . '` WHERE `tracking_no` = \'' . pSQL($trackingNo) . '\'',
            false
        );
    }

    /**
     * Inserts or updates the row of an order with the given columns.
     *
     * @param int $idOrder
     * @param array $values
     *
     * @return bool
     */
    public static function save($idOrder, array $values)
    {
        $idOrder = (int) $idOrder;
        if ($idOrder <= 0) {
            return false;
        }
        $data = [];
        foreach (self::COLUMNS as $column => $max) {
            if (!array_key_exists($column, $values)) {
                continue;
            }
            $value = (string) $values[$column];
            if ($max > 0) {
                $value = function_exists('mb_substr') ? mb_substr($value, 0, $max, 'UTF-8') : substr($value, 0, $max);
            }
            $data[$column] = pSQL($value, true);
        }
        $now = date('Y-m-d H:i:s');
        $data['date_upd'] = $now;
        $db = Db::getInstance();
        $where = '`id_order` = ' . $idOrder;

        if (self::get($idOrder)) {
            return (bool) $db->update(self::TABLE, $data, $where);
        }

        $insert = $data + ['tracking_no' => '', 'tracking_url' => '', 'status' => '', 'updated_at' => ''];
        $insert['id_order'] = $idOrder;
        $insert['date_add'] = $now;
        $columns = [];
        $quoted = [];
        foreach ($insert as $column => $value) {
            $columns[] = '`' . $column . '`';
            $quoted[] = $column === 'id_order' ? (string) $idOrder : '\'' . $value . '\'';
        }
        $db->execute('INSERT IGNORE INTO `' . _DB_PREFIX_ . self::TABLE . '` (' . implode(', ', $columns) . ') VALUES (' . implode(', ', $quoted) . ')');
        if ((int) $db->Affected_Rows() > 0) {
            return true;
        }

        return (bool) $db->update(self::TABLE, $data, $where);
    }
}
