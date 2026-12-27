/** Writes shells from `surfaces.ts` as Rhino polysurfaces. */
import type { Brep, Curve, RhinoModule } from 'rhino3dm';
import type { Shell } from './surfaces';

const xyz = (p: number[]) => ({ X: p[0], Y: p[1], Z: p[2] }) as never, free = (x: unknown) => (x as { delete?: () => void })?.delete?.();
/** null when the shape cannot be written as a valid polysurface */
export function brep(r: RhinoModule, s: Shell, k: number, tol: number): Brep | null {
  const b = new r.Brep(), V = s.v.map((p) => p.map((x) => x * k)), vid = new Map<number, number>(), vert = (i: number) => { if (!vid.has(i)) { vid.set(i, b.vertices.count); free(b.vertices.add(xyz(V[i]), 0)); } return vid.get(i)!; };
  const line = (a: number[], c: number[]) => new r.LineCurve({ From: xyz(a), To: xyz(c) } as never);
  const arc = (a: number[], m: number[], c: number[]): Curve => { const x = new r.Arc(xyz(a), xyz(m), xyz(c)), o = new r.ArcCurve(x); free(x); return o; };
  const mid = (p: number[], map: (i: number) => number[]) => { // point half way round, exactly on the circle
    const a = map(p[0]), m = map(p[p.length >> 1]); return p.length % 2 ? m : m && a ? m : a; };
  try {
    s.edges.forEach((e) => { const p = e.path, f = (i: number) => V[i], c = e.arc ? arc(f(p[0]), mid(p, f), f(p[p.length - 1])) : line(f(p[0]), f(p[p.length - 1])); const E = b.edges.add(vert(p[0]), vert(p[p.length - 1]), b.addEdgeCurve(c), tol); free(E); free(c); });
    for (const face of s.faces) {
      if (face.kind === 'plane') {
        const n = face.n, o = V[s.edges[face.loops[0][0][0]].path[0]], ax = Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [-n[1], n[0], 0], dn = ax[0] * n[0] + ax[1] * n[1] + ax[2] * n[2], x0 = ax.map((q, i) => q - n[i] * dn), l = Math.hypot(...x0), X = x0.map((q) => q / l), Y = [n[1] * X[2] - n[2] * X[1], n[2] * X[0] - n[0] * X[2], n[0] * X[1] - n[1] * X[0]];
        const uv = (i: number) => { const d = V[i].map((q, j) => q - o[j]); return [d[0] * X[0] + d[1] * X[1] + d[2] * X[2], d[0] * Y[0] + d[1] * Y[1] + d[2] * Y[2], 0]; }; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const [e] of face.loops[0]) for (const i of s.edges[e].path) { const q = uv(i); u0 = Math.min(u0, q[0]); u1 = Math.max(u1, q[0]); v0 = Math.min(v0, q[1]); v1 = Math.max(v1, q[1]); }
        const pad = Math.max(u1 - u0, v1 - v0) * 0.02 + tol * 4, iv = (T0: number, T1: number) => ({ T0, T1 }) as never, srf = new r.PlaneSurface({ Origin: xyz(o), XAxis: xyz(X), YAxis: xyz(Y), ZAxis: xyz(n) } as never, iv(u0 - pad, u1 + pad), iv(v0 - pad, v1 + pad)), F = b.faces.add(b.addSurface(srf));
        face.loops.forEach((loop, li) => { const L = b.loops.add(li ? r.BrepLoopType.Inner : r.BrepLoopType.Outer, F); for (const [e, back] of loop) { const p = back ? [...s.edges[e].path].reverse() : s.edges[e].path, c = s.edges[e].arc ? arc(uv(p[0]), mid(p, uv), uv(p[p.length - 1])) : line(uv(p[0]), uv(p[p.length - 1])); c.changeDimension(2); const E = b.edges.get(e); free(b.trims.add(E, back, L, b.addTrimCurve(c))); free(E); free(c); } free(L); }); free(F); free(srf);
      } else {
        const loop = face.loops[0]; if (face.loops.length !== 1 || loop.length !== 4) throw new Error('strip'); const first = loop.findIndex(([e]) => s.edges[e].arc); if (first < 0) throw new Error('strip'); const q = [0, 1, 2, 3].map((i) => loop[(first + i) % 4]); if (!s.edges[q[2][0]].arc) throw new Error('strip');
        const path = ([e, back]: [number, boolean]) => (back ? [...s.edges[e].path].reverse() : s.edges[e].path), A = path(q[0]), B = [...path(q[2])].reverse(), f = (i: number) => V[i], ca = arc(f(A[0]), mid(A, f), f(A[A.length - 1])), cb = arc(f(B[0]), mid(B, f), f(B[B.length - 1])); ca.domain = { T0: 0, T1: 1 } as never; cb.domain = { T0: 0, T1: 1 } as never;
        const srf = r.NurbsSurface.createRuledSurface(ca, cb), du = srf.domain(0) as unknown as { T0: number; T1: number }, dv = srf.domain(1) as unknown as { T0: number; T1: number }, F = b.faces.add(b.addSurface(srf)), L = b.loops.add(r.BrepLoopType.Outer, F), C = [[du.T0, dv.T0, 0], [du.T1, dv.T0, 0], [du.T1, dv.T1, 0], [du.T0, dv.T1, 0]];
        q.forEach(([e, back], i) => { const c = line(C[i], C[(i + 1) % 4]); c.changeDimension(2); const E = b.edges.get(e); free(b.trims.add(E, back, L, b.addTrimCurve(c))); free(E); free(c); }); free(L); free(F); free(srf); free(ca); free(cb);
      }
    }
    b.setTolerancesBoxesAndFlags(false, true, false, true, true, true, true, true); if (b.isValid) return b;
  } catch { /* the caller falls back */ }
  free(b); return null;
}
