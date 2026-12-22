#!/bin/bash
# Разово: два фото Федора (conv 130) з ViberDownloads - у його повідомлення «Photo message»
D=/opt/crm/data/crm.db; S=/opt/crm/data/media/viber-ops
A=$S/0-02-05-26588ef30400b2f5166d364d8de5fdedb1900f08e5ef7a150f366bfd73130c98_1e24da2811ba60.jpg
B=$S/0-02-05-59fb3564efb9a139b3d062c70dc78448c40324c3910460c83e4bd7e5fb27b44e_1e24da2813bb50.jpg
sqlite3 $D "update messages set meta=json_object('files',json_array('$A')) where conv_id=130 and text='Photo message' and ts between strftime('%s','2026-12-22 14:38:40')*1000 and strftime('%s','2026-12-22 14:38:50')*1000;
update messages set meta=json_object('files',json_array('$B')) where conv_id=130 and text='Photo message' and ts between strftime('%s','2026-12-22 14:39:30')*1000 and strftime('%s','2026-12-22 14:39:45')*1000;
select id,meta from messages where conv_id=130 and meta is not null;"
