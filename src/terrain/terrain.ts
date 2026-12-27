/** Terrain from the USGS 1 m bare-earth model, with a clean perimeter cut, voids for buildings and the tunnel. */
import * as THREE from 'three';
import { DATUM } from '../data/frame';

export interface Site {
  rect: [number, number, number, number]; w: number; h: number;
  outer: { x: number; y: number; step: number; w: number; h: number };
  buildings: { p: [number, number][]; z0: number; z1: number; near: boolean; n?: string }[];
  trees: [number, number, number, number, number, number][];
  names: [string, number, number][];
  paths: { c: string; p: [number, number][] }[];
  roads: { c: string; s: string; p: [number, number][] }[];
}
/** Oriented box removed from the ground: centre x,z, heading (rad), half sizes, bottom and top (world y). */
export interface Void { x: number; z: number; a: number; hx: number; hz: number; y0: number; y1: number }
export const BASE = -58;
export const MAXV = 28;

export class Terrain {
  data: Float32Array; w: number; h: number; x0: number; zTop: number; tex: THREE.DataTexture;
  mask!: THREE.Texture;
  constructor(public site: Site, raw: Uint16Array) {
    this.w = site.w; this.h = site.h; this.x0 = site.rect[0]; this.zTop = -site.rect[3];
    this.data = Float32Array.from(raw, (v) => v / 100 + 100 - DATUM);
    this.tex = new THREE.DataTexture(this.data, this.w, this.h, THREE.RedFormat, THREE.FloatType);
  }
  refresh() { this.tex.needsUpdate = true; }
  /** ground height (world y) at world x, z */
  at(x: number, z: number) {
    const i = THREE.MathUtils.clamp(x - this.x0, 0, this.w - 1.001), j = THREE.MathUtils.clamp(z - this.zTop, 0, this.h - 1.001);
    const a = Math.floor(i), b = Math.floor(j), s = i - a, t = j - b, d = this.data, w = this.w;
    return (d[b * w + a] * (1 - s) + d[b * w + a + 1] * s) * (1 - t) + (d[(b + 1) * w + a] * (1 - s) + d[(b + 1) * w + a + 1] * s) * t;
  }
  /** Set ground inside a plan polygon (world x,z) by a function of the present height. */
  grade(inside: (x: number, z: number) => number | null) {
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) { const y = inside(this.x0 + i, this.zTop + j); if (y !== null) this.data[j * this.w + i] = y; }
  }
  geometry(step = 1) {
    const nx = Math.floor((this.w - 1) / step) + 1, nz = Math.floor((this.h - 1) / step) + 1;
    const p = new Float32Array(nx * nz * 3), n = new Float32Array(nx * nz * 3), idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    const g = (i: number, j: number) => this.data[Math.min(this.h - 1, Math.max(0, j)) * this.w + Math.min(this.w - 1, Math.max(0, i))];
    let k = 0;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = i * step, b = j * step, o = (j * nx + i) * 3;
      p[o] = this.x0 + a; p[o + 1] = g(a, b); p[o + 2] = this.zTop + b;
      const dx = (g(a + 1, b) - g(a - 1, b)) / 2, dz = (g(a, b + 1) - g(a, b - 1)) / 2, l = Math.hypot(dx, 1, dz);
      n[o] = -dx / l; n[o + 1] = 1 / l; n[o + 2] = -dz / l;
      if (i < nx - 1 && j < nz - 1) { const q = j * nx + i; idx[k++] = q; idx[k++] = q + nx; idx[k++] = q + 1; idx[k++] = q + 1; idx[k++] = q + nx; idx[k++] = q + nx + 1; }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(n, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    return geo;
  }
  /** The four cut faces of the block and its underside. */
  skirt() {
    const P: number[] = [], w = this.w, h = this.h;
    const edge = (pts: [number, number, number][]) => { for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; P.push(a[0], BASE, a[2], b[0], BASE, b[2], ...b, a[0], BASE, a[2], ...b, ...a); } };
    const pt = (i: number, j: number): [number, number, number] => [this.x0 + i, this.data[j * w + i], this.zTop + j];
    const r = (n: number) => Array.from({ length: n }, (_, i) => i);
    edge(r(w).map((i) => pt(i, h - 1))); edge(r(h).reverse().map((j) => pt(w - 1, j))); edge(r(w).reverse().map((i) => pt(i, 0))); edge(r(h).map((j) => pt(0, j)));
    const x1 = this.x0 + w - 1, z1 = this.zTop + h - 1;
    P.push(this.x0, BASE, this.zTop, x1, BASE, this.zTop, x1, BASE, z1, this.x0, BASE, this.zTop, x1, BASE, z1, this.x0, BASE, z1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
  }
}

/** Shared uniforms: terrain height, voids and the look of the ground. */
export const GROUND = {
  uH: { value: null as THREE.Texture | null }, uHO: { value: new THREE.Vector4() }, uMask: { value: null as THREE.Texture | null },
  uVA: { value: Array.from({ length: MAXV }, () => new THREE.Vector4()) }, uVB: { value: Array.from({ length: MAXV }, () => new THREE.Vector4()) }, uVN: { value: 0 },
  uRoad: { value: new THREE.Color() }, uPath: { value: new THREE.Color() }, uRail: { value: new THREE.Color() },
  uContour: { value: 0 }, uHypso: { value: 0 }, uAlpha: { value: 1 }, uVoidOn: { value: 1 }
};
export function setVoids(v: Void[]) {
  if (v.length > MAXV) throw new Error('too many voids');
  v.forEach((o, i) => { GROUND.uVA.value[i].set(o.x, o.z, Math.cos(o.a), Math.sin(o.a)); GROUND.uVB.value[i].set(o.hx, o.hz, o.y0, o.y1); });
  GROUND.uVN.value = v.length;
}
export const inVoid = (v: Void[], x: number, y: number, z: number, pad = 0) => v.some((o) => {
  const dx = x - o.x, dz = z - o.z, c = Math.cos(o.a), s = Math.sin(o.a);
  return Math.abs(dx * c - dz * s) < o.hx + pad && Math.abs(dx * s + dz * c) < o.hz + pad && y > o.y0 - pad && y < o.y1 + pad;
});
export const GROUND_GLSL = /* glsl */`
uniform sampler2D uH; uniform vec4 uHO; uniform sampler2D uMask;
uniform vec4 uVA[${MAXV}]; uniform vec4 uVB[${MAXV}]; uniform int uVN; uniform float uVoidOn;
uniform vec3 uRoad, uPath, uRail; uniform float uContour, uHypso, uAlpha;
float gH(vec2 xz){ vec2 t=(xz-uHO.xy); vec2 f=clamp(t,vec2(0.),uHO.zw-1.001); vec2 i=floor(f); f-=i; ivec2 p=ivec2(i);
  float a=texelFetch(uH,p,0).r,b=texelFetch(uH,p+ivec2(1,0),0).r,c=texelFetch(uH,p+ivec2(0,1),0).r,d=texelFetch(uH,p+ivec2(1,1),0).r;
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
bool inVoid(vec3 p){ if(uVoidOn<.5) return false; for(int i=0;i<${MAXV};i++){ if(i>=uVN) break; vec4 a=uVA[i],b=uVB[i]; vec2 d=p.xz-a.xy;
  vec2 q=vec2(d.x*a.z-d.y*a.w,d.x*a.w+d.y*a.z); if(abs(q.x)<b.x&&abs(q.y)<b.y&&p.y>b.z&&p.y<b.w) return true; } return false; }
`;
