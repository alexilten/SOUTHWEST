/** Clipping planes and solid caps. Architecture is capped with a stencil count, the ground from its height field. */
import * as THREE from 'three';
import { earthCap } from '../materials/ground';
import { BASE } from '../terrain/terrain';

export class Sections {
  active: THREE.Plane[] = [];              // shared by every material
  v = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0); h = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  solids: THREE.Mesh[] = []; group = new THREE.Group(); scene: THREE.Scene;
  private slots: { plane: THREE.Plane; sten: THREE.Group; cap: THREE.Mesh; earth: THREE.Mesh; mats: THREE.Material[]; others: THREE.Plane[] }[] = [];
  constructor(scene: THREE.Scene) {
    this.scene = scene; scene.add(this.group);
    [this.v, this.h].forEach((plane, i) => {
      const others: THREE.Plane[] = [];
      const mk = (side: THREE.Side, op: THREE.StencilOp) => { const m = new THREE.MeshBasicMaterial({ side, colorWrite: false, depthWrite: false, depthFunc: THREE.AlwaysDepth, clippingPlanes: [plane], stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc }); m.stencilFail = m.stencilZFail = m.stencilZPass = op; return m; };
      const mats = [mk(THREE.BackSide, THREE.IncrementWrapStencilOp), mk(THREE.FrontSide, THREE.DecrementWrapStencilOp)];
      const capM = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, clippingPlanes: others, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      const cap = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), capM); cap.renderOrder = 10 + i * 3 + 1; cap.onAfterRender = (r) => r.clearStencil();
      const earth = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), earthCap(others, BASE)); earth.renderOrder = 10 + i * 3 + 2;
      cap.frustumCulled = earth.frustumCulled = false; cap.castShadow = earth.castShadow = false;
      const sten = new THREE.Group(); this.slots.push({ plane, sten, cap, earth, mats, others }); this.group.add(sten, cap, earth);
    });
  }
  setSolids(list: THREE.Mesh[]) {
    this.solids = list;
    this.slots.forEach((s, i) => { s.sten.clear(); for (const m of list) for (const mt of s.mats) { const c = new THREE.Mesh(m.geometry, mt); c.renderOrder = 10 + i * 3; c.userData.src = m; c.matrixAutoUpdate = false; s.sten.add(c); } });
  }
  colors(arch: string, earth: string) { for (const s of this.slots) { (s.cap.material as THREE.MeshBasicMaterial).color.set(arch); (s.earth.material as THREE.MeshBasicMaterial).color.set(earth); } }
  /** vertical: heading in degrees and offset in metres from the campus centre; horizontal: world y */
  set(vert: { angle: number; pos: number; flip: boolean } | null, y: number | null, centre: THREE.Vector3, earthOn: boolean) {
    this.active.length = 0;
    if (vert) { const a = (vert.angle * Math.PI) / 180, n = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)); this.v.setFromNormalAndCoplanarPoint(vert.flip ? n.clone().negate() : n, centre.clone().addScaledVector(n, vert.pos)); this.active.push(this.v); }
    if (y !== null) { this.h.set(new THREE.Vector3(0, -1, 0), y); this.active.push(this.h); }
    const on = [!!vert, y !== null];
    this.slots.forEach((s, i) => {
      const vis = on[i]; s.sten.visible = s.cap.visible = vis; s.earth.visible = vis && earthOn; s.others.length = 0; if (on[1 - i]) s.others.push(this.slots[1 - i].plane);
      if (vis) for (const m of [s.cap, s.earth]) { s.plane.coplanarPoint(m.position); if (i === 0) m.position.copy(centre).addScaledVector(s.plane.normal, -s.plane.distanceToPoint(centre)); else m.position.set(centre.x, y!, centre.z); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), s.plane.normal); m.updateMatrixWorld(); }
    });
  }
  sync() { for (const s of this.slots) if (s.cap.visible) for (const c of s.sten.children) { const m = c.userData.src as THREE.Mesh; c.visible = visible(m); c.matrix.copy(m.matrixWorld); c.matrixWorldNeedsUpdate = true; } }
}
const visible = (o: THREE.Object3D | null): boolean => !o || (o.visible && visible(o.parent));
