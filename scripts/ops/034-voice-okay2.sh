#!/bin/bash
D=/opt/crm/data/crm.db
sqlite3 $D "select id, datetime(ts/1000,'unixepoch'), meta from messages where conv_id=132 and meta like '%files%' order by ts;"
for f in $(sqlite3 $D "select json_extract(meta,'$.files[0]') from messages where conv_id=132 and meta like '%files%' order by ts;"); do
  case "$f" in *.ogg|*.oga|*.opus|*.mp3|*.m4a) echo "== $f"; /usr/bin/time -f '%e s, %M KB' sudo -u crm nice -n 15 /opt/whisper/bin/python /opt/crm/scripts/whisper/transcribe.py "$f";; esac
done
ls -la /opt/whisper/models | head
