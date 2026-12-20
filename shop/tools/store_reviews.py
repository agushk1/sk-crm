# Усі відгуки про магазин з /store-reviews/ (+ сторінки filter/page=N) -> JSON
import sys, re, json, time, requests
from bs4 import BeautifulSoup
dom=sys.argv[1]; out=sys.argv[2]
s=requests.Session(); s.headers['User-Agent']='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36'
def get(u):
    h=s.get(u,timeout=60).text
    m=re.search(r'defaultHash = "([0-9a-f]+)"',h)
    if m: s.cookies.set('challenge_passed_cat',m.group(1),domain=dom,path='/'); time.sleep(1.2); h=s.get(u,timeout=60).text
    return h
res=[]; seen=set(); n=1
while True:
    u=f'https://{dom}/store-reviews/' if n==1 else f'https://{dom}/store-reviews/filter/page={n}/'
    b=BeautifulSoup(get(u),'lxml'); got=0
    for r in b.select('article[itemtype*="schema.org/Review"]'):
        a=r.find(attrs={'itemprop':'author'}); nm=a.find(attrs={'itemprop':'name'}) if a else None
        rec={'author':re.sub(r'\s+',' ',(nm or a).get_text(' ',strip=True) if (nm or a) else ''),'date':(r.find(attrs={'itemprop':'datePublished'}) or {}).get('content'),
             'rating':(r.find(attrs={'itemprop':'ratingValue'}) or {}).get('content'),'text':(r.find(attrs={'itemprop':'reviewBody'}) or r).get_text('\n',strip=True)}
        k=(rec['author'],rec['date'],rec['text'])
        if k in seen: continue
        seen.add(k); res.append(rec); got+=1
    if not got or n>30: break
    n+=1; time.sleep(1)
json.dump(res,open(out,'w'),ensure_ascii=False,indent=1); print(len(res),'pages',n)
