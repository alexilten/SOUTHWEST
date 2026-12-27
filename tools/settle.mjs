// node tools/settle.mjs <outdir> [WxH] [frames] [view]   flies to a view, lets it settle, and reports how much the picture changes from one frame to the next (0 to 255). Needs `npm run build`.
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const pw = createRequire(import.meta.url)('playwright'), [out = 'out', size = '640x400', frames = '50', view = 'hero'] = process.argv.slice(2), [w, h] = size.split('x').map(Number); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const f = path.join('dist', q.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }); r.end(b); }); }).listen(0);
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => console.log('PAGE', e.message));
p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 600)));
await p.goto(`http://localhost:${srv.address().port}/?shot&n=${process.env.N ?? 72}`); await p.waitForFunction(() => window.sw?.store.getState().ready, null, { timeout: 120000 });
const rows = await p.evaluate(async ([frames, view]) => {
  const { e } = window.sw; e.paused = true; const c = document.createElement('canvas'), W = (c.width = e.r.domElement.width), H = (c.height = e.r.domElement.height), g = c.getContext('2d', { willReadFrequently: true }), rows = []; let prev = null;
  const grab = (tag) => { g.drawImage(e.r.domElement, 0, 0); const d = g.getImageData(0, 0, W, H).data; if (prev) { let s = 0; const B = 8, bw = Math.floor(W / B), bh = Math.floor(H / B), a = new Float64Array(bw * bh); for (let y = 0; y < bh * B; y++) for (let x = 0; x < bw * B; x++) { const i = (y * W + x) * 4, q = d[i + 1] - prev[i + 1]; s += Math.abs(q); a[((y / B) | 0) * bw + ((x / B) | 0)] += q / (B * B); } a.forEach((v, i) => (a[i] = Math.abs(v))); a.sort(); rows.push([tag, s / (W * H), a[Math.floor(a.length * 0.99)]]); } prev = d; return c.toDataURL('image/jpeg', 0.92); };
  const shots = {}; e.go(view, 1); e.rig.fly && (e.rig.fly.t = 0.985); e.tick(0.004); grab('start'); let k = 0; while (e.rig.fly && k < 9) { e.tick(1 / 240); shots.moving = grab('move ' + ++k); }
  for (let i = 1; i <= frames; i++) { e.tick(1 / 60); const s = grab('still ' + i); if (i === 1) console.log('t', performance.now()); if ([3, frames].includes(i)) shots['still' + i] = s; } return { rows, shots };
}, [+frames, view]);
for (const [n, s] of Object.entries(rows.shots)) fs.writeFileSync(`${out}/${view}-${n}.jpg`, Buffer.from(s.split(',')[1], 'base64'));
for (const [t, a, m] of rows.rows) console.log(t.padEnd(10), 'mean', a.toFixed(2), 'worst areas', m.toFixed(2)); await b.close(); srv.close();
