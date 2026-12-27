/** First-person walk: a capsule against a BVH of the architecture and the ground. No bob, gentle acceleration. */
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
export const EYE = 1.65, RAD = 0.26;
export class Walker {
  pos = new THREE.Vector3(); vel = new THREE.Vector3(); yaw = 0; pitch = 0; ty = 0; tp = 0; grounded = false; vy = 0;
  input = { x: 0, y: 0 }; keys = new Set<string>(); bvh: MeshBVH; safe = new THREE.Vector3(); goto: THREE.Vector3 | null = null; private stall = 0;
  private box = new THREE.Box3(); private seg = new THREE.Line3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private ray = new THREE.Raycaster();
  constructor(geo: THREE.BufferGeometry) { this.bvh = new MeshBVH(geo, { maxLeafSize: 8 } as never); }
  place(eye: THREE.Vector3, yaw: number, pitch = 0) { this.pos.copy(eye); this.safe.copy(eye); this.yaw = this.ty = yaw; this.pitch = this.tp = pitch; this.vel.set(0, 0, 0); this.vy = 0; this.goto = null; }
  /** floor height below a point, or null */
  floor(x: number, y: number, z: number, max = 6): number | null { this.ray.set(new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0)); const h = this.bvh.raycastFirst(this.ray.ray, THREE.DoubleSide); return h && h.distance < max ? h.point.y : null; }
  look(dx: number, dy: number) { this.ty += dx; this.tp = THREE.MathUtils.clamp(this.tp + dy, -1.35, 1.35); }
  get idle() { return this.vel.lengthSq() < 1e-5 && Math.abs(this.ty - this.yaw) < 2e-4 && Math.abs(this.tp - this.pitch) < 2e-4 && this.grounded && !this.keys.size && !this.input.x && !this.input.y && !this.goto; }
  update(dt: number, speed: number) {
    const k = 1 - Math.exp(-dt * 14); this.yaw += (this.ty - this.yaw) * k; this.pitch += (this.tp - this.pitch) * k;
    let f = this.input.y, s = this.input.x; const K = this.keys;
    if (K.has('w') || K.has('arrowup')) f++; if (K.has('s') || K.has('arrowdown')) f--; if (K.has('d')) s++; if (K.has('a')) s--;
    if (K.has('arrowleft')) this.look(-dt * 1.3, 0); if (K.has('arrowright')) this.look(dt * 1.3, 0);
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), run = K.has('shift') ? 2.1 : 1, want = new THREE.Vector3(sn * f + cs * s, 0, -cs * f + sn * s);
    if (f || s) this.goto = null;
    if (this.goto) { want.set(this.goto.x - this.pos.x, 0, this.goto.z - this.pos.z); if (want.length() < 0.25 || this.stall > 0.7) { this.goto = null; want.set(0, 0, 0); } }
    if (want.lengthSq() > 1) want.normalize(); want.multiplyScalar(speed * run);
    this.vel.lerp(want, 1 - Math.exp(-dt * 7)); if (this.vel.lengthSq() < 1e-5) this.vel.set(0, 0, 0);
    const before = this.pos.clone(), n = Math.max(1, Math.ceil((this.vel.length() * dt) / 0.08));
    for (let i = 0; i < n; i++) this.step(dt / n);
    const went = Math.hypot(this.pos.x - before.x, this.pos.z - before.z); this.stall = this.goto && went < this.vel.length() * dt * 0.2 ? this.stall + dt : 0;
    if (this.pos.y < -57 || this.vy < -14) { this.pos.copy(this.safe); this.vy = 0; }
  }
  private step(dt: number) {
    const p = this.pos; p.x += this.vel.x * dt; p.z += this.vel.z * dt;
    // body capsule stays clear of anything lower than a stair riser, the floor ray does the rest
    this.a.set(p.x, p.y - EYE + 0.36 + RAD, p.z); this.b.set(p.x, p.y - 0.12, p.z); this.seg.start.copy(this.a); this.seg.end.copy(this.b);
    this.box.makeEmpty().expandByPoint(this.a).expandByPoint(this.b).expandByScalar(RAD); const t1 = new THREE.Vector3(), t2 = new THREE.Vector3();
    this.bvh.shapecast({ intersectsBounds: (b) => b.intersectsBox(this.box), intersectsTriangle: (tri) => {
      const d = tri.closestPointToSegment(this.seg, t1, t2); if (d < RAD) { const v = t2.sub(t1); v.y = 0; if (v.lengthSq() < 1e-10) return false; v.normalize().multiplyScalar(RAD - d); this.seg.start.add(v); this.seg.end.add(v); } return false; } });
    p.x = this.seg.start.x; p.z = this.seg.start.z;
    const fl = this.floor(p.x, p.y - EYE + 0.55, p.z, 8), feet = p.y - EYE;
    if (fl !== null && feet - fl < 0.42) { this.vy = 0; this.grounded = true; const d = fl - feet; p.y += d * (1 - Math.exp(-dt * 13)); if (Math.abs(d) < 0.002) p.y = fl + EYE; if (Math.abs(d) < 0.05) this.safe.copy(p); }
    else { this.grounded = false; this.vy -= 9.8 * dt; p.y += this.vy * dt; if (fl === null && this.vy < -6) { p.copy(this.safe); this.vy = 0; } }
  }
}
