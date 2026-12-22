#!/bin/bash
echo "== ресурси"; nproc; free -m | head -2; df -h / | tail -1; uptime
echo "== файли Okay_777"
sqlite3 /opt/crm/data/crm.db "select m.id, datetime(m.ts/1000,'unixepoch'), m.meta from messages m join conversations c on c.id=m.conv_id where (c.title like '%kay_777%' or c.external_id like '%kay_777%') and m.meta like '%files%' order by m.ts desc limit 6;"
echo "== встановлення"
apt-get install -y -q ffmpeg python3-venv >/dev/null 2>&1; echo apt $?
[ -d /opt/whisper ] || python3 -m venv /opt/whisper
/opt/whisper/bin/pip install -q faster-whisper 2>&1 | tail -2; echo pip $?
mkdir -p /opt/whisper/models; chown -R crm:crm /opt/whisper
chmod +x /opt/crm/scripts/whisper/transcribe.py
for f in $(sqlite3 /opt/crm/data/crm.db "select json_extract(m.meta,'$.files[0]') from messages m join conversations c on c.id=m.conv_id where (c.title like '%kay_777%' or c.external_id like '%kay_777%') and m.meta like '%files%' order by m.ts desc limit 4;"); do
  case "$f" in *.ogg|*.oga|*.opus|*.mp3|*.m4a|*.wav) echo "== $f"; /usr/bin/time -f '%e s %M KB' sudo -u crm /opt/whisper/bin/python /opt/crm/scripts/whisper/transcribe.py "$f";; *) echo "skip $f";; esac
done
