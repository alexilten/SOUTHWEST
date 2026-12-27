/**
 * The museum as it stands. Plan coordinates come from the 2004 existing-conditions drawings (Levin & Associates),
 * heights from their printed floor levels, and roofs, eaves and parapets from the USGS 2023 laser survey.
 * All plan numbers are metres in the building frame (see data/frame.ts); all heights are metres NAVD88.
 */
import * as THREE from 'three';
import { ANGLE, DATUM, W, toUV, type V2, type V3 } from '../data/frame';
import { Builder, type Opening, type Part, type Tag } from './kit';
import type { Terrain, Void } from '../terrain/terrain';

export interface Campus { parts: Part[]; voids: Void[]; circulation: V3[][]; boundary: V2[]; film: V3[]; filmTime: number; clear: (x: number, z: number) => boolean }

/** Floor levels. Study elevations in feet are converted with ft x 0.3048 + 0.47, the offset fitted to the lidar. */
export const FL = { c1: 166.13, c2: 168.57, c3: 171.92, sub: 174.82, stone: 175.2, terrace: 175.25, c4: 176.64, landing: 177.7, low: 177.86, mid: 180.7, c5: 180.91, court: 181.25, up: 181.52, c6: 186.32, m1: 186.4, b2: 186.86, m2: 190.45, c7: 192.55, roof: 199.7 };
export const TUNNEL = { portal: [-77.13, -27.32] as V2, room: [2.0, -9.4] as V2, z0: 144.0, z1: 144.95 };

/* The tunnel frame: t runs from the portal into the hill, n is to its left. */
const T: V2 = (() => { const d: V2 = [TUNNEL.room[0] - TUNNEL.portal[0], TUNNEL.room[1] - TUNNEL.portal[1]], l = Math.hypot(...d); return [d[0] / l, d[1] / l]; })();
export const TUNNEL_LENGTH = Math.hypot(TUNNEL.room[0] - TUNNEL.portal[0], TUNNEL.room[1] - TUNNEL.portal[1]);
const at = (along: number, left = 0): V2 => [TUNNEL.portal[0] + T[0] * along - T[1] * left, TUNNEL.portal[1] + T[1] * along + T[0] * left];

const LIFT: Record<string, number> = { G: 0, T: -10, C1: 0, C2: 0, C3: 0, S: 0, L1: 10, L2: 21, M1: 32, M2: 43 };
const TOP: Record<string, number> = { main: 31, poole: 31, torrance: 54, caracol: 55, braun: 42, grounds: 21 };
/** metres a part travels when the model is fully exploded */
export const explodeOf = (p: Tag) => (p.lv === 'R' ? TOP[p.b] ?? 31 : p.lv === 'T' && p.b === 'portal' ? 0 : LIFT[p.lv] ?? 0);

type Op = Omit<Opening, 's'> & { at: number };
const win = (a: number, w: number, z: number, h: number, x: Partial<Opening> = {}): Op => ({ at: a, w, z, h, fill: 'window', sill: true, ...x });
const door = (a: number, w: number, z: number, h: number, x: Partial<Opening> = {}): Op => ({ at: a, w, z, h, fill: 'door', ...x });
const gap = (a: number, w: number, z: number, h: number, x: Partial<Opening> = {}): Op => ({ at: a, w, z, h, fill: 'none', ...x });
type Sides = { S?: Op[]; E?: Op[]; N?: Op[]; W?: Op[]; skip?: string; top?: Partial<Record<'S' | 'E' | 'N' | 'W', V2[]>> };

export function campus(ter: Terrain): Campus {
  const B = new Builder(), voids: Void[] = [];
  const hollow = (u0: number, v0: number, u1: number, v1: number, z0: number, z1: number) => { const c = W((u0 + u1) / 2, (v0 + v1) / 2, 0); voids.push({ x: c[0], z: c[2], a: ANGLE, hx: Math.abs(u1 - u0) / 2, hz: Math.abs(v1 - v0) / 2, y0: z0 - DATUM, y1: z1 - DATUM }); };
  /** four outside walls; openings are placed by their u (south, north) or v (east, west) */
  const shell = (u0: number, v0: number, u1: number, v1: number, z0: number, z1: number, th: number, o: Sides, t: Partial<Tag> = {}) => {
    const s = (l: Op[] | undefined, f: (n: number) => number): Opening[] => (l ?? []).map(({ at: a, ...r }) => ({ ...r, s: f(a) })), k = o.skip ?? '', top = o.top ?? {};
    if (!k.includes('S')) B.wall([u0, v0], [u1, v0], z0, top.S ?? z1, th, s(o.S, (u) => u - u0), t);
    if (!k.includes('E')) B.wall([u1, v0], [u1, v1], z0, top.E ?? z1, th, s(o.E, (v) => v - v0), t);
    if (!k.includes('N')) B.wall([u1, v1], [u0, v1], z0, top.N ?? z1, th, s(o.N, (u) => u1 - u), t);
    if (!k.includes('W')) B.wall([u0, v1], [u0, v0], z0, top.W ?? z1, th, s(o.W, (v) => v1 - v), t);
  };
  const slab = (u0: number, v0: number, u1: number, v1: number, z: number, th = 0.28, holes: [number, number, number, number][] = [], t: Partial<Tag> = {}) => B.prism([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], z - th, z, { layer: 'slabs', mat: 'floor', ...t }, holes.map(([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d]]));
  /** interior wall along u or v, 0.15 thick */
  const part = (a: V2, b: V2, z0: number, z1: number, ops: [number, number, number?][] = [], t: Partial<Tag> = {}) => B.wall(a, b, z0, z1, 0.15, ops.map(([s, w, h]) => ({ s, w, z: z0, h: h ?? 2.1, fill: 'none' as const })), { layer: 'partitions', mat: 'inner', ...t });
  const post = (u: number, v: number, z0: number, z1: number, w = 0.4, t: Partial<Tag> = {}) => B.box(u - w / 2, v - w / 2, u + w / 2, v + w / 2, z0, z1, { layer: 'partitions', mat: 'inner', ...t });
  const rail = (a: V2, b: V2, z: number, h = 0.95, t: Partial<Tag> = {}) => { // iron rail: posts and three bars
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 0.9)), m = { layer: 'detail' as const, mat: 'metal' as const, ...t };
    for (const k of [0.35, 0.65, 1]) B.profile(a, b, [[0, z + h * k - 0.03], [L, z + h * k - 0.03], [L, z + h * k], [0, z + h * k]], [], -0.018, 0.018, m);
    for (let i = 0; i <= n; i++) { const s = Math.min(L - 0.03, (L * i) / n); B.profile(a, b, [[s, z], [s + 0.03, z], [s + 0.03, z + h - 0.03], [s, z + h - 0.03]], [], -0.015, 0.015, m); }
  };
  const ramp = (z0: number, z1: number, c0: number, c1: number, ax: 'u' | 'v') => (u: number, v: number) => z0 + ((z1 - z0) * ((ax === 'u' ? u : v) - c0)) / (c1 - c0);

  /** tile field on one slope, leaving out the rectangles in `off` (measured along u or v, and up-slope from the ridge) */
  const field = (e: [number, number], eave: number, ridge: number, ax: 'u' | 'v', z: (u: number, v: number) => number, off: [number, number, number, number][] = []) => {
    const cuts = [...new Set([e[0], e[1], ...off.flatMap((o) => [o[0], o[1]])])].sort((a, b) => a - b), dir = Math.sign(ridge - eave);
    const P = (a: number, c: number): V2 => (ax === 'u' ? [a, c] : [c, a]);
    const run = (a: number, b: number, c0: number, c1: number) => { if (b - a < 0.2 || (c1 - c0) * dir < 0.2) return; const fwd = (ax === 'u') === (dir > 0); const [x, y] = fwd ? [a, b] : [b, a]; B.ribs(P(x, c0), P(y, c0), P(x, c1), P(y, c1), z, 0.34, { id: 'ribs' }); };
    for (let i = 0; i < cuts.length - 1; i++) { const m = (cuts[i] + cuts[i + 1]) / 2, o = off.find((q) => m > q[0] && m < q[1]); if (!o) run(cuts[i], cuts[i + 1], eave, ridge); else { const [lo, hi] = dir > 0 ? [Math.min(o[2], o[3]), Math.max(o[2], o[3])] : [Math.max(o[2], o[3]), Math.min(o[2], o[3])]; run(cuts[i], cuts[i + 1], eave, lo); run(cuts[i], cuts[i + 1], hi, ridge); } }
  };
  /** pitched roof on a plan rectangle; ridge along u or v */
  const gable = (u0: number, v0: number, u1: number, v1: number, ax: 'u' | 'v', ridge: number, zr: number, z0: number, th: number, holes: [number, number, number, number][] = [], cap = true) => {
    const lo = ax === 'u' ? v0 : u0, hi = ax === 'u' ? v1 : u1, e: [number, number] = ax === 'u' ? [u0, u1] : [v0, v1], c = (u: number, v: number) => (ax === 'u' ? v : u);
    for (const [a, b] of [[lo, ridge], [hi, ridge]] as V2[]) {
      const z = (u: number, v: number) => z0 + ((zr - z0) * (c(u, v) - a)) / (b - a), mine = holes.filter((h) => { const m = ax === 'u' ? (h[1] + h[3]) / 2 : (h[0] + h[2]) / 2; return (m - ridge) * (a - ridge) > 0; });
      const q: V2[] = ax === 'u' ? [[u0, a], [u1, a], [u1, b], [u0, b]] : [[a, v0], [b, v0], [b, v1], [a, v1]];
      B.prism(q, (u, v) => z(u, v) - th, z, { layer: 'roofs', mat: 'tile' }, mine.map(([p, r, s, t]) => [[p, r], [s, r], [s, t], [p, t]]));
      field([e[0] + 0.1, e[1] - 0.1], a + Math.sign(b - a) * -0.04, b, ax, z, mine.map((h) => (ax === 'u' ? [h[0] - 0.1, h[2] + 0.1, h[1] - 0.1, h[3] + 0.1] : [h[1] - 0.1, h[3] + 0.1, h[0] - 0.1, h[2] + 0.1])));
    }
    if (cap) { const n = 6, pr: V2[] = []; for (let i = 0; i <= n; i++) { const w = Math.PI * (i / n); pr.push([Math.cos(w) * 0.17, zr - 0.03 + Math.sin(w) * 0.15]); } const L = e[1] - e[0]; ax === 'u' ? B.profile([e[0], ridge + 1], [e[0], ridge - 1], pr.map(([s, z]) => [1 + s, z]), [], 0, L, { layer: 'roofs', mat: 'tile' }) : B.profile([ridge - 1, e[0]], [ridge + 1, e[0]], pr.map(([s, z]) => [1 + s, z]), [], 0, L, { layer: 'roofs', mat: 'tile' }); }
  };
  const hip = (u0: number, v0: number, u1: number, v1: number, r0: number, r1: number, z0: number, zr: number, th = 0.2) => {
    const vm = (v0 + v1) / 2, k = (a: number, b: number, ax: 'u' | 'v') => ramp(z0, zr, a, b, ax);
    const faces: [V2[], (u: number, v: number) => number][] = [[[[u0, v0], [u1, v0], [r1, vm], [r0, vm]], k(v0, vm, 'v')], [[[u1, v0], [u1, v1], [r1, vm]], k(u1, r1, 'u')], [[[u1, v1], [u0, v1], [r0, vm], [r1, vm]], k(v1, vm, 'v')], [[[u0, v1], [u0, v0], [r0, vm]], k(u0, r0, 'u')]];
    for (const [p, z] of faces) { B.prism(p, (u, v) => z(u, v) - th, z, { layer: 'roofs', mat: 'tile' }); const q = p.length === 4 ? p : [p[0], p[1], p[2], p[2]]; B.ribs(q[0], q[1], q[3], q[2], z, 0.34, { id: 'ribs' }); }
  };
  /** Coved barrel ceiling as a shell; skylights open its crown. Runs along u. */
  const vault = (u0: number, u1: number, v0: number, v1: number, spring: number, crown: number, sky: V2[], reach = 1.05) => {
    const r = (v1 - v0) / 2, cuts = [...new Set([u0, u1, ...sky.flat()])].filter((u) => u >= u0 && u <= u1).sort((a, b) => a - b);
    const z = (x: number) => spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x) / r, 2)));
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1], m = (a + b) / 2; if (b - a < 0.02) continue; const open = sky.some((s) => m > s[0] && m < s[1]);
      for (const [x0, x1] of open ? [[-r, -reach], [reach, r]] : [[-r, r]]) {
        const n = open ? 14 : 30, lo: V2[] = [], hi: V2[] = [];
        for (let j = 0; j <= n; j++) { const x = x0 + ((x1 - x0) * j) / n; const y = z(x); lo.push([x + r, y]); hi.push([x + r, y + 0.13]); }
        B.profile([a, v1], [a, v0], [...lo.map(([x, y]) => [2 * r - x, y] as V2), ...hi.reverse().map(([x, y]) => [2 * r - x, y] as V2)], [], 0, b - a, { layer: 'roofs', mat: 'inner', id: 'halls' });
      }
    }
  };
  /** stepped cornice on an inside wall, broken around windows */
  const cornice = (a: V2, b: V2, z: number, breaks: number[]) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); let s = 0; const bs = [...breaks].sort((x, y) => x - y).map((x) => [x - 0.95, x + 0.95]);
    for (const [p, q] of [...bs, [L, L]]) { if (p - s > 0.1) { B.profile(a, b, [[s, z], [p, z], [p, z + 0.12], [s, z + 0.12]], [], 0, 0.1, { layer: 'detail', mat: 'inner', id: 'halls' }); B.profile(a, b, [[s, z + 0.12], [p, z + 0.12], [p, z + 0.28], [s, z + 0.28]], [], 0, 0.2, { layer: 'detail', mat: 'inner', id: 'halls' }); } s = q; }
  };

  const F = FL;
  /* ================= MAIN BUILDING, 1912 to 1914 ================= */
  const U0 = -25.9, U1 = 20.4, V0 = -7.55, V1 = 3.35, th = 0.8, seam = 181.24, eave = 187.72;
  const wS = [-20.3, -17.2, -14.1, -10.97, -8.04], wE = [9.67, 12.79, 15.83];
  const SKIN = 0.36, up = (u: number) => win(u, 1.6, 183.5, 3.3, { head: 'round', cols: 2, rows: 4, recess: 0.26 }), dn = (u: number) => win(u, 1.55, 178.8, 1.86, { cols: 2, rows: 2 });
  B.with({ b: 'main', lv: 'S', id: 'main', conf: 'A' }, () => {
    B.wall([U0, V0], [-2.6, V0], 173.6, F.low - 0.3, th, [{ s: -18.8 - U0, w: 1, z: F.terrace, h: 2.1, fill: 'door' }]);
    B.wall([4.1, V0], [U1, V0], 173.6, F.low - 0.3, th); B.wall([U1, V1], [U0, V1], 173.6, F.low - 0.3, th, [{ s: U1 + 21.6, w: 1.1, z: F.sub, h: 2.1, fill: 'none' }]);
    B.wall([U0, V1], [U0, V0], 172.2, F.low - 0.3, th, [{ s: V1 - 1.9, w: 1.1, z: F.sub, h: 2.05, fill: 'door' }, ...[-0.9, -2.9, -5.4].map((v): Opening => ({ s: V1 - v, w: 1, z: 175.9, h: 1.15, fill: 'window', sill: true }))]);
    slab(-25.1, -6.75, -16.3, 2.55, F.sub, 0.25, [], { conf: 'A' }); slab(-16.3, -6.75, -3.3, 2.55, F.stone, 0.25);
    part([-20.5, -6.75], [-20.5, 0.4], F.sub, F.low - 0.3, [[5.6, 0.9]]); part([-25.1, 0.5], [-19.2, 0.5], F.sub, F.low - 0.3, [[3.2, 0.9]]); part([-25.1, -2.4], [-20.5, -2.4], F.sub, F.low - 0.3, [[3.9, 0.85]]); part([-16.3, -0.5], [-16.3, 2.55], F.sub, F.low - 0.3);
    for (const u of [-16.1, -11.9, -7.7]) post(u, -3.7, u < -16 ? F.sub : F.stone, F.low - 0.28, 0.42); for (const u of [-11.9, -7.7]) post(u, -0.7, F.stone, F.low - 0.28, 0.42);
    B.box(-3.3, -12.5, -2.45, -3.2, 173.6, F.low - 0.3); B.box(4.0, -12.5, 4.75, V1, 173.6, F.low - 0.3); B.box(-2.45, -12.5, 4.0, -11.75, 173.6, F.low - 0.3);
  });
  B.with({ b: 'main', lv: 'L1', id: 'main', conf: 'A' }, () => {
    B.wall([U0, V0], [-2.6, V0], F.low - 0.3, seam, th, [...wS.map(dn), win(-4.75, 0.95, 179.3, 1.2)].map(({ at: a, ...o }) => ({ ...o, s: a - U0 })));
    B.wall([4.1, V0], [U1, V0], F.low - 0.3, seam, th, wE.map(dn).map(({ at: a, ...o }) => ({ ...o, s: a - 4.1 })));
    B.wall([U1, V1], [U0, V1], F.low - 0.3, seam, th, [{ s: U1 + 19.75, w: 1.2, z: F.low, h: 2.1, fill: 'none' }, { s: U1 + 13.6, w: 1.6, z: F.low, h: 2.1, fill: 'none' }, { s: U1 - 9.5, w: 1.6, z: F.low, h: 2.1, fill: 'none' }]);
    B.wall([U0, V1], [U0, V0], F.low - 0.3, seam, th, [-0.6, -2.7].map((v): Opening => ({ s: V1 - v, w: 0.85, z: 178.8, h: 1.6, fill: 'window', sill: true })));
    B.wall([U1, V0], [U1, V1], F.low - 0.3, seam, th, [{ s: -0.5 - V0, w: 1.5, z: F.low, h: 2.35, fill: 'none' }]);
    slab(-25.1, -6.75, -3.3, 2.55, F.low, 0.3, [[-19.1, -0.5, -16.45, 2.45]]); slab(4.75, -6.75, 19.6, 2.55, F.low, 0.3);
    // stair between sub-basement and lower level
    B.flight([-18.45, -0.5], [-18.45, 1.35], F.sub, 176.34, 1.15, { conf: 'B' }, F.sub); B.box(-19.1, 1.35, -16.45, 2.5, F.sub, 176.34, { layer: 'stairs', mat: 'concrete' }); B.flight([-17.1, 1.35], [-17.1, -0.5], 176.34, F.low, 1.15);
    rail([-17.75, -0.45], [-17.75, 1.3], F.low, 0.95, { conf: 'C' });
    part([-16.3, 2.55], [-16.3, -6.75], F.low, seam, [[4.1, 1]]); part([-20.7, 2.55], [-20.7, -2.4], F.low, seam, [[3.6, 0.9]]); part([-25.1, -2.9], [-20.7, -2.9], F.low, seam, [[3.4, 0.9]]); part([-19.2, -2.6], [-16.45, -2.6], F.low, seam, [[0.7, 0.85]]); part([-19.2, -6.75], [-19.2, -2.6], F.low, seam);
    part([-6.6, -6.75], [-6.6, -1.7], F.low, seam, [[4.3, 0.85]]); part([-6.6, -1.7], [-3.3, -1.7], F.low, seam); part([8.2, -3.3], [8.2, -6.75], F.low, seam); part([4.75, -3.3], [8.2, -3.3], F.low, seam, [[1, 0.85]]);
    for (const v of [-0.7, -3.7]) for (const u of [-20.5, -11.9, -7.7, 10.2, 15.4]) post(u, v, F.low, seam, 0.45);
  });
  B.with({ b: 'main', lv: 'L2', id: 'main', conf: 'A' }, () => {
    const s = (l: Op[], u: number): Opening[] => l.map(({ at: a, ...o }) => ({ ...o, s: a - u }));
    // Halls: glazing stays in the outer skin; inside, the arches are closed and display cases are sunk into the wall (2026 scan)
    B.wall([U0, V0], [-2.6, V0], seam, eave, SKIN, s(wS.map(up), U0)); B.wall([4.1, V0], [U1, V0], seam, eave, SKIN, s(wE.map(up), 4.1));
    B.wall([U1, V1], [U0, V1], seam, eave, SKIN, [...[-10.97, -8.04, 15.83].map(up).map(({ at: a, ...o }) => ({ ...o, s: U1 - a })), { s: U1 + 17.2, w: 1.6, z: F.up, h: 3.1, head: 'round', recess: 0.28, fill: 'none' }, { s: U1 - 0.65, w: 1.7, z: F.up, h: 2.3, fill: 'none' }, { s: U1 - 6.6, w: 1.6, z: F.up, h: 2.3, fill: 'none' }]);
    B.wall([U0, V1], [U0, V0], seam, [[0, 188.25], [0.9, 188.25], [0.9, 188.75], [3.3, 189.75], [3.3, 190.5], [7.4, 190.5], [7.4, 189.75], [10, 188.75], [10, 188.25], [10.9, 188.25]], SKIN, [{ s: V1 + 2.2, w: 3.2, z: F.up, h: 4.1, head: 'round', fill: 'window', cols: 4, rows: 5, fan: 9, recess: 0.28 }]);
    B.wall([U1, V0], [U1, V1], seam, [[0, 188], [5.55, 190.05], [10.9, 188]], th, [{ s: -4 - V0, w: 1.3, z: F.up, h: 2.3, fill: 'none' }]);
    slab(-25.1, -6.75, -3.3, 2.55, F.up, 0.28); slab(4.75, -6.75, 19.6, 2.55, F.up, 0.28);
    // Sprague Hall balcony
    B.with({ id: 'balcony', conf: 'B' }, () => { B.box(-26.75, -4.5, U0, 0.1, 181.2, F.up, { layer: 'detail' }); B.box(-26.75, -4.5, -26.55, 0.1, F.up, 182.5, { layer: 'detail' }); for (const v of [-4.5, -0.1]) B.box(-26.55, v, U0, v + 0.2, F.up, 182.5, { layer: 'detail' }); for (const v of [-4.3, -3, -1.7, -0.4]) { B.box(-26.6, v, U0, v + 0.3, 180.95, 181.2, { layer: 'detail' }); B.box(-26.35, v, U0, v + 0.3, 180.65, 180.95, { layer: 'detail' }); B.box(-26.12, v, U0, v + 0.3, 180.35, 180.65, { layer: 'detail' }); } for (let i = 0; i < 6; i++) B.profile([-26.75, 0.1], [-26.75, -4.5], [[0.4 + i * 0.66, 182.0], [0.65 + i * 0.66, 181.65], [0.9 + i * 0.66, 182.0], [0.65 + i * 0.66, 182.35]], [], -0.05, 0.02, { layer: 'detail' }); });
  });
  // coved ceilings, ridge skylights and wall articulation of the two halls
  const sky = (from: number, n: number): V2[] => Array.from({ length: n }, (_, i) => [from + i * 2.46, from + i * 2.46 + 1.62] as V2), sk1 = sky(-23.45, 8), sk2 = sky(6.35, 5);
  B.with({ b: 'main', lv: 'L2', id: 'halls', conf: 'B' }, () => {
    vault(-25.1, -3.3, -6.75, 2.55, 186.3, 188.55, sk1); vault(4.75, 19.6, -6.75, 2.55, 186.3, 188.55, sk2);
    const c = 185.98; cornice([-25.1, -6.75], [-3.3, -6.75], c, wS.map((u) => u + 25.1)); cornice([-3.3, 2.55], [-25.1, 2.55], c, [-10.97, -8.04].map((u) => -3.3 - u)); cornice([4.75, -6.75], [19.6, -6.75], c, wE.map((u) => u - 4.75)); cornice([19.6, 2.55], [4.75, 2.55], c, [19.6 - 15.83]);
    // The wall between skin and room: cases sunk below a ledge, blind arches and plain panels above it, as scanned in 2026
    const LED = F.up + 2.43, hole = (x: number, w: number, z0: number, z1: number, head: Opening['head'] = 'flat'): Opening => ({ s: x, w, z: z0, h: z1 - z0, head, fill: 'none' });
    const inside = (a: V2, b: V2, z1: number | V2[], bays: { x: number; w: number; arch?: boolean }[], open: Opening[], lo = 0, hi = 0) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, off = (d: number): [V2, V2] => [[a[0] - dv * d, a[1] + du * d], [b[0] - dv * d, b[1] + du * d]];
      const free = (x: number, w: number) => x - w / 2 > lo + 0.05 && x + w / 2 < L - hi - 0.05 && open.every((o) => Math.abs(o.s - x) > (o.w + w) / 2 + 0.08), low = bays.filter((q) => free(q.x, q.w)), cases = low.map((q) => hole(q.x, q.w, F.up + 0.04, F.up + 2.08));
      const high = bays.filter((q) => free(q.x, q.w) || open.every((o) => o.z + o.h < LED)).map((q) => (q.arch ? hole(q.x, 1.58, LED, 186.32, 'round') : hole(q.x, q.w - 0.12, LED, F.up + 3.78)));
      const t: Partial<Tag> = { layer: 'walls', mat: 'inner', conf: 'A' }; B.wall(...off(SKIN), seam, z1, 0.37, [...open, ...cases], t); B.wall(...off(SKIN + 0.37), seam, z1, 0.07, [...open, ...cases, ...high], t);
      // dado that carries the cases, a hand's breadth proud of the wall
      const cut = [...open].sort((p, q) => p.s - q.s); let s = lo; const run = (p: number, q: number) => { if (q - p < 0.3) return; B.profile(...off(th), [[p, F.up], [q, F.up], [q, LED - 0.04], [q - 0.03, LED], [p + 0.03, LED], [p, LED - 0.04]], cases.filter((o) => o.s > p && o.s < q).map((o) => Builder.head({ ...o, fill: 'none' })), 0, 0.05, { layer: 'detail', mat: 'inner', conf: 'A' }); };
      for (const o of cut) { run(s, o.s - o.w / 2 - 0.06); s = o.s + o.w / 2 + 0.06; } run(s, L - hi);
      for (const q of low) B.profile(...off(SKIN), [[q.x - q.w / 2, F.up], [q.x + q.w / 2, F.up], [q.x + q.w / 2, F.up + 0.64], [q.x - q.w / 2, F.up + 0.64]], [], 0, 0.36, { layer: 'detail', mat: 'inner', conf: 'B' });
    };
    const bay = (list: number[], arches: number[], f: (u: number) => number) => list.flatMap((u, i) => { const ar = arches.some((q) => Math.abs(q - u) < 0.3), n = [{ x: f(u), w: 1.62, arch: ar }]; if (i < list.length - 1) n.push({ x: f((u + list[i + 1]) / 2), w: Math.min(1.0, Math.abs(u - list[i + 1]) - 1.62 - 0.44), arch: false }); return n; });
    const cS = [-23.4, ...wS, -5.0], cE = [6.6, ...wE, 18.4];
    inside([-25.9, V0], [-2.6, V0], 187.2, bay(cS, wS, (u) => u + 25.9), [], 0.8, 0.7); inside([-3.3, V1], [U0, V1], 187.2, bay([-5.0, -8.04, -10.97, -14.1, -17.2, -20.3, -23.4], [-8.04, -10.97], (u) => -3.3 - u), [hole(13.9, 1.6, F.up, F.up + 3.1, 'round')], 0, 0.8);
    inside([4.75, V0], [U1, V0], 187.2, bay(cE, wE, (u) => u - 4.75), [], 0, 0.8); inside([U1, V1], [4.75, V1], 187.2, bay([18.4, 15.83, 12.79, 9.67], [15.83], (u) => U1 - u), [hole(U1 - 6.6, 1.6, F.up, F.up + 2.3)], 0.8, 0);
    inside([U0, V1], [U0, V0], 188.2, [{ x: 2.05, w: 2.0 }, { x: 8.95, w: 2.0 }], [hole(V1 + 2.2, 3.2, F.up, F.up + 4.1, 'round')], 0.8, 0.8);
  });
  B.with({ b: 'main', lv: 'R', id: 'main', conf: 'A' }, () => {
    const zr = 190.15, z0 = 187.62, rv = -2.0, holes = [...sk1, ...sk2].flatMap(([a, b]): [number, number, number, number][] => [[a, rv - 1.55, b, rv - 0.32], [a, rv + 0.32, b, rv + 1.55]]);
    gable(-25.4, -8.2, U1, 4.2, 'u', rv, zr, z0, 0.26, holes);
    const z = (v: number) => zr - ((zr - z0) * Math.abs(v - rv)) / 6.2;
    for (const [a, b] of [...sk1, ...sk2]) { for (const [p, q] of [[rv - 1.55, rv - 0.32], [rv + 0.32, rv + 1.55]]) { const f = (_u: number, v: number) => z(v) + 0.1; B.prism([[a, p], [b, p], [b, q], [a, q]], (u, v) => f(u, v), (u, v) => f(u, v) + 0.03, { layer: 'glass', mat: 'glass' }); const g = (d: number) => (_u: number, v: number) => z(v) + d; B.prism([[a - 0.07, p - 0.07], [b + 0.07, p - 0.07], [b + 0.07, q + 0.07], [a - 0.07, q + 0.07]], g(-0.05), g(0.15), { mat: 'metal', layer: 'roofs' }, [[[a, p], [b, p], [b, q], [a, q]]]); }
      B.prism([[a - 0.06, rv - 1.61], [b + 0.06, rv - 1.61], [b + 0.06, rv + 1.61], [a - 0.06, rv + 1.61]], 188.42, (_u, v) => z(v) - 0.27, { mat: 'inner', layer: 'roofs', id: 'halls', conf: 'B' }, [[[a, rv - 1.55], [b, rv - 1.55], [b, rv + 1.55], [a, rv + 1.55]]]); }
  });

  /* ---- entrance bay and stair hall ---- */
  const mu = 0.725;
  B.with({ b: 'main', id: 'entrance', conf: 'A' }, () => {
    B.with({ lv: 'L2' }, () => {
      const L = 8.05, z = F.low - 0.3;
      B.wall([-3.3, -12.5], [4.75, -12.5], z, [[0, 184.95], [0.6, 184.95], [L / 2, 186.75], [L - 0.6, 184.95], [L, 184.95]], 0.75, [{ s: mu + 0.08 + 3.3, w: 3.4, z: 179.1, h: 5.45, head: 'round', fill: 'window', cols: 2, rows: 3, sill: true, recess: 0.45 }]);
      // four large framed panels hang here; only the frames are drawn, not the paintings
      B.with({ layer: 'detail', conf: 'B' }, () => { const fr = (a: V2, b: V2, x: number, w: number, z0: number, z1: number) => { const o = Builder.head({ s: x, w, z: z0, h: z1 - z0, fill: 'none' }), i = Builder.head({ s: x, w: w - 0.2, z: z0 + 0.1, h: z1 - z0 - 0.2, fill: 'none' }); B.profile(a, b, o, [i], 0, 0.07, { mat: 'wood' }); B.profile(a, b, i, [], 0, 0.03, { mat: 'inner' }); };
        fr([4, -11.7], [4, 2.55], 9.15, 3.5, 182.95, 184.95); fr([-2.45, 2.55], [-2.45, -11.7], 5.1, 3.5, 182.95, 184.95); fr([4, 2.55], [-2.45, 2.55], 4.05, 2.7, 184.15, 185.4); });
      B.wall([-3.3, V1], [-3.3, -12.5], z, 184.72, 0.85, [{ s: V1 + 9.75, w: 1.9, z: F.low, h: 2.35, fill: 'door' }, { s: V1 - 1.45, w: 1.5, z: F.up, h: 2.9, head: 'round', fill: 'none' }, { s: V1 - 1.5, w: 1.6, z: F.low, h: 2.2, fill: 'none' }]);
      B.wall([4.75, -12.5], [4.75, V1], z, 184.72, 0.75, [{ s: -9.4 + 12.5, w: 1.15, z: F.low, h: 2.15, fill: 'none' }, { s: 1.45 + 12.5, w: 1.5, z: F.up, h: 2.9, head: 'round', fill: 'none' }, { s: 1.5 + 12.5, w: 1.6, z: F.low, h: 2.2, fill: 'none' }]);
      B.box(-3.3, V0, -2.45, V1 - 0.1, 184.72, 187.9); B.box(4, V0, 4.75, V1 - 0.1, 184.72, 187.9);
      for (const u of [-3.3, 4.75]) B.box(u - (u < 0 ? 0.16 : 0), -12.3, u + (u < 0 ? 0 : 0.16), V0, 183.95, 184.1, { layer: 'detail' }); // band under the eaves
      const ell = (sp: number, cr: number, n = 26): V2[] => Array.from({ length: n + 1 }, (_, i) => { const x = -1 + (2 * i) / n; return [3.225 * (1 + x), sp + (cr - sp) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(x), 2.3)))] as V2; });
      const shellV = (v0: number, v1: number, sp: number, cr: number, t = 0.12) => { const lo = ell(sp, cr); B.profile([-2.45, v0], [4, v0], [...lo, ...lo.map(([a, b]): V2 => [a, b + t]).reverse()], [], 0, v1 - v0, { mat: 'inner', layer: 'roofs' }); };
      shellV(V0 + 0.8, V1 - 0.8, 185.35, 187.85); B.box(-2.45, -11.75, 4, V0, 185.0, 185.12, { mat: 'inner', layer: 'roofs' });
      B.box(-2.45, V0, 4, V0 + 0.8, 184.85, 187.95);
      for (const [a, b] of [[[-2.45, -6.75], [-2.45, 2.55]], [[4, 2.55], [4, -6.75]]] as [V2, V2][]) { const L2 = 9.3; B.profile(a, b, [[0, 185.1], [L2, 185.1], [L2, 185.35], [0, 185.35]], [], 0, 0.16, { layer: 'detail', mat: 'inner' }); }
      slab(-2.45, -0.02, 4, 2.6, F.up, 0.26); slab(-2.45, -3.15, 4, -1.5, F.mid, 0.26);
      // central parapet at the head of the stair
      B.with({ layer: 'stairs', mat: 'inner', id: 'lobbystair' }, () => { const lo = 182.05, hi = 182.5, z = (_u: number, v: number) => lo + ((hi - lo) * (v + 1.35)) / 1.4, cap = { layer: 'detail' as const, mat: 'wood' as const };
        B.box(-0.9, -1.35, 2.25, -1.15, F.mid, lo); B.box(-0.9, -0.15, 2.25, 0.05, F.mid, hi); for (const u of [-0.9, 2.05]) { B.box(u, -1.15, u + 0.2, -0.15, F.mid, z); B.box(u - 0.05, -1.3, u + 0.25, 0, z, (a, v) => z(a, v) + 0.08, cap); } B.box(-0.7, -1.15, 2.05, -0.15, F.mid - 0.1, F.mid + 0.02);
        B.box(-0.98, -1.41, 2.33, -1.09, lo, lo + 0.08, cap); B.box(-0.98, -0.21, 2.33, 0.11, hi, hi + 0.08, cap); });
      B.box(-2.45, 2.55, 4, 2.75, 187.4, 188.15, { mat: 'inner' });
      for (const [a, b] of [[-2.45, -0.85], [2.3, 4]]) { B.flight([(a + b) / 2, -1.5], [(a + b) / 2, -0.02], F.mid, F.up, b - a, { id: 'lobbystair', mat: 'floor' }, F.mid - 0.26); B.box(a, -3.3, b, -3.12, F.mid - 0.3, F.mid + 0.95, { layer: 'stairs', mat: 'inner', id: 'lobbystair' }); }
    });
    B.with({ lv: 'L1', id: 'lobbystair' }, () => {
      slab(-2.6, -11.9, 4.1, 2.6, F.low, 0.3, [], { id: 'entrance' });
      B.flight([mu, -8.4], [mu, -3.12], F.low, F.mid, 2.65, { mat: 'floor' }, F.low); const s = (v: number) => F.low + ((v + 8.4) / 5.28) * (F.mid - F.low);
      for (const u of [-0.88, 2.07]) { B.box(u, -8.4, u + 0.26, -3.12, F.low, (_u, v) => s(v) + 0.98, { layer: 'stairs', mat: 'inner' }); B.box(u - 0.05, -8.85, u + 0.31, -8.4, F.low, F.low + 1.15, { layer: 'stairs', mat: 'inner' }); B.box(u - 0.07, -8.4, u + 0.33, -3.12, (_u, v) => s(v) + 0.98, (_u, v) => s(v) + 1.07, { layer: 'detail', mat: 'wood' }); B.box(u - 0.09, -8.89, u + 0.35, -8.36, F.low + 1.15, F.low + 1.23, { layer: 'detail', mat: 'wood' }); }
      for (const [a, b] of [[-2.45, -0.85], [2.3, 4]]) B.box(a, -3.36, b, -3.06, F.mid + 0.95, F.mid + 1.03, { layer: 'detail', mat: 'wood', lv: 'L2' });
      part([-2.45, -3.2], [-0.8, -3.2], F.low, F.mid - 0.27); part([2.2, -3.2], [4, -3.2], F.low, F.mid - 0.27);
    });
    B.with({ lv: 'R' }, () => gable(-3.75, -12.0, 5.2, V0 + 0.05, 'v', mu, 186.55, 184.62, 0.2));
  });
  // later lean-to canopy over the west door
  B.with({ b: 'main', lv: 'L1', id: 'canopy', conf: 'B' }, () => { B.box(-7.7, -12.3, -3.3, -8.0, ramp(180.2, 181.55, -7.7, -3.3, 'u'), ramp(180.38, 181.73, -7.7, -3.3, 'u'), { layer: 'roofs', mat: 'tile' }); for (const v of [-12.1, -8.35]) B.box(-6.6, v, -6.35, v + 0.25, F.landing, (u) => 180.2 + ((u + 7.7) / 4.4) * 1.35, { layer: 'detail', mat: 'wood' }); B.box(-6.6, -12.3, -6.35, -8.0, 180.25, (u) => 180.21 + ((u + 7.7) / 4.4) * 1.35, { layer: 'detail', mat: 'wood' }); });
  // elevator tower
  B.with({ b: 'main', id: 'elevator', conf: 'A' }, () => {
    B.with({ lv: 'L1' }, () => { shell(4.75, -11, 7.95, V0, 173.6, seam, 0.3, { skip: 'NW', S: [], E: [door(-9.3, 1, F.low, 2.1)] }); slab(6.95, -10.7, 7.65, V0, F.low, 0.3); B.box(6.85, -10.7, 7.0, V0, F.low, seam, { layer: 'partitions', mat: 'inner' }); });
    B.with({ lv: 'L2' }, () => { shell(4.75, -11, 7.95, V0, seam, 185.7, 0.3, { skip: 'NW' }); B.box(4.75, -11, 7.95, V0, 185.35, 185.5, { layer: 'roofs', mat: 'concrete' }); });
  });
  hollow(-25.5, -7.15, -2.9, 2.95, F.sub - 0.24, 190); hollow(-2.95, -12.1, 4.4, 2.95, F.low - 0.28, 190); hollow(4.35, -7.15, 20.0, 2.95, F.low - 0.28, 190); hollow(4.85, -10.8, 7.8, -7.1, F.low - 0.28, 190);

  /* ================= CARACOL TOWER ================= */
  const cu0 = 20.4, cu1 = 30.7, cv0 = -9.6, cv1 = 1.1, cth = 0.7, cc: V2 = [25.55, -4.25], eh = 1.3;
  const tri = (c: number, z: number): Op[] => [[-2, 1.4, 4.45], [0, 1.7, 4.75], [2, 1.4, 4.45]].map(([d, w, h]) => ({ at: c + d, w, z, h, head: 'round', fill: 'window', cols: 2, rows: 6, fan: 6, recess: 0.4 }));
  const step = (L: number): V2[] => { const k = L / 10.4; return [[0, 201.2], [2 * k, 201.2], [2 * k, 200.82], [4.2 * k, 200.82], [4.2 * k, 200.45], [6.3 * k, 200.45], [6.3 * k, 200.82], [8.4 * k, 200.82], [8.4 * k, 201.2], [L, 201.2]]; };
  const st: [string, number, number, Sides, 'S' | 'E' | 'N' | 'W' | null][] = [
    ['C1', F.c1, F.c2, {}, null],
    ['C2', F.c2, F.c3, { S: [win(28.5, 1.28, 169.3, 2.1)], E: [door(-3.7, 1.1, F.c2, 2.1), win(-1.0, 1.1, 169.3, 1.7)] }, 'S'],
    ['C3', F.c3, F.c4, { E: [win(-4.1, 1.1, 173.0, 2.2)], N: [door(28.75, 1.2, F.c3 + 0.1, 3.2)] }, 'E'],
    ['L1', F.c4, F.c5, { S: [door(22.55, 1.24, F.c4, 2.3), win(28.5, 1.28, 177.4, 2.1)], E: [win(-2.4, 1.2, 177.4, 2.1), win(-4.35, 1.2, 177.4, 2.1)], N: [win(28.75, 1.2, 177.0, 3.4)], W: [gap(-0.5, 1.5, F.low, 2.35)] }, 'S'],
    ['L2', F.c5, F.c6, { S: [win(25.35, 1, 181.6, 3.1)], E: [win(-2.2, 1, 181.6, 3.1), win(-4.15, 1, 181.6, 3.1)], N: [win(28.75, 1.2, 181.6, 4.2)], W: [gap(-4, 1.3, F.up, 2.3)] }, 'W'],
    ['M1', F.c6, F.c7, { S: [23.4, 25.35, 27.35].map((u) => win(u, 1.1, 186.75, 4.15, { cols: 2, rows: 5 })), E: [-6.1, -4.1, -2.1].map((v) => win(v, 1.1, 186.75, 4.15, { cols: 2, rows: 5 })), N: [win(28.75, 1.2, 186.75, 4.9, { cols: 2, rows: 6 })] }, 'N'],
    ['M2', F.c7, F.roof, { S: tri(25.55, 192.65), E: tri(-4.25, 192.65), N: [win(25.5, 1.4, 192.7, 3.8, { head: 'round', cols: 2, rows: 5 })], W: [win(-4.25, 1.4, 192.7, 3.8, { head: 'round', cols: 2, rows: 5 })], top: { S: step(10.3), N: step(10.3), E: step(10.7), W: step(10.7) } }, 'S']
  ];
  B.with({ b: 'caracol', id: 'caracol', conf: 'A' }, () => {
    B.with({ lv: 'C1' }, () => B.box(cu0, cv0, cu1, cv1, 165.3, F.c1));
    let ang = -90; // the stair arrives at each floor on the side shown in the plans
    const face = { S: -90, E: 0, N: 90, W: 180 };
    st.forEach(([lv, z, zt, o, side], i) => B.with({ lv }, () => {
      shell(cu0, cv0, cu1, cv1, z - (i ? 0.25 : 0), i < 6 ? zt - 0.25 : 201.2, cth, o);
      const inner: [number, number, number, number] = [cc[0] - eh, cc[1] - eh, cc[0] + eh, cc[1] + eh];
      if (i) slab(cu0 + cth - 0.1, cv0 + cth - 0.1, cu1 - cth + 0.1, cv1 - cth + 0.1, z, 0.25, i > 1 ? [inner] : [[22.9, -5.1, 23.75, -2.5]]);
      if (i === 1) { B.flight([23.33, -5.0], [23.33, -2.5], F.c1, F.c2, 0.85, { conf: 'B' }); }
      if (!side) return;
      B.with({ id: 'carastair', conf: 'B' }, () => {
        const d = gap(0, 0.95, z, 2.1), e: Sides = { [side]: [{ ...d, at: side === 'S' || side === 'N' ? cc[0] : cc[1] }] };
        shell(cc[0] - eh - 0.2, cc[1] - eh - 0.2, cc[0] + eh + 0.2, cc[1] + eh + 0.2, z, i < 6 ? zt - 0.25 : 199.6, 0.2, e, { layer: 'partitions', mat: 'inner' });
        if (i === 6) { return; }
        const next = st[i + 1][4]!, n = Math.round((zt - z) / 0.189), rise = (zt - z) / n; let turn = ((face[next] - face[side] + 720) % 360) + 360; if (turn / n < 17) turn += 360;
        const pos = (deg: number, r?: number): V2 => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), q = r ?? eh / Math.max(Math.abs(c), Math.abs(s)); return [cc[0] + c * q, cc[1] + s * q]; };
        const start = ang, half = 24, free = turn - 2 * half, da = free / (n - 1);
        const wedge = (a0: number, a1: number, zb: number, zz: number) => { const outer: V2[] = [pos(a0)]; for (let c = 45 + 90 * Math.ceil((a0 - 45) / 90); c < a1 - 0.01; c += 90) if (c > a0 + 0.01) outer.push(pos(c)); outer.push(pos(a1)); const m = Math.max(1, Math.round((a1 - a0) / 20)), inn: V2[] = Array.from({ length: m + 1 }, (_, j) => pos(a1 + ((a0 - a1) * j) / m, 0.24)); B.prism([...outer, ...inn], zb, zz, { layer: 'stairs', mat: 'concrete' }); const wall = Array.from({ length: m + 1 }, (_, j) => pos(a1 + ((a0 - a1) * j) / m, 0.24)); B.prism([...wall.slice().reverse().map((q): V2 => q), ...Array.from({ length: m + 1 }, (_, j) => pos(a1 + ((a0 - a1) * j) / m, 0.18))], zb, zz + 0.95, { layer: 'stairs', mat: 'inner' }); };
        if (i === 1) wedge(start - half, start + half, z - 0.2, z); // first landing is on the floor itself
        for (let j = 1; j < n; j++) { const a0 = start + half + (j - 1) * da; wedge(a0, a0 + da + 0.4, z + rise * j - rise - 0.08, z + rise * j); }
        wedge(start + turn - half, start + turn + half, zt - 0.2, zt); ang = start + turn;
      });
    }));
    // steps down from the halls
    B.with({ lv: 'L1' }, () => { B.box(21.1, -1.45, 22.8, 0.4, F.c4, F.low, { layer: 'stairs', mat: 'floor' }); B.flight([21.95, -3.6], [21.95, -1.45], F.c4, F.low, 1.7, { mat: 'floor' }, F.c4); });
    // main level: three steps down from the hall, cases built against three walls and a gallery above them (2026 scan)
    B.with({ lv: 'L2' }, () => { const a = cu0 + cth, b = cu1 - cth, p = cv0 + cth, d = cv1 - cth, g = 183.55, w = 1.05, n = 3, r = (F.up - F.c5) / n;
      for (let i = 0; i < n; i++) B.prism(i ? [[a, -4.85], [a + 1.2 - i * 0.36, -4.85], [a + 1.2 - i * 0.36, -3.15], [a, -3.15]] : [[a, -5.1], [a + 1, -5.1], [a + 1.2, -4.98], [a + 1.28, -4.75], [a + 1.28, -3.25], [a + 1.2, -3.02], [a + 1, -2.9], [a, -2.9]], F.c5, F.c5 + r * (i + 1), { layer: 'stairs', mat: 'floor' });
      B.with({ id: 'catwalk', conf: 'B' }, () => {
        slab(a, p, b, p + w, g, 0.14); slab(a, d - w, b, d, g, 0.14); slab(b - w, p + w, b, d - w, g, 0.14);
        rail([a + 1, p + w], [b - w, p + w], g); rail([b - w, p + w], [b - w, d - w], g); rail([b - w, d - w], [a + 1, d - w], g);
        for (const [v0, v1] of [[-5.35, p + w], [-2.65, d - w]]) { const m = 11, dir = Math.sign(v1 - v0), run = Math.abs(v1 - v0) / m, rise = (g - F.c5) / m; for (let i = 0; i < m; i++) B.box(a + 0.1, v0 + dir * run * i, a + 0.85, v0 + dir * (run * i + Math.max(0.23, run)), F.c5 + rise * (i + 1) - 0.05, F.c5 + rise * (i + 1), { layer: 'stairs', mat: 'metal' }); for (const u of [a + 0.06, a + 0.85]) { const z = (_u: number, v: number) => F.c5 + ((v - v0) / (v1 - v0)) * (g - F.c5); B.box(u, v0, u + 0.05, v1, (q, v) => Math.max(F.c5, z(q, v) - 0.12), (q, v) => z(q, v) + 0.16, { layer: 'stairs', mat: 'metal' }); B.box(u, v0, u + 0.04, v1, (q, v) => z(q, v) + 0.92, (q, v) => z(q, v) + 0.97, { layer: 'detail', mat: 'metal' }); } }
        const front = (s: V2, e: V2) => { const L = Math.hypot(e[0] - s[0], e[1] - s[1]), k = 2, q = L / k; B.wall(s, e, F.c5, g - 0.14, 0.08, Array.from({ length: k }, (_, i): Opening => ({ s: q * (i + 0.5), w: q - 0.24, z: F.c5 + 0.36, h: 1.75, fill: 'window', cols: 2, rows: 1, recess: 0.02 })), { layer: 'partitions', mat: 'inner' }); };
        front([b - 0.8, p + 0.8], [a + 1.6, p + 0.8]); front([b - 0.8, d - 0.8], [b - 0.8, p + 0.8]); front([a + 1.6, d - 0.8], [b - 0.8, d - 0.8]); for (const [v0, v1] of [[p, p + 0.8], [d - 0.8, d]]) B.box(a + 1.52, v0, a + 1.6, v1, F.c5, g - 0.14, { layer: 'partitions', mat: 'inner' });
      });
    });
    // gallery walks round the walls
    for (const [lv, z] of [['M1', 189.35], ['M2', 195.35]] as [string, number][]) B.with({ lv, conf: 'C', id: 'catwalk' }, () => { const a = cu0 + cth, b = cu1 - cth, c = cv0 + cth, d = cv1 - cth, w = 0.9; slab(a, c, b, d, z, 0.1, [[a + w, c + w, b - w, d - w]], { mat: 'metal' }); for (const [p, q] of [[[a + w, c + w], [b - w, c + w]], [[b - w, c + w], [b - w, d - w]], [[b - w, d - w], [a + w, d - w]], [[a + w, d - w], [a + w, c + w]]] as [V2, V2][]) rail(p, q, z); });
    B.with({ lv: 'M2', id: 'catwalk', conf: 'B' }, () => { const a = cu0 + cth + 0.9, b = cu1 - cth - 0.9, p = cv0 + cth + 0.9, d = cv1 - cth - 0.9, z = 195.35; for (const [u0, v0, u1, v1] of [[a, p, b, p + 0.07], [a, d - 0.07, b, d], [a, p, a + 0.07, d], [b - 0.07, p, b, d]]) for (const [z0, z1] of [[z - 0.24, z + 0.05], [z + 0.92, z + 1.06]]) B.box(u0, v0, u1, v1, z0, z1, { layer: 'detail', mat: 'wood' });
      const n = 15, v0 = -7.1, v1 = -3.6; for (let i = 0; i < n; i++) { const v = v0 + ((v1 - v0) * i) / n; B.box(a + 0.02, v, a + 0.8, v + 0.25, F.c7 + ((z - F.c7) * (i + 1)) / n - 0.05, F.c7 + ((z - F.c7) * (i + 1)) / n, { layer: 'stairs', mat: 'metal' }); } for (const u of [a - 0.02, a + 0.8]) B.box(u, v0, u + 0.05, v1, (_u, v) => Math.max(F.c7, F.c7 + ((v - v0) / (v1 - v0)) * (z - F.c7) - 0.12), (_u, v) => F.c7 + ((v - v0) / (v1 - v0)) * (z - F.c7) + 0.16, { layer: 'stairs', mat: 'metal' }); });
    // roof, parapet lining and the lifted skylight over the stair
    B.with({ lv: 'R' }, () => { slab(cu0 + 0.6, cv0 + 0.6, cu1 - 0.6, cv1 - 0.6, F.roof, 0.25, [[cc[0] - eh, cc[1] - eh, cc[0] + eh, cc[1] + eh]], { layer: 'roofs', mat: 'concrete' }); const k = eh + 0.2; shell(cc[0] - k, cc[1] - k, cc[0] + k, cc[1] + k, F.roof, 201.05, 0.2, {}, { layer: 'roofs' }); B.box(cc[0] - k, cc[1] - k, cc[0] + k, cc[1] + k, 201.2, 201.25, { layer: 'glass', mat: 'glass' }); shell(cc[0] - k - 0.08, cc[1] - k - 0.08, cc[0] + k + 0.08, cc[1] + k + 0.08, 201.05, 201.32, 0.12, {}, { layer: 'roofs', mat: 'metal' }); });
    // corbelled balconies with cast relief, south and east
    B.with({ lv: 'M2', id: 'balconies', conf: 'B' }, () => {
      const bal = (a: V2, b: V2) => { const L = 6.3, P = (s0: number, s1: number, z0: number, z1: number, d0: number, d1: number) => B.profile(a, b, [[s0, z0], [s1, z0], [s1, z1], [s0, z1]], [], -d1, -d0, { layer: 'detail' }); P(0, L, 192.3, 192.55, 0, 0.8); P(0, L, 192.55, 193.3, 0.62, 0.8); P(0, 0.18, 192.55, 193.3, 0, 0.62); P(L - 0.18, L, 192.55, 193.3, 0, 0.62); P(-0.04, L + 0.04, 193.3, 193.38, 0.56, 0.86);
        for (const s of [0.05, 1.98, 3.97, 5.9]) { P(s, s + 0.35, 192.05, 192.3, 0, 0.7); P(s, s + 0.35, 191.8, 192.05, 0, 0.48); P(s, s + 0.35, 191.55, 191.8, 0, 0.26); }
        for (const [c, w] of [[1.2, 1.35], [3.15, 1.65], [5.1, 1.35]]) { B.profile(a, b, [[c - w / 2, 192.68], [c + w / 2, 192.68], [c + w / 2, 193.18], [c - w / 2, 193.18]], [[[c - w / 2 + 0.05, 192.73], [c + w / 2 - 0.05, 192.73], [c + w / 2 - 0.05, 193.13], [c - w / 2 + 0.05, 193.13]]], -0.84, -0.79, { layer: 'detail' }); for (const q of [-0.36, 0, 0.36]) B.profile(a, b, [[c + q - 0.16, 192.93], [c + q, 192.77], [c + q + 0.16, 192.93], [c + q, 193.09]], [], -0.83, -0.79, { layer: 'detail' }); } };
      bal([cc[0] - 3.15, cv0], [cc[0] + 3.15, cv0]); bal([cu1, cc[1] - 3.15], [cu1, cc[1] + 3.15]);
    });
  });
  hollow(cu0 + 0.3, cv0 + 0.3, cu1 - 0.3, cv1 - 0.3, F.c1 - 0.3, 200);

  /* ================= TORRANCE TOWER ================= */
  const tu0 = -29.5, tu1 = -14.9, tv0 = 2.6, tv1 = 11.8, tt = 0.88, tz = [173.4, F.low - 0.28, F.up - 0.28, F.m1 - 0.22, F.m2 - 0.22, 193.62], wv = [6.1, 8.15], ev = [4.7, 7.1, 9.5], sq = [-24.6, -22.3, -19.8];
  B.with({ b: 'torrance', id: 'torrance', conf: 'A' }, () => {
    const sqw = (a: number) => win(a, 1.35, 192.3, 1.2, { cols: 2, rows: 2 }), arc = (a: number, z: number, h: number, w = 1.3) => win(a, w, z, h, { head: 'round', cols: 2, rows: 4 });
    const lv: [string, Sides][] = [
      ['S', { W: [door(6.4, 1.5, F.sub, 2.1)], S: [win(-27.4, 1.2, 175.9, 1.15), gap(-21.6, 1.1, F.sub, 2.1)] }],
      ['L1', { W: wv.map((v) => win(v, 1.3, 179, 1.7)), S: [gap(-19.75, 1.2, F.low, 2.1)] }],
      ['L2', { W: wv.map((v) => win(v, 1.35, 183.2, 1.75, { cols: 3, rows: 3 })), E: [door(4.55, 1.9, F.up, 2.4, { head: 'flat' })], S: [gap(-17.2, 1.6, F.up, 3.1, { head: 'round' })], N: [win(-16.7, 1.4, 182.6, 2.2)] }],
      ['M1', { W: wv.map((v) => arc(v, 187.3, 2.7, 1.35)), E: ev.map((v) => arc(v, 187.3, 2.7, 1.45)) }],
      ['M2', { W: wv.map((v) => sqw(v)), E: ev.map((v) => sqw(v)), S: sq.map(sqw), N: sq.map(sqw) }]
    ];
    lv.forEach(([l, o], i) => B.with({ lv: l }, () => shell(tu0, tv0, tu1, tv1, tz[i], tz[i + 1], tt, o)));
    const a = tu0 + tt - 0.1, b = tu1 - tt + 0.1, c = tv0 + tt - 0.1, d = tv1 - tt + 0.1, open: [number, number, number, number] = [-26.3, 5.2, -18.3, 8.8];
    B.with({ lv: 'S' }, () => { slab(a, c, b, d, F.sub, 0.25); part([-26, 3.5], [-26, 10.9], F.sub, F.low - 0.28, [[2.9, 0.9]]); part([-22.8, 10.9], [-22.8, 5.5], F.sub, F.low - 0.28); part([-25.85, 7.4], [-22.8, 7.4], F.sub, F.low - 0.28, [[0.9, 0.85]]); for (const u of [-22.5, -19]) post(u, 7.25, F.sub, F.low - 0.28); });
    B.with({ lv: 'L1' }, () => { slab(a, c, b, d, F.low); part([-26, 3.5], [-26, 10.9], F.low, F.up - 0.28, [[1, 0.85], [5.6, 0.85]]); part([-22.4, 10.9], [-22.4, 3.5], F.low, F.up - 0.28, [[1.6, 0.85], [6.6, 0.85]]); part([-28.6, 7.25], [-22.4, 7.25], F.low, F.up - 0.28); post(-19, 7.25, F.low, F.up - 0.28); });
    const para = (z: number) => { for (const [x0, y0, x1, y1] of [[-26.5, 5, -18.1, 5.2], [-26.5, 8.8, -18.1, 9], [-26.5, 5.2, -26.3, 8.8], [-18.3, 5.2, -18.1, 8.8]]) B.box(x0, y0, x1, y1, z - 0.3, z + 0.92, { mat: 'inner', layer: 'partitions' }); };
    B.with({ lv: 'L2' }, () => { slab(a, c, b, d, F.up); B.flight([-16.45, 6.6], [-16.45, 9.7], F.up, 183.12, 1.2, { mat: 'floor' }); slab(-18.7, 9.7, b, d, 183.12, 0.2, [], { layer: 'stairs' }); B.flight([-18.7, 10.3], [-22.1, 10.3], 183.12, F.m1, 1.15, { mat: 'floor' }); });
    B.with({ lv: 'M1' }, () => { slab(a, c, b, d, F.m1, 0.22, [open, [-22.1, 9.7, -19.3, 10.9]]); para(F.m1); B.flight([-17.4, 10.3], [-21.6, 10.3], F.m1, F.m2, 1.15, { mat: 'floor' }); rail([-19.3, 9.66], [-22.1, 9.66], F.m1); });
    B.with({ lv: 'M2' }, () => { slab(a, c, b, d, F.m2, 0.22, [open, [-21.6, 9.7, -18.8, 10.9]]); para(F.m2); rail([-18.8, 9.66], [-21.6, 9.66], F.m2); });
    B.with({ lv: 'R' }, () => { hip(-30.4, 1.7, -14.0, 12.6, -25.45, -18.95, 193.58, 195.72); B.box(a, c, b, d, 193.55, 193.65, { layer: 'roofs', mat: 'inner' }); });
  });
  hollow(tu0 + 0.4, 2.9, tu1 - 0.4, tv1 - 0.4, F.sub - 0.24, 194);

  /* ================= POOLE WING, 1940 to 1941 ================= */
  const pu0 = 4.5, pu1 = 15.4, pv0 = 6.7, pv1 = 30.3, pils = [11.5, 16, 20.6, 25.1], bays = [9.15, 13.75, 18.3, 22.85, 27.6];
  B.with({ b: 'poole', id: 'poole', conf: 'A' }, () => {
    const cl = bays.flatMap((v) => [-1.1, 0, 1.1].map((d) => win(v + d, 0.92, 181.95, 1.85, { cols: 1, rows: 2, sill: false })));
    B.with({ lv: 'L1' }, () => {
      shell(pu0, pv0, pu1, pv1 - 0.1, 177, 181.24, 0.42, { S: [gap(10.9, 1.6, F.low, 2.1)], E: bays.map((v) => door(v, 1.1, F.low, 2.1)) }); slab(pu0 + 0.3, 3.3, pu1 - 0.3, pv1 - 0.3, F.low);
      shell(pu0, V1, pu1, pv0, 177, 181.24, 0.3, { skip: 'NSW', E: [door(4.9, 0.95, F.low, 2.05)] }); B.box(pu0, V1, pu0 + 0.3, pv0, 177, 181.24);
      part([8.9, 6.7], [8.9, V1], F.low, 181.24, [[1.5, 0.9]]); part([4.9, 16.3], [15, 16.3], F.low, 181.24, [[4.3, 1]]); part([8.1, 16.3], [8.1, 11.7], F.low, 181.24, [[3.2, 0.9]]); part([6.9, 11.7], [15, 11.7], F.low, 181.24, [[2.4, 0.9]]); part([6.9, 11.7], [6.9, 7.1], F.low, 181.24);
      for (const v of pils) { post(10, v, F.low, 181.24, 0.42); for (const u of [pu0 + 0.55, pu1 - 0.55]) post(u, v, F.low, 181.24, 0.42); }
      B.flight([11.7, 4.35], [14.3, 4.35], F.low, 179.7, 1.2, {}, F.low); B.box(14.3, V1, pu1 - 0.3, 6.4, F.low, 179.7, { layer: 'stairs', mat: 'concrete' }); B.flight([14.3, 5.7], [11.7, 5.7], 179.7, F.up, 1.2); B.box(11.7, 4.97, 14.3, 5.08, F.low, 180.6, { layer: 'stairs', mat: 'inner' });
      B.with({ conf: 'B' }, () => { B.wall([17.1, 7.8], [17.1, 28.8], 176.6, 181.3, 0.15, [9.6, 14.2, 18.8, 23.4].map((v) => ({ s: v - 5.4, w: 1.6, z: 179, h: 1.3, fill: 'grille' as const, cols: 6, rows: 2 }))); B.box(pu1, 7.8, 17.1, 7.95, 176.6, 181.4); B.box(pu1, 28.65, 17.1, 28.8, 176.6, 181.4); B.box(pu1, 7.6, 17.35, 29, ramp(182.0, 181.3, pu1, 17.35, 'u'), ramp(182.14, 181.44, pu1, 17.35, 'u'), { layer: 'roofs', mat: 'tile' }); slab(pu1, 7.8, 17.1, 28.8, F.low); });
    });
    B.with({ lv: 'L2' }, () => {
      shell(pu0, pv0, pu1, pv1 - 0.1, 181.24, 185.45, 0.42, { skip: 'N', S: [gap(6.9, 1.6, F.up, 2.3)], E: cl, W: [...cl.filter((o) => Math.abs(o.at - 28.7) > 0.1), door(28.9, 1, F.up, 2.2)] });
      // the windowless street gable, its ends battered, standing above the roof
      B.profile([pu1 + 0.45, pv1], [pu0 - 0.45, pv1], [[0, 176.6], [11.8, 176.6], [11.42, 185.3], [5.9, 187.75], [0.38, 185.3]], [], 0, 0.5);
      slab(pu0 + 0.3, 3.3, pu1 - 0.3, pv1 - 0.3, F.up, 0.28, [[11.6, 3.7, 15.1, 6.35]]);
      for (const u of [pu0 + 0.42, pu1 - 0.84]) for (const v of pils) B.box(u, v - 0.22, u + 0.42, v + 0.22, F.up, 185.4, { mat: 'inner', layer: 'partitions' });
      for (const v of pils) { B.box(5.35, v - 0.5, 7.3, v + 0.5, F.up, 184.4, { mat: 'inner', layer: 'partitions', id: 'poolecases' }); B.box(12.6, v - 0.5, 14.55, v + 0.5, F.up, 184.4, { mat: 'inner', layer: 'partitions', id: 'poolecases' }); }
      B.box(10.3, 26.8, 11, 29.4, F.up, 184.4, { mat: 'inner', layer: 'partitions', id: 'poolecases' });
      shell(pu0, V1, pu1, pv0, 181.24, 184.55, 0.3, { skip: 'NSW', E: [win(5, 1.2, 182.4, 1.4)] }); B.box(pu0, V1, pu0 + 0.3, pv0, 181.24, 184.55); B.box(pu0, V1, pu1, pv0 + 0.05, 184.5, 184.72, { layer: 'roofs', mat: 'concrete' }); part([10.9, 6.7], [10.9, V1], F.up, 184.5, [[1.7, 1.1]]);
      B.with({ id: 'panel', conf: 'B', layer: 'detail' }, () => { const a: V2 = [12.45, pv1], b: V2 = [7.55, pv1], L = 4.9, z = 183.65, h = 1.1; B.profile(a, b, [[0, z], [L, z], [L, z + h], [0, z + h]], [[[0.08, z + 0.08], [L - 0.08, z + 0.08], [L - 0.08, z + h - 0.08], [0.08, z + h - 0.08]]], -0.1, 0.02); for (let i = 0; i < 9; i++) { const s = 0.2 + i * 0.5; B.profile(a, b, [[s, z + 0.15], [s + 0.16, z + 0.15], [s + 0.5, z + h - 0.15], [s + 0.34, z + h - 0.15]], [], -0.06, 0.02); } });
    });
    B.with({ lv: 'R' }, () => gable(3.95, 6.5, 15.95, pv1 - 0.45, 'v', 9.95, 187.5, 185.28, 0.3));
  });
  hollow(4.8, 3.0, 15.15, 30.0, F.low - 0.27, 190); hollow(15.0, 7.9, 17.0, 28.7, F.low - 0.27, 182);

  /* ================= BRAUN LIBRARY, 1977 ================= */
  B.with({ b: 'braun', id: 'braun', conf: 'A' }, () => {
    const a = -31.4, b = -3.3, c = 33.4, d = 45.6, t = 0.4, n = [-28.2, -24.9, -19.2, -16.1, -6.6].map((u) => win(u, 2, 188.4, 1.1, { cols: 3, rows: 1 }));
    B.with({ lv: 'L2' }, () => { shell(a, c, b, d, 180.8, F.b2 - 0.3, t, { S: [door(-8.4, 1.8, F.up, 2.2), win(-12, 1.1, 182.3, 2), win(-23.6, 1.1, 182.3, 2)], W: [door(40.6, 1.1, 182.4, 2.1)] }); slab(a + 0.3, c + 0.3, b - 0.3, d - 0.3, F.up, 0.25); part([-12.6, 41.2], [-4.9, 41.2], F.up, F.b2 - 0.3, [[2.9, 2], [6.6, 1.1]]); part([-12.6, 45.2], [-12.6, 41.2], F.up, F.b2 - 0.3, [[1.3, 0.9]]); part([-12.6, 43.2], [-7.6, 43.2], F.up, F.b2 - 0.3, [[0.8, 0.85]]); part([-7.6, 45.2], [-7.6, 43.2], F.up, F.b2 - 0.3); B.flight([-4.3, 41.4], [-4.3, 45.0], F.up, 183.6, 1.2); });
    B.with({ lv: 'M1' }, () => { shell(a, c, b, d, F.b2 - 0.3, 190.25, t, { N: [door(-28.9, 1.1, F.b2 - 0.35, 2.2), door(-10, 1.1, F.b2 - 0.35, 2.2), ...n.slice(1)] }); slab(a + 0.3, c + 0.3, b - 0.3, d - 0.3, F.b2, 0.3); });
    for (const u of [a, -22, -12.8, b]) for (const [v0, v1] of [[c - 0.12, c], [d, d + 0.12]]) for (const [lv, z0, z1] of [['L2', 181, F.b2 - 0.3], ['M1', F.b2 - 0.3, 190.2]] as [string, number, number][]) B.with({ lv }, () => B.box(u - 0.3, v0, u + 0.3, v1, z0, z1));
    B.with({ lv: 'R' }, () => { hip(-32.0, 32.8, -2.7, 46.2, -25.9, -8.8, 190.18, 192.5); B.box(a + 0.3, c + 0.3, b - 0.3, d - 0.3, 190.05, 190.17, { layer: 'roofs', mat: 'inner' }); shell(-21.6, 38.1, -18.2, 41, 191.6, 193.55, 0.15, {}, { layer: 'roofs', conf: 'B' }); B.box(-21.6, 38.1, -18.2, 41, 193.3, 193.45, { layer: 'roofs', mat: 'concrete', conf: 'B' }); });
  });
  hollow(-31.1, 33.7, -3.6, 45.3, F.up - 0.24, 191);

  /* ================= COURTYARD: vestibule, covered walks, stair ================= */
  B.with({ b: 'grounds', lv: 'L2', id: 'colonnade', conf: 'B' }, () => {
    B.with({ b: 'main', id: 'vestibule', conf: 'A' }, () => { shell(-2.95, V1, 4.6, pv0, 180.9, 184.45, 0.25, { skip: 'S', N: [door(0.7, 1.8, F.up - 0.03, 2.35), win(-1.9, 1.3, 181.9, 1.9), win(3.3, 1.3, 181.9, 1.9)] }); slab(-2.9, V1 - 0.1, 4.5, pv0, F.up, 0.25); B.box(-3.1, V1, 4.7, pv0 + 0.25, 184.45, 184.65, { layer: 'roofs', mat: 'concrete' }); shell(-6.65, V1, -2.95, 6.3, 180.9, 184.2, 0.2, { skip: 'SE', W: [door(4.8, 1.4, F.court, 2.1)] }, { id: 'utility' }); B.box(-6.75, V1, -2.95, 6.4, 184.2, 184.35, { layer: 'roofs', mat: 'concrete', id: 'utility' }); });
    const wood = { layer: 'detail' as const, mat: 'wood' as const }, P = (u: number, v: number, z = 184.35) => { B.box(u - 0.15, v - 0.15, u + 0.15, v + 0.15, 180.9, z, { layer: 'site' }); };
    for (const v of [8.8, 13.1, 17.4, 21.6, 25.9, 30.1, 33.4]) { P(-1.07, v); P(2.48, v); B.box(-1.2, v - 0.08, 2.6, v + 0.08, 184.12, 184.35, wood); }
    for (const u of [-1.07, 2.48]) B.box(u - 0.1, 6.95, u + 0.1, 33.7, 184.3, 184.5, wood);
    gable(-1.75, 6.95, 3.15, 34.0, 'v', 0.7, 185.2, 184.42, 0.12);
    P(-4.9, 8.8); P(-8.67, 8.8); P(-10.5, 6.2); const shed = (u0: number, v0: number, u1: number, v1: number, z0: number, z1: number) => { const f = ramp(z0, z1, v0, v1, 'v'); B.box(u0, v0, u1, v1, (u, v) => f(u, v) - 0.14, f, { layer: 'roofs', mat: 'tile' }); };
    shed(-9.0, 6.4, -1.75, 9.15, 184.95, 184.45); shed(-14.9, V1, -9.0, 6.55, 185.2, 184.75); B.box(-9, 8.7, -1.2, 8.9, 184.15, 184.35, wood); B.box(-14.9, 6.1, -8.9, 6.3, 184.4, 184.6, wood);
    for (const u of [-14.5, -10.3, -5.35]) P(u, 30.1); shed(-14.85, 29.75, -1.75, 33.4, 184.45, 185.3); B.box(-14.7, 30, -1.2, 30.2, 184.15, 184.35, wood);
  });
  B.with({ b: 'grounds', lv: 'G', id: 'courtstair', layer: 'site', mat: 'concrete', conf: 'A' }, () => {
    B.flight([0.6, 34.2], [0.6, 39], F.court, 183.7, 3.3, {}, 180); B.box(-1.05, 39, 2.25, 40.5, 180, 183.7); B.flight([0.6, 40.5], [0.6, 45.4], 183.7, 186.2, 3.3, {}, 180); B.box(-1.05, 45.4, 2.25, 47, 184, 186.2);
    for (const u of [-1.3, 2.25]) { B.box(u, 34.2, u + 0.25, 39, 179.5, ramp(182.1, 184.55, 34.2, 39, 'v'), { mat: 'plaster' }); B.box(u, 39, u + 0.25, 40.5, 179.5, 184.55, { mat: 'plaster' }); B.box(u, 40.5, u + 0.25, 46.6, 179.5, (_u, v) => Math.min(187.1, 184.55 + (v - 40.5) * 0.51), { mat: 'plaster' }); }
    slab(-1.6, 6.7, 3.0, 34.2, F.court + 0.03, 0.3, [], { layer: 'site', mat: 'concrete', conf: 'B' }); slab(-14.9, 29.9, -1.6, 33.4, F.court + 0.03, 0.3, [], { layer: 'site', mat: 'concrete', conf: 'B' }); slab(-14.9, 3.3, -1.6, 9.0, F.court + 0.03, 0.3, [], { layer: 'site', mat: 'concrete', conf: 'B' });
  });

  /* ================= TERRACES ================= */
  B.with({ b: 'grounds', lv: 'G', id: 'terrace', layer: 'site', mat: 'concrete', conf: 'A' }, () => {
    const pl = { mat: 'plaster' as const }, z = F.terrace;
    B.box(-21.4, -16.6, 18, -12.4, 173.5, z); B.box(U0 + 0.2, -12.6, -18, V0, 173.5, z); B.flight([-27, -14.5], [-21.4, -14.5], 172.8, z, 4, {}, 171.4);
    B.box(-21.4, -17, 18, -16.5, 172.4, 176.0, pl); B.box(-27, -17, -21.4, -16.5, 170.6, ramp(173.55, 176, -27, -21.4, 'u'), pl); B.box(-27, -12.5, -21.4, -12.1, 170.6, ramp(173.55, 176, -27, -21.4, 'u'), pl);
    B.box(-25.7, -12.4, -21.4, -8.3, 173.4, 175.75, { ...pl, conf: 'B' }); // planter
    // raised walk in front of the lower windows
    B.flight([-18, -10], [-14.7, -10], z, 176.5, 4.7, {}, 174.4); B.box(-14.7, -12.4, -12, V0, 174.4, 176.5); B.flight([-12, -10], [-9.5, -10], 176.5, F.landing, 4.7, {}, 174.4); B.box(-9.5, -12.4, -3.3, V0, 174.4, F.landing);
    const wl = (a: number, b: number, top: number | ((u: number, v: number) => number)) => B.box(a, -12.75, b, -12.35, 174.4, top, pl); wl(-18, -14.7, ramp(176, 177.3, -18, -14.7, 'u')); wl(-14.7, -12, 177.3); wl(-12, -9.5, ramp(177.3, 178.5, -12, -9.5, 'u')); wl(-9.5, -3.3, 178.5);
    B.box(4.75, -12.4, 17.2, V0, 174.4, F.landing); wl(4.75, 17.2, 178.45); B.flight([19.7, -10], [17.2, -10], 176.2, F.landing, 4.7, {}, 174.4); wl(17.2, 20.2, ramp(178.45, 177.0, 17.2, 20.2, 'u'));
    // landing at the foot of the Caracol Tower
    B.flight([18, -14.5], [20.2, -14.5], z, 176.2, 4.1, {}, 168); B.box(18, -17, 20.2, -16.5, 168, ramp(176, 177, 18, 20.2, 'u'), pl); B.box(20.2, -17, 25, cv0, 164.5, 176.2); B.box(19.7, -12.4, cu0, V0, 174, 176.2); B.box(20.2, -17, 25, -16.65, 164.5, 177, pl); B.box(24.65, -16.65, 25, cv0, 164.5, 177, pl); B.box(21.7, -10.1, 23.4, cv0, 176.2, 176.42);
  });

  /* ================= ARRIVAL: portal, tunnel, waiting room, elevator, 1919 to 1920 ================= */
  const zt = (s: number) => TUNNEL.z0 + ((TUNNEL.z1 - TUNNEL.z0) * Math.max(0, s)) / (TUNNEL_LENGTH - 2.6);
  /** extrude a closed section (x to the left, z above the floor) along the tunnel, following its slope */
  const sweep = (s0: number, s1: number, outer: V2[], hole: V2[] | null, t: Partial<Tag> = {}) => {
    const sh = new THREE.Shape(outer.map((p) => new THREE.Vector2(...p))); if (hole) sh.holes.push(new THREE.Path(hole.map((p) => new THREE.Vector2(...p))));
    const g0 = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: 1 }), g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const s = s0 + (s1 - s0) * p.getZ(i), q = at(s, p.getX(i)); p.setXYZ(i, ...W(q[0], q[1], zt(s) + p.getY(i))); }
    let vol = 0; const A = new THREE.Vector3(), Q = new THREE.Vector3(), C = new THREE.Vector3(), o = new THREE.Vector3().fromBufferAttribute(p, 0); for (let i = 0; i < p.count; i += 3) { A.fromBufferAttribute(p, i).sub(o); Q.fromBufferAttribute(p, i + 1).sub(o); C.fromBufferAttribute(p, i + 2).sub(o); vol += A.dot(Q.cross(C)); }
    if (vol < 0) for (let i = 0; i < p.count; i += 3) { Q.fromBufferAttribute(p, i + 1); C.fromBufferAttribute(p, i + 2); p.setXYZ(i + 1, C.x, C.y, C.z); p.setXYZ(i + 2, Q.x, Q.y, Q.z); }
    g.deleteAttribute('uv'); g.computeVertexNormals(); B.add(g, t);
  };
  const bore = (w: number, spring: number, n = 18): V2[] => [[w, 0], [w, spring], ...Array.from({ length: n - 1 }, (_, i): V2 => { const a = ((i + 1) / n) * Math.PI; return [Math.cos(a) * w, spring + Math.sin(a) * w * 0.85]; }), [-w, spring], [-w, 0]];
  const hw = 1.2, spr = 1.65, room = 2.55;
  B.with({ b: 'tunnel', lv: 'T', id: 'tunnel', layer: 'sub', mat: 'concrete', conf: 'B' }, () => {
    const out: V2[] = [[1.95, -0.35], [1.95, 2.0], [1.1, 3.05], [-1.1, 3.05], [-1.95, 2.0], [-1.95, -0.35]], plain = bore(hw, spr);
    const s0 = 3.5, s1 = TUNNEL_LENGTH - room, n = Math.round((s1 - s0) / 1.95); for (let i = 0; i < n; i++) sweep(s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n, out, plain);
    for (let i = 0; i < 19; i++) for (const q of [-1, 1]) { const s = s0 + 6 + i * 3.75; const o = (a: number, b: number, z0: number, z1: number, d: number) => sweep(s + a, s + b, [[q * (hw + 0.02), z0], [q * (hw + 0.02), z1], [q * (hw - d), z1], [q * (hw - d), z0]], null, { layer: 'detail', mat: 'wood', id: 'tunnel' }); o(-0.4, 0.4, 0.95, 1.02, 0.1); o(-0.4, 0.4, 1.68, 1.75, 0.1); o(-0.4, -0.33, 1.02, 1.68, 0.1); o(0.33, 0.4, 1.02, 1.68, 0.1); o(-0.33, 0.33, 1.02, 1.68, 0.03); }
    sweep(s0, s1, [[hw + 0.01, 0], [hw + 0.01, 0.12], [hw - 0.03, 0.12], [hw - 0.03, 0]], null, { layer: 'detail' }); sweep(s0, s1, [[-hw - 0.01, 0], [-hw - 0.01, 0.12], [-hw + 0.03, 0.12], [-hw + 0.03, 0]], null, { layer: 'detail' });
  });
  B.with({ b: 'tunnel', lv: 'T', id: 'waiting', layer: 'sub', mat: 'concrete', conf: 'C' }, () => {
    const [ru, rv] = TUNNEL.room, z = TUNNEL.z1, oct = (r: number, rot = 22.5): V2[] => { const base = Math.atan2(T[1], T[0]); return Array.from({ length: 8 }, (_, i) => { const a = base + ((rot + i * 45) * Math.PI) / 180, R = r / Math.cos(Math.PI / 8); return [ru + Math.cos(a) * R, rv + Math.sin(a) * R] as V2; }); }, p = oct(room + 0.45);
    B.prism(oct(room + 0.45), z - 0.35, z);
    for (let i = 0; i < 8; i++) { const a = p[i], b = p[(i + 1) % 8], L = Math.hypot(a[0] - b[0], a[1] - b[1]), op: Opening[] = i === 7 ? [{ s: L / 2, w: 1.2, z, h: 2.15, fill: 'none' }] : i === 3 ? [{ s: L / 2, w: 2 * hw - 0.1, z, h: 2.6, head: 'seg', fill: 'none' }] : []; B.wall(a, b, z, z + 3, 0.45, op); }
    for (let k = 0; k < 5; k++) { const r0 = room * Math.cos((k / 5) * Math.PI / 2 * 0.96) + 0.02; B.prism(oct(room + 0.45), z + 3 + k * 0.22, z + 3 + (k + 1) * 0.22, {}, [oct(r0)]); } B.prism(oct(room + 0.45), z + 4.1, z + 4.35);
  });
  B.with({ b: 'tunnel', lv: 'T', id: 'elevator', layer: 'sub', mat: 'concrete', conf: 'B' }, () => {
    const [a, b, c, d] = [4.95, -10.5, 6.85, -8.3]; shell(a - 0.3, b - 0.3, c + 0.3, d + 0.3, TUNNEL.z1 - 0.35, F.low - 0.3, 0.3, { W: [gap(-9.0, 1.2, TUNNEL.z1, 2.15)] }); B.box(a, b, c, d, TUNNEL.z1 - 0.35, TUNNEL.z1);
    for (let z = 148; z < 177; z += 3) B.prism([[a, b], [c, b], [c, d], [a, d]], z, z + 0.12, { layer: 'detail', mat: 'metal' }, [[[a + 0.07, b + 0.07], [c - 0.07, b + 0.07], [c - 0.07, d - 0.07], [a + 0.07, d - 0.07]]]);
  });
  B.with({ b: 'portal', lv: 'T', id: 'portal', layer: 'walls', mat: 'concrete', conf: 'B' }, () => {
    // front face is seen with its left on the hill side; a to b keeps the exterior on the right
    const a = at(0, 3.65), b = at(0, -3.65), L = 7.3, z = TUNNEL.z0, H = 4.9, f = (s0: number, s1: number, z0: number, z1: number, d0: number, d1: number) => B.profile(a, b, [[s0, z + z0], [s1, z + z0], [s1, z + z1], [s0, z + z1]], [], d0, d1, { layer: 'detail' });
    const m = L / 2, dw = 0.8, dh = 2.35, hole: V2[] = [[m - dw, z], [m - dw, z + dh], [m + dw, z + dh], [m + dw, z]], hall: V2[] = [[m - hw, z], [m - hw, z + 2.6], [m + hw, z + 2.6], [m + hw, z]];
    const mass = (d0: number, d1: number, h: V2[]) => B.profile(a, b, [[0, z - 1.2], [L, z - 1.2], [L, z + 3.75], [L - 0.2, z + 3.75], [L - 0.2, z + 4.45], [L, z + 4.45], [L, z + H], [0, z + H], [0, z + 4.45], [0.2, z + 4.45], [0.2, z + 3.75], [0, z + 3.75]], [[...h].reverse()], d0, d1); mass(0, 0.6, hole); mass(0.6, 3.7, hall);
    f(-0.14, L + 0.14, 4.45, 4.62, -0.2, 0.02); f(-0.24, L + 0.24, 4.62, H, -0.32, 0.02); f(-0.1, L + 0.1, 3.62, 3.76, -0.14, 0.02); f(-0.1, m - 1.02, 0, 0.42, -0.14, 0.02); f(m + 1.02, L + 0.1, 0, 0.42, -0.14, 0.02); // cornice, string course, plinth
    for (const s of [0, L - 1.25]) { f(s, s + 1.25, 0.42, 3.62, -0.08, 0.02); for (let i = 1; i < 6; i++) f(s, s + 1.25, 0.42 + i * 0.533 - 0.02, 0.42 + i * 0.533 + 0.02, -0.095, -0.06); } // coursed piers
    for (let i = 0; i < 11; i++) f(0.5 + i * 0.58, 0.8 + i * 0.58, 3.92, 4.28, -0.12, 0.02); // blocks in the upper frieze
    // sculpted surround: fret panels either side of the door, a row of masks simplified to stepped blocks above
    f(m - 2.2, m - 2.05, 0.42, 3.4, -0.12, 0.02); f(m + 2.05, m + 2.2, 0.42, 3.4, -0.12, 0.02); f(m - 2.05, m + 2.05, 3.25, 3.4, -0.12, 0.02); f(m - 1.02, m - dw, 0, 2.6, -0.16, 0.02); f(m + dw, m + 1.02, 0, 2.6, -0.16, 0.02); f(m - 1.02, m + 1.02, 2.38, 2.6, -0.16, 0.02);
    for (const c of [m - 1.54, m + 1.54]) for (let i = 0; i < 4; i++) { const y = z + 0.74 + i * 0.6, w = 0.44, h = 0.3; for (const [o, q, d] of [[1, 0.72, -0.1], [0.5, 0.24, -0.13]]) B.profile(a, b, [[c - w * o, y], [c, y - h * o], [c + w * o, y], [c, y + h * o]], [[[c - w * q, y], [c, y + h * q], [c + w * q, y], [c, y - h * q]]], d, 0.02, { layer: 'detail' }); }
    for (let i = 0; i < 7; i++) { const c = m - 1.74 + i * 0.58; f(c - 0.2, c + 0.2, 2.74, 2.86, -0.1, 0.02); f(c - 0.13, c + 0.13, 2.86, 2.98, -0.13, 0.02); f(c - 0.06, c + 0.06, 2.98, 3.12, -0.16, 0.02); }
    B.with({ conf: 'C', layer: 'site' }, () => { B.prism([at(0, 2.6), at(0, -2.6), at(-2.4, -2.6), at(-2.4, 2.6)], z - 1.3, z); B.flight(at(-4.9), at(-2.4), 142.95, z, 4.2, {}, 141.8); for (const q of [2.1, -2.6]) { B.prism([at(-2.3, q), at(-2.3, q + 0.5), at(-4.9, q + 0.5), at(-4.9, q)], 141.8, 143.95); B.prism([at(-4.4, q - 0.08), at(-4.4, q + 0.58), at(-5.05, q + 0.58), at(-5.05, q - 0.08)], 141.8, 144.15); } });
  });
  const p0 = W(...at(-2.6), 0), p1 = W(...at(TUNNEL_LENGTH - 1), 0), dx = p1[0] - p0[0], dz = p1[2] - p0[2], tl = Math.hypot(dx, dz);
  voids.push({ x: (p0[0] + p1[0]) / 2, z: (p0[2] + p1[2]) / 2, a: Math.atan2(-dz, dx), hx: tl / 2, hz: hw + 0.55, y0: TUNNEL.z0 - 0.1 - DATUM, y1: TUNNEL.z1 + 2.95 - DATUM });
  { const a = W(...at(0.05), 0), b = W(...at(3.65), 0); voids.push({ x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, a: Math.atan2(-dz, dx), hx: 1.8, hz: 3.6, y0: TUNNEL.z0 - 1.2 - DATUM, y1: TUNNEL.z0 + 4.05 - DATUM }); }
  hollow(TUNNEL.room[0] - 2.75, TUNNEL.room[1] - 2.75, TUNNEL.room[0] + 2.75, TUNNEL.room[1] + 2.75, TUNNEL.z1 - 0.3, TUNNEL.z1 + 4.3); hollow(4.8, -10.65, 7.0, -8.15, TUNNEL.z1 - 0.3, F.low);

  /* ---- ground made good against the walls ---- */
  ter.grade((x, z) => {
    const [u, v] = toUV(x, z), y = ter.at(x, z), e = (n: number) => n - DATUM, inb = (a: number, b: number, c: number, d: number) => u > a && u < c && v > b && v < d;
    if (inb(-14.5, 2.4, 5, 33.8) && !inb(-14.5, 12, -11, 28)) return e(F.court - 0.12);
    if (inb(-22, -17, 18.4, V0 + 0.6)) return Math.min(y, e(F.terrace - 0.15)); if (inb(-27.6, -17.2, -21, -12)) return Math.min(y, e(172.75 + Math.max(0, (u + 27) * 0.43) - 0.3)); if (inb(-26, -12.5, -18, V0 + 0.6)) return Math.min(y, e(F.terrace - 0.2));
    if (inb(18, -17.2, 25.2, -8)) return Math.min(y, e(175.7)); if (inb(-1.4, 34, 2.6, 46.4)) return Math.min(y, e(180.9 + (v - 34) * 0.4));
    const [pu, pv] = [u - TUNNEL.portal[0], v - TUNNEL.portal[1]], s = pu * T[0] + pv * T[1], l = -pu * T[1] + pv * T[0]; if (Math.abs(l) < 3 && s > -12 && s < 0.6) { const w = s > -5.4 ? 142.75 : Math.min(142.75, y + DATUM); return Math.min(y, e(w)); }
    return null;
  });

  /* ---- arrival route and film ---- */
  const E = (u: number, v: number, z: number, h = 1.65): V3 => W(u, v, z + h), tun = (s: number, h = 1.65) => E(...at(s), zt(s), h);
  const route: V3[] = [E(...at(-13), 142.3, 0.5), E(...at(-5), 143, 0.5), tun(0, 0.5), tun(30, 0.5), tun(60, 0.5), E(2, -9.4, TUNNEL.z1, 0.5), E(5.9, -9.2, TUNNEL.z1, 0.5), E(5.9, -9.2, 160, 0.5), E(5.9, -9.2, F.low, 0.5), E(3, -9.4, F.low, 0.5), E(mu, -9.0, F.low, 0.5), E(mu, -8.4, F.low, 0.5), E(mu, -3.1, F.mid, 0.5), E(mu - 2.2, -2.3, F.mid, 0.5), E(mu - 2.35, -1.5, F.mid, 0.5), E(mu - 2.35, 0, F.up, 0.5), E(mu, 1.4, F.up, 0.5), E(mu, 7, F.court, 0.5), E(mu, 20, F.court, 0.5)];
  const film: V3[] = [tun(-3.4 + 1), tun(2), tun(12), tun(24), tun(36), tun(48), tun(60), tun(70), tun(TUNNEL_LENGTH - 2.6), E(2.4, -9.3, TUNNEL.z1), E(4.3, -9.0, TUNNEL.z1), E(5.9, -9.1, TUNNEL.z1), E(5.9, -9.2, 150), E(5.9, -9.3, 160), E(5.9, -9.4, 170), E(5.9, -9.4, F.low), E(4.4, -9.4, F.low), E(2.4, -9.7, F.low), E(mu, -9.4, F.low), E(mu, -8.4, F.low), E(mu, -5.75, (F.low + F.mid) / 2), E(mu, -3.1, F.mid), E(mu - 1.4, -2.35, F.mid), E(mu - 2.35, -1.6, F.mid), E(mu - 2.35, -0.1, F.up), E(mu - 1.8, 1.0, F.up), E(mu - 0.4, 1.9, F.up), E(mu, 3.4, F.up), E(mu, 5.6, F.up), E(mu, 8.6, F.court), E(mu, 13, F.court)];

  const boxes: [number, number, number, number][] = [[U0, V0, U1, V1], [-27.5, -17.3, 25.3, V0], [cu0, cv0, cu1, cv1], [tu0, tv0, tu1, tv1], [pu0, V1, 17.3, pv1], [-31.8, 33, -2.9, 46.2], [-2.2, V1, 3.4, 47.2], [-14.9, V1, -2, 9.2], [-14.9, 29.5, -2, 33.6]];
  const clear = (x: number, z: number) => { const [u, v] = toUV(x, z), pu = u - TUNNEL.portal[0], pv = v - TUNNEL.portal[1], s = pu * T[0] + pv * T[1], l = -pu * T[1] + pv * T[0]; return boxes.some(([a, b, c, d]) => u > a - 0.7 && u < c + 0.7 && v > b - 0.7 && v < d + 0.7) || (Math.abs(l) < 4 && s > -14 && s < 4); };
  return { parts: B.merged(), voids, circulation: [route], boundary: [], film, filmTime: 58, clear };
}
/** plane of the signature section: along the tunnel, which the 2004 plan shows running straight on through the stair hall to the Caracol stair */
export const AXIS = T;
