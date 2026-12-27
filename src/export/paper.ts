/** SVG and PDF sheets, written directly so every line stays a vector. */
import { zlibSync } from 'fflate';
import type { V2 } from '../data/frame';
import type { Drawing } from './drawing';
import { BASIS, FILL, LAYERS, PLACE, place, type Units } from './sheet';

const f = (n: number) => String(Math.round(n * 1000) / 1000), esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** title, scale, bar and north point along the foot of a sheet */
function foot(d: Drawing, u: Units) {
  const p = place(d, u), y = p.m, lines: V2[][] = [[[p.m, y + 14], [p.W - p.m, y + 14]]], texts: { x: number; y: number; h: number; s: string; b?: boolean; r?: boolean }[] = [{ x: p.m, y: y + 5, h: 5, s: d.name, b: true }, { x: p.m, y: y - 2, h: 2.6, s: PLACE }, { x: p.W - p.m, y: y - 2, h: 2.6, s: BASIS, r: true }];
  texts.push({ x: p.W / 2, y: y + 5.6, h: 3.4, s: p.scale }); let bar = 0;
  if (d.scaled) { const unit = u === 'ft' ? 0.3048 : 1, n = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((q) => q * unit * p.k > 42) ?? 500; bar = n * unit * p.k; const x = p.W / 2 + 46; lines.push([[x, y + 5.6], [x + bar, y + 5.6]], [[x, y + 4.4], [x, y + 6.8]], [[x + bar / 2, y + 4.9], [x + bar / 2, y + 6.3]], [[x + bar, y + 4.4], [x + bar, y + 6.8]]); texts.push({ x: x + bar + 2.5, y: y + 4.6, h: 2.8, s: `${n} ${u}` }); }
  if (d.north !== null) { const c: V2 = [p.W - p.m - 6, y + 6.5], a = d.north, r = 5, q = (b: number, k: number): V2 => [c[0] + Math.cos(b) * r * k, c[1] + Math.sin(b) * r * k]; lines.push([q(a + Math.PI, 1), q(a, 1)], [q(a + 0.42, 0.55), q(a, 1), q(a - 0.42, 0.55)]); texts.push({ x: c[0] - 11, y: c[1] - 1.2, h: 3, s: 'N' }); }
  return { p, lines, texts };
}
export function svg(d: Drawing, u: Units): string {
  const { p, lines, texts } = foot(d, u), X = (v: V2) => { const q = p.at(v); return `${f(q[0])} ${f(p.H - q[1])}`; }, out: string[] = [];
  const by = new Map<string, string[]>(), add = (l: string, s: string) => (by.get(l) ?? by.set(l, []).get(l)!).push(s);
  for (const q of d.fills) add(q.kind === 'earth' ? 'EARTH' : 'S-CUT', `<path fill="rgb(${FILL[q.kind].join()})" fill-rule="evenodd" d="${q.poly.map((g) => g.map((r) => `M${r.map(X).join('L')}Z`).join('')).join('')}"/>`);
  const w = new Map<string, string[]>(); for (const q of d.paths) { const k = `${q.layer}|${q.w}`; (w.get(k) ?? w.set(k, []).get(k)!).push(`M${q.p.map(X).join('L')}${q.closed ? 'Z' : ''}`); }
  for (const [k, v] of w) { const [l, wt] = k.split('|'); add(l, `<path fill="none" stroke="rgb(${LAYERS[l as 'S-CUT'].rgb.join()})" stroke-width="${wt}" d="${v.join('')}"/>`); }
  for (const t of d.texts) { const q = p.at([t.x, t.y]); add(t.layer, `<text x="${f(q[0])}" y="${f(p.H - q[1])}" font-size="${f(t.h * p.k * 1.38)}" text-anchor="${{ l: 'start', c: 'middle', r: 'end' }[t.align]}" fill="rgb(${LAYERS[t.layer].rgb.join()})">${esc(t.s)}</text>`); }
  const order = ['EARTH', 'C-TOPO', 'L-PLNT', 'C-ROAD', 'L-CTXT', 'L-SITE', 'A-DETL', 'A-FLOR', 'A-FLOR-STRS', 'A-WALL-INTR', 'A-ROOF', 'A-WALL', 'C-TOPO-GRND', 'S-CUT', 'A-ANNO-LEVL', 'A-ANNO-ROOM', 'A-ANNO-TTLB'];
  for (const l of order) if (by.has(l)) out.push(`<g id="${l}">${by.get(l)!.join('')}</g>`);
  out.push(`<g id="A-ANNO-TTLB" fill="none" stroke="#282828" stroke-width=".13">${lines.map((l) => `<path d="M${l.map(([x, y]) => `${f(x)} ${f(p.H - y)}`).join('L')}"/>`).join('')}</g>${texts.map((t) => `<text x="${f(t.x)}" y="${f(p.H - t.y)}" font-size="${f(t.h * 1.38)}" fill="#191919"${t.b ? ' font-weight="600"' : ''}${t.r ? ' text-anchor="end"' : ''}>${esc(t.s)}</text>`).join('')}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.W}mm" height="${p.H}mm" viewBox="0 0 ${p.W} ${p.H}" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" stroke-linecap="round" stroke-linejoin="round"><title>${esc(d.name)}</title><rect width="100%" height="100%" fill="#fff"/>${out.join('\n')}</svg>`;
}
// Helvetica advance widths for the printable ASCII range, for right and centre alignment
const AW = '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584'.split(' ').map(Number);
export function pdf(list: Drawing[], u: Units): Uint8Array {
  const S = 72 / 25.4, enc = new TextEncoder(), chunks: Uint8Array[] = [], at: number[] = []; let size = 0; const push = (b: Uint8Array | string) => { const x = typeof b === 'string' ? enc.encode(b) : b; chunks.push(x); size += x.length; }, obj = (n: number, body: string, stream?: Uint8Array) => { at[n] = size; push(`${n} 0 obj\n${body}\n`); if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); } push('endobj\n'); };
  push('%PDF-1.7\n'); push(new Uint8Array([37, 226, 227, 207, 211, 10])); const ps = (s: string) => s.replace(/[^\x20-\x7e]/g, '').replace(/[\\()]/g, (c) => `\\${c}`), wd = (s: string) => [...s].reduce((a, c) => a + (AW[c.charCodeAt(0) - 32] ?? 556), 0) / 1000;
  const names = Object.keys(LAYERS), L0 = 6, P0 = L0 + names.length;
  list.forEach((d, i) => {
    const { p, lines, texts } = foot(d, u), c: string[] = ['1 J 1 j'], X = (v: V2) => { const q = p.at(v); return `${f(q[0] * S)} ${f(q[1] * S)}`; }, col = (r: readonly number[]) => r.map((x) => f(x / 255)).join(' '), ring = (r: V2[]) => r.map((v, j) => `${X(v)} ${j ? 'l' : 'm'}`).join('\n');
    const text = (x: number, y: number, h: number, s: string, al: 'l' | 'c' | 'r', b = false) => { const z = h * 1.38 * S, w = wd(s) * z * (b ? 1.06 : 1); c.push(`BT /${b ? 'B' : 'R'} ${f(z)} Tf ${f(x * S - (al === 'r' ? w : al === 'c' ? w / 2 : 0))} ${f(y * S)} Td (${ps(s)}) Tj ET`); };
    const on = (l: string) => c.push(`/OC /${l} BDC`), off = () => c.push('EMC');
    for (const q of d.fills) { on(q.layer); c.push(`${col(FILL[q.kind])} rg`); for (const g of q.poly) c.push(g.map((r) => `${ring(r)} h`).join('\n'), 'f*'); off(); }
    const g = new Map<string, string[]>(); for (const q of d.paths) { const k = `${q.layer}|${q.w}`; (g.get(k) ?? g.set(k, []).get(k)!).push(ring(q.p) + (q.closed ? ' h' : '')); }
    for (const [k, v] of [...g].sort((a, b) => +a[0].split('|')[1] - +b[0].split('|')[1])) { const [l, w] = k.split('|'); on(l); c.push(`${col(LAYERS[l as 'S-CUT'].rgb)} RG ${f(+w * S)} w`); for (let j = 0; j < v.length; j += 400) c.push(v.slice(j, j + 400).join('\n'), 'S'); off(); }
    for (const t of d.texts) { const q = p.at([t.x, t.y]); on(t.layer); c.push(`${col(LAYERS[t.layer].rgb)} rg`); text(q[0], q[1], t.h * p.k, t.s, t.align); off(); }
    on('A-ANNO-TTLB'); c.push(`0.16 0.16 0.16 RG 0.1 0.1 0.1 rg ${f(0.13 * S)} w`); for (const l of lines) c.push(l.map(([x, y], j) => `${f(x * S)} ${f(y * S)} ${j ? 'l' : 'm'}`).join(' ') + ' S'); for (const t of texts) text(t.x, t.y, t.h, t.s, t.r ? 'r' : 'l', t.b); off();
    const z = zlibSync(enc.encode(c.join('\n'))), n = P0 + i * 2; obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${f(p.W * S)} ${f(p.H * S)}]/Resources<</Font<</R 3 0 R/B 4 0 R>>/Properties<<${names.map((l, j) => `/${l} ${L0 + j} 0 R`).join('')}>>>>/Contents ${n + 1} 0 R>>`); obj(n + 1, `<</Length ${z.length}/Filter/FlateDecode>>`, z);
  });
  names.forEach((l, j) => obj(L0 + j, `<</Type/OCG/Name(${l})>>`));
  obj(5, `<</Title(Southwest Museum drawings)/Subject(${ps(BASIS)})>>`); obj(3, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'); obj(4, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>');
  const refs = names.map((_, j) => `${L0 + j} 0 R`).join(' '); obj(2, `<</Type/Pages/Count ${list.length}/Kids[${list.map((_, i) => `${P0 + i * 2} 0 R`).join(' ')}]>>`); obj(1, `<</Type/Catalog/Pages 2 0 R/OCProperties<</OCGs[${refs}]/D<</Order[${refs}]/ON[${refs}]>>>>>>`);
  const x = size, n = P0 + list.length * 2; push(`xref\n0 ${n}\n0000000000 65535 f \n${Array.from({ length: n - 1 }, (_, i) => `${String(at[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size ${n}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${x}\n%%EOF\n`);
  return join(chunks);
}
export function join(chunks: Uint8Array[]) { const o = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0)); let k = 0; for (const c of chunks) { o.set(c, k); k += c.length; } return o; }
