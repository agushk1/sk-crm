#!/bin/bash
# Вмикає «ops» (погоджено Вадимом 15.12): нові скрипти scripts/ops/*.sh з GitHub виконуються на сервері від root, один раз кожен.
# Лог кожного - /opt/crm/data/ops/<назва>.log (Claude читає через /api/agent/ops).
set -e
mkdir -p /var/lib/crm-ops /opt/crm/data/ops
cat > /usr/local/bin/crm-update <<'UPD'
#!/bin/bash
exec 9>/var/lock/crm-update.lock; flock -n 9 || exit 0
cd /opt/crm || exit 1
OLD=$(git rev-parse HEAD)
git pull -q --ff-only || exit 1
NEW=$(git rev-parse HEAD)
mkdir -p /var/lib/crm-ops /opt/crm/data/ops
for f in /opt/crm/scripts/ops/*.sh; do
  [ -f "$f" ] || continue
  n=$(basename "$f")
  [ -f "/var/lib/crm-ops/$n" ] && continue
  echo "== $(date -Is) start $n" > "/opt/crm/data/ops/$n.log"
  bash "$f" >> "/opt/crm/data/ops/$n.log" 2>&1; rc=$?
  echo "== $(date -Is) exit $rc" >> "/opt/crm/data/ops/$n.log"
  touch "/var/lib/crm-ops/$n"
done
chown -R crm:crm /opt/crm
[ "$OLD" = "$NEW" ] && exit 0
CH=$(git diff --name-only "$OLD" "$NEW")
echo "$CH" | grep -q package-lock.json && sudo -u crm npm ci --omit=dev
# перезапуск лише коли змінився код CRM (не ops/магазин/знання) - перезапуск рве відправки клієнтам
echo "$CH" | grep -qE '^(src/|package)' || exit 0
systemctl restart crm
echo "$(date -Is) оновлено до $NEW" >> /var/log/crm-update.log
UPD
chmod +x /usr/local/bin/crm-update
echo "* * * * * root /usr/local/bin/crm-update" > /etc/cron.d/crm-update
/usr/local/bin/crm-update
echo "OPS увімкнено"
