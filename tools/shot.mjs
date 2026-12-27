// node tools/shot.mjs <outdir> [WxH] [n] id[:mode] ...   n is the number of light samples; 0 gives the picture as it looks while moving.   ids are views, or @orb for eye level. Needs `npm run build` first.
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const [out, size, n, ...ids] = process.argv.slice(2), [w, h, dpr = 1] = size.split('x').map(Number); fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, r) => { const f = path.join('dist', q.url.split('?')[0] === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }); r.end(b); } }); }).listen(0);
const b = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }); p.on('console', (m) => (['error', 'warning'].includes(m.type()) || process.env.LOG) && console.log(m.type(), m.text().slice(0, 400))); p.on('pageerror', (e) => console.log('PAGE', e.message, e.stack?.slice(0, 500)));
await p.goto(`http://localhost:${srv.address().port}/?shot&n=${n}${process.env.LIGHT ? '&light' : ''}`); let t = Date.now();
await p.waitForFunction(() => window.sw?.store.getState().ready || document.querySelector('.loading p'), null, { timeout: 180000 }); console.log('ready', Date.now() - t, await p.evaluate(() => { const e = window.sw.e; e.paused = true; return document.querySelector('.loading p')?.textContent ?? `${e.meshes.length} parts`; }));
for (const spec of ids) {
  const [id, mode = 'model'] = spec.split(':'); t = Date.now();
  await p.evaluate(([id, mode, n]) => { const { e, store } = window.sw; store.setState({ mode }); if (id[0] === '@') { if (store.getState().walking) { e.leave(); for (let i = 0; i < 200 && e.fly; i++) e.fly.t = 1, e.tick(0.01); } e.enter(e.orbs.find((o) => o.id === id.slice(1))); e.fly.t = 0.999; e.tick(0.05); e.tick(0.05); } else { e.go(id, 0.01); if (e.fly) { e.fly.t = 1; e.tick(0.05); } } if (n > 0) e.settle(n); else { e.settle(1); e.dirty = 0; e.streak = 0; e.draw(true); } }, [id, mode, +n]);
  if (process.env.UI) await p.screenshot({ path: `${out}/${id.replace('@', 'eye-')}${mode === 'model' ? '' : '-' + mode}.png` });
  else fs.writeFileSync(`${out}/${id.replace('@', 'eye-')}${mode === 'model' ? '' : '-' + mode}.jpg`, Buffer.from((await p.evaluate(() => document.querySelector('canvas').toDataURL('image/jpeg', 0.93))).split(',')[1], 'base64'));
  console.log(spec, Date.now() - t);
}
await b.close(); srv.close();
