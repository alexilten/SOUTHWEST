/** DWG and DXF, 2018 format, which AutoCAD 2018 and later and most other CAD programs open. */
import { ACadVersion, BoundaryPathFlags, CadDocument, Color, DwgWriter, DxfWriter, Face3D, Hatch, HatchBoundaryPath, HatchBoundaryPathPolyline, HatchPattern, Layer, Line, LineWeightType, LwPolyline, TextEntity, TextHorizontalAlignment, XY, XYZ, type Entity, type InvisibleEdgeFlags } from '@node-projects/acad-ts';
import type { V2 } from '../data/frame';
import type { Drawing } from './drawing';
import { holeless } from './geometry';
import { material, type Model } from './model';
import { FILL, LAYERS, per, type Units } from './sheet';

const WEIGHT: [number, LineWeightType][] = [[0.09, LineWeightType.W9], [0.13, LineWeightType.W13], [0.15, LineWeightType.W15], [0.3, LineWeightType.W30], [0.35, LineWeightType.W35], [0.5, LineWeightType.W50]], lw = (w: number) => WEIGHT.reduce((a, b) => (Math.abs(b[0] - w) < Math.abs(a[0] - w) ? b : a))[1];
function start(u: Units) { const doc = new CadDocument(ACadVersion.AC1032); doc.header!.insUnits = u === 'ft' ? 2 : 6; doc.header!.measurementUnits = u === 'ft' ? 0 : 1; const L = new Map<string, Layer>(); return { doc, add: (l: Layer, e: Entity) => { e.layer = l; doc.modelSpace!.entities.add(e); }, layer: (n: string, c: readonly number[], w: number) => { if (!L.has(n)) { const l = new Layer(n); l.color = new Color(c[0], c[1], c[2]); l.lineWeight = lw(w); doc.layers!.add(l); L.set(n, l); } return L.get(n)!; } }; }
export type CadKind = 'dwg' | 'dxf';
function finish(doc: CadDocument, kind: CadKind): Uint8Array {
  if (kind === 'dwg') return new Uint8Array(DwgWriter.writeToBuffer(doc)); const o: string[] = []; DxfWriter.writeToStream({ write: (s: string) => { o.push(s); return true; } } as never, doc); return new TextEncoder().encode(o.join(''));
}
export function drawingsToCad(list: { d: Drawing; at: V2 }[], u: Units, kind: CadKind): Uint8Array {
  const { doc, add, layer } = start(u), k = per(u), lay = (n: keyof typeof LAYERS) => layer(n, LAYERS[n].rgb, LAYERS[n].w);
  for (const { d, at } of list) {
    const X = ([x, y]: V2) => new XY((x + at[0]) * k, (y + at[1]) * k);
    for (const q of d.fills) for (const g of q.poly.flatMap(holeless)) { const h = new Hatch(); h.isSolid = true; h.pattern = HatchPattern.solid; h.color = new Color(...(FILL[q.kind] as unknown as [number, number, number])); g.forEach((r, i) => { const e = new HatchBoundaryPathPolyline(); e.isClosed = true; e.vertices = r.map((v) => { const p = X(v); return new XYZ(p.x, p.y, 0); }); const b = new HatchBoundaryPath([e]); b.flags = BoundaryPathFlags.Polyline | (i ? 0 : BoundaryPathFlags.External); h.paths.push(b); }); add(lay(q.layer), h); }
    for (const q of d.paths) { const p = new LwPolyline(q.p.map(X)); p.isClosed = !!q.closed; if (q.w !== LAYERS[q.layer].w) p.lineWeight = lw(q.w); add(lay(q.layer), p); }
    for (const t of [...d.texts, { layer: 'A-ANNO-TTLB', x: d.box[0], y: d.box[1] - (d.box[3] - d.box[1]) * 0.07, h: (d.box[3] - d.box[1]) * 0.028, s: d.name, align: 'l' } as const]) { const e = new TextEntity(t.s), p = X([t.x, t.y]); e.height = t.h * k; e.insertPoint = new XYZ(p.x, p.y, 0); if (t.align !== 'l') { e.horizontalAlignment = t.align === 'c' ? TextHorizontalAlignment.Center : TextHorizontalAlignment.Right; e.alignmentPoint = new XYZ(p.x, p.y, 0); } add(lay(t.layer), e); }
  }
  return finish(doc, kind);
}
export function modelToCad(m: Model, u: Units, kind: CadKind): Uint8Array {
  const { doc, add, layer } = start(u), k = per(u), FLAG = [1, 2, 4, 8];
  for (const p of m.pieces) { // faces rather than polyface meshes: every CAD program reads them, and flat joins can be hidden
    const l = layer(p.path.join('-').replace(/[^\w -]/g, ''), p.mat === 'cut' ? [60, 60, 60] : material(p.mat).rgb.map((x) => x - 40), 0.13), n = p.v.length / 3, N = p.f.map((f) => normal(p.v, f)), by = new Map<number, number>(), P = Array.from({ length: n }, (_, i) => new XYZ(p.v[i * 3] * k, p.v[i * 3 + 1] * k, p.v[i * 3 + 2] * k));
    p.f.forEach((f, i) => f.forEach((a, j) => by.set(a * n + f[(j + 1) % f.length], i)));
    p.f.forEach((f, i) => { const e = new Face3D(); let hide = 0; f.forEach((a, j) => { const o = by.get(f[(j + 1) % f.length] * n + a); if (o !== undefined && N[o][0] * N[i][0] + N[o][1] * N[i][1] + N[o][2] * N[i][2] > (p.hard ? 0.999 : 2)) hide |= FLAG[j]; }); e.firstCorner = P[f[0]]; e.secondCorner = P[f[1]]; e.thirdCorner = P[f[2]]; e.fourthCorner = P[f[3] ?? f[2]]; if (f.length === 3) hide = (hide & 3) | (hide & 4 ? 8 : 0) | 4; e.flags = hide as InvisibleEdgeFlags; add(l, e); });
  }
  for (const c of m.curves) { // contours stay polylines at their elevation; lines that climb become segments
    const l = layer(c.path.join('-'), LAYERS['C-TOPO'].rgb, 0.09), z = c.p[0][2];
    if (c.p.every((q) => Math.abs(q[2] - z) < 1e-6)) { const e = new LwPolyline(c.p.map((q) => new XY(q[0] * k, q[1] * k))); e.elevation = z * k; add(l, e); continue; }
    for (let i = 1; i < c.p.length; i++) { const [a, b] = [c.p[i - 1], c.p[i]]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-4) continue; const e = new Line(); e.startPoint = new XYZ(a[0] * k, a[1] * k, a[2] * k); e.endPoint = new XYZ(b[0] * k, b[1] * k, b[2] * k); add(l, e); }
  }
  return finish(doc, kind);
}
const normal = (v: number[], f: number[]) => { const [a, b, c] = f.map((i) => i * 3), x = [0, 1, 2].map((q) => v[b + q] - v[a + q]), y = [0, 1, 2].map((q) => v[c + q] - v[a + q]), n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.hypot(...n) || 1; return n.map((q) => q / l); };
