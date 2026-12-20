# Усі відгуки зі сторінки Хорошопу (магазин /store-reviews/ або товар): перша сторінка + AJAX «Ще N»
# python3 reviews.py <url> [<url> ...] > out.json   (вивід: {url: [ {author,date,rating,text} ]})
import sys, re, json, time, requests
from bs4 import BeautifulSoup
def parse(html):
    out=[]
    for r in BeautifulSoup(html,'lxml').select('article[itemtype*="schema.org/Review"], [itemprop=review]'):
        a=r.find(attrs={'itemprop':'author'}); nm=a.find(attrs={'itemprop':'name'}) if a else None
        out.append({'author':(nm or a).get_text(' ',strip=True) if (nm or a) else '','date':(r.find(attrs={'itemprop':'datePublished'}) or {}).get('content'),
                    'rating':(r.find(attrs={'itemprop':'ratingValue'}) or {}).get('content'),'text':(r.find(attrs={'itemprop':'reviewBody'}) or r).get_text('\n',strip=True)})
    return out
res={}
for url in sys.argv[1:]:
    s=requests.Session(); s.headers['User-Agent']='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36'
    h=s.get(url,timeout=60).text; items=parse(h)
    m=re.search(r'data-href="(/_widget/ajax_comments/render/\?[^"]*)"',h)
    host=re.match(r'https?://[^/]+',url).group(0)
    nxt=m.group(1).replace('&amp;','&') if m else None
    while nxt:
        j=s.get(host+nxt,headers={'X-Requested-With':'XMLHttpRequest','Referer':url},timeout=60).json()
        if j.get('status')!='OK': break
        r=j['response']; items+=parse(r.get('html',''))
        nxt=r.get('next_uri') if r.get('show_more') else None
        time.sleep(0.7)
    seen=set(); uniq=[]
    for it in items:
        k=(it['author'],it['date'],it['text'])
        if k not in seen: seen.add(k); uniq.append(it)
    res[url]=uniq
print(json.dumps(res,ensure_ascii=False,indent=1))
