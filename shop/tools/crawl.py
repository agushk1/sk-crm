import sys, os, time, gzip, hashlib, requests
urls=[l.strip() for l in open(sys.argv[1]) if l.strip()]
out=sys.argv[2]
s=requests.Session(); s.headers['User-Agent']='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36'
log=open(os.path.join(out,sys.argv[3] if len(sys.argv)>3 else '_log.tsv'),'a')
for u in urls:
    fn=os.path.join(out,hashlib.md5(u.encode()).hexdigest()+'.html.gz')
    if os.path.exists(fn): continue
    for a in range(3):
        try:
            r=s.get(u,timeout=40,allow_redirects=False); break
        except Exception as e:
            r=None; time.sleep(5)
    if r is None: log.write(f"{u}\tERR\n"); log.flush(); continue
    gzip.open(fn,'wb').write(r.content)
    log.write(f"{u}\t{r.status_code}\t{r.headers.get('location','')}\t{len(r.content)}\n"); log.flush()
    time.sleep(2)
