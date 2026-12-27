/**
 * Hidden-line drawings made from the solid model. Edges are tested against the model with rays toward the eye, cut faces are
 * true polygons, and the ground is drawn from the survey height field. Coordinates are metres on the picture plane.
 */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { MultiPolygon, Polygon } from 'polygon-clipping';
import type { Part } from '../architecture/kit';
import { explodeOf, FL } from '../architecture/campus';
import { DATUM, M2FT, W, type V2 } from '../data/frame';
import { LABELS, VIEWS } from '../data/places';
import { inVoid } from '../terrain/terrain';
import type { Pose } from '../cameras/rig';
import type { State } from '../store';
import { CENTRE, type Engine } from '../engine/Engine';
import { axes, chain, dedupe, edges, intersect, normals, slice, subtract, union, weld, type Edge, type Solid } from './geometry';

export type Cad = 'S-CUT' | 'A-WALL' | 'A-WALL-INTR' | 'A-FLOR' | 'A-ROOF' | 'A-FLOR-STRS' | 'A-DETL' | 'L-SITE' | 'C-TOPO' | 'C-TOPO-GRND' | 'C-ROAD' | 'L-CTXT' | 'L-PLNT' | 'A-ANNO-LEVL' | 'A-ANNO-ROOM' | 'A-ANNO-TTLB';
export interface Path { layer: Cad; w: number; p: V2[]; closed?: boolean }
export interface Fill { layer: Cad; kind: 'cut' | 'earth'; poly: MultiPolygon }
export interface Txt { layer: Cad; x: number; y: number; h: number; s: string; align: 'l' | 'c' | 'r' }
export interface Drawing { id: string; name: string; paths: Path[]; fills: Fill[]; texts: Txt[]; box: [number, number, number, number]; scaled: boolean; north: number | null }
export interface Shot { id: string; name: string; pose: Pose; eye?: { p: THREE.Vector3; q: THREE.Quaternion; fov: number }; aspect: number; section: State['section'] | null; cut: number | null; explode: number; layers: State['layers']; bare: boolean; wide: boolean; level: string | null; hideGround: boolean }
export type Step = (k: number) => void;
const R = Math.PI / 180, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), breath = () => new Promise<void>((r) => setTimeout(r, 0));

/** what a named view, or the picture on screen, shows */
export function shotOf(e: Engine, s: State, id: string | null): Shot {
  if (id) { const v = VIEWS[id]; return { id, name: ['South', 'East', 'North', 'West'].includes(v.name) ? `${v.name} elevation` : v.name, pose: v.pose, aspect: id === 'arrivalSection' ? 1.85 : 1.5, section: v.section ?? null, cut: v.cut ?? null, explode: v.explode ?? 0, layers: { ...s.layers, architecture: true, main: true, caracol: true, torrance: true, poole: true, braun: true, grounds: true, arrival: true, roofs: v.roofs !== false, partitions: true, slabs: true, terrain: true, trees: v.trees !== false, context: true }, bare: !!v.bare, wide: !!v.wide, level: v.level ?? null, hideGround: id === 'exploded' }; }
  const v = VIEWS[s.view], c = e.wcam;
  return { id: 'current', name: s.walking ? 'Eye level' : v?.name ?? 'Current view', pose: structuredClone(e.rig.cur), eye: s.walking ? { p: c.position.clone(), q: c.quaternion.clone(), fov: c.fov } : undefined, aspect: e.w / e.h, section: s.section.on ? s.section : null, cut: s.explode > 0.001 ? null : s.cut, explode: s.explode, layers: s.layers, bare: !!v?.bare && !s.walking, wide: !!v?.wide, level: s.level, hideGround: s.view === 'exploded' && s.explode > 0 };
}
export const shown = (p: Part, L: State['layers']) => L.architecture && L[p.b === 'tunnel' || p.b === 'portal' ? 'arrival' : (p.b as 'main')] && !(p.layer === 'roofs' && !L.roofs) && !(p.layer === 'partitions' && !L.partitions) && !(p.layer === 'slabs' && !L.slabs);
export function planesOf(s: Pick<Shot, 'section' | 'cut'>): THREE.Plane[] {
  const o: THREE.Plane[] = [];
  if (s.section) { const a = s.section.angle * R, n = V(Math.cos(a), 0, -Math.sin(a)); o.push(new THREE.Plane().setFromNormalAndCoplanarPoint(s.section.flip ? n.clone().negate() : n, CENTRE.clone().addScaledVector(n, s.section.pos))); }
  if (s.cut !== null) o.push(new THREE.Plane(V(0, -1, 0), s.cut - DATUM)); return o;
}
const CADL: Record<Part['layer'], Cad> = { walls: 'A-WALL', partitions: 'A-WALL-INTR', slabs: 'A-FLOR', roofs: 'A-ROOF', glass: 'A-DETL', stairs: 'A-FLOR-STRS', site: 'L-SITE', sub: 'A-WALL', detail: 'A-DETL' };

// welded solids and their edges are the slow part, and never change
const cache = new WeakMap<Part, { s: Solid; n: Float64Array; e: Edge[] }>();
export const solidOf = (p: Part) => { let c = cache.get(p); if (!c) { const s = weld(p.geo), n = normals(s); c = { s, n, e: [...edges(s).values()].filter((e) => { if (e.n.length !== 2) return true; const [a, b] = e.n; return n[a] * n[b] + n[a + 1] * n[b + 1] + n[a + 2] * n[b + 2] < 0.99999; }) }; cache.set(p, c); } return c; };
let gbvh: MeshBVH | null = null;
function groundBvh(e: Engine) { return (gbvh ??= new MeshBVH(e.ter.geometry(1))); }
let occ: { key: string; bvh: MeshBVH } | null = null;

export async function draw(e: Engine, shot: Shot, feet: boolean, step: Step = () => {}): Promise<Drawing> {
  const planes = planesOf(shot), ter = e.ter, voids = e.camp.voids, L = shot.layers, ground = L.terrain && !shot.hideGround, near = L.context && !shot.bare;
  // picture plane
  const pose = shot.pose, a = pose.az * R, el = pose.el * R, persp = !!shot.eye || pose.fov >= 0.35;
  const d = shot.eye ? V(0, 0, 1).applyQuaternion(shot.eye.q) : V(Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el)), up = shot.eye ? V(0, 1, 0).applyQuaternion(shot.eye.q) : pose.el > 89.5 ? V(-Math.sin(a), 0, Math.cos(a)) : V(0, 1, 0), X = up.clone().cross(d).normalize(), Y = d.clone().cross(X).normalize();
  const r = shot.eye ? 10 : pose.h / 2 / Math.tan((pose.fov * R) / 2), t = shot.eye ? shot.eye.p.clone().addScaledVector(d, -r) : V(...pose.t), E = t.clone().addScaledVector(d, r), hh = shot.eye ? r * Math.tan((shot.eye.fov * R) / 2) : pose.h / 2, hw = hh * shot.aspect;
  if (persp && !shot.eye && r < 700) E.y = Math.max(E.y, ter.at(E.x, E.z) + 1.4);
  const tx = X.dot(t), ty = Y.dot(t);
  const proj = (x: number, y: number, z: number): V2 => { if (!persp) return [X.x * x + X.y * y + X.z * z - tx, Y.x * x + Y.y * y + Y.z * z - ty]; const ax = x - E.x, ay = y - E.y, az = z - E.z, k = r / Math.max(0.02, -(ax * d.x + ay * d.y + az * d.z)); return [(X.x * ax + X.y * ay + X.z * az) * k, (Y.x * ax + Y.y * ay + Y.z * az) * k]; };
  const eps = persp ? 0 : Math.max(0.0022, hh * 7e-5);

  // model in this view, with the levels lifted apart if asked
  const list = e.meshes.filter(({ p }) => shown(p, L)), lift = (p: Part) => explodeOf(p) * shot.explode;
  const key = [list.map(({ p }) => e.camp.parts.indexOf(p)).join(), shot.explode, near, shot.wide].join('|');
  if (occ?.key !== key) {
    const extra: THREE.BufferGeometry[] = near ? [e.near.geometry, ...(shot.wide ? [(e.far.children[0] as THREE.Mesh).geometry, (e.far.children[1] as THREE.Mesh).geometry] : [])] : []; let n = 0; const body = list.filter(({ p }) => p.id !== 'ribs'); for (const { p } of body) n += p.geo.attributes.position.count; const ex = extra.map((g) => (g.index ? g.toNonIndexed() : g).attributes.position.array); for (const x of ex) n += x.length / 3;
    const P = new Float32Array(n * 3); let o = 0; for (const { p } of body) { const s = p.geo.attributes.position.array, dy = lift(p); P.set(s, o); if (dy) for (let i = o + 1; i < o + s.length; i += 3) P[i] += dy; o += s.length; } for (const x of ex) { P.set(x, o); o += x.length; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); await breath(); occ = { key, bvh: new MeshBVH(g) };
  }
  const bvh = occ.bvh, gb = ground ? groundBvh(e) : null; step(0.12); await breath();

  /* ---- cut faces ---- */
  const fills: Fill[] = [], paths: Path[] = [], cutPolys: MultiPolygon = [], earthPolys: MultiPolygon = []; let floor = -hh;
  const [x0, z0, x1, z1] = [ter.x0 + 0.5, ter.zTop + 0.5, ter.x0 + ter.w - 1.5, ter.zTop + ter.h - 1.5];
  for (const pl of planes) {
    if (pl.normal.dot(persp ? t.clone().sub(E).normalize() : d.clone().negate()) < 0.08) continue; // seen edge on, or from behind
    const [ex, ey] = axes(pl.normal), o = pl.coplanarPoint(V()), back = (q: number[]): V2 => { const w = V().addScaledVector(ex, q[0]).addScaledVector(ey, q[1]).addScaledVector(pl.normal, -pl.constant); return proj(w.x, w.y, w.z); }; void o;
    const polys: Polygon[] = []; for (const { p } of list) { if (p.id === 'ribs' || p.layer === 'glass') continue; const dy = lift(p), q = dy ? new THREE.Plane(pl.normal, pl.constant + pl.normal.y * dy) : pl; for (const g of slice(solidOf(p).s, q, ex, ey)) polys.push(dy ? g.map((r2) => r2.map(([x, y]): V2 => [x + ex.y * dy, y + ey.y * dy])) : g); }
    let arch = union(polys), earth: MultiPolygon = [];
    if (ground) {
      if (Math.abs(pl.normal.y) < 0.5) { // vertical cut: the ground line, down to well below the lowest floor
        const c = V(...W(0, 0, 0)), s0 = ex.dot(c), pt = (s: number, y: number) => V().addScaledVector(ex, s).addScaledVector(pl.normal, -pl.constant).setY(y), line: V2[] = []; for (let s = s0 - 330; s <= s0 + 330; s += 0.5) { const q = pt(s, 0); if (q.x < x0 || q.x > x1 || q.z < z0 || q.z > z1) continue; line.push([s, ey.y * ter.at(q.x, q.z)]); }
        if (line.length > 2) { const lo = Math.min(...line.map((q) => q[1]), (pose.t[1] - hh) * ey.y) - 2; earth = [[[...line, [line[line.length - 1][0], lo], [line[0][0], lo]]]]; }
        const holes: Polygon[] = []; for (const v of voids) { const ca = Math.cos(v.a), sa = Math.sin(v.a), dir = ex, q = pt(0, 0); // the void box in this plane is a rectangle
          const ux = (q.x - v.x) * ca - (q.z - v.z) * sa, uz = (q.x - v.x) * sa + (q.z - v.z) * ca, dx = dir.x * ca - dir.z * sa, dz = dir.x * sa + dir.z * ca; let lo2 = -1e9, hi2 = 1e9; for (const [p0, dd, h] of [[ux, dx, v.hx], [uz, dz, v.hz]]) { if (Math.abs(dd) < 1e-9) { if (Math.abs(p0) > h) hi2 = -1e9; continue; } const a1 = (-h - p0) / dd, b1 = (h - p0) / dd; lo2 = Math.max(lo2, Math.min(a1, b1)); hi2 = Math.min(hi2, Math.max(a1, b1)); } if (hi2 - lo2 > 0.01) holes.push([[[lo2, v.y0], [hi2, v.y0], [hi2, v.y1], [lo2, v.y1]]]); }
        earth = subtract(earth, union([...holes, ...arch]));
      } else { // level cut: ground higher than the cut
        const y = -pl.constant / pl.normal.y, st = 1, seg: number[] = [], g = (i: number, j: number) => ter.data[j * ter.w + i] - y, P = (i: number, j: number): V2 => { const q = V(ter.x0 + i, y, ter.zTop + j); return [ex.dot(q), ey.dot(q)]; }; const W0 = ter.w - 1, H0 = ter.h - 1, val = (i: number, j: number) => (i <= 0 || j <= 0 || i >= W0 || j >= H0 ? -1 : g(i, j));
        march(ter.w, ter.h, st, val, (a1, b1) => { const p = P(...a1), q = P(...b1); seg.push(p[0], p[1], q[0], q[1]); }); const rings = chain(seg, 1e4).filter((l) => l.length > 3).map((l) => l.slice(0, -1)); earth = union(rings.map((q) => [q])); const holes = voids.filter((v) => v.y0 < y && v.y1 > y).map((v): Polygon => { const c = Math.cos(v.a), s = Math.sin(v.a); return [[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const lx = i * v.hx, lz = j * v.hz, q = V(v.x + lx * c + lz * s, y, v.z - lx * s + lz * c); return [ex.dot(q), ey.dot(q)] as V2; })]; });
        earth = subtract(earth, union([...holes, ...arch]));
      }
    }
    for (const other of planes) if (other !== pl) { const n2: V2 = [other.normal.dot(ex), other.normal.dot(ey)], c2 = other.constant - pl.constant * other.normal.dot(pl.normal), l = Math.hypot(...n2); if (l < 1e-6) continue; const nx = n2[0] / l, ny = n2[1] / l, q = -c2 / l, B = 900, half: MultiPolygon = [[[[nx * q - ny * B, ny * q + nx * B], [nx * q + ny * B, ny * q - nx * B], [nx * (q + B) + ny * B, ny * (q + B) - nx * B], [nx * (q + B) - ny * B, ny * (q + B) + nx * B]]]]; arch = intersect(arch, half); earth = intersect(earth, half); }
    const out = (m: MultiPolygon, y0 = -hh) => intersect(m.map((p) => p.map((q) => q.map(back))), [[[[-hw, y0], [hw, y0], [hw, hh], [-hw, hh]]]]);
    const a1 = out(arch), low = (m: MultiPolygon, f0: (l: number[]) => number) => f0(m.flatMap((p) => p[0].map((q) => q[1]))); let g1 = out(earth);
    if (Math.abs(pl.normal.y) < 0.5 && !persp && pose.el === 0 && g1.length) { const line = arch.length ? low(a1, (l) => Math.min(...l, hh)) : hh, g0 = Math.min(...earth[0]?.[0].map((q) => back(q)[1]).filter((y) => y > -hh) ?? [hh]); floor = Math.max(-hh, Math.min(line, g0 > -hh + 1 ? g0 : line) - hh * 0.12); g1 = out(earth, floor); }
    cutPolys.push(...a1); earthPolys.push(...g1); await breath();
  }
  // a picture of the cut, so lines behind solid matter can be skipped at once
  let covered: ((x: number, y: number) => boolean) | null = null;
  if (cutPolys.length || earthPolys.length) {
    const k = Math.min(4096 / (2 * hw), 4096 / (2 * hh)), cw = Math.ceil(2 * hw * k), ch = Math.ceil(2 * hh * k), c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d', { willReadFrequently: true })!;
    for (const p of [...cutPolys, ...earthPolys]) { g.beginPath(); for (const q of p) q.forEach(([x, y], i) => (i ? g.lineTo((x + hw) * k, (hh - y) * k) : g.moveTo((x + hw) * k, (hh - y) * k))); g.fill('evenodd'); }
    const px = g.getImageData(0, 0, cw, ch).data; covered = (x, y) => { const i = Math.floor((x + hw) * k), j = Math.floor((hh - y) * k); return i >= 0 && j >= 0 && i < cw && j < ch && px[(j * cw + i) * 4 + 3] > 140; };
  }
  step(0.3);

  /* ---- what is in front of a point ---- */
  const ray = new THREE.Ray(), P = V(), Q = V(), facing = planes.filter((pl) => pl.normal.dot(d) < 0);
  type Hit = { t: number; n: THREE.Vector3; p: THREE.Vector3 };
  const cast = (p: THREE.Vector3): { h: Hit | null; far: number; blocked: boolean } => {
    let far: number; if (persp) { ray.origin.copy(E); ray.direction.copy(p).sub(E); far = ray.direction.length(); ray.direction.divideScalar(far); } else { far = 900; ray.origin.copy(p).addScaledVector(d, far); ray.direction.copy(d).negate(); }
    let from = 0; for (const pl of persp ? planes : facing) { const den = pl.normal.dot(ray.direction), s = pl.distanceToPoint(ray.origin); if (den > 1e-9 && s < 0) from = Math.max(from, -s / den); }
    if (gb) { // enter the survey block from its side, not from under it
      let enter = from; for (const [o, q, lo, hi] of [[ray.origin.x, ray.direction.x, x0, x1], [ray.origin.z, ray.direction.z, z0, z1]]) if (Math.abs(q) > 1e-9) enter = Math.max(enter, Math.min((lo - o) / q, (hi - o) / q));
      if (enter > 0 && enter < far && !covered) { ray.at(enter, Q); if (Q.x > x0 - 1 && Q.x < x1 + 1 && Q.z > z0 - 1 && Q.z < z1 + 1 && Q.y < ter.at(Q.x, Q.z) - 0.02 && !inVoid(voids, Q.x, Q.y, Q.z)) return { h: null, far, blocked: true }; }
    }
    const f = bvh.raycastFirst(ray, THREE.DoubleSide, from + 1e-4, far + 400) as unknown as THREE.Intersection | null; let h: Hit | null = f ? { t: f.distance, n: f.face!.normal, p: f.point } : null;
    if (gb) { let s = from + 1e-4; for (let i = 0; i < 6; i++) { const g = gb.raycastFirst(ray, THREE.DoubleSide, s, Math.min(far + 60, h?.t ?? 1e9)) as unknown as THREE.Intersection | null; if (!g) break; if (inVoid(voids, g.point.x, g.point.y, g.point.z, 0.02)) { s = g.distance + 0.01; continue; } h = { t: g.distance, n: g.face!.normal, p: g.point }; break; } }
    return { h, far, blocked: false };
  };
  /** 0 hidden, 1 a plain edge, 2 an outline with open space behind it */
  const look = (p: THREE.Vector3, sx: number, sy: number): number => {
    const q0 = proj(p.x, p.y, p.z); if (covered?.(q0[0], q0[1])) return 0; const z = persp ? (r > 0 ? -(p.x - E.x) * d.x - (p.y - E.y) * d.y - (p.z - E.z) * d.z : 1) : 1, o = persp ? Math.max(0.0015, (z / r) * hh * 7e-5) : eps; let vis = 0, own = 0, deep = 0; let n0: THREE.Vector3 | null = null, same = false;
    for (const s of [1, -1]) {
      P.copy(p).addScaledVector(X, sx * o * s).addScaledVector(Y, sy * o * s); const c = cast(P); if (c.blocked) continue; if (!c.h) { vis++; deep = 99; continue; }
      const off = Math.abs(c.h.n.dot(V().copy(p).sub(c.h.p))), mine = off < 0.004 && Math.abs(c.h.t - c.far) < 0.6; if (mine) { vis++; own++; if (n0 && n0.dot(c.h.n) > 0.9995) same = true; n0 = c.h.n.clone(); } else if (c.h.t > c.far - 0.004) { vis++; deep = Math.max(deep, c.h.t - c.far); }
    }
    if (!vis || (own === 2 && same)) return 0; return deep > 0.7 ? 2 : 1;
  };
  const clear = (p: THREE.Vector3, tol: number) => { const q0 = proj(p.x, p.y, p.z); if (Math.abs(q0[0]) > hw || Math.abs(q0[1]) > hh || covered?.(q0[0], q0[1])) return false; const c = cast(p); return !c.blocked && (!c.h || c.h.t > c.far - tol); };
  const keep = (p: THREE.Vector3) => planes.every((pl) => pl.distanceToPoint(p) >= -1e-6);

  /* ---- edges of the model ---- */
  const bins = new Map<string, { layer: Cad; w: number; s: number[] }>(), put = (layer: Cad, w: number, a1: V2, b1: V2) => { const k = layer + w, b = bins.get(k) ?? bins.set(k, { layer, w, s: [] }).get(k)!; b.s.push(a1[0], a1[1], b1[0], b1[1]); };
  const A = V(), B = V(), M = V(); let clock = performance.now();
  const trace = (layer: Cad, wEdge: number, wOut: number) => { // A to B, already in world space
    for (const pl of planes) { const da = pl.distanceToPoint(A), db = pl.distanceToPoint(B); if (da < 1e-6 && db < 1e-6) return; if (da < 0) A.lerp(B, da / (da - db)); else if (db < 0) B.lerp(A, db / (db - da)); }
    if (persp) { const za = E.dot(d) - A.dot(d), zb = E.dot(d) - B.dot(d); if (za < 0.05 && zb < 0.05) return; if (za < 0.05) A.lerp(B, (0.05 - za) / (zb - za)); else if (zb < 0.05) B.lerp(A, (0.05 - zb) / (za - zb)); }
    const pa = proj(A.x, A.y, A.z), pb = proj(B.x, B.y, B.z), clip = window2(pa, pb, hw, hh); if (!clip) return; const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]); if (len < hh * 1.2e-4) return;
    const sx = -(pb[1] - pa[1]) / len, sy = (pb[0] - pa[0]) / len, za = persp ? E.dot(d) - A.dot(d) : 1, zb = persp ? E.dot(d) - B.dot(d) : 1, at = (k: number) => (persp ? M.copy(A).lerp(B, (k * za) / (zb + k * (za - zb))) : M.copy(A).lerp(B, k)); // k runs evenly along the drawn line
    const [k0, k1] = clip, n = Math.max(1, Math.min(120, Math.ceil(((k1 - k0) * len) / (hh * 0.008)))), dk = (k1 - k0) / n; let start = k0, prev = -1; const xy = (k: number): V2 => [pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k], end = (k: number) => { if (prev > 0 && k - start > 1e-6) put(layer, prev === 2 ? wOut : wEdge, xy(start), xy(k)); start = k; };
    for (let i = 0; i < n; i++) { const k = k0 + (i + 0.5) * dk, s = look(at(k), sx, sy); if (prev >= 0 && s !== prev) { let lo = k - dk, hi = k; for (let j = 0; j < 7; j++) { const m = (lo + hi) / 2; if (look(at(m), sx, sy) === prev) lo = m; else hi = m; } end((lo + hi) / 2); } prev = s; } end(k1);
  };
  const eyeTo = (x: number, y: number, z: number, n: Float64Array, i: number) => (persp ? n[i] * (E.x - x) + n[i + 1] * (E.y - y) + n[i + 2] * (E.z - z) : n[i] * d.x + n[i + 1] * d.y + n[i + 2] * d.z);
  let done = 0;
  for (const { p } of list) {
    done++; if (p.id === 'ribs' || p.layer === 'glass') continue; const { s, n, e: es } = solidOf(p), v = s.v, dy = lift(p), layer = CADL[p.layer], fine = p.layer === 'detail';
    for (const q of es) {
      const ax = v[q.a * 3], ay = v[q.a * 3 + 1] + dy, az = v[q.a * 3 + 2], bx = v[q.b * 3], by = v[q.b * 3 + 1] + dy, bz = v[q.b * 3 + 2];
      if (q.n.length === 2) { const [i, j] = q.n, fi = eyeTo(ax, ay - dy, az, n, i), fj = eyeTo(ax, ay - dy, az, n, j), dot = n[i] * n[j] + n[i + 1] * n[j + 1] + n[i + 2] * n[j + 2]; if (fi < 1e-6 && fj < 1e-6) continue; if (dot > 0.9135 && fi > -1e-6 === fj > -1e-6) continue; } // both faces turned away, or a facet of a curve
      A.set(ax, ay, az); B.set(bx, by, bz); trace(layer, fine ? 0.09 : 0.15, fine ? 0.13 : 0.3);
    }
    if (performance.now() - clock > 30) { step(0.3 + (0.45 * done) / list.length); await breath(); clock = performance.now(); }
  }
  for (const b of bins.values()) b.s = dedupe(b.s);
  if (near) { // neighbours, lightly
    const gs = [e.near.geometry, ...(shot.wide ? [(e.far.children[1] as THREE.Mesh).geometry] : [])]; for (const g of gs) { const s = weld(g), n = normals(s); for (const q of edges(s).values()) { if (q.n.length === 2) { const [i, j] = q.n; if (n[i] * n[j] + n[i + 1] * n[j + 1] + n[i + 2] * n[j + 2] > 0.9) continue; if (eyeTo(s.v[q.a * 3], s.v[q.a * 3 + 1], s.v[q.a * 3 + 2], n, i) < 0 && eyeTo(s.v[q.a * 3], s.v[q.a * 3 + 1], s.v[q.a * 3 + 2], n, j) < 0) continue; } A.fromArray(s.v, q.a * 3); B.fromArray(s.v, q.b * 3); trace('L-CTXT', 0.13, 0.13); if (performance.now() - clock > 30) { await breath(); clock = performance.now(); } } }
  }
  step(0.78);

  /* ---- ground ---- */
  if (ground) {
    const seg: number[] = [], push = (layer: Cad, w: number, a1: THREE.Vector3, b1: THREE.Vector3, tol: number) => { M.copy(a1).lerp(b1, 0.5); if (!keep(M) || !clear(M, tol)) return; const p = proj(a1.x, a1.y, a1.z), q = proj(b1.x, b1.y, b1.z); put(layer, w, p, q); }; void seg;
    if (pose.el > 12 || persp) { // contours, five feet or two metres apart
      const c = feet ? 5 / M2FT : 2, base = Math.ceil((120 - DATUM) / c), g = ter.data; let lo = 1e9, hi = -1e9; for (const y of g) { if (y < lo) lo = y; if (y > hi) hi = y; } const datum = (n: number) => n * c + (feet ? 0 : 0); void base;
      for (let n = Math.ceil((lo + DATUM) / c); datum(n) - DATUM < hi; n++) { const y = datum(n) - DATUM, w = n % 5 ? 0.09 : 0.15; march(ter.w, ter.h, 1, (i, j) => g[j * ter.w + i] - y, (a1, b1) => { A.set(ter.x0 + a1[0], y, ter.zTop + a1[1]); const q = proj(A.x, A.y, A.z); if (Math.abs(q[0]) > hw + 1 || Math.abs(q[1]) > hh + 1 || inVoid(voids, A.x, A.y, A.z)) return; B.set(ter.x0 + b1[0], y, ter.zTop + b1[1]); push('C-TOPO', w, A.clone(), B.clone(), 0.5); }); if (performance.now() - clock > 30) { await breath(); clock = performance.now(); } }
      for (const [set, layer, w] of [[e.site.roads.filter((q) => q.s === 'road'), 'C-ROAD', 0.15], [e.site.paths, 'L-SITE', 0.09]] as [{ p: [number, number][] }[], Cad, number][]) for (const q of set) for (let i = 0; i < q.p.length - 1; i++) { const [px, py] = q.p[i], [qx, qy] = q.p[i + 1], l = Math.hypot(qx - px, qy - py), n = Math.max(1, Math.ceil(l / 1.5)); for (let j = 0; j < n; j++) { const f = (k: number) => { const x = px + ((qx - px) * k) / n, z = -(py + ((qy - py) * k) / n); return V(x, ter.at(x, z), z); }, s = f(j), u = f(j + 1); if (s.x < x0 || s.x > x1 || s.z < z0 || s.z > z1 || u.x < x0 || u.x > x1 || u.z < z0 || u.z > z1) continue; push(layer, w, s, u, 0.6); } }
    }
    step(0.88); await breath();
    // where walls meet the ground
    for (const { p } of list) { if (p.layer === 'glass' || p.layer === 'detail' || p.layer === 'roofs' || lift(p)) continue; const { s } = solidOf(p), v = s.v, T = s.t;
      const tri = (a1: number[], b1: number[], c1: number[], depth: number) => { const f = [a1, b1, c1].map((q) => q[1] - ter.at(q[0], q[2])), l = [[a1, b1], [b1, c1], [c1, a1]].map(([p1, q1]) => Math.hypot(p1[0] - q1[0], p1[1] - q1[1], p1[2] - q1[2])), m = Math.max(...l), mn = Math.min(...f), mx = Math.max(...f); if ((mn > 0 || mx < 0) && Math.min(Math.abs(mn), Math.abs(mx)) > m * 1.2) return;
        if (m > 1.2 && depth < 14) { const i = l.indexOf(m), tr = [a1, b1, c1], u = tr[i], w = tr[(i + 1) % 3], x = tr[(i + 2) % 3], h = u.map((q, j) => (q + w[j]) / 2); tri(u, h, x, depth + 1); tri(h, w, x, depth + 1); return; } if (mn > 0 || mx < 0) return;
        const o: THREE.Vector3[] = [], tr = [a1, b1, c1]; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; if (f[i] > 0 !== f[j] > 0) o.push(V().fromArray(tr[i]).lerp(V().fromArray(tr[j]), f[i] / (f[i] - f[j]))); } if (o.length === 2 && !inVoid(voids, (o[0].x + o[1].x) / 2, (o[0].y + o[1].y) / 2, (o[0].z + o[1].z) / 2)) push('C-TOPO-GRND', 0.3, o[0], o[1], 0.12); };
      for (let i = 0; i < T.length; i += 3) tri(v.slice(T[i] * 3, T[i] * 3 + 3), v.slice(T[i + 1] * 3, T[i + 1] * 3 + 3), v.slice(T[i + 2] * 3, T[i + 2] * 3 + 3), 0); if (performance.now() - clock > 30) { await breath(); clock = performance.now(); } }
    if (pose.el > 60 && L.trees && L.landscape) for (const [x, y, , , rad] of e.site.trees) { if (e.camp.clear(x, -y)) continue; const c = proj(x, ter.at(x, -y), -y); if (Math.abs(c[0]) > hw - rad || Math.abs(c[1]) > hh - rad) continue; paths.push({ layer: 'L-PLNT', w: 0.09, closed: true, p: Array.from({ length: 28 }, (_, i): V2 => { const g = (i / 28) * Math.PI * 2, q = proj(x + Math.cos(g) * rad, ter.at(x, -y), -y + Math.sin(g) * rad); return q; }) }); }
  }
  for (const b of bins.values()) for (const l of chain(b.s)) paths.push({ layer: b.layer, w: b.w, p: l });
  if (earthPolys.length) { fills.push({ layer: 'C-TOPO-GRND', kind: 'earth', poly: earthPolys }); for (const p of earthPolys) for (const q of p) paths.push(...border(q, hw, hh, floor).map((l): Path => ({ layer: 'C-TOPO-GRND', w: 0.35, p: l }))); }
  if (cutPolys.length) { fills.push({ layer: 'S-CUT', kind: 'cut', poly: cutPolys }); for (const p of cutPolys) for (const q of p) paths.push({ layer: 'S-CUT', w: 0.5, p: q, closed: true }); }

  for (const q of paths) q.p = q.p.filter((v, i) => !i || Math.hypot(v[0] - q.p[i - 1][0], v[1] - q.p[i - 1][1]) > 2e-4);
  for (const q of paths) while (q.closed && q.p.length > 1 && Math.hypot(q.p[0][0] - q.p[q.p.length - 1][0], q.p[0][1] - q.p[q.p.length - 1][1]) < 2e-4) q.p.pop();
  for (const q of paths) if (!q.closed && q.p.length === 3 && Math.hypot(q.p[0][0] - q.p[2][0], q.p[0][1] - q.p[2][1]) < 1e-3) q.p.pop();
  const solid = paths.filter((q) => q.p.length > (q.closed ? 2 : 1)); paths.length = 0; for (const q of solid) paths.push(q);

  /* ---- notes ---- */
  const texts: Txt[] = [], hgt = hh * 0.016, fmt = (m: number) => (feet ? `${(m * M2FT).toFixed(1)} ft` : `${m.toFixed(2)} m`);
  if (!persp && pose.el === 0) for (const [n, z] of [['Tunnel', 144.0], ['Terrace', FL.terrace], ['Lower level', FL.low], ['Main level', FL.up], ['Caracol 6', FL.c6], ['Caracol 7', FL.c7], ['Caracol roof', FL.roof]] as [string, number][]) { if (n === 'Tunnel' && shot.id !== 'arrivalSection') continue; const y = proj(t.x, z - DATUM, t.z)[1]; if (y < -hh * 0.9 || y > hh * 0.97) continue; paths.push({ layer: 'A-ANNO-LEVL', w: 0.13, p: [[hw * 1.01, y], [hw * 1.2, y]] }); texts.push({ layer: 'A-ANNO-LEVL', x: hw * 1.02, y: y + hgt * 0.4, h: hgt, s: `${n}  ${fmt(z)}`, align: 'l' }); }
  if (shot.level && shot.level !== 'site' && !persp) for (const l of LABELS) if (l.kind === 'room' && l.lv === shot.level && l.at) { const q = proj(...W(...(l.t.startsWith('Caracol') ? ([25.6, -7.6, l.at[2]] as typeof l.at) : l.at))); if (Math.abs(q[0]) < hw && Math.abs(q[1]) < hh) texts.push({ layer: 'A-ANNO-ROOM', x: q[0], y: q[1] - hgt / 2, h: hgt, s: l.t, align: 'c' }); }
  let box: Drawing['box'] = [1e9, 1e9, -1e9, -1e9]; for (const p of paths) for (const [x, y] of p.p) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)]; for (const f of fills) for (const p of f.poly) for (const [x, y] of p[0]) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)]; for (const q of texts) if (q.align === 'l') box[2] = Math.max(box[2], q.x + q.s.length * q.h * 0.6); if (box[0] > box[2]) box = [-hw, -hh, hw, hh];
  step(1); return { id: shot.id, name: shot.name, paths, fills, texts, box, scaled: !persp && !(pose.el > 0 && pose.el < 89.5), north: pose.el > 89.5 && !shot.eye ? Math.atan2(-Y.z, -X.z) : null };
}
/** part of a line inside the picture, as fractions of its length */
function window2(a: V2, b: V2, hw: number, hh: number): [number, number] | null { let k0 = 0, k1 = 1; for (const [p, q, h] of [[a[0], b[0] - a[0], hw], [a[1], b[1] - a[1], hh]]) { if (Math.abs(q) < 1e-12) { if (Math.abs(p) > h) return null; continue; } const u = (-h - p) / q, v = (h - p) / q; k0 = Math.max(k0, Math.min(u, v)); k1 = Math.min(k1, Math.max(u, v)); } return k1 > k0 ? [k0, k1] : null; }
/** outline of a region without the stretches that only follow the picture frame */
function border(q: V2[], hw: number, hh: number, lo: number): V2[][] { const on = (a: V2, b: V2) => (Math.abs(a[0] - b[0]) < 1e-3 && Math.abs(Math.abs(a[0]) - hw) < 2e-3) || (Math.abs(a[1] - b[1]) < 1e-3 && (Math.abs(a[1] - hh) < 2e-3 || Math.abs(a[1] - lo) < 2e-3)), s: number[] = []; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; if (!on(a, b)) s.push(a[0], a[1], b[0], b[1]); } return chain(s); }
/** marching squares over a height grid */
export function march(w: number, h: number, st: number, f: (i: number, j: number) => number, emit: (a: V2, b: V2) => void) {
  for (let j = 0; j + st < h; j += st) for (let i = 0; i + st < w; i += st) {
    const a = f(i, j), b = f(i + st, j), c = f(i + st, j + st), d = f(i, j + st), k = (a > 0 ? 1 : 0) | (b > 0 ? 2 : 0) | (c > 0 ? 4 : 0) | (d > 0 ? 8 : 0); if (k === 0 || k === 15) continue;
    const T = (): V2 => [i + (st * a) / (a - b), j], Rr = (): V2 => [i + st, j + (st * b) / (b - c)], Bt = (): V2 => [i + (st * d) / (d - c), j + st], Lf = (): V2 => [i, j + (st * a) / (a - d)];
    if (k === 1 || k === 14) emit(Lf(), T()); else if (k === 2 || k === 13) emit(T(), Rr()); else if (k === 4 || k === 11) emit(Rr(), Bt()); else if (k === 8 || k === 7) emit(Bt(), Lf()); else if (k === 3 || k === 12) emit(Lf(), Rr()); else if (k === 6 || k === 9) emit(T(), Bt()); else if (k === 5) { emit(Lf(), T()); emit(Rr(), Bt()); } else { emit(T(), Rr()); emit(Bt(), Lf()); }
  }
}

