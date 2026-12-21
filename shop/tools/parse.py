import sys, os, gzip, json, re, hashlib
from bs4 import BeautifulSoup
raw=sys.argv[1]; out=sys.argv[2]
def inner(el): return ''.join(str(c) for c in el.contents).strip() if el else ''
def txt(el): return re.sub(r'\s+',' ',el.get_text(' ',strip=True)) if el else ''
def meta(s,**kw):
    m=s.find('meta',attrs=kw); return m.get('content') if m else None
pages=[]
seen=set(); lines=[]
for ln in ['_log.tsv','_log2.tsv','_log3.tsv','_log4.tsv']:
    fp=os.path.join(raw,ln)
    if os.path.exists(fp): lines+=open(fp,encoding='utf8').read().splitlines()
for line in lines:
    f=line.split('\t'); u=f[0]; st=f[1]
    if u in seen: continue
    seen.add(u)
    if st!='200':
        pages.append({'url':u,'status':st,'location':f[2] if len(f)>2 else ''}); continue
    try: h=gzip.open(os.path.join(raw,hashlib.md5(u.encode()).hexdigest()+'.html.gz')).read().decode('utf8','replace')
    except Exception as e:
        print('BAD FILE',u,e); pages.append({'url':u,'status':'ERR','location':''}); continue
    s=BeautifulSoup(h,'lxml')
    path=re.sub(r'^https?://[^/]+','',u)
    lang='ru' if path.startswith('/ru/') else 'uk'
    p={'url':u,'path':path,'lang':lang,'status':st,
       'title':s.title.string.strip() if s.title and s.title.string else '',
       'description':meta(s,name='description'),'keywords':meta(s,name='keywords'),'robots':meta(s,name='robots'),
       'canonical':(s.find('link',rel='canonical') or {}).get('href'),
       'alternates':{l.get('hreflang'):l['href'] for l in s.find_all('link',rel='alternate') if l.get('hreflang')},
       'og':{m['property']:m.get('content') for m in s.find_all('meta',property=True) if m['property'].startswith('og:')},
       'h1':txt(s.find('h1')),
       'breadcrumbs':[{'name':txt(i.find(attrs={'itemprop':'name'})),'url':(i.find(attrs={'itemprop':'item'}) or {}).get('href') or (i.find(attrs={'itemprop':'item'}) or {}).get('content')} for i in s.select('.breadcrumbs [itemprop=itemListElement]')]}
    if p['og'].get('og:type')=='product' or s.select_one('.product__section--price'):
        p['type']='product'
        pr=s.select_one('[itemtype*="schema.org/Product"]') or s
        g=lambda k:(pr.find(attrs={'itemprop':k}) or {}).get('content') if pr.find(attrs={'itemprop':k}) else None
        p['sku']=g('sku'); p['category']=g('category'); p['brand']=meta(pr,itemprop='name') if pr.find(attrs={'itemprop':'brand'}) else None
        off=pr.find(attrs={'itemprop':'offers'})
        if off:
            p['price']=(off.find(attrs={'itemprop':'price'}) or {}).get('content'); p['currency']=(off.find(attrs={'itemprop':'priceCurrency'}) or {}).get('content')
            av=off.find(attrs={'itemprop':'availability'}); p['availability']=av.get('href') or av.get('content') if av else None
        old=s.select_one('.product-price__old-price, .product-price__item--old'); p['old_price']=txt(old) if old else None
        ar=pr.find(attrs={'itemprop':'aggregateRating'})
        if ar: p['rating']={'value':meta(ar,itemprop='ratingValue'),'count':meta(ar,itemprop='reviewCount')}
        p['images']=list(dict.fromkeys([a.get('href') for a in s.select('.gallery a[href*="/content/images/"]')]+[i.get('src') or i.get('data-src') for i in s.select('.gallery img')]))
        p['stickers']=[txt(x) for x in s.select('.productSticker-item')]
        p['description_html']=inner(s.select_one('.j-product-description'))
        p['features']=[[txt(c) for c in r.select('.product-features__cell')] for r in s.select('.product-features__row')]
        tt=[txt(t) for t in s.select('.product-heading__tab')]
        secs=[x for x in s.select('.product__section') if x.get('class')==['product__section']]
        small=[x for x in secs if not x.select('.product-features__row') and not x.select('[itemprop=review]') and not x.select('.j-product-description') and not x.select('form') and not x.select('.product-reviews') and txt(x)]
        p['tabs']=[{'title':t,'html':inner(small[i].select_one('.text') or small[i]) if i<len(small) else ''} for i,t in enumerate(tt)]
        rest=small[len(tt):]
        p['digital_info']=inner(rest[0]) if rest else ''
        bb=s.select_one('[id^=j-buy-button-widget-]'); lm=re.search(r'load-modification/(\d+)',h)
        p['product_id']=bb['id'].rsplit('-',1)[1] if bb else (lm.group(1) if lm else None)
        hc=s.select_one('.product-header__code'); p['article']=re.sub(r'^\S+\s+','',txt(hc)) if hc else p['sku']
        mods=[]
        for m in s.select('.product__modifications .modification'):
            inp=m.select_one('input[data-prop]')
            mods.append({'title':txt(m.select_one('.modification__title')),'prop':inp.get('data-prop') if inp else '','value':inp.get('value') if inp else '','options':[b.get('data-value') for b in m.select('.modification__button')]})
        p['modifications']=mods
    elif path in ('/','/ru/'):
        p['type']='home'
        p['hits']=list(dict.fromkeys([(c.select_one('a[href]') or {}).get('href') for c in s.select('.catalogCard')]))
        p['banners']=[{'img':(b.find('img') or {}).get('src'),'img2x':re.findall(r'(\S+)\s+2880w',(b.find('img') or {}).get('srcset',''))[:1],'alt':(b.find('img') or {}).get('alt'),'href':(b.select_one('a.banner-a') or {}).get('href')} for b in s.select('.banners__slider-i')]
        p['seo_html']=inner(s.select_one('.seo-text .text') or s.select_one('.seo-text'))
        menu=[]
        for a in s.select('.header a[href]'):
            menu.append({'href':a.get('href'),'text':txt(a),'cls':' '.join(a.get('class') or []),'depth':len([x for x in a.parents if x.name in('ul','li')])})
        p['menu_raw']=menu
    elif s.select_one('.catalog-grid') or s.select_one('.catalog'):
        p['type']='category'
        p['products']=[ (c.select_one('a[href]') or {}).get('href') for c in s.select('.catalogCard')]
        p['seo_html']=inner(s.select_one('.seo-text .text') or s.select_one('.seo-text'))
        p['subcats']=[{'name':txt(a),'url':a.get('href')} for a in s.select('.catalog-subcategories a, .subcategories a, .catalog-tags a')]
        nxt=s.find('link',rel='next'); p['next']=nxt['href'] if nxt else None
    elif s.select_one('.article'):
        a=s.select_one('.article'); p['type']='article'
        p['date']=meta(a,itemprop='datePublished'); p['modified']=meta(a,itemprop='dateModified')
        cov=a.select_one('.article__cover img'); p['cover']=(cov.get('src') or cov.get('data-src')) if cov else None
        p['body_html']=inner(a.select_one('.article-text'))
    else:
        p['type']='page'
        t=s.select_one('main .text') or s.select_one('main')
        p['body_html']=inner(t)
    # reviews
    rv=[]
    for r in s.select('[itemprop=review]'):
        rv.append({'author':txt(r.find(attrs={'itemprop':'author'})),'date':meta(r,itemprop='datePublished'),'rating':meta(r,itemprop='ratingValue'),'text':txt(r.select_one('[itemprop=reviewBody]') or r.select_one('.comment__text, .review-text'))})
    if rv: p['reviews']=rv
    p['images_all']=sorted(set(re.findall(r'(?:https://[a-z0-9.-]+)?/content/images/[^"\'\s\)\\]+\.(?:png|jpe?g|webp|gif|svg)',h)))
    pages.append(p)
json.dump(pages,open(out,'w'),ensure_ascii=False,indent=1)
from collections import Counter
print(len(pages),Counter(p.get('type',p['status']) for p in pages))
