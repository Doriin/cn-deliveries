<?php

// Heading
$_['heading_title']             = 'CN Deliveries';

// Tab
$_['tab_connection']            = 'Conexiune';
$_['tab_orders']                = 'Comenzi';
$_['tab_checkout']              = 'Finalizarea comenzii';

// Text
$_['text_extension']            = 'Extensii';
$_['text_edit']                 = 'Editare CN Deliveries';
$_['text_success']              = 'Succes: ați modificat CN Deliveries!';
$_['text_success_connected']    = 'Succes: setările au fost salvate. Conectat la CN Deliveries ca %s.';
$_['text_connected']            = 'Conexiunea funcționează. Conectat la CN Deliveries ca %s.';
$_['text_webhook_on']           = 'Conectat: CN Deliveries trimite la acest link schimbările de status ale coletelor.';
$_['text_webhook_off']          = 'Încă nu este conectat: salvați setările cu o cheie API.';
$_['text_key_saved']            = 'Este salvată o cheie care se termină cu …%s. Lăsați câmpul gol pentru a o păstra; introduceți-o din nou dacă schimbați adresa.';
$_['text_installed_payments']   = 'Metode de plată instalate:';
$_['text_mapping']              = 'Statusul comenzii când coletul este';
$_['text_no_change']            = '--- Păstrează statusul actual ---';
$_['text_none']                 = ' --- Niciuna --- ';
$_['text_all_zones']            = 'Toate zonele';
$_['text_loading']              = 'Așteptați...';
$_['text_tracking_no']          = 'Număr de urmărire';
$_['text_parcel_status']        = 'Statusul coletului';
$_['text_updated']              = 'modificat';
$_['text_last_error']           = 'Ultima eroare';
$_['text_not_sent']             = 'Încă nu a fost trimisă către CN Deliveries.';
$_['text_other_method']         = 'Această comandă are altă metodă de livrare. O puteți trimite totuși manual către CN Deliveries.';
$_['text_not_configured']       = 'Introduceți adresa CN Deliveries și cheia API în Extensii > Extensii > Livrare > CN Deliveries.';
$_['text_sent']                 = 'Trimisă către CN Deliveries. Număr de urmărire: %s (%s).';
$_['text_refreshed']            = 'Statusul coletului: %s.';
$_['text_history_saved']        = 'Salvat în istoricul comenzii.';

// Order history lines (the customer sees them when they are notified)
$_['text_comment_created']      = 'Comanda dumneavoastră va fi livrată de CN Deliveries. Număr de urmărire: %s';
$_['text_comment_status']       = 'CN Deliveries: %s';
$_['text_comment_track']        = 'Urmăriți coletul: %s';

// Entry
$_['entry_url']                 = 'Adresa CN Deliveries';
$_['entry_key']                 = 'Cheie API';
$_['entry_webhook']             = 'Link pentru statusuri';
$_['entry_send_status']         = 'Trimite automat la statusul';
$_['entry_cancel_status']       = 'Anulează expedierea la statusul';
$_['entry_cod']                 = 'Metode de plată ramburs';
$_['entry_map_shipped']         = 'Preluat de curier';
$_['entry_map_delivered']       = 'Livrat';
$_['entry_map_returned']        = 'Returnat magazinului';
$_['entry_cost']                = 'Cost';
$_['entry_tax_class']           = 'Clasă de taxe';
$_['entry_geo_zone']            = 'Zonă geografică';
$_['entry_status']              = 'Status';
$_['entry_sort_order']          = 'Ordine de sortare';

// Help
$_['help_url']                  = 'Se completează când descărcați extensia de la CN Deliveries. Modificați-o doar dacă vă cere CN Deliveries.';
$_['help_key']                  = 'Creați o cheie în portalul de client CN Deliveries și lipiți-o aici. Începe cu cnd_.';
$_['help_webhook']              = 'CN Deliveries trimite la acest link schimbările de status ale coletelor. Linkul se înregistrează când salvați setările cu o cheie API.';
$_['help_send_status']          = 'Comenzile cu livrare CN Deliveries sunt trimise când ajung la unul dintre aceste statusuri. Orice altă comandă poate fi trimisă manual din pagina ei.';
$_['help_cancel_status']        = 'Când o comandă trimisă primește unul dintre aceste statusuri, expedierea ei este anulată la CN Deliveries. Funcționează până când curierul preia coletul.';
$_['help_cod']                  = 'Codurile metodelor de plată, separate prin virgulă. La aceste comenzi curierul încasează de la destinatar totalul comenzii; la celelalte nu încasează nimic.';
$_['help_mapping']              = 'Comanda primește acest status când CN Deliveries raportează etapa. „Preluat” include și orice etapă ulterioară raportată prima dată. Fiecare schimbare se scrie și în istoricul comenzii.';
$_['help_cost']                 = 'Prețul pe care îl plătește clientul la finalizarea comenzii. CN Deliveries nu îl calculează.';

// Button
$_['button_test']               = 'Testează conexiunea';
$_['button_send']               = 'Trimite către CN Deliveries';
$_['button_send_again']         = 'Trimite din nou';
$_['button_refresh']            = 'Actualizează statusul';

// Error
$_['error_permission']          = 'Atenție: nu aveți permisiunea de a modifica CN Deliveries!';
$_['error_warning']             = 'Atenție: verificați cu atenție formularul!';
$_['error_url']                 = 'Introduceți adresa CN Deliveries, care începe cu https:// sau http://.';
$_['error_key']                 = 'Cheia API începe cu cnd_, urmat de litere și cifre.';
$_['error_key_missing']         = 'Introduceți cheia API.';
$_['error_key_again']           = 'Adresa s-a schimbat: introduceți din nou cheia API.';
$_['error_cost']                = 'Introduceți un preț, de exemplu 50 sau 49.90.';
$_['error_connect']             = 'Setările au fost salvate, dar conexiunea cu CN Deliveries a eșuat: %s';
$_['error_test']                = 'Conexiunea a eșuat: %s';
$_['error_request']             = 'Cerere invalidă.';
$_['error_order']               = 'Comanda nu a fost găsită.';
$_['error_order_cancelled']     = 'Această comandă este anulată. Schimbați-i statusul înainte de a o trimite.';
$_['error_not_configured']      = 'Introduceți mai întâi adresa CN Deliveries și cheia API în setările extensiei.';
$_['error_send']                = 'Comanda nu a fost trimisă: %s';
$_['error_refresh']             = 'Statusul nu a putut fi actualizat: %s';
$_['error_not_found']           = 'CN Deliveries nu are nicio expediere pentru această comandă.';
$_['error_history']             = 'Nu este nimic de salvat în istoricul comenzii.';
