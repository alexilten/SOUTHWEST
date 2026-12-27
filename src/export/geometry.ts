/** Mesh helpers shared by the drawing generator and the model writers. */
import * as THREE from 'three';
import clipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping';
import type { V2 } from '../data/frame';

export interface Solid { v: number[]; t: number[] }
export interface Edge { a: number; b: number; n: number[] }

/** welded copy of a triangle soup, in world space */
export function weld(geo: THREE.BufferGeometry, m?: THREE.Matrix4, tol = 1e4): Solid {
  const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, map = new Map<string, number>(), v: number[] = [], t: number[] = [], q = new THREE.Vector3();
  const seen = new Int32Array(p.count).fill(-1);
  // a point that rounds just across the line from its twin
  const close = (w: THREE.Vector3, k: number[]) => { const o = [w.x, w.y, w.z].map((x, i) => { const f = x * tol - k[i]; return Math.abs(f) > 0.25 ? [0, Math.sign(f)] : [0]; }); for (const a of o[0]) for (const b of o[1]) for (const c of o[2]) if (a || b || c) { const j = map.get([k[0] + a, k[1] + b, k[2] + c].join()); if (j !== undefined) return j; } return undefined; };
  const id = (i: number) => { if (seen[i] >= 0) return seen[i]; q.fromBufferAttribute(p, i); if (m) q.applyMatrix4(m); const k = [q.x, q.y, q.z].map((x) => Math.round(x * tol)), key = k.join(); let j = map.get(key) ?? close(q, k); if (j === undefined) { j = v.length / 3; v.push(q.x, q.y, q.z); map.set(key, j); } return (seen[i] = j); };
  for (let i = 0; i < n; i += 3) { const a = id(ix ? ix.getX(i) : i), b = id(ix ? ix.getX(i + 1) : i + 1), c = id(ix ? ix.getX(i + 2) : i + 2); if (a !== b && b !== c && c !== a) t.push(a, b, c); }
  return { v, t };
}
export function normals({ v, t }: Solid) {
  const n = new Float64Array(t.length);
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3, ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1; n[i] = x / l; n[i + 1] = y / l; n[i + 2] = z / l;
  }
  return n;
}
/** every edge with the triangles that share it */
export function edges(s: Solid) {
  const m = new Map<number, Edge>(), k = s.v.length / 3;
  for (let i = 0; i < s.t.length; i += 3) for (let j = 0; j < 3; j++) { const a = s.t[i + j], b = s.t[i + ((j + 1) % 3)], lo = Math.min(a, b), hi = Math.max(a, b), key = lo * k + hi, e = m.get(key); if (e) e.n.push(i); else m.set(key, { a: lo, b: hi, n: [i] }); }
  return m;
}

/** Closed polygons where a plane cuts a solid, in the plane's own axes. Material is where polygons are. */
export function slice(s: Solid, plane: THREE.Plane, ex: THREE.Vector3, ey: THREE.Vector3): Polygon[] {
  const { v, t } = s, N = plane.normal, cnt = v.length / 3, d = new Float64Array(cnt); let lo = 0, hi = 0;
  for (let i = 0; i < cnt; i++) { let x = N.x * v[i * 3] + N.y * v[i * 3 + 1] + N.z * v[i * 3 + 2] + plane.constant; if (Math.abs(x) < 1e-5) x = 1e-5; d[i] = x; if (x > 0) hi++; else lo++; }
  if (!lo || !hi) return [];
  const pts = new Map<number, V2>(), next = new Map<number, number[]>();
  const at = (a: number, b: number) => { const i = Math.min(a, b), j = Math.max(a, b), key = i * cnt + j; if (!pts.has(key)) { const k = d[i] / (d[i] - d[j]), x = v[i * 3] + (v[j * 3] - v[i * 3]) * k, y = v[i * 3 + 1] + (v[j * 3 + 1] - v[i * 3 + 1]) * k, z = v[i * 3 + 2] + (v[j * 3 + 2] - v[i * 3 + 2]) * k; pts.set(key, [ex.x * x + ex.y * y + ex.z * z, ey.x * x + ey.y * y + ey.z * z]); } return key; };
  for (let i = 0; i < t.length; i += 3) {
    const tri = [t[i], t[i + 1], t[i + 2]]; let from = -1, to = -1;
    for (let j = 0; j < 3; j++) { const a = tri[j], b = tri[(j + 1) % 3]; if (d[a] > 0 && d[b] <= 0) from = at(a, b); else if (d[a] <= 0 && d[b] > 0) to = at(a, b); }
    if (from >= 0 && to >= 0) (next.get(from) ?? next.set(from, []).get(from)!).push(to);
  }
  const rings: Ring[] = [];
  for (const start of next.keys()) while (next.get(start)?.length) { const r: Ring = []; let c = start; for (let g = 0; g < 100000; g++) { r.push(pts.get(c)!); const l = next.get(c); if (!l?.length) break; c = l.pop()!; if (c === start) break; } if (c === start && r.length > 2) rings.push(simple(r)); }
  return nest(rings.filter((r) => r.length > 2 && Math.abs(area(r)) > 1e-5));
}
export const area = (r: Ring) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const inside = (p: V2, r: Ring) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > p[1] !== r[j][1] > p[1] && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
/** drop points that lie on the line between their neighbours */
export function simple(r: Ring, tol = 5e-4): Ring { const o: Ring = []; for (let i = 0; i < r.length; i++) { const a = o.length ? o[o.length - 1] : r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-5) continue; if (l > 1e-9 && Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / l < tol && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0) continue; o.push(b); } return o; }
function nest(rings: Ring[]): Polygon[] {
  if (!rings.length) return []; const big = rings.reduce((m, r) => (Math.abs(area(r)) > Math.abs(area(m)) ? r : m)), s = Math.sign(area(big)), out = rings.filter((r) => Math.sign(area(r)) === s).map((r) => [r] as Polygon), holes = rings.filter((r) => Math.sign(area(r)) !== s);
  for (const h of holes) { const own = out.filter((p) => inside(h[0], p[0])).sort((a, b) => Math.abs(area(a[0])) - Math.abs(area(b[0])))[0]; if (own) own.push(h); } return out;
}
const snap = (p: Polygon): Polygon => p.map((r) => { const q = r.map(([x, y]): V2 => [Math.round(x * 2000) / 2000, Math.round(y * 2000) / 2000]); return simple(q, 1e-7); }).filter((r) => r.length > 2);
/** union that survives the odd degenerate input */
export function union(list: Polygon[]): MultiPolygon {
  let l: MultiPolygon[] = list.map(snap).filter((p) => p.length).map((p) => [p]);
  while (l.length > 1) { const n: MultiPolygon[] = []; for (let i = 0; i < l.length; i += 2) { if (i + 1 >= l.length) { n.push(l[i]); break; } try { n.push(clipping.union(l[i], l[i + 1])); } catch { n.push([...l[i], ...l[i + 1]]); } } l = n; }
  return (l[0] ?? []).map((p) => p.map((r) => simple(open(r)))).filter((p) => p[0].length > 2);
}
export const open = (r: Ring): Ring => { const a = r[0], b = r[r.length - 1]; return r.length > 1 && a[0] === b[0] && a[1] === b[1] ? r.slice(0, -1) : r; };
export const subtract = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => { try { return clipping.difference(a, b).map((p) => p.map((r) => simple(open(r)))); } catch { return a; } };
export const intersect = (a: MultiPolygon, b: MultiPolygon): MultiPolygon => { try { return clipping.intersection(a, b).map((p) => p.map((r) => simple(open(r)))); } catch { return a; } };
/** two axes on a plane */
export function axes(n: THREE.Vector3): [THREE.Vector3, THREE.Vector3] { const y = Math.abs(n.y) > 0.9 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0), x = y.clone().cross(n).normalize(); return [x, n.clone().cross(x).normalize()]; }

/** join segments that meet end to end into polylines */
export function chain(seg: number[], tol = 1e3): V2[][] {
  const key = (x: number, y: number) => `${Math.round(x * tol)},${Math.round(y * tol)}`, ends = new Map<string, number[]>(), n = seg.length / 4, used = new Uint8Array(n), out: V2[][] = [];
  for (let i = 0; i < n; i++) for (const e of [0, 2]) { const k = key(seg[i * 4 + e], seg[i * 4 + e + 1]); (ends.get(k) ?? ends.set(k, []).get(k)!).push(i); }
  const grow = (l: V2[]) => { for (;;) { const p = l[l.length - 1], c = (ends.get(key(...p)) ?? []); if (c.length !== 2) return; const i = c.find((q) => !used[q]); if (i === undefined) return; used[i] = 1; const a: V2 = [seg[i * 4], seg[i * 4 + 1]], b: V2 = [seg[i * 4 + 2], seg[i * 4 + 3]]; l.push(key(...a) === key(...p) ? b : a); } };
  for (let i = 0; i < n; i++) { if (used[i]) continue; used[i] = 1; const l: V2[] = [[seg[i * 4], seg[i * 4 + 1]], [seg[i * 4 + 2], seg[i * 4 + 3]]]; grow(l); l.reverse(); grow(l); out.push(l); }
  return out;
}
/** Merge overlapping collinear segments, so parts that share an edge draw it once. */
export function dedupe(seg: number[]): number[] {
  const m = new Map<string, [number, number, number, number][]>();
  for (let i = 0; i < seg.length; i += 4) { let dx = seg[i + 2] - seg[i], dy = seg[i + 3] - seg[i + 1]; const l = Math.hypot(dx, dy); if (l < 1e-4) continue; dx /= l; dy /= l; if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy < 0)) { dx = -dx; dy = -dy; } const off = seg[i] * -dy + seg[i + 1] * dx, s0 = seg[i] * dx + seg[i + 1] * dy, s1 = seg[i + 2] * dx + seg[i + 3] * dy, k = `${Math.round(Math.atan2(dy, dx) * 700)},${Math.round(off * 250)}`; (m.get(k) ?? m.set(k, []).get(k)!).push([Math.min(s0, s1), Math.max(s0, s1), Math.atan2(dy, dx), off]); }
  const o: number[] = [];
  for (const l of m.values()) { l.sort((a, b) => a[0] - b[0]); let c = [...l[0]]; const put = () => { const x = Math.cos(c[2]), y = Math.sin(c[2]); o.push(x * c[0] - y * c[3], y * c[0] + x * c[3], x * c[1] - y * c[3], y * c[1] + x * c[3]); }; for (const s of l.slice(1)) { if (s[0] <= c[1] + 0.003) { if (s[1] > c[1]) c[1] = s[1]; } else { put(); c = [...s]; } } put(); }
  return o;
}
/** Cut a region with holes into regions without, because CAD programs disagree about islands that touch. */
export function holeless(p: Polygon): Polygon[] {
  if (p.length < 2) return [p]; const xs = p[1].map((q) => q[0]), x = (Math.min(...xs) + Math.max(...xs)) / 2 + 1e-4, B = 1e5, side = (a: number, b: number): MultiPolygon => [[[[a, -B], [b, -B], [b, B], [a, B]]]];
  const l = intersect([p], side(-B, x)), r = intersect([p], side(x, B)); return [...l, ...r].flatMap((q) => (q.length < p.length ? holeless(q) : [q]));
}
