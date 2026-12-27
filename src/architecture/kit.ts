/**
 * Parametric solid modelling kit. Every part is a closed solid, so section cuts can be capped,
 * and every part carries its building, level, layer, material and research confidence.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { W, type V2 } from '../data/frame';

export type Conf = 'A' | 'B' | 'C' | 'D';
export type Layer = 'walls' | 'partitions' | 'slabs' | 'roofs' | 'glass' | 'stairs' | 'site' | 'sub' | 'detail';
export type Mat = 'plaster' | 'tile' | 'floor' | 'concrete' | 'stone' | 'wood' | 'glass' | 'metal' | 'inner';
export interface Tag { b: string; lv: string; layer: Layer; mat: Mat; conf: Conf; id: string }
export interface Part extends Tag { geo: THREE.BufferGeometry }

export interface Opening {
  s: number; w: number; z: number; h: number;
  /** round: semicircular head inside h. seg: shallow segmental head. */
  head?: 'flat' | 'round' | 'seg';
  fill?: 'window' | 'door' | 'grille' | 'none';
  cols?: number; rows?: number; recess?: number; sill?: boolean;
  /** number of panes fanned round a semicircular head */
  fan?: number;
}

const clean = (g: THREE.BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
  n.morphAttributes = {}; n.clearGroups();
  // slivers with no area would give undefined normals
  const p = n.attributes.position.array as Float32Array, q = n.attributes.normal?.array as Float32Array | undefined, P: number[] = [], Q: number[] = [];
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2], bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    if (Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) < 1e-7) continue;
    for (let k = 0; k < 9; k++) { P.push(p[i + k]); if (q) Q.push(q[i + k]); }
  }
  if (P.length !== p.length) { n.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (q) n.setAttribute('normal', new THREE.Float32BufferAttribute(Q, 3)); }
  return n;
};

export class Builder {
  parts: Part[] = [];
  tag: Tag = { b: 'main', lv: 'L1', layer: 'walls', mat: 'plaster', conf: 'B', id: 'main' };
  with(t: Partial<Tag>, fn: () => void) { const p = this.tag; this.tag = { ...p, ...t }; fn(); this.tag = p; }
  add(geo: THREE.BufferGeometry, t: Partial<Tag> = {}) { this.parts.push({ ...this.tag, ...t, geo: clean(geo) }); }

  /** Closed prism over a plan polygon with a flat or sloping top and bottom. */
  prism(poly: V2[], z0: number | ((u: number, v: number) => number), z1: number | ((u: number, v: number) => number), t: Partial<Tag> = {}, holes: V2[][] = []) {
    const lo = typeof z0 === 'number' ? () => z0 : z0, hi = typeof z1 === 'number' ? () => z1 : z1;
    const ring = (p: V2[], ccw: boolean) => (THREE.ShapeUtils.area(p.map((q) => new THREE.Vector2(...q))) > 0) === ccw ? p : [...p].reverse();
    const out = ring(poly, true), hs = holes.map((h) => ring(h, false));
    const vv = (p: V2[]) => p.map((q) => new THREE.Vector2(...q));
    const tris = THREE.ShapeUtils.triangulateShape(vv(out), hs.map(vv));
    const all = [out, ...hs].flat(), P: number[] = [];
    const push = (u: number, v: number, z: number) => P.push(...W(u, v, z));
    for (const [a, b, c] of tris) {
      for (const i of [a, b, c]) push(all[i][0], all[i][1], hi(...all[i]));
      for (const i of [a, c, b]) push(all[i][0], all[i][1], lo(...all[i]));
    }
    for (const r of [out, ...hs]) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      push(...a, lo(...a)); push(...b, lo(...b)); push(...b, hi(...b));
      push(...a, lo(...a)); push(...b, hi(...b)); push(...a, hi(...a));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
    this.add(g, t);
  }
  box(u0: number, v0: number, u1: number, v1: number, z0: number | ((u: number, v: number) => number), z1: number | ((u: number, v: number) => number), t: Partial<Tag> = {}) {
    const a = Math.min(u0, u1), b = Math.max(u0, u1), c = Math.min(v0, v1), d = Math.max(v0, v1);
    this.prism([[a, c], [b, c], [b, d], [a, d]], z0, z1, t);
  }

  /** Extrude a profile drawn in (s, z) along plan line a->b through thickness d0..d1 (left of a->b is positive). */
  profile(a: V2, b: V2, outline: V2[], holes: V2[][], d0: number, d1: number, t: Partial<Tag> = {}, base = 0) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L;
    const sh = new THREE.Shape(outline.map((p) => new THREE.Vector2(...p)));
    for (const h of holes) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(...p))));
    const g = clean(new THREE.ExtrudeGeometry(sh, { depth: d1 - d0, bevelEnabled: false, curveSegments: 1 }));
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const s = p.getX(i), z = p.getY(i), d = p.getZ(i) + d0;
      p.setXYZ(i, ...W(a[0] + du * s - dv * d, a[1] + dv * s + du * d, base + z));
    }
    // (s, z, d) to world keeps orientation when d runs to the right; to the left it mirrors
    for (let i = 0; i < p.count; i += 3) { const x = p.getX(i + 1), y = p.getY(i + 1), z = p.getZ(i + 1); p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2)); p.setXYZ(i + 2, x, y, z); }
    g.computeVertexNormals();
    this.add(g, t);
  }

  static head(o: Opening, inset = 0): V2[] {
    const s0 = o.s - o.w / 2 + inset, s1 = o.s + o.w / 2 - inset, z0 = o.z + (o.fill === 'door' || o.fill === 'none' ? 0 : inset), top = o.z + o.h - inset;
    const pts: V2[] = [[s0, z0], [s1, z0]];
    const r = (s1 - s0) / 2;
    if (o.head === 'round') { const n = 18, c = top - r; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push([o.s + Math.cos(a) * r, c + Math.sin(a) * r]); } }
    else if (o.head === 'seg') { const n = 10, rise = r * 0.35; for (let i = 0; i <= n; i++) { const x = 1 - (2 * i) / n; pts.push([o.s + x * r, top - rise + rise * Math.sqrt(1 - x * x)]); } }
    else pts.push([s1, top], [s0, top]);
    return pts;
  }

  /**
   * Wall from a to b. The exterior face is on the right-hand side of a->b at offset 0, thickness goes left.
   * top may be a function of s for gables and stepped parapets.
   */
  wall(a: V2, b: V2, z0: number, z1: number | V2[], th: number, ops: Opening[] = [], t: Partial<Tag> = {}) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const out: V2[] = [[0, z0]];
    const holes: V2[][] = [];
    for (const o of [...ops].sort((p, q) => p.s - q.s)) {
      const h = Builder.head(o);
      if (o.z <= z0 + 0.02) { const arch = h.slice(2).reverse(); out.push([o.s - o.w / 2, z0], ...arch, [o.s + o.w / 2, z0]); }
      else holes.push(h);
    }
    out.push([L, z0]);
    if (typeof z1 === 'number') out.push([L, z1], [0, z1]); else out.push(...[...z1].reverse());
    const uniq = out.filter((p, i) => { const q = out[(i + 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4; });
    this.profile(a, b, uniq, holes, 0, th, t);
    for (const o of ops) this.fill(a, b, o, th);
  }

  /** Frames, mullions, panes and doors set into an opening. */
  fill(a: V2, b: V2, o: Opening, th: number) {
    if (!o.fill || o.fill === 'none') return;
    const rec = o.recess ?? Math.min(0.28, th * 0.5), f = 0.07, d0 = rec, d1 = rec + 0.07;
    const outer = Builder.head(o), inner = Builder.head(o, f), top = o.z + o.h;
    if (o.fill === 'door') {
      const leaf = o.w > 1.3 ? 2 : 1, dh = o.head === 'round' ? o.h - o.w / 2 : o.h;
      this.profile(a, b, outer, [], d0 + 0.02, d1 - 0.01, { layer: 'detail', mat: 'wood' });
      const w = o.w / leaf;
      for (let i = 0; i < leaf; i++) for (let j = 0; j < 3; j++) {
        const s = o.s - o.w / 2 + w * i + 0.12, hz = (dh - 0.3) / 3;
        const z = o.z + 0.12 + j * (hz + 0.02);
        this.profile(a, b, [[s, z], [s + w - 0.24, z], [s + w - 0.24, z + hz - 0.1], [s, z + hz - 0.1]], [], d0 - 0.015, d0 + 0.03, { layer: 'detail', mat: 'wood' });
      }
      return;
    }
    if (o.fill === 'window') {
      this.profile(a, b, outer, [inner], d0, d1, { layer: 'detail', mat: 'wood' });
      this.profile(a, b, inner, [], d0 + 0.03, d0 + 0.042, { layer: 'glass', mat: 'glass' });
    }
    const cols = o.cols ?? Math.max(1, Math.round(o.w / 0.55)), rows = o.rows ?? Math.max(1, Math.round(o.h / 0.7)), m = o.fill === 'grille' ? 0.025 : 0.035;
    const topAt = (s: number) => { if (o.head !== 'round') return top - f; const r = o.w / 2 - f, x = s - o.s; return top - f - r + Math.sqrt(Math.max(0, r * r - x * x)); };
    const spring = o.z + o.h - o.w / 2, bars = { layer: 'detail' as const, mat: (o.fill === 'grille' ? 'metal' : 'wood') as Mat };
    if (o.fan) { // a semicircular hub with bars running out to the arch, above a transom
      const R = o.w / 2 - f * 0.6, hub = R * 0.34, arc = (r: number): V2[] => Array.from({ length: 13 }, (_, i) => { const w = (i / 12) * Math.PI; return [o.s + Math.cos(w) * r, spring + Math.sin(w) * r]; });
      this.profile(a, b, [[o.s - R, spring - 0.05], [o.s + R, spring - 0.05], [o.s + R, spring + 0.03], [o.s - R, spring + 0.03]], [], d0, d1, bars); this.profile(a, b, [...arc(hub), ...arc(hub - 0.04).reverse()], [], d0 + 0.01, d1 - 0.01, bars);
      for (let i = 1; i < o.fan; i++) { const w = (i / o.fan) * Math.PI, c = Math.cos(w), q = Math.sin(w), h = m / 2; this.profile(a, b, [[o.s + c * hub + q * h, spring + q * hub - c * h], [o.s + c * R + q * h, spring + q * R - c * h], [o.s + c * R - q * h, spring + q * R + c * h], [o.s + c * hub - q * h, spring + q * hub + c * h]], [], d0 + 0.01, d1 - 0.01, bars); }
    }
    const cap = (s: number) => (o.fan ? spring : topAt(s));
    for (let i = 1; i < cols; i++) { const s = o.s - o.w / 2 + (o.w * i) / cols; this.profile(a, b, [[s - m / 2, o.z + f * 0.5], [s + m / 2, o.z + f * 0.5], [s + m / 2, cap(s)], [s - m / 2, cap(s)]], [], d0 + 0.01, d1 - 0.01, { layer: 'detail', mat: o.fill === 'grille' ? 'metal' : 'wood' }); }
    for (let j = 1; j < rows; j++) {
      const z = o.z + ((o.fan ? o.h - o.w / 2 : o.h) * j) / rows; let hw = o.w / 2 - f * 0.5; const r = o.w / 2 - f, c = top - f - r;
      if (o.head === 'round' && z > c) hw = Math.sqrt(Math.max(0, r * r - (z - c) ** 2)); if (hw < 0.08) continue;
      this.profile(a, b, [[o.s - hw, z - m / 2], [o.s + hw, z - m / 2], [o.s + hw, z + m / 2], [o.s - hw, z + m / 2]], [], d0 + 0.01, d1 - 0.01, { layer: 'detail', mat: o.fill === 'grille' ? 'metal' : 'wood' });
    }
    if (o.sill) this.profile(a, b, [[o.s - o.w / 2 - 0.08, o.z - 0.1], [o.s + o.w / 2 + 0.08, o.z - 0.1], [o.s + o.w / 2 + 0.08, o.z], [o.s - o.w / 2 - 0.08, o.z]], [], -0.07, rec, { layer: 'detail', mat: 'plaster' });
  }

  /** Straight flight of solid steps from (a, z0) to (b, z1), width w centred on the line. */
  flight(a: V2, b: V2, z0: number, z1: number, w: number, t: Partial<Tag> = {}, bottom?: number) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(Math.abs(z1 - z0) / 0.165)), rise = (z1 - z0) / n, run = L / n;
    const out: V2[] = []; const low = bottom ?? undefined;
    for (let i = 0; i < n; i++) out.push([i * run, z0 + rise * (z1 > z0 ? i + 1 : i)], [(i + 1) * run, z0 + rise * (z1 > z0 ? i + 1 : i)]);
    const waist = 0.22 + Math.abs(rise);
    if (low !== undefined) out.push([L, low], [0, low]); else out.push([L, Math.max(z1, z0) === z1 ? z1 - waist : z1 - waist], [0, z0 - waist]);
    const area = THREE.ShapeUtils.area(out.map((p) => new THREE.Vector2(...p)));
    this.profile(a, b, area > 0 ? out : out.reverse(), [], -w / 2, w / 2, { layer: 'stairs', mat: 'concrete', ...t });
  }

  cylinder(u: number, v: number, z0: number, z1: number, r0: number, r1 = r0, n = 24, t: Partial<Tag> = {}) {
    const g = new THREE.CylinderGeometry(r1, r0, z1 - z0, n); g.translate(...W(u, v, (z0 + z1) / 2)); this.add(g, t);
  }

  /** Half-round barrel tile ribs running down a roof plane defined by eave and ridge lines in plan. */
  ribs(e0: V2, e1: V2, r0: V2, r1: V2, z: (u: number, v: number) => number, pitch = 0.34, t: Partial<Tag> = {}) {
    const L = Math.hypot(e1[0] - e0[0], e1[1] - e0[1]), n = Math.round(L / pitch), P: number[] = [], rad = 0.085;
    const lerp = (a: V2, b: V2, k: number): V2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    const du = (e1[0] - e0[0]) / L, dv = (e1[1] - e0[1]) / L; // along eave
    const nu = -dv, nv = du;                                   // up slope (perpendicular to eave)
    for (let i = 0; i <= n; i++) {
      const p = lerp(e0, e1, i / n);
      // intersect the slope line with the polygon top edges e0-r0, r0-r1, r1-e1
      let k = Infinity;
      for (const [a, b] of [[e0, r0], [r0, r1], [r1, e1]] as [V2, V2][]) {
        const ex = b[0] - a[0], ey = b[1] - a[1], den = nu * ey - nv * ex; if (Math.abs(den) < 1e-6) continue;
        const wx = a[0] - p[0], wy = a[1] - p[1], tt = (wx * ey - wy * ex) / den, ss = (wx * nv - wy * nu) / den;
        if (tt > 0.05 && ss >= -1e-4 && ss <= 1.0001) k = Math.min(k, tt);
      }
      if (!isFinite(k)) continue;
      const q: V2 = [p[0] + nu * k, p[1] + nv * k], prof: [number, number][] = [[-rad, 0], [-rad * 0.7, rad * 0.7], [0, rad], [rad * 0.7, rad * 0.7], [rad, 0]];
      const at = (c: V2, [d, h]: [number, number]) => { const u = c[0] + du * d, v = c[1] + dv * d; return W(u, v, z(c[0], c[1]) + h - 0.01); };
      const m = prof.length;
      for (let j = 0; j < m; j++) { const a = prof[j], b = prof[(j + 1) % m]; const A = at(p, a), B = at(p, b), C = at(q, b), D = at(q, a); P.push(...A, ...C, ...B, ...A, ...D, ...C); }
      for (let j = 1; j < m - 1; j++) { P.push(...at(p, prof[0]), ...at(p, prof[j]), ...at(p, prof[j + 1])); P.push(...at(q, prof[0]), ...at(q, prof[j + 1]), ...at(q, prof[j])); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); this.add(g, { layer: 'roofs', mat: 'tile', ...t });
  }

  /** Merge parts that share building, level, layer, material, confidence and id. */
  merged(): Part[] {
    const m = new Map<string, Part[]>();
    for (const p of this.parts) { const k = [p.b, p.lv, p.layer, p.mat, p.conf, p.id].join('|'); (m.get(k) ?? m.set(k, []).get(k)!).push(p); }
    return [...m.values()].map((l) => ({ ...l[0], geo: l.length > 1 ? (mergeGeometries(l.map((p) => p.geo)) as THREE.BufferGeometry) : l[0].geo }));
  }
}
