/**
 * Orbit rig. A pose is a target, azimuth, elevation, the height of the picture at the target, and a lens.
 * Lens 0 is a true orthographic camera; moving between lenses is a dolly zoom, so nothing jumps.
 */
import * as THREE from 'three';
export interface Pose { t: [number, number, number]; az: number; el: number; h: number; fov: number }
const R = Math.PI / 180, wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
export const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

export class Rig {
  persp = new THREE.PerspectiveCamera(30, 1, 1, 4000);
  orth = new THREE.OrthographicCamera(-1, 1, 1, -1, -3000, 5000);
  cur: Pose; goal: Pose; aspect = 1;
  fly: { from: Pose; to: Pose; t: number; dur: number; done?: () => void } | null = null;
  ground: (x: number, z: number) => number = () => -100;
  portrait = 1; fit = 1.25;
  /** how much further back a narrow screen has to stand to see what a wide one sees */
  need() { return this.aspect < this.fit ? Math.min(3.4, this.fit / this.aspect) : 1; }
  constructor(p: Pose) { this.cur = structuredClone(p); this.goal = structuredClone(p); }
  get camera(): THREE.Camera & { projectionMatrixInverse: THREE.Matrix4 } { return this.cur.fov < 0.35 ? this.orth : this.persp; }
  dir(p = this.cur) { const a = p.az * R, e = p.el * R; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); } // az: compass bearing of the eye seen from the target
  dist(p = this.cur) { return p.h / 2 / Math.tan((Math.max(p.fov, 0.34) * R) / 2); }
  flyTo(p: Pose, dur = 1.8, done?: () => void) {
    const to = structuredClone(p); to.az = this.cur.az + wrap(to.az - this.cur.az);
    this.fly = { from: structuredClone(this.cur), to, t: 0, dur, done }; this.goal = structuredClone(to);
  }
  /** returns true while moving */
  update(dt: number) {
    let moving = false; const c = this.cur, g = this.goal;
    if (this.fly) {
      const f = this.fly; f.t = Math.min(1, f.t + dt / f.dur); const k = ease(f.t), L = (a: number, b: number) => a + (b - a) * k;
      c.t = [L(f.from.t[0], f.to.t[0]), L(f.from.t[1], f.to.t[1]), L(f.from.t[2], f.to.t[2])];
      c.az = L(f.from.az, f.to.az); c.el = L(f.from.el, f.to.el); c.h = Math.exp(L(Math.log(f.from.h), Math.log(f.to.h)));
      c.fov = Math.exp(L(Math.log(Math.max(0.3, f.from.fov)), Math.log(Math.max(0.3, f.to.fov))));
      if (f.t >= 1) { const d = f.done; this.fly = null; Object.assign(c, structuredClone(g)); d?.(); }
      moving = true;
    } else {
      const k = 1 - Math.exp(-dt * 11); let e = 0;
      for (let i = 0; i < 3; i++) { const d = g.t[i] - c.t[i]; c.t[i] += d * k; e += Math.abs(d) / g.h; }
      const da = g.az - c.az, de = g.el - c.el, dh = Math.log(g.h / c.h), df = g.fov - c.fov;
      c.az += da * k; c.el += de * k; c.h *= Math.exp(dh * k); c.fov += df * k; e += Math.abs(da) / 90 + Math.abs(de) / 90 + Math.abs(dh) + Math.abs(df) / 30;
      moving = e > 2e-4; if (!moving) Object.assign(c, structuredClone(g));
    }
    const p = this.need() - this.portrait; if (Math.abs(p) > 1e-3) { this.portrait += p * (1 - Math.exp(-dt * 5)); moving = true; } else this.portrait += p;
    this.apply(); return moving;
  }
  apply() {
    const c = this.cur, t = new THREE.Vector3(...c.t), d = this.dir(), up = new THREE.Vector3(0, 1, 0);
    if (c.el > 89.5) up.set(-Math.sin(c.az * R), 0, Math.cos(c.az * R));
    const h = c.h * this.portrait;
    if (c.fov < 0.35) {
      this.orth.up.copy(up); this.orth.position.copy(t).addScaledVector(d, 1500); this.orth.near = 1; this.orth.far = 3000;
      this.orth.top = h / 2; this.orth.bottom = -h / 2; this.orth.left = (-h / 2) * this.aspect; this.orth.right = (h / 2) * this.aspect;
      this.orth.lookAt(t); this.orth.updateProjectionMatrix(); this.orth.updateMatrixWorld();
    } else {
      const r = this.dist() * this.portrait, p = t.clone().addScaledVector(d, r);
      if (r < 700) p.y = Math.max(p.y, this.ground(p.x, p.z) + 1.4);
      this.persp.up.copy(up); this.persp.fov = c.fov; this.persp.aspect = this.aspect; this.persp.position.copy(p);
      this.persp.near = Math.max(0.15, r * 0.04 - 1, r - 900); this.persp.far = r + 2600; this.persp.lookAt(t); this.persp.updateProjectionMatrix(); this.persp.updateMatrixWorld();
    }
  }
  rotate(dx: number, dy: number) { this.fly = null; this.goal.az -= dx * 0.28; this.goal.el = THREE.MathUtils.clamp(this.goal.el + dy * 0.22, this.goal.fov < 0.35 ? 0 : 1.5, 90); }
  pan(dx: number, dy: number, H: number) {
    this.fly = null; const cam = this.camera as THREE.Object3D, s = (this.cur.h * this.portrait) / H;
    const x = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), y = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const v = x.multiplyScalar(-dx * s).add(y.multiplyScalar(dy * s)); this.goal.t = [this.goal.t[0] + v.x, this.goal.t[1] + v.y, this.goal.t[2] + v.z];
  }
  /** zoom by factor k toward a world point */
  zoom(k: number, p: THREE.Vector3 | null) {
    this.fly = null; const h = THREE.MathUtils.clamp(this.goal.h * k, 3, 1500), f = h / this.goal.h; this.goal.h = h;
    if (p) { const g = this.goal.t; this.goal.t = [p.x + (g[0] - p.x) * f, p.y + (g[1] - p.y) * f, p.z + (g[2] - p.z) * f]; }
  }
}
