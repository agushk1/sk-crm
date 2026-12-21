# Краул з обходом JS-перевірки Хорошопу (cookie з defaultHash) і повтором на 429.
# python3 crawl2.py urls.txt outdir   (перекачує все, що в _log.tsv не 200 або є сторінкою перевірки)
import sys, os, re, time, gzip, hashlib, requests
urls=[l.strip() for l in open(sys.argv[1]) if l.strip()]; out=sys.argv[2]
s=requests.Session(); s.headers['User-Agent']='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36'
s.headers['Accept-Language']='uk-UA,uk;q=0.9'
log=open(os.path.join(out,'_log.tsv'),'w'); shown=0
def challenge(h):
    m=re.search(r'defaultHash\s*=\s*"([0-9a-f]+)"',h)
    if not m: return None
    c=re.search(r'cookie\s*=\s*["\'`]?\s*([a-zA-Z_]+)\s*=',h)
    return (c.group(1) if c else 'challenge_passed_cat', m.group(1))
for u in urls:
    dom=re.match(r'https?://([^/]+)',u).group(1)
    for a in range(6):
        try: r=s.get(u,timeout=40,allow_redirects=False)
        except Exception: time.sleep(5); continue
        if r.status_code==429: time.sleep(10*(a+1)); continue
        ch=challenge(r.text) if r.status_code==200 else None
        if ch:
            s.cookies.set(ch[0],ch[1],domain=dom,path='/'); time.sleep(1.2); continue
        break
    if r is not None and r.status_code==200 and challenge(r.text) and shown<1:
        shown+=1; print('STILL CHALLENGE',u); print(r.text[:3000])
    fn=os.path.join(out,hashlib.md5(u.encode()).hexdigest()+'.html.gz')
    gzip.open(fn+'.tmp','wb').write(r.content); os.replace(fn+'.tmp',fn)
    log.write(f"{u}\t{r.status_code}\t{r.headers.get('location','')}\t{len(r.content)}\n"); log.flush()
    time.sleep(0.8)
print('cookies',dict(s.cookies))
