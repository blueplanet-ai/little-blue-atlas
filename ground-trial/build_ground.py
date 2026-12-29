#!/usr/bin/env python3
"""
Builds the ground data for a city from OpenStreetMap, plus San Francisco's public street tree list.

  python3 build_ground.py download san-francisco WORK_DIR   # a few minutes, 36 to 42 small map tiles
  python3 build_ground.py build san-francisco WORK_DIR ground-san-francisco.json

Paris gets no trees here, because data/osm_parks.json already has them. Add a city by adding a line to CITIES. Points are model metres (x east, z south), stored as whole numbers of
half metres: the first pair is a position, each later pair the step from the one before.
"""
import collections, concurrent.futures, glob, json, math, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

# centre lat, lon (CENTER in config.js) - south, west, north, east to download - tiles x, y - model box minX, minZ, maxX, maxZ
CITIES = {
    "san-francisco": ((37.7941, -122.40675), (37.7754, -122.4270, 37.8135, -122.3850), (6, 6), (-1781, -2990, 2672, 2081)),
    "paris": ((48.8625, 2.31875), (48.8490, 2.2840, 48.8760, 2.3535), (7, 6), (-2545, -1503, 2545, 1503)),
}
TREES = "https://data.sf.gov/resource/tkzw-k3nq.json"  # Street Tree Inventory, public domain (PDDL)
AGENT = {"User-Agent": "city-model-builder"}


def get(url):
    for wait in (3, 6, 12, 0):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers=AGENT), timeout=90).read()
        except OSError as err:
            print("retry", err)
            time.sleep(wait)
    raise SystemExit("could not load " + url)


def download(city, work):
    _, (s, w, n, e), (nx, ny), _ = CITIES[city]

    def tile(t):
        i, j = t
        box = (w + (e - w) * i / nx, s + (n - s) * j / ny, w + (e - w) * (i + 1) / nx, s + (n - s) * (j + 1) / ny)
        with open(f"{work}/{i}_{j}.osm", "wb") as f:
            f.write(get("https://api.openstreetmap.org/api/0.6/map?bbox=%f,%f,%f,%f" % box))

    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        list(pool.map(tile, [(i, j) for i in range(nx) for j in range(ny)]))
    if city == "san-francisco":
        where = "latitude between 37.7754 and 37.8210 and longitude between -122.4270 and -122.3764"
        q = urllib.parse.urlencode({"$select": "latitude,longitude", "$limit": 30000, "$where": where})
        with open(f"{work}/trees.json", "wb") as f:
            f.write(get(TREES + "?" + q))


def kind(t):
  s=t.get('surface','')
  if t.get('leisure')=='playground':return 'play'
  if t.get('leisure')=='pitch':return 'pitch'
  if t.get('landuse') in('grass','meadow','village_green','recreation_ground') or t.get('natural') in('grassland',):return 'grass'
  if t.get('natural') in('wood','scrub','shrubbery') or t.get('landuse') in('flowerbed','forest','plant_nursery'):return 'bed'
  if t.get('natural')=='water' or t.get('amenity')=='fountain':return 'water'
  if t.get('leisure') in('park','garden'):return 'park'
  if (t.get('highway') in('pedestrian','footway') and t.get('area')=='yes') or t.get('place')=='square' or t.get('area:highway') in('footway','pedestrian'):return 'plaza'
  if t.get('amenity')=='parking':return 'parking'


def simplify(p, e):
    if len(p) < 3:
        return p
    a, b = p[0], p[-1]
    length = math.dist(a, b)
    far = [abs((b[0]-a[0])*(a[1]-q[1])-(a[0]-q[0])*(b[1]-a[1]))/length if length > 1e-6 else math.dist(a, q) for q in p[1:-1]]
    m = max(far)
    if m < e:
        return [a, b]
    i = far.index(m) + 1
    return simplify(p[:i+1], e)[:-1] + simplify(p[i:], e)


def pack(p):
    out, last = [], (0, 0)
    for q in p:
        r = (round(q[0]*2), round(q[1]*2))
        out += [r[0]-last[0], r[1]-last[1]]
        last = r
    return out


def build(city, work, target):
    (la0, lo0), _, _, box = CITIES[city]
    kx = 111320*math.cos(math.radians(la0))
    N={};W={};R={}
    for f in glob.glob(f'{work}/*.osm'):
        for e in ET.parse(f).getroot():
            t={x.get('k'):x.get('v') for x in e.findall('tag')}
            if e.tag=='node':N[e.get('id')]=((float(e.get('lon'))-lo0)*kx,-(float(e.get('lat'))-la0)*111320,t)
            elif e.tag=='way':W[e.get('id')]=([x.get('ref') for x in e.findall('nd')],t)
            elif e.tag=='relation':R[e.get('id')]=([(m.get('ref'),m.get('role')) for m in e.findall('member') if m.get('type')=='way'],t)
    P=[];L=[];tr=[];bench=[]
    def pts(ids):return [[round(N[i][0],1),round(N[i][1],1)] for i in ids if i in N]
    for i,(n,t) in W.items():
      k=kind(t)
      if k and len(n)>3 and n[0]==n[-1]:P.append(dict(k=k,p=pts(n[:-1]),n=t.get('name'),s=t.get('surface')))
      elif t.get('highway') in('footway','path','pedestrian','steps') and t.get('footway') not in('crossing','sidewalk') and t.get('tunnel')!='yes' and t.get('area')!='yes' and int(t.get('layer','0') if t.get('layer','0').lstrip('-').isdigit() else 0)==0:L.append(dict(p=pts(n),k=t['highway'],s=t.get('surface')))
      elif t.get('natural')=='tree_row' or t.get('barrier')=='hedge':L.append(dict(p=pts(n),k='row' if t.get('natural') else 'hedge'))
    for i,(ms,t) in R.items():
      k=kind(t)
      if not k:continue
      segs=[list(W[r][0]) for r,ro in ms if ro!='inner' and r in W]
      while segs:
        a=segs.pop()
        ch=True
        while ch and a[0]!=a[-1]:
          ch=False
          for s in segs:
            if s[0]==a[-1]:a+=s[1:]
            elif s[-1]==a[-1]:a+=s[::-1][1:]
            else:continue
            segs.remove(s);ch=True;break
        if a[0]==a[-1] and len(a)>3:P.append(dict(k=k,p=pts(a[:-1]),n=t.get('name'),s=t.get('surface')))
    for i,(x,z,t) in N.items():
      if t.get('natural')=='tree':tr.append([round(x,1),round(z,1)])
      if t.get('amenity')=='bench':bench.append([round(x,1),round(z,1)])
    A=lambda p:abs(sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(p,p[1:]+p[:1])))/2
    P=[q for q in P if len(q['p'])>2]
    for q in P:q['a']=round(A(q['p']))
    P.sort(key=lambda q:-q['a'])

    here = lambda q: box[0] < q[0] < box[2] and box[1] < q[1] < box[3]
    order = lambda pts: sorted((q for q in pts if here(q)), key=lambda t: (t[0]//40, t[1]))
    street = []
    if city == "san-francisco":
        street = [((float(t["longitude"])-lo0)*kx, -(float(t["latitude"])-la0)*111320) for t in json.load(open(f"{work}/trees.json"))]
    areas = []
    for q in P:
        if q['k'] == 'parking' or q['a'] < 25 or not any(map(here, q['p'])):
            continue
        a = {'k': q['k'], 'p': pack(simplify(q['p'], .6))}
        if q['k'] in ('park', 'plaza') and q['n']: a['n'] = q['n']
        if q['s']: a['s'] = q['s']
        areas.append(a)
    lines = [{'k': l['k'], **({'s': l['s']} if l.get('s') else {}), 'p': pack(simplify(l['p'], .6))} for l in L if any(map(here, l['p']))]
    data = {'unit': .5, 'areas': areas, 'lines': lines, 'trees': pack(order(tr)) if city != 'paris' else [], 'street': pack(order(street)), 'bench': pack(order(bench))}
    text = json.dumps(data, separators=(',', ':'), ensure_ascii=False)
    open(target, 'w').write(text)
    print(city, {k: len(v) if k in ('areas', 'lines') else len(v)//2 for k, v in data.items() if k != 'unit'}, len(text), 'bytes')


if __name__ == "__main__":
    if sys.argv[1] == "download":
        download(*sys.argv[2:4])
    else:
        build(*sys.argv[2:5])
