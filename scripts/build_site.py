"""Offline site processing: USGS 1 m DEM + USGS 2023 lidar + Overture/OSM -> compact browser data.
Local frame: x = E-388773, y = N-3773945 (EPSG:26911 metres), z = elevation (NAVD88 m) - 175."""
import json, sys, numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter, distance_transform_edt, label
from PIL import Image, ImageDraw
from pyproj import Transformer
from shapely.geometry import shape, Point, Polygon, box
from shapely.ops import transform
D = sys.argv[1]; OUT = sys.argv[2]
OE, ON, OZ = 388773., 3773945., 175.
E0, N0, E1, N1 = 388555, 3773690, 388975, 3774130          # site-model rectangle
dem = np.load(f'{D}/dem_B23.npy')                           # rows from N 3774800, cols from E 387900
def demwin(e0, n0, e1, n1, s=1): return dem[int(3774800-n1):int(3774800-n0)+1:s, int(e0-387900):int(e1-387900)+1:s]
z = demwin(E0, N0, E1, N1); H, W = z.shape
q = np.round((z-100)*100).astype('<u2'); json.dump(q.ravel().tolist(), open(f'{OUT}/terrain.json','w'), separators=(',',':'))
z2 = dem[0:1800:8, 0:1800:8]; json.dump(np.round((z2-100)*100).astype('<u2').ravel().tolist(), open(f'{OUT}/terrain_outer.json','w'), separators=(',',':'))
T = Transformer.from_crs(4326, 26911, always_xy=True)
loc = lambda g: transform(lambda x, y, z=None: tuple(np.array(T.transform(x, y)) - np.array([[OE], [ON]])), g)
P = np.load(f'{D}/pc_CA_LosAngeles_1_B23.npy'); e, n, pz, cl = P[:,0], P[:,1], P[:,2], P[:,3]
rect = box(E0-OE, N0-ON, E1-OE, N1-ON)
# --- context buildings: Overture footprints, lidar roof heights where covered
r = .5; Wg, Hg = int((E1-E0)/r), int((N1-N0)/r)
k = (e > E0) & (e < E1) & (n > N0) & (n < N1)
ii = ((e[k]-E0)/r).astype(int); jj = ((N1-n[k])/r).astype(int)
dsm = np.full((Hg, Wg), -1.); np.maximum.at(dsm, (jj, ii), pz[k])
ix = distance_transform_edt(dsm < 0, return_distances=False, return_indices=True); dsm = dsm[tuple(ix)]
ground = np.array(Image.fromarray(z.astype('f4')).resize((Wg, Hg), Image.BILINEAR)); chm = dsm-ground
B = []; mask = np.zeros((Hg, Wg), bool)
for b in json.load(open(f'{D}/ov_building.json')):
    g = loc(shape(b['g'])); hero = 'Southwest Museum' in (b['name'] or '')
    for pl in (g.geoms if g.geom_type == 'MultiPolygon' else [g]):
        near = rect.contains(pl.centroid)
        im = Image.new('1', (Wg, Hg)); ImageDraw.Draw(im).polygon([((x+OE-E0)/r, (N1-ON-y)/r) for x, y in pl.exterior.coords], fill=1); m = np.array(im)
        if near: mask |= m
        if hero or not near and pl.distance(rect) == 0: continue
        if Point(-52, -64).distance(pl) < 9: continue        # tunnel portal: modelled by hand
        c = pl.centroid; ce, cn = c.x+OE, c.y+ON
        if not (387905 < ce < 389690 and 3773005 < cn < 3774790): continue
        gs = [dem[int(3774800-(y+ON)), int(x+OE-387900)] for x, y in pl.exterior.coords if 387900 < x+OE < 389699 and 3773001 < y+ON < 3774800]
        if near and m.sum() > 8:
            top = float(np.percentile(dsm[m], 60)); src = 'lidar'
        else: top = float(np.median(gs)) + (b['h'] or 5); src = 'overture'
        top = max(top, max(gs)+2.4)
        s = pl.simplify(.25)
        # canopy over a small roof can pass for a storey: hold houses to 8 m above their highest ground
        if s.area < 20: continue
        top = min(top, max(gs) + (8 if s.area < 250 else 14))
        B.append(dict(p=[[round(x, 1), round(y, 1)] for x, y in s.exterior.coords[:-1]], z0=round(min(gs)-OZ-1, 1), z1=round(top-OZ, 1), near=near, **({'n': b['name']} if b['name'] else {})))
# --- trees: canopy maxima in lidar height model outside every footprint
from scipy.ndimage import binary_dilation
veg = chm.copy(); veg[binary_dilation(mask, iterations=2)] = 0
# measured hero roofs + rail catenary excluded
import math
a = math.radians(31.4)
yy, xx = np.mgrid[0:Hg, 0:Wg]; X = E0+xx*r+r/2-OE; Y = N1-yy*r-r/2-ON
U = X*math.cos(a)+Y*math.sin(a); V = -X*math.sin(a)+Y*math.cos(a)
for u0, v0, u1, v1 in [(-33,32,-1.5,48),(-31.5,1,-13,14),(-27,-13,21,5.5),(19.5,-11,33,3),(3.5,3,17.5,32)]: veg[(U>u0)&(U<u1)&(V>v0)&(V<v1)] = 0
S = json.load(open(f'{D}/ov_segment.json')); lines = []
for s in S:
    if s['g']['type'] != 'LineString': continue
    lines.append((loc(shape(s['g'])), s['s'], s['c'], s['name']))
rail = Image.new('1', (Wg, Hg)); dr = ImageDraw.Draw(rail)
for g, t, c, nme in lines:
    if t == 'rail': dr.line([((x+OE-E0)/r, (N1-ON-y)/r) for x, y in g.coords], fill=1, width=22)
veg[np.array(rail)] = 0
sm = gaussian_filter(veg, 1.4); pk = (sm == maximum_filter(sm, 9)) & (sm > 2.0)
trees = []
for j, i in zip(*np.where(pk)):
    h = float(veg[max(0,j-2):j+3, max(0,i-2):i+3].max())
    if h > 32 or h < 2.2: continue
    # crown radius: rays until the canopy falls below 45% of the top
    rs = []
    for t in np.arange(0, 2*np.pi, np.pi/6):
        d = 0
        while d < 14:
            jj_, ii_ = int(j+math.sin(t)*d), int(i+math.cos(t)*d)
            if not (0 <= jj_ < Hg and 0 <= ii_ < Wg) or sm[jj_, ii_] < .45*sm[j, i]: break
            d += 1
        rs.append(d*r)
    R = float(np.median(rs)); kind = 1 if (h > 11 and R < 2.6) else 0          # 1 = palm
    trees.append([round(float(X[j, i]), 1), round(float(Y[j, i]), 1), round(float(ground[j, i])-OZ, 1), round(h, 1), round(max(1.0, R), 1), kind])
# --- surface mask texture: R road/paving, G path/steps, B rail
sc = 4; im = [Image.new('L', ((E1-E0)*sc, (N1-N0)*sc)) for _ in range(3)]; dd = [ImageDraw.Draw(i) for i in im]
wid = dict(residential=8, tertiary=11, secondary=17, service=5.5, motorway=26, unknown=5, footway=1.6, steps=1.6, light_rail=3.2, trunk=20, primary=17, path=1.4, cycleway=2.5)
names = []
for g, t, c, nme in lines:
    ch = 2 if t == 'rail' else (1 if c in ('footway', 'steps', 'path', 'cycleway', 'pedestrian') else 0)
    pts = [((x+OE-E0)*sc, (N1-ON-y)*sc) for x, y in g.coords]; w = int(wid.get(c, 6)*sc)
    dd[ch].line(pts, fill=255, width=w, joint='curve')
    for x, y in (pts[0], pts[-1]):
        if ch < 2: dd[ch].ellipse([x-w/2, y-w/2, x+w/2, y+w/2], fill=255)
    if nme and rect.intersects(g):
        m = rect.intersection(g); m = max(m.geoms, key=lambda q: q.length) if hasattr(m, 'geoms') else m
        if m.length > 25:
            p = m.interpolate(.5, normalized=True); names.append([nme, round(p.x, 1), round(p.y, 1), round(m.length)])
Image.merge('RGB', im).save(f'{OUT}/surface.png')
seen = {}
for q_ in sorted(names, key=lambda t: -t[3]): seen.setdefault(q_[0], q_)
lp = [(g, t, c, nme) for g, t, c, nme in lines]
paths = [dict(c=c, n=nme, p=[[round(x, 1), round(y, 1)] for x, y in g.coords]) for g, t, c, nme in lp if c in ('steps', 'footway') and rect.contains(g) and g.distance(Point(0, 0)) < 160]
outer_roads = [dict(c=c, s=t, p=[[round(x), round(y)] for x, y in g.simplify(1.5).coords]) for g, t, c, nme in lp if c not in ('footway', 'steps', 'path') ]
json.dump(dict(origin=dict(epsg=26911, e=OE, n=ON, z=OZ), rect=[E0-OE, N0-ON, E1-OE, N1-ON], w=W, h=H, outer=dict(x=387900-OE, y=3774800-ON, step=8, w=z2.shape[1], h=z2.shape[0]),
     buildings=B, trees=trees, names=[v[:3] for v in seen.values()], paths=paths, roads=outer_roads), open(f'{OUT}/site.json', 'w'), separators=(',', ':'), default=float)
print(W, H, len(B), sum(b['near'] for b in B), 'trees', len(trees), sum(t[5] for t in trees), [t for t in trees if t[5] and abs(t[0]) < 40 and abs(t[1]) < 60], seen.keys())
