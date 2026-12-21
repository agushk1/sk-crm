# Качає всі картинки й файли, на які посилаються сторінки сайту, у data/media/<site>/ за тими ж шляхами.
# python3 media.py <shop.sqlite> <site> <domain> <media_dir>
import sys, os, re, json, sqlite3, time, requests
db, site, domain, out = sys.argv[1:5]
c = sqlite3.connect(db)
urls = set()
add = lambda u: u and urls.add(re.sub(r'^https?://[^/]+', '', u.strip()))
for (imgs,) in c.execute('SELECT images FROM products WHERE site=?', (site,)): [add(u) for u in json.loads(imgs or '[]')]
for body, data, og in c.execute('SELECT body_html, data, og FROM pages WHERE site=?', (site,)):
    for u in re.findall(r'(?:src|href|srcset)="([^"]+)"', body or ''):
        for part in u.split(','):
            part = part.strip().split(' ')[0]
            if re.match(r'^(https?://(www\.)?' + re.escape(domain) + r')?/(content|assets|uploads)/', part): add(part)
    d = json.loads(data or '{}')
    for b in d.get('banners', []): add(b.get('img')); add(b.get('img2x'))
    add(d.get('cover'))
    og = json.loads(og or '{}'); add(og.get('og:image'))
cfg = json.loads(c.execute('SELECT config FROM sites WHERE id=?', (site,)).fetchone()[0])
add(cfg.get('logo')); add(cfg.get('favicon')); add(cfg.get('logoWhite'))
for b in cfg.get('homeBanners') or []: add(b.get('img')); add(b.get('img2x')); add(b.get('mimg'))
for k in cfg.get('catalog', []):
    for ch in k.get('children', []): add(ch.get('img'))
urls = sorted(u for u in urls if u and u.startswith('/'))
s = requests.Session(); s.headers['User-Agent'] = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36'
ok = fail = 0
for u in urls:
    path = os.path.join(out, site, u.lstrip('/'))
    if os.path.exists(path): ok += 1; continue
    try:
        r = s.get(f'https://{domain}{u}', timeout=60)
        if r.status_code == 200 and not r.headers.get('content-type', '').startswith('text/html'):
            os.makedirs(os.path.dirname(path), exist_ok=True)
            open(path, 'wb').write(r.content); ok += 1
        else: fail += 1; print('FAIL', r.status_code, u)
    except Exception as e: fail += 1; print('ERR', u, e)
print(len(urls), 'ok', ok, 'fail', fail)
