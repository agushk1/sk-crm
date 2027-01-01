#!/bin/bash
# Запуск листа «Усе запрацювало?» (Вадим 1.01: «Запускай. Завтра відправу по тим хто останній тиждень, в цей раз перероби їх на ручну, а далі вже щодня»).
# 1) BK поки без жодних листів сайту (кошик, кінець строку, відгук, наявність) - BK окремо не перевірявся
# 2) SK: вже mails = лише review (кошик, строк і наявність вимкнено через адмінку)
# 3) SHOP_MAIL_LIVE=1 - справжня відправка; лист іде лише 10:00-20:00 за Києвом, тож до ранку 2.01 нічого не піде
set -e
E=/opt/shop-data/.env
sudo -u crm python3 -I - <<'PY'
import sqlite3,json
c=sqlite3.connect('/opt/shop-data/shop.sqlite')
for site,m in (('bk',{"cart":False,"expiry":False,"review":False,"stock":False}),):
    r=c.execute("SELECT v FROM kv WHERE k=?",('set:'+site,)).fetchone(); cur=json.loads(r[0]) if r else {}
    cur['mails']=m; c.execute("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",('set:'+site,json.dumps(cur)))
c.commit()
for site in ('sk','bk'):
    r=c.execute("SELECT v FROM kv WHERE k=?",('set:'+site,)).fetchone(); print(site, json.loads(r[0]).get('mails') if r else None)
q=c.execute("SELECT v FROM kv WHERE k='review:queue:sk'").fetchone(); print('черга sk:', len(json.loads(q[0])) if q else 0)
PY
sed -i '/^SHOP_MAIL_LIVE=/d' $E
echo 'SHOP_MAIL_LIVE=1' >> $E
systemctl restart sk-shop; sleep 4
systemctl is-active sk-shop
grep -E '^SHOP_(LIVE|MAIL_LIVE)=' $E
git -C /opt/shop log --oneline -1
