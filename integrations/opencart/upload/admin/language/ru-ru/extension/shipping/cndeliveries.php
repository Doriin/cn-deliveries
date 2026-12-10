<?php

// Heading
$_['heading_title']             = 'CN Deliveries';

// Tab
$_['tab_connection']            = 'Подключение';
$_['tab_orders']                = 'Заказы';
$_['tab_checkout']              = 'Оформление заказа';

// Text
$_['text_extension']            = 'Расширения';
$_['text_edit']                 = 'Редактирование CN Deliveries';
$_['text_success']              = 'Настройки CN Deliveries сохранены!';
$_['text_success_connected']    = 'Настройки сохранены. Подключено к CN Deliveries как %s.';
$_['text_connected']            = 'Подключение работает. Подключено к CN Deliveries как %s.';
$_['text_webhook_on']           = 'Подключено: CN Deliveries отправляет на эту ссылку изменения статусов посылок.';
$_['text_webhook_off']          = 'Ещё не подключено: сохраните настройки с API-ключом.';
$_['text_key_saved']            = 'Сохранён ключ, оканчивающийся на …%s. Оставьте поле пустым, чтобы сохранить его; при смене адреса введите его снова.';
$_['text_installed_payments']   = 'Установленные способы оплаты:';
$_['text_mapping']              = 'Статус заказа, когда посылка';
$_['text_no_change']            = '--- Оставить текущий статус ---';
$_['text_none']                 = ' --- Нет --- ';
$_['text_all_zones']            = 'Все зоны';
$_['text_loading']              = 'Подождите...';
$_['text_tracking_no']          = 'Номер отслеживания';
$_['text_parcel_status']        = 'Статус посылки';
$_['text_updated']              = 'изменён';
$_['text_last_error']           = 'Последняя ошибка';
$_['text_not_sent']             = 'Заказ ещё не отправлен в CN Deliveries.';
$_['text_other_method']         = 'В этом заказе выбран другой способ доставки. Его всё равно можно отправить в CN Deliveries вручную.';
$_['text_not_configured']       = 'Укажите адрес CN Deliveries и API-ключ в Расширения > Расширения > Доставка > CN Deliveries.';
$_['text_sent']                 = 'Отправлено в CN Deliveries. Номер отслеживания: %s (%s).';
$_['text_refreshed']            = 'Статус посылки: %s.';
$_['text_history_saved']        = 'Сохранено в истории заказа.';

// Order history lines (the customer sees them when they are notified)
$_['text_comment_created']      = 'Ваш заказ доставит CN Deliveries. Номер отслеживания: %s';
$_['text_comment_status']       = 'CN Deliveries: %s';
$_['text_comment_track']        = 'Отследить посылку: %s';

// Entry
$_['entry_url']                 = 'Адрес CN Deliveries';
$_['entry_key']                 = 'API-ключ';
$_['entry_webhook']             = 'Ссылка для статусов';
$_['entry_send_status']         = 'Отправлять автоматически при статусе';
$_['entry_cancel_status']       = 'Отменять отправление при статусе';
$_['entry_cod']                 = 'Способы оплаты наложенным платежом';
$_['entry_map_shipped']         = 'Забрана курьером';
$_['entry_map_delivered']       = 'Доставлена';
$_['entry_map_returned']        = 'Возвращена в магазин';
$_['entry_cost']                = 'Стоимость';
$_['entry_tax_class']           = 'Класс налога';
$_['entry_geo_zone']            = 'Географическая зона';
$_['entry_status']              = 'Статус';
$_['entry_sort_order']          = 'Порядок сортировки';

// Help
$_['help_url']                  = 'Заполняется при скачивании расширения у CN Deliveries. Меняйте адрес, только если об этом попросит CN Deliveries.';
$_['help_key']                  = 'Создайте ключ в клиентском портале CN Deliveries и вставьте его сюда. Он начинается с cnd_.';
$_['help_webhook']              = 'CN Deliveries отправляет на эту ссылку изменения статусов посылок. Ссылка регистрируется при сохранении настроек с API-ключом.';
$_['help_send_status']          = 'Заказы с доставкой CN Deliveries отправляются, когда получают один из этих статусов. Любой другой заказ можно отправить вручную со страницы заказа.';
$_['help_cancel_status']        = 'Когда отправленный заказ получает один из этих статусов, отправление отменяется в CN Deliveries. Это возможно, пока курьер не забрал посылку.';
$_['help_cod']                  = 'Коды способов оплаты через запятую. По этим заказам курьер получает с получателя сумму заказа; по остальным заказам ничего не получает.';
$_['help_mapping']              = 'Заказ получает этот статус, когда CN Deliveries сообщает об этапе. «Забрана курьером» включает и любой следующий этап, о котором сообщено впервые. Каждое изменение также записывается в историю заказа.';
$_['help_cost']                 = 'Цена, которую покупатель платит при оформлении заказа. CN Deliveries её не рассчитывает.';

// Button
$_['button_test']               = 'Проверить подключение';
$_['button_send']               = 'Отправить в CN Deliveries';
$_['button_send_again']         = 'Отправить снова';
$_['button_refresh']            = 'Обновить статус';

// Error
$_['error_permission']          = 'Внимание: у вас нет прав на изменение CN Deliveries!';
$_['error_warning']             = 'Внимание: внимательно проверьте форму на ошибки!';
$_['error_url']                 = 'Укажите адрес CN Deliveries, начинающийся с https:// или http://.';
$_['error_key']                 = 'API-ключ начинается с cnd_, после чего идут буквы и цифры.';
$_['error_key_missing']         = 'Укажите API-ключ.';
$_['error_key_again']           = 'Адрес изменился: введите API-ключ ещё раз.';
$_['error_cost']                = 'Укажите цену, например 50 или 49.90.';
$_['error_connect']             = 'Настройки сохранены, но подключиться к CN Deliveries не удалось: %s';
$_['error_test']                = 'Подключение не удалось: %s';
$_['error_request']             = 'Неверный запрос.';
$_['error_order']               = 'Заказ не найден.';
$_['error_order_cancelled']     = 'Этот заказ отменён. Измените его статус перед отправкой.';
$_['error_not_configured']      = 'Сначала укажите адрес CN Deliveries и API-ключ в настройках расширения.';
$_['error_send']                = 'Заказ не отправлен: %s';
$_['error_refresh']             = 'Не удалось обновить статус: %s';
$_['error_not_found']           = 'В CN Deliveries нет отправления для этого заказа.';
$_['error_history']             = 'Нечего сохранять в истории заказа.';
