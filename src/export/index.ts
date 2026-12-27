/** Export: the solid model, line drawings of any view, and high-resolution images. Loaded when the export panel opens. */
import * as THREE from 'three';
import { strToU8, zipSync } from 'fflate';
import type { V2 } from '../data/frame';
import type { Engine } from '../engine/Engine';
import { useStore } from '../store';
import { draw, shotOf, type Drawing, type Step } from './drawing';
import { crease, material, model, type Model, type ModelOptions } from './model';
import { join, pdf, svg } from './paper';
import { per, slug, type Units } from './sheet';

export type ModelFormat = '3dm' | 'dwg' | 'dxf' | 'glb' | 'obj' | 'stl';
export type DrawingFormat = '3dm' | 'dwg' | 'dxf' | 'pdf' | 'svg';
export interface Out { name: string; type: string; data: Uint8Array }
const TYPE: Record<string, string> = { '3dm': 'model/vnd.3dm', dwg: 'image/vnd.dwg', dxf: 'image/vnd.dxf', glb: 'model/gltf-binary', stl: 'model/stl', pdf: 'application/pdf', svg: 'image/svg+xml', zip: 'application/zip', png: 'image/png' };
const file = (name: string, ext: string, data: Uint8Array): Out => ({ name: `${name}.${ext}`, type: TYPE[ext], data });

export async function exportModel(e: Engine, format: ModelFormat, o: ModelOptions & { mesh?: boolean }, step: Step = () => {}): Promise<Out> {
  const s = useStore.getState(), u: Units = s.units, m = await model(e, s, { ...o, coarse: format === 'dwg' || format === 'dxf' }, step), name = `southwest-museum${o.shown ? '-as-shown' : ''}`; step(0.62); await new Promise((r) => setTimeout(r, 30));
  if (format === '3dm') return file(name, '3dm', await (await import('./rhino')).modelToRhino(m, u, !o.mesh, step));
  if (format === 'dwg' || format === 'dxf') return file(name, format, (await import('./cad')).modelToCad(m, u, format));
  if (format === 'obj') return file(`${name}-obj`, 'zip', obj(m, u, name));
  if (format === 'stl') return file(name, 'stl', stl(m, u));
  return file(name, 'glb', await glb(m));
}
function obj(m: Model, u: Units, name: string) {
  const k = per(u), n = (x: number) => String(Math.round(x * k * 1e4) / 1e4), o = [`# Southwest Museum. Units: ${u === 'ft' ? 'feet' : 'meters'}. Z is up, Y is north.`, `mtllib ${name}.mtl`], used = new Set<string>(); let b = 1;
  for (const p of m.pieces) { used.add(p.mat); o.push(`g ${[...p.path, p.info.Element ?? ''].join('_').replace(/[^\w]+/g, '_')}`, `usemtl ${p.mat}`); for (let i = 0; i < p.v.length; i += 3) o.push(`v ${n(p.v[i])} ${n(p.v[i + 1])} ${n(p.v[i + 2])}`); for (const f of p.f) o.push(`f ${f.map((i) => i + b).join(' ')}`); b += p.v.length / 3; }
  const mtl = [...used].map((q) => { const c = material(q); return `newmtl ${q}\nKd ${c.rgb.map((x) => (x / 255).toFixed(3)).join(' ')}\nd ${c.a ?? 1}\n`; }).join('\n'); return zipSync({ [`${name}.obj`]: strToU8(o.join('\n')), [`${name}.mtl`]: strToU8(mtl) });
}
function stl(m: Model, u: Units) {
  const k = per(u); let n = 0; for (const p of m.pieces) for (const f of p.f) n += f.length - 2; const b = new Uint8Array(84 + n * 50), d = new DataView(b.buffer); b.set(strToU8(`Southwest Museum, units ${u}`.padEnd(80))); d.setUint32(80, n, true); let o = 84;
  for (const { v, f } of m.pieces) for (const q of f) for (let j = 1; j + 1 < q.length; j++) { const t = [q[0], q[j], q[j + 1]].map((i) => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]]), a = t[1].map((x, i) => x - t[0][i]), c = t[2].map((x, i) => x - t[0][i]), r = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], l = Math.hypot(...r) || 1; r.forEach((x, i) => d.setFloat32(o + i * 4, x / l, true)); t.forEach((w, i) => w.forEach((x, z) => d.setFloat32(o + 12 + i * 12 + z * 4, x * k, true))); o += 50; }
  return b;
}
async function glb(m: Model) { // glTF is always metres with Y up
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js'), root = new THREE.Group(), mats = new Map<string, THREE.MeshStandardMaterial>(); root.name = 'Southwest Museum'; const groups = new Map<string, THREE.Object3D>(), at = (p: string[]): THREE.Object3D => { if (!p.length) return root; const k = p.join('/'); if (!groups.has(k)) { const g = new THREE.Group(); g.name = p[p.length - 1]; at(p.slice(0, -1)).add(g); groups.set(k, g); } return groups.get(k)!; };
  for (const p of m.pieces) { if (!mats.has(p.mat)) { const c = material(p.mat); mats.set(p.mat, new THREE.MeshStandardMaterial({ name: c.name, color: new THREE.Color(...(c.rgb.map((x) => x / 255) as [number, number, number])).convertSRGBToLinear(), roughness: 0.9, transparent: !!c.a, opacity: c.a ?? 1 })); } const { v, f } = p.hard ? crease(p) : p, P = new Float32Array(v.length); for (let i = 0; i < v.length; i += 3) { P[i] = v[i]; P[i + 1] = v[i + 2] - 175; P[i + 2] = -v[i + 1]; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(f.flatMap((q) => (q.length === 4 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : q))); g.computeVertexNormals(); const x = new THREE.Mesh(g, mats.get(p.mat)); x.name = p.name; x.userData = p.info; at(p.path).add(x); }
  return new Uint8Array((await new GLTFExporter().parseAsync(root, { binary: true })) as ArrayBuffer);
}

export async function drawAll(e: Engine, ids: (string | null)[], step: Step = () => {}) { const s = useStore.getState(), out: Drawing[] = []; for (let i = 0; i < ids.length; i++) out.push(await draw(e, shotOf(e, s, ids[i]), s.units === 'ft', (k) => step((i + k) / ids.length))); return out; }
export async function exportDrawings(e: Engine, ids: (string | null)[], format: DrawingFormat, step: Step = () => {}): Promise<Out> {
  const u: Units = useStore.getState().units, list = await drawAll(e, ids, (k) => step(k * 0.9)), name = list.length > 1 ? 'southwest-drawings' : `southwest-${slug(list[0].name)}`; await new Promise((r) => setTimeout(r, 0));
  if (format === 'pdf') return file(name, 'pdf', pdf(list, u));
  if (format === 'svg') return list.length === 1 ? file(name, 'svg', strToU8(svg(list[0], u))) : file(name, 'zip', zipSync(Object.fromEntries(list.map((d, i) => [`${String(i + 1).padStart(2, '0')}-${slug(d.name)}.svg`, strToU8(svg(d, u))]))));
  let x = 0; const set = list.map((d) => { const w = d.box[2] - d.box[0], at: V2 = [x - d.box[0], -d.box[1]]; x += Math.ceil((w * 1.12 + 4) / 5) * 5; return { d, at }; }); // real size, side by side
  return file(name, format, format === '3dm' ? await (await import('./rhino')).drawingsToRhino(set, u) : (await import('./cad')).drawingsToCad(set, u, format));
}
export async function exportImages(e: Engine, ids: (string | null)[], step: Step = () => {}, size = e.light ? 2560 : 3840, samples = e.light ? 20 : 48): Promise<Out> {
  const before = useStore.getState(), keep = { view: before.view, ortho: before.ortho, section: before.section, cut: before.cut, level: before.level, explode: before.explode, layers: before.layers, tool: before.tool }, goal = structuredClone(e.rig.goal), cur = structuredClone(e.rig.cur), fit = e.rig.fit, all: Record<string, Uint8Array> = {}, was = e.paused; e.paused = true;
  const max = Math.min(size, e.r.capabilities.maxTextureSize), here = e.w / e.h; let one = '';
  try {
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i], a = id ? (e.w < e.h ? 4 / 3 : 16 / 10) : here, W = Math.round(a >= 1 ? max : max * a), H = Math.round(W / a);
      if (id) e.go(id, 0.01); useStore.setState((q) => ({ layers: { ...q.layers, orbs: false } })); e.w = W; e.h = H; e.r.setPixelRatio(1); e.r.setSize(W, H, false); e.post.size(W, H); e.rig.aspect = a; e.rig.portrait = e.rig.need(); e.wcam.aspect = a; e.wcam.updateProjectionMatrix(); e.rig.apply(); e.settle(samples);
      const b = await new Promise<Blob | null>((r) => e.r.domElement.toBlob(r, 'image/png')); if (!b) throw new Error('image too large'); one = `southwest-${slug(id ? shotOf(e, before, id).name : shotOf(e, before, null).name)}`; if (all[`${one}.png`]) one += `-${i + 1}`; all[`${one}.png`] = new Uint8Array(await b.arrayBuffer()); step((i + 1) / ids.length); await new Promise((r) => setTimeout(r, 0));
    }
  } finally { useStore.setState(keep); e.rig.fly = null; e.rig.fit = fit; Object.assign(e.rig.goal, goal); Object.assign(e.rig.cur, cur); e.w = e.h = 0; e.resize(); e.touch(4); e.paused = was; }
  return ids.length === 1 ? file(one, 'png', all[`${one}.png`]) : file('southwest-images', 'zip', zipSync(all, { level: 0 }));
}
/** hand the file to the browser, or to the page that hosts the app */
/** Types the claude.ai page host lets a page save as they are. Anything else goes in a zip. */
const HOSTED = ['pdf', 'svg', 'png', 'stl', 'zip'];
/** Returns what was saved, or null when the person said no. */
export async function save(f: Out): Promise<{ name: string; size: number } | null> {
  const host = (window as unknown as { claude?: { use?: (n: string) => Promise<{ save(o: { filename: string; data: Blob }): Promise<unknown> } | null> } }).claude;
  if (host?.use) {
    const d = await host.use('downloads'), ext = f.name.slice(f.name.lastIndexOf('.') + 1); if (!d) throw new Error('This page cannot save files here. Open it in a browser and sign in.');
    if (!HOSTED.includes(ext)) f = file(f.name.replace(/\.(\w+)$/, '-$1'), 'zip', zipSync({ [f.name]: f.data }, { level: 4 }));
    try { await d.save({ filename: f.name, data: new Blob([f.data as BlobPart], { type: f.type }) }); } catch (x) { if ((x as { code?: string }).code === 'declined') return null; throw x; }
  } else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f.data as BlobPart], { type: f.type })); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
  return { name: f.name, size: f.data.length };
}
export { draw, join, pdf, shotOf, svg };
