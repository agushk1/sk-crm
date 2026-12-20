# Звірка нового сайту з еталоном (parsed.json краулу Хорошопу): SEO-поля, ціни, мікророзмітка
# python3 verify.py parsed.json http://127.0.0.1:3100 [host]
import sys, json, re, requests
from bs4 import BeautifulSoup
P=json.load(open(sys.argv[1])); base=sys.argv[2].rstrip('/'); host=sys.argv[3] if len(sys.argv)>3 else None
H={'Host':host} if host else {}
def txt(el): return re.sub(r'\s+',' ',el.get_text(' ',strip=True)) if el else ''
bad={}; n=0
for p in P:
    if p.get('status')!='200': continue
    n+=1
    r=requests.get(base+p['path'],headers=H,allow_redirects=False,timeout=30)
    if r.status_code!=200: bad.setdefault('status',[]).append((p['path'],r.status_code)); continue
    s=BeautifulSoup(r.text,'lxml')
    meta=lambda **k:(s.find('meta',attrs=k) or {}).get('content')
    chk={'title':(s.title.string or '').strip() if s.title else '', 'description':meta(name='description'),'keywords':meta(name='keywords'),
         'canonical':(s.find('link',rel='canonical') or {}).get('href'),'h1':txt(s.find('h1')),
         'alternates':{l.get('hreflang'):l['href'] for l in s.find_all('link',rel='alternate') if l.get('hreflang')}}
    for k,v in chk.items():
        want=p.get(k)
        if k=='robots': continue
        if (want or None)!=(v or None): bad.setdefault(k,[]).append((p['path'],want,v))
    if p.get('type')=='product':
        pr=(s.find(attrs={'itemprop':'price'}) or {}).get('content')
        if str(pr)!=str(p.get('price')): bad.setdefault('price',[]).append((p['path'],p.get('price'),pr))
        rc=(s.find(attrs={'itemprop':'reviewCount'}) or {}).get('content')
        want=(p.get('rating') or {}).get('count')
        if want and rc!=want: bad.setdefault('reviewCount',[]).append((p['path'],want,rc))
print('pages',n)
for k,v in bad.items():
    print(k,len(v)); [print('   ',x) for x in v[:4]]
