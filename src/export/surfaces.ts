/**
 * Turns faceted solids back into the shapes an architect would draw: whole flat faces with their openings, and true
 * arcs and curved faces where a run of facets lies on a circle. The result is plain topology that `rhino.ts` writes as NURBS.
 */
type P3 = [number, number, number];
export interface EdgeCurve { path: number[]; arc: boolean }
export interface Face { kind: 'plane' | 'ruled'; n: P3; /** outer loop first; each entry is an edge and whether it runs backwards */ loops: [number, boolean][][] }
export interface Shell { v: P3[]; edges: EdgeCurve[]; faces: Face[]; closed: boolean; tris: number[][] }

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a: P3) => Math.hypot(a[0], a[1], a[2]), unit = (a: P3): P3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** center of the circle through three points, or null when they are in line */
function centre(a: P3, b: P3, c: P3): P3 | null { const u = sub(b, a), w = sub(c, a), n = cross(u, w), d = 2 * dot(n, n); if (d < 1e-14) return null; const x = cross(n, u), y = cross(w, n), uu = dot(u, u), ww = dot(w, w); return [a[0] + (y[0] * uu + x[0] * ww) / d, a[1] + (y[1] * uu + x[1] * ww) / d, a[2] + (y[2] * uu + x[2] * ww) / d]; }

/** Where one long side meets several short ones, split the long side at the points between so the faces share edges. */
function heal(v: number[], T: number[][]): number[][] {
  const pt = (i: number): P3 => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]], big = v.length / 3;
  for (let pass = 0; pass < 4; pass++) {
    const count = new Map<number, number>(); for (const t of T) for (let j = 0; j < 3; j++) { const a = t[j], b = t[(j + 1) % 3], k = a < b ? a * big + b : b * big + a; count.set(k, (count.get(k) ?? 0) + (a < b ? 1 : -1)); }
    const open = new Set<number>(), ends = new Set<number>(); for (const [k, n] of count) if (n) { open.add(k); ends.add(Math.floor(k / big)); ends.add(k % big); } if (!open.size) break;
    const list = [...ends], out: number[][] = []; let split = false;
    for (const t of T) {
      let cut: number[] | null = null, j = 0, flat = false; for (; j < 3 && !cut; j++) { const a = t[j], b = t[(j + 1) % 3]; if (!open.has(a < b ? a * big + b : b * big + a)) continue; const A = pt(a), d = sub(pt(b), A), L = len(d); if (L < 0.002) continue; const on: [number, number][] = []; for (const i of list) { if (i === a || i === b) continue; const w = sub(pt(i), A), s = dot(w, d) / L; if (s > 0.0008 && s < L - 0.0008 && len(cross(w, d)) / L < 0.0004) { on.push([s, i]); if (i === t[(j + 2) % 3]) flat = true; } } if (on.length) cut = on.sort((x, y) => x[0] - y[0]).map((x) => x[1]); }
      if (!cut) { out.push(t); continue; } split = true; if (flat) continue; // no area, so its neighbors can meet directly
      const a = t[j - 1], b = t[j % 3], c = t[(j + 1) % 3], p = [a, ...cut, b]; for (let i = 1; i < p.length; i++) out.push([p[i - 1], p[i], c]);
    }
    T = out; if (!split) break;
  }
  return T;
}

export function shells(v: number[], f: number[][]): Shell[] {
  let T: number[][] = []; for (const q of f) for (let i = 1; i + 1 < q.length; i++) T.push([q[0], q[i], q[i + 1]]); T = heal(v, T);
  const pt = (i: number): P3 => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]], big = v.length / 3, by = new Map<number, number[]>();
  T.forEach((t, i) => { for (let j = 0; j < 3; j++) { const k = t[j] * big + t[(j + 1) % 3]; (by.get(k) ?? by.set(k, []).get(k)!).push(i); } });
  // Neighbor across each side. Where several solids meet along one edge, turn through the material to the first face met.
  const N = T.map(([a, b, c]) => unit(cross(sub(pt(b), pt(a)), sub(pt(c), pt(a))))), near = T.map(() => [-1, -1, -1]), side = (i: number, a: number) => T[i].indexOf(a);
  for (const [k, l] of by) { const a = Math.floor(k / big), b = k % big; if (a > b && by.has(b * big + a)) continue; const m = by.get(b * big + a) ?? [], join = (i: number, o: number) => { near[i][side(i, a)] = o; near[o][side(o, b)] = i; };
    if (l.length === 1 && m.length === 1) { join(l[0], m[0]); continue; } const e = unit(sub(pt(b), pt(a))), left = new Set(m), into = (i: number, s: number) => cross(N[i], e).map((x) => x * s) as P3;
    const pairs: [number, number, number][] = []; for (const i of l) { const d = into(i, 1), y = cross(e, d); for (const o of m) { const q = into(o, -1); let t = Math.atan2(-dot(q, y), dot(q, d)); if (t < 1e-5) t += Math.PI * 2; pairs.push([t, i, o]); } } const got = new Set<number>(); for (const [, i, o] of pairs.sort((x, y) => x[0] - y[0])) if (!got.has(i) && left.has(o)) { got.add(i); left.delete(o); join(i, o); } }
  const seen = new Int32Array(T.length).fill(-1), out: Shell[] = [];
  for (let s = 0; s < T.length; s++) { if (seen[s] >= 0) continue; const set = [s]; seen[s] = out.length; for (let i = 0; i < set.length; i++) for (const o of near[set[i]]) if (o >= 0 && seen[o] < 0) { seen[o] = out.length; set.push(o); } out.push(shell(set, T, near, pt)); }
  return out;
}

function shell(set: number[], T: number[][], near: number[][], pt: (i: number) => P3): Shell {
  const id = new Map<number, number>(), V: P3[] = [], vi = (i: number) => { let k = id.get(i); if (k === undefined) { k = V.length; V.push(pt(i)); id.set(i, k); } return k; }, at = new Map(set.map((t, i) => [t, i]));
  const tris = set.map((t) => T[t].map(vi)), nb = set.map((t) => near[t].map((o) => (o < 0 ? -1 : at.get(o)!))), N = tris.map(([a, b, c]) => unit(cross(sub(V[b], V[a]), sub(V[c], V[a])))), closed = nb.every((q) => q.every((o) => o >= 0));
  // flat regions
  const reg = new Int32Array(tris.length).fill(-1); let R = 0; const rn: P3[] = [];
  const size = tris.map(([a, b, c]) => len(cross(sub(V[b], V[a]), sub(V[c], V[a])))), order = tris.map((_, i) => i).sort((a, b) => size[b] - size[a]);
  for (const s of order) { if (reg[s] >= 0) continue; const n = N[s], d = dot(n, V[tris[s][0]]), st = [s]; reg[s] = R; rn.push(n); while (st.length) { const t = st.pop()!; for (const o of nb[t]) if (o >= 0 && reg[o] < 0 && dot(N[o], n) > 0.9 && tris[o].every((q) => Math.abs(dot(n, V[q]) - d) < 4e-4)) { reg[o] = R; st.push(o); } } R++; }
  const kind: Face['kind'][] = Array.from({ length: R }, () => 'plane'), arcs: { r: number; p: number[] }[] = [];
  curves(tris, nb, reg, rn, V, kind, arcs);

  /* edges between regions, joined through points where nothing happens */
  type H = { a: number; b: number; r: number; o: number; x: string }; const half: H[] = [], key = (a: number, b: number, r: number, o: number, x = '') => `${Math.min(a, b)},${Math.max(a, b)},${Math.min(r, o)},${Math.max(r, o)}${x}`; // a solid can touch itself along an edge, so the faces are part of the name
  tris.forEach((t, i) => t.forEach((a, j) => { const o = nb[i][j], q = o < 0 ? -1 : reg[o]; if (q !== reg[i]) half.push({ a, b: t[(j + 1) % 3], r: reg[i], o: q, x: `/${Math.min(i, o)},${Math.max(i, o)}` }); }));
  { const n = new Map<string, number>(), of = (h: H) => key(h.a, h.b, h.r, h.o); for (const h of half) n.set(of(h), (n.get(of(h)) ?? 0) + 1); for (const h of half) if (n.get(of(h))! < 3) h.x = ''; } // the same two faces can also meet twice along one line
  const deg = new Map<number, Set<number>>(); for (const h of half) for (const [a, b] of [[h.a, h.b], [h.b, h.a]]) (deg.get(a) ?? deg.set(a, new Set()).get(a)!).add(b);
  const owner = new Map<string, number>(), edges: EdgeCurve[] = [], inArc = new Set<number>();
  for (const { r, p } of arcs) { const e = edges.length, names = p.slice(1).map((b, i) => { const h = half.find((x) => x.r === r && ((x.a === p[i] && x.b === b) || (x.a === b && x.b === p[i]))); return h ? key(h.a, h.b, h.r, h.o, h.x) : ''; }); if (names.some((n) => owner.has(n))) continue; edges.push({ path: p, arc: true }); names.forEach((n) => owner.set(n, e)); for (let i = 1; i < p.length - 1; i++) inArc.add(p[i]); }
  const pair = new Set(half.map((h) => key(h.a, h.b, h.r, h.o, h.x)));
  const pass = (b: number, a: number, h: H): number => { if (inArc.has(b)) return -1; const s = deg.get(b)!; if (s.size !== 2) return -1; const c = [...s].find((x) => x !== a)!, k = key(b, c, h.r, h.o); if (owner.has(k) || !pair.has(k)) return -1; const u = unit(sub(V[b], V[a])), w = unit(sub(V[c], V[b])); return dot(u, w) > 0.9999995 ? c : -1; };
  for (const h of half) { if (owner.has(key(h.a, h.b, h.r, h.o, h.x))) continue; const p = [h.a, h.b]; for (const end of [1, 0]) { for (;;) { const b = end ? p[p.length - 1] : p[0], a = end ? p[p.length - 2] : p[1], c = h.x ? -1 : pass(b, a, h); if (c < 0 || p.includes(c)) break; if (end) p.push(c); else p.unshift(c); } } const e = edges.length; edges.push({ path: p, arc: false }); for (let i = 1; i < p.length; i++) owner.set(key(p[i - 1], p[i], h.r, h.o, h.x), e); }

  /* loops */
  const faces: Face[] = [], per = new Map<number, H[]>(); for (const h of half) (per.get(h.r) ?? per.set(h.r, []).get(h.r)!).push(h);
  for (let r = 0; r < R; r++) {
    const list = per.get(r); if (!list) continue; const from = new Map<number, H[]>(); for (const h of list) (from.get(h.a) ?? from.set(h.a, []).get(h.a)!).push(h); const loops: H[][] = [], n = rn[r];
    for (const h of list) { if (!from.get(h.a)?.includes(h)) continue; const l: H[] = []; let c: H | undefined = h; while (c) { l.push(c); const f = from.get(c.a)!; f.splice(f.indexOf(c), 1); const next: H[] = from.get(c.b) ?? []; if (!next.length) break; const d = sub(V[c.b], V[c.a]); c = next.length === 1 ? next[0] : next.reduce((x, y) => (turn(d, sub(V[y.b], V[y.a]), n) > turn(d, sub(V[x.b], V[x.a]), n) ? y : x)); } loops.push(l); }
    const done = loops.map((l) => { let s = 0; const e = l.map((h) => owner.get(key(h.a, h.b, h.r, h.o, h.x))!); const starts = (i: number) => { const h = l[i], p = edges[e[i]].path; return h.a === p[0] || h.a === p[p.length - 1]; }; while (s < l.length && !(starts(s) && (e[s] !== e[(s + l.length - 1) % l.length] || edges[e[s]].path.length === 2))) s++; const o: [number, boolean][] = []; for (let i = 0; i < l.length; i++) { const q = (s + i) % l.length, p = edges[e[q]].path, back = p.indexOf(l[q].a) > p.indexOf(l[q].b), last = o[o.length - 1]; if (!last || last[0] !== e[q] || last[1] !== back) o.push([e[q], back]); } return o; });
    if (kind[r] === 'plane' && done.length > 1) { const area = loops.map((l) => { let a: P3 = [0, 0, 0]; const o = V[l[0].a]; for (const h of l) { const c = cross(sub(V[h.a], o), sub(V[h.b], o)); a = [a[0] + c[0], a[1] + c[1], a[2] + c[2]]; } return dot(a, n); }), m = area.indexOf(Math.max(...area)); done.unshift(...done.splice(m, 1)); }
    faces.push({ kind: kind[r], n, loops: done });
  }
  return { v: V, edges, faces, closed, tris };
}
const turn = (d: P3, e: P3, n: P3) => { const a = unit(d), b = unit(e); return Math.atan2(dot(cross(a, b), n), dot(a, b)); };

/** Find runs of facets on a circle, and make each run one curved face. */
function curves(tris: number[][], nb: number[][], reg: Int32Array, rn: P3[], V: P3[], kind: Face['kind'][], arcs: { r: number; p: number[] }[]) {
  const sides = new Map<number, [number, number, number][]>(); tris.forEach((t, i) => t.forEach((a, j) => { const o = nb[i][j], q = o < 0 ? -1 : reg[o]; if (q !== reg[i]) (sides.get(reg[i]) ?? sides.set(reg[i], []).get(reg[i])!).push([a, t[(j + 1) % 3], q]); }));
  const quad = new Map<number, [number, number, number][]>(); for (const [r, s] of sides) { if (s.length !== 4) continue; const o = [s[0]]; for (let i = 0; i < 3; i++) { const n = s.find((x) => x[0] === o[o.length - 1][1]); if (n) o.push(n); } if (o.length === 4 && o[3][1] === o[0][0]) quad.set(r, o); }
  const soft = (r: number, q: number) => { if (q < 0 || !quad.has(q)) return false; const d = dot(rn[r], rn[q]); return d > 0.8 && d < 0.999999; };
  const used = new Set<number>();
  for (const [r0, q0] of quad) {
    if (used.has(r0)) continue;
    for (const j0 of [0, 1]) { // walk through opposite sides
      if (!soft(r0, q0[j0][2]) && !soft(r0, q0[j0 + 2][2])) continue;
      const walk = (r: number, j: number) => { const o: { r: number; j: number }[] = []; const s = new Set([r0]); let cr = r, cj = j; for (;;) { const e = quad.get(cr)![cj], n = e[2]; if (!soft(cr, n) || s.has(n) || used.has(n)) break; const k = quad.get(n)!.findIndex((x) => x[0] === e[1] && x[1] === e[0]); if (k < 0) break; s.add(n); cr = n; cj = (k + 2) % 4; o.push({ r: cr, j: cj }); } return o; };
      const fwd = walk(r0, j0 + 2), bwd = walk(r0, j0).reverse().map((x) => ({ r: x.r, j: (x.j + 2) % 4 })); const chain = [...bwd.filter((x) => !fwd.some((y) => y.r === x.r)), { r: r0, j: j0 + 2 }, ...fwd]; if (chain.length < 3) continue; // j is the side each facet leaves by
      const A: number[] = [], B: number[] = [], oa: number[] = [], ob: number[] = []; chain.forEach(({ r, j }, i) => { const q = quad.get(r)!, enter = q[(j + 2) % 4], leave = q[j]; if (!i) { A.push(enter[0]); B.push(enter[1]); } A.push(leave[1]); B.push(leave[0]); oa.push(q[(j + 1) % 4][2]); ob.push(q[(j + 3) % 4][2]); });
      for (let i = 0; i + 3 < A.length; ) {
        const a = centre(V[A[i]], V[A[i + 1]], V[A[i + 2]]), b = centre(V[B[i]], V[B[i + 1]], V[B[i + 2]]); let e = i + 2;
        if (a && b) { const ra = len(sub(V[A[i]], a)), rb = len(sub(V[B[i]], b)), na = unit(cross(sub(V[A[i + 1]], V[A[i]]), sub(V[A[i + 2]], V[A[i]]))), nb2 = unit(cross(sub(V[B[i + 1]], V[B[i]]), sub(V[B[i + 2]], V[B[i]])));
          const on = (p: P3, c: P3, r: number, n: P3) => Math.abs(len(sub(p, c)) - r) < 1.5e-3 && Math.abs(dot(sub(p, c), n)) < 1.5e-3, angle = (k: number) => Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(V[A[k]], a)), unit(sub(V[A[k + 1]], a)))))); let sum = angle(i) + angle(i + 1);
          while (e + 1 < A.length && oa[e] === oa[i] && ob[e] === ob[i] && on(V[A[e + 1]], a, ra, na) && on(V[B[e + 1]], b, rb, nb2) && sum + angle(e) < Math.PI + 1e-3) { sum += angle(e); e++; }
          if (e - i >= 3 && oa[i + 1] === oa[i] && ob[i + 1] === ob[i] && ra < 60 && Math.abs(ra - rb) < 5) { const id = chain[i].r; for (let k = i; k < e; k++) { used.add(chain[k].r); for (let t = 0; t < reg.length; t++) if (reg[t] === chain[k].r) reg[t] = id; } kind[id] = 'ruled'; arcs.push({ r: id, p: A.slice(i, e + 1) }, { r: id, p: B.slice(i, e + 1) }); i = e; continue; } }
        i++;
      }
      if (used.has(r0)) break;
    }
  }
}
