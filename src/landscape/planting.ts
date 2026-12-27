/** Vegetation at the positions, heights and crown widths measured in the lidar canopy. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Site } from '../terrain/terrain';
const rnd = (s: number) => { let x = Math.sin(s * 127.1) * 43758.5453; return x - Math.floor(x); };
const flat = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; };

/** Crown as a cloud of small leaf plates over a branching armature: a model-maker's tree, unit height and radius. */
function broadleaf(seed: number, leaves: number, asp = 1, big = 1) {
  const parts: THREE.BufferGeometry[] = [];
  const limb = (a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number) => { const g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 5, 1, true); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); parts.push(flat(g)); };
  const fork = new THREE.Vector3(0.05, 0.3, 0.03); limb(new THREE.Vector3(0, -0.06, 0), fork, 0.07, 0.05);
  const lobes: [THREE.Vector3, number][] = [];
  const n = 7; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + rnd(seed + i) * 0.8, r = i === 0 ? 0.05 : 0.34 + rnd(seed + i * 3) * 0.22, y = i === 0 ? 0.8 : 0.52 + rnd(seed + i * 7) * 0.22, c = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); lobes.push([c, 0.3 + rnd(seed + i * 5) * 0.12]); limb(fork, c, 0.035, 0.012); }
  const P: number[] = [], N: number[] = [];
  for (let i = 0; i < leaves; i++) {
    const [c, r] = lobes[i % lobes.length], u = rnd(seed + i * 1.7) * 2 - 1, a = rnd(seed + i * 2.3) * 6.283, q = Math.sqrt(1 - u * u), k = r * (0.62 + 0.42 * rnd(seed + i * 3.1));
    const d = new THREE.Vector3(q * Math.cos(a), u, q * Math.sin(a)), p = d.clone().multiplyScalar(k).multiply(new THREE.Vector3(1, 0.62, 1)).add(c);
    const s = (0.034 + 0.03 * rnd(seed + i * 4.7)) * big, t = new THREE.Vector3(rnd(seed + i * 5.9) - 0.5, rnd(seed + i * 6.1) - 0.5, rnd(seed + i * 7.3) - 0.5).cross(d).normalize(), b = d.clone().cross(t).applyAxisAngle(t, (rnd(seed + i * 8.1) - 0.5) * 1.4);
    const A = p.clone().addScaledVector(t, -s), B = p.clone().addScaledVector(b, -s * 0.6), C = p.clone().addScaledVector(t, s), D = p.clone().addScaledVector(b, s * 0.6); for (const q of [A, B, C, D]) q.y = p.y + (q.y - p.y) / asp;
    P.push(...A.toArray(), ...B.toArray(), ...C.toArray(), ...A.toArray(), ...C.toArray(), ...D.toArray());
    const nn = p.clone().sub(new THREE.Vector3(0, 0.5, 0)).normalize().lerp(d, 0.5).normalize(); for (let j = 0; j < 6; j++) N.push(nn.x, nn.y, nn.z);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); parts.push(g);
  return mergeGeometries(parts);
}
/** Fan palm in metres for a 1 m tall unit: slim trunk, folded fronds and a short skirt. Scaled by height only. */
function palm(seed: number) {
  const parts: THREE.BufferGeometry[] = [], t = new THREE.CylinderGeometry(0.0085, 0.0145, 0.95, 7, 1, true); t.translate(0, 0.475, 0); parts.push(flat(t));
  const P: number[] = [];
  for (let i = 0; i < 46; i++) {
    const a = i * 2.39996, up = i < 34 ? 1.15 - i * 0.048 : -0.9 - rnd(seed + i) * 0.4, L = i < 34 ? 0.085 + 0.02 * rnd(seed + i) : 0.055, w = 0.024;
    const d = new THREE.Vector3(Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)), s = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)), o = new THREE.Vector3(0, i < 34 ? 0.95 : 0.935, 0);
    const m = o.clone().addScaledVector(d, L * 0.5), e = o.clone().addScaledVector(d, L); e.y -= L * 0.22; m.y += 0.004;
    const l = m.clone().addScaledVector(s, w), r = m.clone().addScaledVector(s, -w); l.y -= 0.008; r.y -= 0.008;
    for (const q of [[o, l, m], [o, m, r], [l, e, m], [m, e, r]]) for (const v of q) P.push(...v.toArray());
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); parts.push(g); return mergeGeometries(parts);
}
export function planting(site: Site, ground: (x: number, z: number) => number, skip: (x: number, z: number) => boolean, mat: THREE.Material, light: boolean) {
  const g = new THREE.Group(), ASP = [1.1, 1.9, 3.2], kinds = ASP.map((a) => [0, 1].map((k) => broadleaf(k * 97 + 3, light ? 220 : 1000, a, light ? 1.7 : 1))), low = ASP.map((a) => [broadleaf(9, 170, a, 1.9)]), pal = [palm(1), palm(2)];
  const lists = new Map<THREE.BufferGeometry, THREE.Matrix4[]>(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
  site.trees.forEach(([x, y, , h, r, kind], i) => {
    const z = -y; if (skip(x, z)) return; const far = Math.hypot(x, z) > 90, s = kind ? h * 1.03 : r * 1.15, k = h / s < 1.45 ? 0 : h / s < 2.5 ? 1 : 2, geo = kind ? pal[i % 2] : far || light ? low[k][0] : kinds[k][i % 2];
    Q.setFromAxisAngle(Y, i * 2.4);
    (lists.get(geo) ?? lists.set(geo, []).get(geo)!).push(M.compose(new THREE.Vector3(x, ground(x, z) - 0.1, z), Q, new THREE.Vector3(s, kind ? h * 1.0 : h, s)).clone());
  });
  for (const [geo, ms] of lists) { const im = new THREE.InstancedMesh(geo, mat, ms.length); ms.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; g.add(im); }
  return g;
}
/** Standing scale figure, 1.72 m, turned from a few profiles. */
export function figure(pose: number) {
  const parts: THREE.BufferGeometry[] = []; const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, rz = 0) => { g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z); parts.push(flat(g)); };
  const st = pose % 2 ? 0.16 : 0.03;
  for (const s of [-1, 1]) { add(new THREE.CapsuleGeometry(0.065, 0.72, 3, 8), s * 0.085, 0.43, s * st * 0.5, s * st * -0.6); add(new THREE.CapsuleGeometry(0.042, 0.5, 3, 7), s * 0.225, 1.12, -s * st * 0.3, s * st * 0.9, s * 0.1); }
  const torso = new THREE.LatheGeometry([[0.0, 0.78], [0.15, 0.8], [0.145, 0.95], [0.135, 1.08], [0.17, 1.3], [0.16, 1.4], [0.07, 1.47], [0.05, 1.52], [0, 1.53]].map((p) => new THREE.Vector2(p[0], p[1])), 14); torso.scale(1.15, 1, 0.72); add(torso, 0, 0, 0);
  const head = new THREE.SphereGeometry(0.1, 12, 10); head.scale(0.88, 1.18, 1); add(head, 0, 1.61, 0.01);
  return mergeGeometries(parts);
}
