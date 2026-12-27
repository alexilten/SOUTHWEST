/** Rhino 9 files, written with McNeel's openNURBS library. */
import type { RhinoModule } from 'rhino3dm';
import wasm from 'rhino3dm/rhino3dm.wasm?url';
import { BufferAttribute, BufferGeometry } from 'three';
import { DATUM, type V2 } from '../data/frame';
import { VIEWS } from '../data/places';
import type { Drawing, Step } from './drawing';
import { weld } from './geometry';
import { crease, material, type Model } from './model';
import { brep } from './nurbs';
import { shells } from './surfaces';
import { BASIS, FILL, LAYERS, PLACE, per, type Units } from './sheet';

let lib: Promise<RhinoModule> | null = null;
const load = () => (lib ??= import('rhino3dm').then((m) => (m.default as unknown as (o: object) => Promise<RhinoModule>)({ locateFile: () => new URL(wasm, document.baseURI).href })).catch((x) => { lib = null; throw x; }));
/** objects from the library live in its own memory and are released by hand */
const free = (x: unknown) => (x as { delete?: () => void }).delete?.();
const xyz = ([X, Y, Z]: number[]) => ({ X, Y, Z }) as never;
const rgba = ([r, g, b]: readonly number[], a = 255) => ({ r, g, b, a });

async function start(u: Units) {
  const r = await load(), doc = new r.File3dm(); doc.settings.modelUnitSystem = u === 'ft' ? r.UnitSystem.Feet : r.UnitSystem.Meters; doc.settings.modelAbsoluteTolerance = u === 'ft' ? 0.001 : 0.0005; doc.applicationName = 'Southwest'; doc.strings.setString('Project', PLACE); doc.strings.setString('Basis', BASIS);
  const layers = new Map<string, number>(), layer = (path: string[], c: readonly number[] = [90, 90, 90], w = 0): number => { const k = path.join('::'); if (layers.has(k)) return layers.get(k)!; const parent = path.length > 1 ? layer(path.slice(0, -1), c) : -1, i = parent < 0 ? doc.layers.addLayer(path[0], rgba(c)) : doc.layers.addLayer(path[path.length - 1], rgba(c), doc.layers.get(parent).id); if (w) doc.layers.get(i).plotWeight = w; layers.set(k, i); return i; };
  return { r, doc, layer };
}
const finish = (r: RhinoModule, doc: InstanceType<RhinoModule['File3dm']>) => { const o = new r.File3dmWriteOptions(); o.version = 9; const b = doc.toByteArray(o); free(doc); return b; };

/** With `solids`, everything built is written as NURBS polysurfaces. The ground and the trees are always meshes. */
export async function modelToRhino(m: Model, u: Units, solids: boolean, step: Step = () => {}): Promise<Uint8Array> {
  const { r, doc, layer } = await start(u), k = per(u), mats = new Map<string, number>(); doc.strings.setString('Coordinates', `X east, Y north, Z elevation (NAVD88). Local origin is UTM zone 11N 388773 E, 3773945 N.`);
  const mat = (id: string) => { if (!mats.has(id)) { const q = material(id), x = new r.Material(); x.name = q.name; x.diffuseColor = rgba(q.rgb); x.transparency = q.a ? 1 - q.a : 0; mats.set(id, doc.materials.addMaterial(x)); } return mats.get(id)!; };
  const mesh = (v: number[], f: number[][]) => { const g = new r.Mesh(), V = g.vertices, F = g.faces; V.useDoublePrecisionVertices = true; for (let j = 0; j < v.length; j += 3) V.add(v[j] * k, v[j + 1] * k, v[j + 2] * k); for (const q of f) if (q.length === 4) F.addFace(q[0], q[1], q[2], q[3]); else F.addFace(q[0], q[1], q[2]); g.normals.computeNormals(); g.compact(); return g; };
  let i = 0; for (const p of m.pieces) {
    const a = new r.ObjectAttributes(); a.layerIndex = layer(p.path, p.mat === 'cut' ? [40, 40, 40] : [120, 118, 112]); a.name = p.name; a.materialIndex = mat(p.mat); a.materialSource = r.ObjectMaterialSource.MaterialFromObject; for (const [x, y] of Object.entries(p.info)) a.setUserString(x, y);
    if (solids && p.hard) {
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float64Array(p.v), 3)); g.setIndex(p.f.flatMap((q) => (q.length === 4 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : q))); const w = weld(g), f: number[][] = []; for (let j = 0; j < w.t.length; j += 3) f.push(w.t.slice(j, j + 3));
      for (const s of shells(w.v, f)) { let b = brep(r, s, k, (u === 'ft' ? 0.001 : 0.0005)); if (!b) { const t = mesh(s.v.flat(), s.tris); b = r.Brep.createFromMesh(t, true); if (!b?.isValid) { doc.objects.addMesh(t, a); free(b); b = null; } free(t); } if (b) { doc.objects.addBrep(b, a); free(b); } }
    } else { const { v, f } = p.hard ? crease(p) : p, g = mesh(v, f); doc.objects.addMesh(g, a); free(g); }
    free(a); if (++i % (solids ? 6 : 20) === 0) { step(0.6 + (0.3 * i) / m.pieces.length); await new Promise((q) => setTimeout(q, 0)); }
  }
  for (const c of m.curves) { const a = new r.ObjectAttributes(); a.layerIndex = layer(c.path, LAYERS['C-TOPO'].rgb, c.path[1] === 'Index contours' ? 0.18 : 0.09); a.name = c.name; const l = new r.Polyline(0); for (const q of c.p) l.add(q[0] * k, q[1] * k, q[2] * k); doc.objects.addPolyline(l as never, a); free(l); free(a); }
  const R = Math.PI / 180; for (const id of ['hero', 'aerial', 'facade', 'tower', 'court', 'axon', 'south', 'east', 'north', 'west', 'site']) {
    const q = VIEWS[id], { pose: s } = q, az = s.az * R, el = Math.min(s.el, 89.99) * R, d = [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)], t = [s.t[0], -s.t[2], s.t[1] + DATUM], par = s.fov < 0.35, dist = par ? 600 : s.h / 2 / Math.tan((s.fov * R) / 2), vi = new r.ViewInfo(), vp = vi.viewport, hh = (s.h / 2) * k;
    vi.name = q.name; if (par) vp.isParallelProjection = true; else vp.isPerspectiveProjection = true; vp.setCameraLocation(xyz(t.map((x, j) => (x + d[j] * dist) * k))); vp.setCameraDirection(xyz(d.map((x) => -x * dist * k))); vp.setCameraUp(xyz(s.el > 89 ? [-Math.sin(az), -Math.cos(az), 0] : [0, 0, 1])); const near = par ? 1 : Math.max(1, dist * 0.05) * k, n = par ? hh : (hh / (dist * k)) * near; vp.setFrustum(-n * 1.5, n * 1.5, -n, n, near, (dist + 900) * k); doc.namedViews.add(vi);
  }
  step(0.95); return finish(r, doc);
}
export async function drawingsToRhino(list: { d: Drawing; at: V2 }[], u: Units): Promise<Uint8Array> {
  const { r, doc, layer } = await start(u), k = per(u); for (const [n, l] of Object.entries(LAYERS)) layer([n], l.rgb, l.w);
  const names = Object.keys(LAYERS), attr = (l: string, name: string, w?: number) => { const a = new r.ObjectAttributes(); a.layerIndex = names.indexOf(l); a.name = name; if (w) { a.plotWeight = w; a.plotWeightSource = r.ObjectPlotWeightSource.PlotWeightFromObject; } return a; };
  for (const { d, at } of list) {
    const X = ([x, y]: V2) => [(x + at[0]) * k, (y + at[1]) * k] as const;
    const line = (p: V2[], closed: boolean) => { const l = new r.Polyline(0); for (const q of p) l.add(...X(q), 0); if (closed) l.add(...X(p[0]), 0); return l; };
    for (const q of d.fills) for (const g of q.poly) { const T = await tri(g); if (!T.f.length) continue; const m = new r.Mesh(); for (const p of T.v) m.vertices.add(...X(p), -0.01); for (const f of T.f) m.faces.addFace(f[0], f[1], f[2]); m.faces.cullDegenerateFaces(); m.normals.computeNormals(); m.compact(); const a = attr(q.layer, `${d.name} ${q.kind}`); a.objectColor = rgba(FILL[q.kind]); a.colorSource = r.ObjectColorSource.ColorFromObject; doc.objects.addMesh(m, a); free(m); free(a); }
    for (const q of d.paths) { const l = line(q.p, !!q.closed), a = attr(q.layer, d.name, q.w); doc.objects.addPolyline(l as never, a); free(l); free(a); }
    for (const t of [...d.texts, { layer: 'A-ANNO-TTLB', x: d.box[0], y: d.box[1] - (d.box[3] - d.box[1]) * 0.07, h: (d.box[3] - d.box[1]) * 0.028, s: d.name, align: 'l' } as const]) { const p = X([t.x, t.y]), a = attr(t.layer, t.s); doc.objects.addText(t.s, { Origin: xyz([p[0], p[1], 0]), XAxis: xyz([1, 0, 0]), YAxis: xyz([0, 1, 0]), ZAxis: xyz([0, 0, 1]) } as never, t.h * k, 'Helvetica', false, false, t.align === 'c' ? r.TextJustification.BottomCenter : t.align === 'r' ? r.TextJustification.BottomRight : r.TextJustification.BottomLeft, a); free(a); }
  }
  return finish(r, doc);
}
async function tri(g: V2[][]) { const { ShapeUtils, Vector2 } = await import('three'), R = g.map((q) => q.map(([x, y]) => new Vector2(x, y))); return { v: g.flat(), f: ShapeUtils.triangulateShape(R[0], R.slice(1)) }; }
