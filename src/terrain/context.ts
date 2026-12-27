/** Surrounding buildings as calm blocks (Overture footprints; lidar roof heights on the model, estimates beyond) and the wider city. */
import * as THREE from 'three';
import { DATUM } from '../data/frame';
import type { Site } from './terrain';
export function blocks(site: Site, near: boolean) {
  const P: number[] = [];
  for (const b of site.buildings) {
    if (b.near !== near) continue;
    const poly = b.p.map(([x, y]) => new THREE.Vector2(x, y)); if (THREE.ShapeUtils.area(poly) < 0) poly.reverse();
    for (const [a, c, d] of THREE.ShapeUtils.triangulateShape(poly, [])) for (const i of [a, c, d]) P.push(poly[i].x, b.z1, -poly[i].y);
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; P.push(p.x, b.z0, -p.y, q.x, b.z0, -q.y, q.x, b.z1, -q.y, p.x, b.z0, -p.y, q.x, b.z1, -q.y, p.x, b.z1, -p.y); });
    if (near) for (const [a, c, d] of THREE.ShapeUtils.triangulateShape(poly, [])) for (const i of [a, d, c]) P.push(poly[i].x, b.z0, -poly[i].y);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
export function outerTerrain(site: Site, raw: Uint16Array) {
  const o = site.outer, h = (i: number, j: number) => raw[j * o.w + i] / 100 + 100 - DATUM, P = new Float32Array(o.w * o.h * 3), I: number[] = [], [x0, y0, x1, y1] = site.rect;
  for (let j = 0; j < o.h; j++) for (let i = 0; i < o.w; i++) P.set([o.x + i * o.step, h(i, j) - 0.4, -(o.y - j * o.step)], (j * o.w + i) * 3);
  for (let j = 0; j < o.h - 1; j++) for (let i = 0; i < o.w - 1; i++) {
    const x = o.x + i * o.step, y = o.y - j * o.step; if (x >= x0 - 1 && x + o.step <= x1 + 1 && y <= y1 + 1 && y - o.step >= y0 - 1) continue;
    const q = j * o.w + i; I.push(q, q + o.w, q + 1, q + 1, q + o.w, q + o.w + 1);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}
export function roadRibbons(site: Site, at: (x: number, z: number) => number, rail: boolean) {
  const wid: Record<string, number> = { motorway: 13, secondary: 8, tertiary: 5.5, residential: 4 }, P: number[] = [], [x0, y0, x1, y1] = site.rect;
  for (const r of site.roads) { if ((r.s === 'rail') !== rail) continue; const w = rail ? 3 : wid[r.c] ?? 2.4;
    for (let i = 0; i < r.p.length - 1; i++) { const a = r.p[i], b = r.p[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 12)), nx = (-(b[1] - a[1]) / L) * w, ny = ((b[0] - a[0]) / L) * w;
      for (let k = 0; k < n; k++) { const c = (t: number) => [a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n], p = c(k), q = c(k + 1); const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2; if (mx > x0 && mx < x1 && my > y0 && my < y1) continue; if (Math.max(Math.abs(mx), Math.abs(my)) > 800) continue;
        const v = (x: number, y: number) => P.push(x, at(x, -y) + 0.5, -y); v(p[0] + nx, p[1] + ny); v(p[0] - nx, p[1] - ny); v(q[0] - nx, q[1] - ny); v(p[0] + nx, p[1] + ny); v(q[0] - nx, q[1] - ny); v(q[0] + nx, q[1] + ny); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
}
