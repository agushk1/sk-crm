#!/bin/bash
# crm-update: перезапускати CRM лише при зміні src/ або package* (коміти ops/магазину більше не рвуть роботу)
python3 - <<'PY'
p='/usr/local/bin/crm-update'; s=open(p).read()
old='git diff --name-only "$OLD" "$NEW" | grep -q package-lock.json && sudo -u crm npm ci --omit=dev\nsystemctl restart crm\n'
new='CH=$(git diff --name-only "$OLD" "$NEW")\necho "$CH" | grep -q package-lock.json && sudo -u crm npm ci --omit=dev\necho "$CH" | grep -qE \'^(src/|package)\' || exit 0\nsystemctl restart crm\n'
print('found' if old in s else 'NOT FOUND'); s=s.replace(old,new); open(p,'w').write(s)
PY
grep -n "restart\|CH=" /usr/local/bin/crm-update
