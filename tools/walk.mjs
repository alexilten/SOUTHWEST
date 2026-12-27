// Walks real routes with the real collider and reports whether each checkpoint was reached. Needs `npm run build`.
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url); let pw; try { pw = require('playwright'); } catch { pw = require('playwright-core'); }
const srv = http.createServer((q, r) => { const f = path.join('dist', q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': f.endsWith('html') ? 'text/html' : f.endsWith('js') ? 'text/javascript' : f.endsWith('css') ? 'text/css' : 'application/octet-stream' }); r.end(b); }); }).listen(0);
const b = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 300, height: 200 } }); p.on('pageerror', (e) => console.log('PAGE', e.message));
await p.goto(`http://localhost:${srv.address().port}/?shot&light&n=1`); await p.waitForFunction(() => window.sw?.store.getState().ready, null, { timeout: 60000 });
const out = await p.evaluate(() => {
  const { e } = window.sw; e.paused = true; const A = 31.4 * Math.PI / 180, W = (u, v, z) => [u * Math.cos(A) - v * Math.sin(A), z - 175, -(u * Math.sin(A) + v * Math.cos(A))], uv = (q) => [q.x * Math.cos(A) - q.z * Math.sin(A), -q.x * Math.sin(A) - q.z * Math.cos(A)];
  e.enter(e.orbs.find((o) => o.id === 'lobby')); e.fly = null; const w = e.walker, V = w.pos.constructor, res = [];
  const spiral = (z0, a0, z1, a1) => Array.from({ length: Math.ceil((a1 - a0) / 22) + 1 }, (_, i, l) => { const k = Math.min(1, (i * 22) / (a1 - a0)), a = (a0 + (a1 - a0) * k) * Math.PI / 180; return [25.55 + Math.cos(a) * 0.78, -4.25 + Math.sin(a) * 0.78, null]; });
  const routes = {
    'portal to waiting room': [[-86, -29.3, 142.7], [-80, -28, null], [-60, -23.4, null], [-30, -16.6, null], [2, -9.4, 144.95]],
    'terrace to lobby': [[-19.5, -10, 175.25], [-16, -10, null], [-13, -10, 176.5], [-8, -10, 177.7], [-2, -9.75, 177.86]],
    'terrace west stair': [[-27.5, -14.5, 172.8], [-20, -14.5, 175.25]], 'east landing': [[16, -14.5, 175.25], [22.5, -13, 176.2], [22.5, -8.4, 176.64]],
    'lobby to courtyard': [[0.72, -9, 177.86], [0.72, -2.4, 180.7], [-1.6, -2.3, 180.7], [-1.6, 0.9, 181.52], [0.7, 1.4, 181.52], [0.7, 8, 181.28], [0.7, 32, 181.28], [0.6, 46.5, 186.2]],
    'halls': [[1, 1.4, 181.52], [-6, 1.45, 181.52], [-17.2, 0, 181.52], [-17.2, 4.4, 181.52]], 'plains to caracol 5': [[4, 1.45, 181.52], [7, 0.5, 181.52], [18, -4, 181.52], [22.8, -4, 180.91]], 'plains to poole': [[6.6, 1, 181.52], [6.75, 5, 181.5], [6.9, 8, 181.5], [10, 25, 181.5]],
    'store to southwest hall to caracol 4': [[-7, 1.4, 177.86], [10, 1.4, 177.86], [18, -0.5, 177.86], [21.9, -0.5, 177.86], [21.9, -5, 176.64]],
    'torrance climb': [[-19, 4.4, 181.52], [-16.45, 5.4, 181.52], [-16.45, 10.3, 183.12], [-23, 10.3, 186.4], [-27.3, 9.5, null], [-27.3, 4.3, null], [-17, 4.3, 186.4], [-16.6, 10.3, 186.4], [-22.5, 10.3, 190.45]],
    'sub stair': [[-18.45, -1.4, 174.82], [-18.45, 1.9, 176.34], [-17.1, 1.9, 176.34], [-17.1, -1.3, 177.86]],
    'braun': [[-8.4, 32, 181.28], [-8.4, 37, 181.5]],
    'caracol 2 to 7': [[25.55, -7.2, 168.57], [25.55, -5.05, 168.57], ...spiral(0, -90, 0, 360), [28.2, -4.25, 171.92], [26.35, -4.25, 171.92], ...spiral(0, 0, 0, 630), [25.55, -5.25, null], [25.55, -7.2, 176.64], [25.55, -5.05, 176.64], ...spiral(0, -90, 0, 540), [24.55, -4.25, null], [22.9, -4.25, 180.91], [24.75, -4.25, 180.91], ...spiral(0, 180, 0, 810), [25.55, -3.25, null], [25.55, -1.6, 186.32], [25.55, -3.45, 186.32], ...spiral(0, 90, 0, 990), [25.55, -5.25, null], [25.55, -7.2, 192.55]]
  };
  for (const [n, r] of Object.entries(routes)) { const [u, v, z] = r[0]; w.place(new V(...W(u, v, z + 1.65)), 0); let bad = null;
    for (const [u, v, z] of r.slice(1)) { const t = W(u, v, 0); w.goto = new V(t[0], 0, t[2]); let i = 0; for (; i < 6000 && w.goto; i++) w.update(1 / 30, 1.4); for (let j = 0; j < 20; j++) w.update(1 / 30, 1.4); const g = uv(w.pos), el = w.pos.y - 1.65 + 175, d = Math.hypot(g[0] - u, g[1] - v); if (d > 0.45 || (z !== null && Math.abs(el - z) > 0.12)) { bad = `at (${g.map((x) => x.toFixed(1))}, ${el.toFixed(2)}) wanted (${u.toFixed(1)}, ${v.toFixed(1)}, ${z})`; break; } }
    res.push([n, bad ?? 'ok']); }
  // every orb stands on a floor with head room and is not inside a wall
  for (const o of e.orbs) { const q = W(...o.at), f = w.floor(q[0], q[1] + 1.2, q[2], 4); w.place(new V(q[0], q[1] + 1.65, q[2]), 0); for (let j = 0; j < 60; j++) w.update(1 / 30, 1); const m = Math.hypot(w.pos.x - q[0], w.pos.z - q[2]); if (f === null || Math.abs(f - q[1]) > 0.35 || m > 0.15) res.push(['orb ' + o.id, `floor ${f === null ? 'none' : (f + 175).toFixed(2)} for ${o.at[2].toFixed(2)}, pushed ${m.toFixed(2)}`]); }
  return res; });
for (const [n, r] of out) console.log(r === 'ok' ? 'ok  ' : 'FAIL', n, r === 'ok' ? '' : r); await b.close(); srv.close(); process.exit(out.some((x) => x[1] !== 'ok') ? 1 : 0);
