# Догружає сторінки пагінації розділів і дописує товари в parsed.json
import json, sys, time, re, requests
from bs4 import BeautifulSoup
f=sys.argv[1]; P=json.load(open(f))
s=requests.Session(); s.headers['User-Agent']='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36'
for p in P:
    if p.get('type')!='category': continue
    nxt=p.get('next'); pages=1
    while nxt:
        h=s.get(nxt,timeout=60).text
        m=re.search(r'defaultHash = "([0-9a-f]+)"',h)
        if m:  # JS-перевірка Хорошопу на сторінках фільтрів: ставить cookie і перезавантажує
            s.cookies.set('challenge_passed_cat',m.group(1),domain=re.match(r'https?://([^/]+)',nxt).group(1),path='/'); time.sleep(1.2)
            h=s.get(nxt,timeout=60).text
        b=BeautifulSoup(h,'lxml'); pages+=1
        p['products']+= [(c.select_one('a[href]') or {}).get('href') for c in b.select('.catalogCard')]
        n=b.find('link',rel='next'); nxt=n['href'] if n else None
        time.sleep(1)
    p['pages']=pages
json.dump(P,open(f,'w'),ensure_ascii=False,indent=1)
print('ok')
