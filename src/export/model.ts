/** The solid model as plain polygons, ready for any 3D format. Coordinates are metres: x east, y north, z elevation. */
import * as THREE from 'three';
import { explodeOf } from '../architecture/campus';
import type { Part } from '../architecture/kit';
import { DATUM, type V2 } from '../data/frame';
import type { Engine } from '../engine/Engine';
import type { State } from '../store';
import { inVoid } from '../terrain/terrain';
import { march, planesOf, shotOf, shown, solidOf, type Step } from './drawing';
import { axes, chain, normals, slice, weld, type Solid } from './geometry';

export interface Piece { path: string[]; name: string; v: number[]; f: number[][]; mat: string; info: Record<string, string>; hard?: boolean }
export interface Curve { path: string[]; name: string; p: number[][] }
export interface Model { pieces: Piece[]; curves: Curve[] }
export interface ModelOptions { shown: boolean; surroundings: boolean; coarse?: boolean }
export const BUILDING: Record<string, string> = { main: 'Main building', caracol: 'Caracol Tower', torrance: 'Torrance Tower', poole: 'Poole Wing', braun: 'Braun Library', grounds: 'Courtyard and terraces', arrival: 'Tunnel and elevator', tunnel: 'Tunnel and elevator', portal: 'Street entrance' };
const LAYER: Record<Part['layer'], string> = { walls: 'Walls', partitions: 'Interior walls', slabs: 'Floors and ceilings', roofs: 'Roofs', glass: 'Glass', stairs: 'Stairs', site: 'Site walls', sub: 'Foundations', detail: 'Trim and frames' };
export const MATERIAL: Record<string, { name: string; rgb: [number, number, number]; a?: number }> = { glass: { name: 'Glass', rgb: [205, 217, 222], a: 0.35 }, terrain: { name: 'Ground', rgb: [233, 232, 228] }, context: { name: 'Neighbors', rgb: [225, 225, 222] }, cut: { name: 'Cut face', rgb: [40, 40, 40] }, tree: { name: 'Trees', rgb: [214, 216, 208] } };
export const material = (m: string) => MATERIAL[m] ?? { name: m[0].toUpperCase() + m.slice(1), rgb: [250, 249, 246] as [number, number, number] };

/** Keep the side the plane faces and close the cut with its own faces. */
export function clip(s: Solid, pl: THREE.Plane, cap: boolean): { body: Solid; face: Solid | null } {
  const { v, t } = s, n = v.length / 3, d = new Float64Array(n); let neg = 0; for (let i = 0; i < n; i++) { d[i] = pl.normal.x * v[i * 3] + pl.normal.y * v[i * 3 + 1] + pl.normal.z * v[i * 3 + 2] + pl.constant; if (Math.abs(d[i]) < 1e-5) d[i] = 1e-5; if (d[i] < 0) neg++; }
  if (!neg) return { body: s, face: null }; const V: number[] = [], T: number[] = [], map = new Map<number, number>();
  const put = (i: number) => { let k = map.get(i); if (k === undefined) { k = V.length / 3; V.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); map.set(i, k); } return k; }, mid = (a: number, b: number) => { const i = Math.min(a, b), j = Math.max(a, b), key = n + i * n + j; let k = map.get(key); if (k === undefined) { const q = d[i] / (d[i] - d[j]); k = V.length / 3; for (let c = 0; c < 3; c++) V.push(v[i * 3 + c] + (v[j * 3 + c] - v[i * 3 + c]) * q); map.set(key, k); } return k; };
  if (neg < n) for (let i = 0; i < t.length; i += 3) { const o: number[] = []; for (let j = 0; j < 3; j++) { const a = t[i + j], b = t[i + ((j + 1) % 3)]; if (d[a] > 0) o.push(put(a)); if (d[a] > 0 !== d[b] > 0) o.push(mid(a, b)); } for (let j = 1; j + 1 < o.length; j++) T.push(o[0], o[j], o[j + 1]); }
  let face: Solid | null = null;
  if (cap && neg < n) { const [ex, ey] = axes(pl.normal), F: Solid = { v: [], t: [] }, c = -pl.constant; for (const poly of slice(s, pl, ex, ey)) { const rings = poly.map((r) => r.map(([x, y]) => new THREE.Vector2(x, y))), all = rings.flat(), b = F.v.length / 3; for (const q of all) F.v.push(ex.x * q.x + ey.x * q.y + pl.normal.x * c, ex.y * q.x + ey.y * q.y + pl.normal.y * c, ex.z * q.x + ey.z * q.y + pl.normal.z * c); for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) F.t.push(b + i, b + k, b + j); } if (F.t.length) face = F; }
  return { body: { v: V, t: T }, face };
}
/** triangles back to quads where two share a flat, convex outline */
export function quads(s: Solid, flat = 0.99995): number[][] {
  const { v, t } = s, n = normals(s), k = v.length / 3, m = new Map<number, number>(), out: number[][] = [], used = new Uint8Array(t.length / 3); for (let i = 0; i < t.length; i++) { const a = t[i], b = t[i - (i % 3) + ((i + 1) % 3)]; m.set(a * k + b, i); }
  const L = (a: number, b: number) => (v[a * 3] - v[b * 3]) ** 2 + (v[a * 3 + 1] - v[b * 3 + 1]) ** 2 + (v[a * 3 + 2] - v[b * 3 + 2]) ** 2;
  const turn = (a: number, b: number, c: number, i: number) => { const u = [0, 1, 2].map((q) => v[b * 3 + q] - v[a * 3 + q]), w = [0, 1, 2].map((q) => v[c * 3 + q] - v[b * 3 + q]); return ((u[1] * w[2] - u[2] * w[1]) * n[i] + (u[2] * w[0] - u[0] * w[2]) * n[i + 1] + (u[0] * w[1] - u[1] * w[0]) * n[i + 2]) / (Math.hypot(...u) * Math.hypot(...w) || 1); };
  for (let i = 0; i < t.length; i += 3) { if (used[i / 3]) continue; let best = -1, len = 0, bq: number[] = []; for (let j = 0; j < 3; j++) { const a = t[i + j], b = t[i + ((j + 1) % 3)], c = t[i + ((j + 2) % 3)], o = m.get(b * k + a); if (o === undefined) continue; const q = o - (o % 3); if (used[q / 3] || q === i || n[i] * n[q] + n[i + 1] * n[q + 1] + n[i + 2] * n[q + 2] < flat) continue; const e = t[q + ((o + 2) % 3)], f = [a, e, b, c]; if (f.some((_, z) => turn(f[z], f[(z + 1) % 4], f[(z + 2) % 4], i) < 0.02)) continue; const l = L(a, b); if (l > len) { len = l; best = q; bq = f; } } used[i / 3] = 1; if (best >= 0) { used[best / 3] = 1; out.push(bq); } else out.push([t[i], t[i + 1], t[i + 2]]); }
  return out;
}
const real = (v: number[], dy = 0) => { const o = new Array<number>(v.length); for (let i = 0; i < v.length; i += 3) { o[i] = v[i]; o[i + 1] = -v[i + 2]; o[i + 2] = v[i + 1] + DATUM + dy; } return o; };

export async function model(e: Engine, s: State, o: ModelOptions, step: Step = () => {}): Promise<Model> {
  const pieces: Piece[] = [], curves: Curve[] = [], shot = shotOf(e, s, null), planes = o.shown ? planesOf(shot) : [], ter = e.ter, voids = e.camp.voids; let i = 0;
  for (const p of e.camp.parts) {
    i++; if (p.id === 'ribs' || (o.shown && !shown(p, s.layers))) continue; const dy = o.shown ? explodeOf(p) * s.explode : 0, path = ['Museum', BUILDING[p.b] ?? p.b, LAYER[p.layer]], name = [BUILDING[p.b] ?? p.b, p.lv, LAYER[p.layer]].join(' / '), info = { Building: BUILDING[p.b] ?? p.b, Level: String(p.lv), Element: p.id, Confidence: p.conf };
    let b = solidOf(p).s; const caps: Solid[] = []; for (const pl of planes) { const q = dy ? new THREE.Plane(pl.normal, pl.constant + pl.normal.y * dy) : pl; const c = clip(b, q, p.layer !== 'glass'); b = c.body; if (c.face) caps.push(c.face); if (caps.length > 1) for (let j = 0; j < caps.length - 1; j++) caps[j] = clip(caps[j], q, false).body; }
    if (b.t.length) pieces.push({ path, name, v: real(b.v, dy), f: quads(b), mat: p.mat, info, hard: true }); for (const c of caps) if (c.t.length) pieces.push({ path: ['Museum', 'Cut faces'], name: `${name} / cut`, v: real(c.v, dy), f: quads(c), mat: 'cut', info, hard: true });
    if (i % 25 === 0) { step((0.5 * i) / e.camp.parts.length); await new Promise((r) => setTimeout(r, 0)); }
  }
  const L = s.layers, ground = o.surroundings && (!o.shown || (L.terrain && s.explode === 0)), cutAll = (q: Solid) => planes.reduce((a, pl) => clip(a, pl, false).body, q);
  if (ground) {
    // finer near the museum, where the ground meets walls
    const g = weld(ter.geometry(2)), t: number[] = []; for (let j = 0; j < g.t.length; j += 3) { const c = [0, 1, 2].map((q) => (g.v[g.t[j] * 3 + q] + g.v[g.t[j + 1] * 3 + q] + g.v[g.t[j + 2] * 3 + q]) / 3); if (!inVoid(voids, c[0], c[1], c[2], 0)) t.push(g.t[j], g.t[j + 1], g.t[j + 2]); } const b = cutAll({ v: g.v, t });
    pieces.push({ path: ['Site', 'Ground'], name: 'Ground surface', v: real(b.v), f: quads(b, 0.8), mat: 'terrain', info: { Source: 'USGS 1 m elevation, 2023', Grid: '2 m' } });
    let lo = 1e9, hi = -1e9; for (const y of ter.data) { if (y < lo) lo = y; if (y > hi) hi = y; } const d = s.units === 'ft' ? 1.524 : 1, side = (x: number, y: number, z: number) => planes.every((pl) => pl.normal.x * x + pl.normal.y * y + pl.normal.z * z + pl.constant >= 0);
    for (let n = Math.ceil((lo + DATUM) / d); n * d - DATUM < hi; n++) { const y = n * d - DATUM, seg: number[] = []; march(ter.w, ter.h, 1, (a, b2) => ter.data[b2 * ter.w + a] - y, (a, b2) => { const x = ter.x0 + a[0], z = ter.zTop + a[1]; if (inVoid(voids, x, y, z) || !side(x, y, z)) return; seg.push(x, -z, ter.x0 + b2[0], -(ter.zTop + b2[1])); }); for (const l of chain(seg)) if (l.length > 3) curves.push({ path: ['Site', n % 5 ? 'Contours' : 'Index contours'], name: `Contour ${s.units === 'ft' ? `${n * 5} ft` : `${n} m`}`, p: l.map(([x, y2]) => [x, y2, y + DATUM]) }); }
    for (const [set, nm] of [[e.site.roads.filter((r) => r.s === 'road'), 'Street edges'], [e.site.paths, 'Paths']] as [{ p: V2[] }[], string][]) for (const r of set) { let run: number[][] = []; const flush = () => { if (run.length > 1) curves.push({ path: ['Site', nm], name: nm, p: run }); run = []; }; for (let j = 0; j < r.p.length; j++) { const [a, b2] = [r.p[j], r.p[Math.min(j + 1, r.p.length - 1)]], m = Math.max(1, Math.ceil(Math.hypot(b2[0] - a[0], b2[1] - a[1]) / 2)); for (let k = 0; k < (j === r.p.length - 1 ? 1 : m); k++) { const x = a[0] + ((b2[0] - a[0]) * k) / m, y = a[1] + ((b2[1] - a[1]) * k) / m; if (x < ter.x0 || x > ter.x0 + ter.w - 1 || -y < ter.zTop || -y > ter.zTop + ter.h - 1 || !side(x, ter.at(x, -y), -y)) { flush(); continue; } run.push([x, y, ter.at(x, -y) + DATUM]); } } flush(); }
    if (!o.shown || L.context) { const b2 = cutAll(weld(e.near.geometry)); pieces.push({ path: ['Site', 'Neighboring buildings'], name: 'Neighboring buildings', v: real(b2.v), f: quads(b2), mat: 'context', info: { Source: 'Overture Maps and OpenStreetMap' }, hard: true }); }
    if (!o.shown || (L.trees && L.landscape)) { const v: number[] = [], f: number[][] = [], ico = weld(new THREE.IcosahedronGeometry(1, o.coarse ? 0 : 1)); for (const [x, y, , h, r] of e.site.trees) { if (x < ter.x0 || x > ter.x0 + ter.w - 1 || -y < ter.zTop || -y > ter.zTop + ter.h - 1 || e.camp.clear(x, -y) || !side(x, ter.at(x, -y), -y)) continue; const g0 = ter.at(x, -y) + DATUM, b3 = v.length / 3, hz = h * 0.4; for (let j = 0; j < ico.v.length; j += 3) v.push(x + ico.v[j] * r, y - ico.v[j + 2] * r, g0 + h - hz + ico.v[j + 1] * hz); for (let j = 0; j < ico.t.length; j += 3) f.push([b3 + ico.t[j], b3 + ico.t[j + 1], b3 + ico.t[j + 2]]); } if (f.length) pieces.push({ path: ['Site', 'Trees'], name: 'Trees', v, f, mat: 'tree', info: { Source: 'USGS laser survey, 2023' } }); }
  }
  step(0.6); return { pieces, curves };
}
/** split vertices along creases so flat walls shade flat, while the mesh stays joined */
export function crease(p: Piece): { v: number[]; f: number[][] } {
  const v: number[] = [], groups = new Map<number, { n: number[]; i: number }[]>(), f = p.f.map((q) => { const [a, b, c] = q.map((i) => i * 3), u = [0, 1, 2].map((k) => p.v[b + k] - p.v[a + k]), w = [0, 1, 2].map((k) => p.v[c + k] - p.v[a + k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; for (let k = 0; k < 3; k++) n[k] /= l; return q.map((i) => { const g = groups.get(i) ?? groups.set(i, []).get(i)!; let e = g.find((x) => x.n[0] * n[0] + x.n[1] * n[1] + x.n[2] * n[2] > 0.9); if (!e) { e = { n, i: v.length / 3 }; g.push(e); v.push(p.v[i * 3], p.v[i * 3 + 1], p.v[i * 3 + 2]); } return e.i; }); }); return { v, f };
}
