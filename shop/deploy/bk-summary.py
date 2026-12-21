import json,re,gzip,hashlib
P=json.load(open('/opt/shop-data/bk/parsed.json'))
for p in [p for p in P if p.get('type')=='home']:
    print('HOME',p['path'],p['title'],'| hits',len(p.get('hits',[])),'| banners',json.dumps(p.get('banners'),ensure_ascii=False)[:700])
    if p['path']=='/':
        for m in p['menu_raw']: print('M',m['depth'],m['cls'][:40],m['href'],m['text'][:50])
for c in [p for p in P if p.get('type')=='category']: print('CAT',c['path'],len(c.get('products',[])),c['h1'][:50])
print('PAGES',[p['path'] for p in P if p.get('type')=='page'][:80])
pr=[p for p in P if p.get('type')=='product']
print('PRODUCTS',len(pr),'with price',sum(1 for p in pr if p.get('price')))
for p in pr[:3]: print(json.dumps({k:p.get(k) for k in ('path','sku','article','price','stickers','modifications','images')},ensure_ascii=False)[:500])
u='https://buykey.com.ua/'
raw=gzip.open('/opt/shop-data/bk/raw/'+hashlib.md5(u.encode()).hexdigest()+'.html.gz').read().decode('utf8','replace')
for pat in [r'G-[A-Z0-9]{8,}',r'AW-\d+',r'clarity[^"]{0,80}',r'bat\.bing[^"]{0,60}',r'ti:\s*"?\d+',r'script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec',r'merchant_id[^,]{0,30}',r'oaiq[^;]{0,80}',r'logo[^>]{0,200}\.(?:png|jpe?g|svg|webp)',r'favicon[^>]{0,120}',r'tel:[^"]+',r'viber://[^"]+',r'wa\.me/[^"]+',r't\.me/[^"]+',r'mailto:[^"]+']:
    print('PAT',pat[:20],sorted(set(re.findall(pat,raw)))[:6])
