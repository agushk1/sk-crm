# Усі URL з sitemap сайту Хорошопу (вкладені sitemap теж) -> stdout
import sys, re, requests
dom = sys.argv[1]
s = requests.Session(); s.headers['User-Agent'] = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131 Safari/537.36'
todo = [f'https://{dom}/sitemap.xml']; seen = set(); out = []
while todo:
    u = todo.pop(0)
    if u in seen: continue
    seen.add(u)
    x = s.get(u, timeout=60).text
    for loc in re.findall(r'<loc>\s*([^<\s]+)\s*</loc>', x):
        loc = loc.replace('&amp;', '&')
        (todo if loc.endswith('.xml') else out).append(loc)
for u in [f'https://{dom}/', f'https://{dom}/ru/'] + list(dict.fromkeys(out)):
    print(u)
