// node tools/export.mjs <outdir> model:3dm model:3dm:mesh model:dwg:shown long,pUp:pdf ...   writes the files the export panel would save. Needs `npm run build`.
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const pw = createRequire(import.meta.url)('playwright'), [out, ...jobs] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { const f = path.join('dist', q.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': T[path.extname(f)] ?? 'application/octet-stream' }); r.end(b); } }); }).listen(0);
const b = await pw.chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 900, height: 600 }, acceptDownloads: true }); p.on('pageerror', (e) => console.log('PAGE', e.message)); p.on('console', (m) => m.type() === 'error' && console.log(m.text().slice(0, 400)));
await p.goto(`http://localhost:${srv.address().port}/?shot&n=1&light`); await p.waitForFunction(() => window.sw?.store.getState().ready, null, { timeout: 120000 }); await p.evaluate(() => { window.sw.e.paused = true; });
for (const job of jobs) {
  const [what, fmt, opt] = job.split(':'), wait = p.waitForEvent('download', { timeout: 100000 }).catch(() => null);
  const r = await p.evaluate(async ([what, fmt, opt]) => { const x = await window.sw.exp(), { e } = window.sw, t = performance.now(); try { if (opt === 'shown') { e.go('long', 0.01); e.settle(1); } const ids = what.split(',').map((i) => (i === 'here' ? null : i)), f = what === 'model' ? await x.exportModel(e, fmt, { shown: opt === 'shown', surroundings: opt !== 'bare', mesh: opt === 'mesh' }) : fmt === 'png' ? await x.exportImages(e, ids, undefined, 1200, 4) : await x.exportDrawings(e, ids, fmt), ms = performance.now() - t; await x.save(f); return `${f.name} ${(f.data.length / 1e6).toFixed(2)} MB in ${Math.round(ms)} ms`; } catch (q) { return { err: q.stack ?? String(q) }; } }, [what, fmt, opt]);
  if (r.err) { console.log(job, r.err); continue; } console.log(job, r); const d = await wait; await d?.saveAs(path.join(out, d.suggestedFilename()));
}
await b.close(); srv.close();
