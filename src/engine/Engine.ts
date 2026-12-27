import * as THREE from 'three';
import { MeshBVH, acceleratedRaycast } from 'three-mesh-bvh';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rig, ease, type Pose } from '../cameras/rig';
import { Post } from './post';
import { Sections } from '../sections/section';
import { GROUND, Terrain, inVoid, setVoids, type Site, type Void } from '../terrain/terrain';
import { blocks, outerTerrain, roadRibbons } from '../terrain/context';
import { groundDepth, groundMaterial, skirtMaterial } from '../materials/ground';
import { CONF_COLOR, PALETTES, type Key } from '../materials/look';
import { LINE, lineMaterial } from '../materials/line';
import { figure, planting } from '../landscape/planting';
import { EYE, Walker } from '../walkthrough/walker';
import type { Part } from '../architecture/kit';
import { campus, explodeOf, type Campus } from '../architecture/campus';
import { FIGURES, LABELS, ORBS, VIEWS, type Label, type Orb } from '../data/places';
import { DATUM, W } from '../data/frame';
import { useStore, type State } from '../store';

THREE.Mesh.prototype.raycast = acceleratedRaycast;
// do not look up shadows for a light that is off or behind the surface
{ const C = THREE.ShaderChunk as Record<string, string>, a = '( directLight.visible && receiveShadow )'; if (C.lights_fragment_begin.includes(a)) C.lights_fragment_begin = C.lights_fragment_begin.replaceAll(a, '( directLight.visible && receiveShadow && dot( directLight.color, vec3( 1. ) ) > 0. && dot( geometryNormal, directLight.direction ) > 0. )'); }
const R = Math.PI / 180;
export const CENTRE = new THREE.Vector3(...W(0, 12, 181));
type Fly = { p0: THREE.Vector3; q0: THREE.Quaternion; f0: number; p1: THREE.Vector3; q1: THREE.Quaternion; f1: number; c: THREE.Vector3; t: number; dur: number; veil: boolean; done: () => void };
export interface Info { az: number; scale: number; elev: number; walking: boolean; ortho: boolean; fps: number }

export class Engine {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); over = new THREE.Scene(); rig: Rig; post: Post; sec: Sections; ter!: Terrain; site!: Site; camp!: Campus;
  arch = new THREE.Group(); meshes: { m: THREE.Mesh; p: Part; line?: THREE.LineSegments }[] = []; ground = new THREE.Group(); trees = new THREE.Group(); near!: THREE.Mesh; far = new THREE.Group(); figs = new THREE.Group(); circ = new THREE.Group(); bound = new THREE.Group();
  sun = new THREE.DirectionalLight('#fff8ee', 2.3); sky = new THREE.DirectionalLight('#f6f6f5', 0); dome: THREE.DirectionalLight[] = []; hemi = new THREE.HemisphereLight('#f8f8f8', '#e6dccb', 1.55);
  mats = new Map<Key, THREE.MeshStandardMaterial>(); conf = new Map<string, THREE.MeshStandardMaterial>(); lines = { main: lineMaterial(0.9, 3), fine: lineMaterial(4, 11), near: lineMaterial(0.9, 3) };
  walker: Walker | null = null; wcam = new THREE.PerspectiveCamera(58, 1, 0.08, 2600); fly: Fly | null = null; saved: Pose | null = null; path: { c: THREE.CatmullRomCurve3; t: number; dur: number; done: () => void } | null = null;
  points!: THREE.Points; orbs: Orb[] = ORBS; labels: { l: Label; el: HTMLElement }[] = []; handle: HTMLElement; veil: HTMLElement;
  fillA = new THREE.DirectionalLight('#fffaf2', 0); fillB = new THREE.DirectionalLight('#f4f6f8', 0); indoor = 0; dirty = 3; last = 0; raf = 0; light: boolean; maxN: number; w = 1; h = 1; shadowKey = ''; listeners = new Set<(i: Info) => void>(); fps = 60; dpr = 1; private frameMs = 16; private prev!: State; private off: () => void; private roots: (() => void)[] = [];
  paused = false; private streak = 0;

  constructor(public host: HTMLElement, public ui: HTMLElement) {
    const touch = matchMedia('(pointer: coarse)').matches, q = new URLSearchParams(location.search);
    this.light = q.has('light') || (touch && Math.min(screen.width, screen.height) < 700); this.maxN = Number(q.get('n') ?? (this.light ? 24 : 72));
    this.r = new THREE.WebGLRenderer({ antialias: false, stencil: false, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('shot') });
    this.r.localClippingEnabled = true; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false; this.r.toneMapping = THREE.NoToneMapping;
    host.appendChild(this.r.domElement); this.r.domElement.style.touchAction = 'none';
    this.post = new Post(this.r, this.light ? 2 : 4); this.sec = new Sections(this.scene); this.rig = new Rig(VIEWS.hero.pose);
    this.handle = Object.assign(document.createElement('button'), { className: 'cut-handle', ariaLabel: 'Drag to move the section' }); ui.appendChild(this.handle);
    this.veil = Object.assign(document.createElement('div'), { className: 'veil' }); ui.appendChild(this.veil);
    this.scene.add(this.arch, this.ground, this.trees, this.far, this.figs, this.circ, this.bound, this.hemi, this.sun, this.sun.target, this.sky, this.sky.target, this.fillA, this.fillB); this.fillA.position.set(-0.55, 0.42, 0.72); this.fillB.position.set(0.8, -0.35, -0.5);
    for (const l of [this.sun, this.sky]) { l.castShadow = true; l.shadow.mapSize.setScalar(l === this.sun ? (this.light ? 2048 : 4096) : this.light ? 1024 : 2048); l.shadow.bias = -0.0004; l.shadow.radius = l === this.sun ? 2.2 : 1; }
    const K = this.light ? 4 : 8; for (let i = 0; i < K; i++) {
      const y = (i + 0.5) / K, q = Math.sqrt(1 - y * y), l = new THREE.DirectionalLight('#f6f6f5', 0); l.castShadow = true; l.shadow.mapSize.setScalar(this.light ? 512 : 1024); l.shadow.bias = -0.0004; l.shadow.radius = 3; l.shadow.autoUpdate = false; this.aimLight(l, new THREE.Vector3(q * Math.cos(i * 2.399963), y, q * Math.sin(i * 2.399963)), new THREE.Vector3(0, 5, 0), 110); this.dome.push(l); this.scene.add(l, l.target);
    }
    this.off = useStore.subscribe((s) => this.react(s)); this.prev = useStore.getState();
  }
  on(f: (i: Info) => void) { this.listeners.add(f); return () => this.listeners.delete(f); }
  touch(n = 2) { this.dirty = Math.max(this.dirty, n); this.post.n = 0; }

  async load() {
    const P = (v: number) => useStore.setState({ progress: v }), base = import.meta.env.BASE_URL + 'data/';
    const get = async (f: string) => { const x = await fetch(base + f); if (!x.ok) throw new Error(f + ' ' + x.status); return x; };
    const [site, t0, t1, mask] = await Promise.all([get('site.json').then((x) => x.json() as Promise<Site>), get('terrain.json').then((x) => x.json() as Promise<number[]>), get('terrain_outer.json').then((x) => x.json() as Promise<number[]>), new THREE.TextureLoader().loadAsync(base + 'surface.png')]);
    P(0.35); await tick(); this.site = site; this.ter = new Terrain(site, new Uint16Array(t0)); this.camp = campus(this.ter); this.ter.refresh(); P(0.6); await tick();
    mask.anisotropy = 8; mask.generateMipmaps = true; GROUND.uH.value = this.ter.tex; GROUND.uHO.value.set(this.ter.x0, this.ter.zTop, this.ter.w, this.ter.h); GROUND.uMask.value = mask; setVoids(this.camp.voids);
    this.rig.ground = (x, z) => this.ter.at(x, z); this.materials(); this.buildArch(); P(0.75); await tick(); this.buildGround(new Uint16Array(t1)); P(0.9); await tick(); this.buildExtras(); this.buildLines(); this.bind();
    this.react(useStore.getState(), true); this.resize(); const ro = new ResizeObserver(() => this.resize()); ro.observe(this.host); this.roots.push(() => ro.disconnect());
    P(1); useStore.setState({ ready: true }); this.raf = requestAnimationFrame(this.loop);
  }
  materials() {
    const keys: Key[] = ['plaster', 'inner', 'tile', 'floor', 'concrete', 'stone', 'wood', 'glass', 'metal', 'context', 'tree', 'person'];
    for (const k of keys) this.mats.set(k, new THREE.MeshStandardMaterial({ roughness: k === 'glass' ? 0.25 : 0.95, side: k === 'tree' || k === 'glass' ? THREE.DoubleSide : THREE.FrontSide, shadowSide: THREE.DoubleSide, clippingPlanes: this.sec.active, clipShadows: true, ...(k === 'glass' ? { transparent: true, opacity: 0.32, depthWrite: false } : {}) }));
    this.mats.get('tree')!.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;').replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replaceAll('getShadow(', '.5 + .5 * getShadow(')); };
    this.mats.set('terrain', groundMaterial(this.sec.active)); this.mats.set('side', skirtMaterial(this.sec.active));
    for (const c of 'ABCD') this.conf.set(c, new THREE.MeshStandardMaterial({ roughness: 0.95, color: CONF_COLOR[c as 'A'], shadowSide: THREE.DoubleSide, clippingPlanes: this.sec.active, clipShadows: true }));
    for (const m of Object.values(this.lines)) m.clippingPlanes = this.sec.active;
  }
  buildArch() {
    for (const p of this.camp.parts) {
      const m = new THREE.Mesh(p.geo, this.mats.get(p.mat)!); m.castShadow = p.mat !== 'glass'; m.receiveShadow = true; if (p.mat === 'glass') m.renderOrder = 30;
      (p.geo as THREE.BufferGeometry & { boundsTree?: MeshBVH }).boundsTree = new MeshBVH(p.geo); m.userData.part = p; this.arch.add(m); this.meshes.push({ m, p });
    }
    this.sec.setSolids(this.meshes.filter(({ p }) => p.layer !== 'glass' && p.id !== 'ribs').map((x) => x.m));
  }
  /** a light line on every edge of the architecture and the neighbors */
  buildLines() {
    const add = (m: THREE.Mesh, mat: THREE.LineBasicMaterial) => { const l = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 24), mat); l.raycast = () => {}; l.renderOrder = 5; m.add(l); return l; };
    for (const e of this.meshes) if (e.p.id !== 'ribs' && e.p.mat !== 'glass') e.line = add(e.m, e.p.layer === 'detail' ? this.lines.fine : this.lines.main);
    add(this.near, this.lines.near);
  }
  buildGround(outer: Uint16Array) {
    const g = new THREE.Mesh(this.ter.geometry(this.light ? 2 : 1), this.mats.get('terrain')!), s = new THREE.Mesh(this.ter.skirt(), this.mats.get('side')!), d = groundDepth(this.sec.active);
    g.customDepthMaterial = d; g.castShadow = g.receiveShadow = s.receiveShadow = true; g.name = 'terrain'; this.ground.add(g, s);
    const cm = this.mats.get('context')!; this.near = new THREE.Mesh(blocks(this.site, true), cm); this.near.castShadow = this.near.receiveShadow = true; this.scene.add(this.near);
    const o = this.site.outer, oh = (x: number, z: number) => { const i = Math.min(o.w - 1, Math.max(0, Math.round((x - o.x) / o.step))), j = Math.min(o.h - 1, Math.max(0, Math.round((z + o.y) / o.step))); return outer[j * o.w + i] / 100 + 100 - DATUM; };
    const tm = new THREE.MeshStandardMaterial({ roughness: 1, clippingPlanes: this.sec.active }), rm = new THREE.MeshStandardMaterial({ roughness: 1, clippingPlanes: this.sec.active, side: THREE.DoubleSide });
    const a = new THREE.Mesh(outerTerrain(this.site, outer), tm), b = new THREE.Mesh(blocks(this.site, false), cm), c = new THREE.Mesh(roadRibbons(this.site, oh, false), rm), e = new THREE.Mesh(roadRibbons(this.site, oh, true), rm);
    for (const m of [a, b, c, e]) { m.receiveShadow = true; m.castShadow = m === b; this.far.add(m); } this.far.userData = { tm, rm }; this.far.visible = false;
  }
  buildExtras() {
    this.trees.add(planting(this.site, (x, z) => this.ter.at(x, z), this.camp.clear, this.mats.get('tree')!, this.light));
    const M = new THREE.Matrix4(), Y = new THREE.Vector3(0, 1, 0); FIGURES.forEach(([u, v, el, a], i) => { const m = new THREE.Mesh(figure(i), this.mats.get('person')!); const p = W(u, v, el); M.compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromAxisAngle(Y, a * R), new THREE.Vector3(1, 1, 1)); m.applyMatrix4(M); m.castShadow = true; this.figs.add(m); });
    const blue = (o: number, d: boolean) => new THREE.MeshBasicMaterial({ color: '#007aff', transparent: true, opacity: o, depthTest: d, depthWrite: d });
    for (const l of this.camp.circulation) { const c = new THREE.CatmullRomCurve3(l.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.02), g = new THREE.TubeGeometry(c, l.length * 24, 0.16, 8); const a = new THREE.Mesh(g, blue(1, true)), b = new THREE.Mesh(g, blue(0.35, false)); b.renderOrder = 50; this.circ.add(a, b); }
    if (this.camp.boundary.length) { const pts = this.camp.boundary.map(([x, z]) => new THREE.Vector3(x, this.ter.at(x, z) + 0.6, z)); this.bound.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#007aff' }))); }
    // orbs, drawn over the finished picture but hidden behind geometry
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.orbs.flatMap((o) => { const p = W(o.at[0], o.at[1], o.at[2]); return [p[0], p[1] + 1.25, p[2]]; }), 3)); g.setAttribute('hot', new THREE.Float32BufferAttribute(this.orbs.map(() => 0), 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { tD: { value: this.post.beauty.depthTexture }, uV: this.post.uV, uS: { value: new THREE.Vector2() }, uPx: { value: 1 }, uO: { value: 1 } },
      vertexShader: 'attribute float hot; uniform float uPx,uO; varying float vH,vO; void main(){ vH=hot; vec4 m=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*m; float d=-m.z; vO=uO*(1.-smoothstep(900.,1500.,d)); gl_PointSize=uPx*(34.+hot*8.); }',
      fragmentShader: `uniform sampler2D tD; uniform vec2 uS; uniform vec4 uV; varying float vH,vO; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=length(q); if(r>1.) discard; float d=texture2D(tD,min(gl_FragCoord.xy/uS*uV.xy,uV.zw)).r; float hid=step(d,gl_FragCoord.z-.00002);
        float w=fwidth(r)*1.2, core=1.-smoothstep(.36-w,.36+w,r), halo=(1.-smoothstep(.36,1.,r)); float ring=(1.-smoothstep(w,w*2.2,abs(r-.62)))*(.35+.5*vH);
        float lit=.86+.14*dot(normalize(vec3(q.x,-q.y,sqrt(max(0.,.14-dot(q,q))))),vec3(-.4,.7,.6)); vec3 c=mix(vec3(.28,.27,.25),vec3(lit),core); c=mix(c,vec3(1.),ring*(1.-core)); float a=max(core,max(halo*halo*.30,ring*.8)); a*=vO*(1.-hid); if(a<.01) discard; gl_FragColor=vec4(c,a); }` }));
    this.points.frustumCulled = false; this.over.add(this.points);
    for (const l of [...LABELS, ...this.site.names.map(([t, x, y]) => ({ t, kind: 'street', w: [x, this.ter.at(x, -y) + 1, -y] }) as Label)]) { const el = document.createElement('div'); el.className = 'label ' + l.kind; el.textContent = l.t; if (l.sub) { const s = document.createElement('span'); s.textContent = l.sub; el.appendChild(s); } this.ui.appendChild(el); this.labels.push({ l, el }); }
  }
  collider() {
    const geos = this.camp.parts.filter((p) => p.id !== 'ribs' && !(p.layer === 'detail' && p.mat === 'wood')).map((p) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', p.geo.attributes.position); return g; });
    const t = this.ter.geometry(1).toNonIndexed(), a = t.attributes.position.array, keep: number[] = [];
    for (let i = 0; i < a.length; i += 9) { let hit = false; for (let k = 0; k < 9 && !hit; k += 3) hit = inVoid(this.camp.voids, a[i + k], a[i + k + 1], a[i + k + 2], 0.05); if (!hit) for (let k = 0; k < 9; k++) keep.push(a[i + k]); }
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); geos.push(tg);
    const b = this.near.geometry.clone(); b.deleteAttribute('normal'); geos.push(b); return mergeGeometries(geos) as THREE.BufferGeometry;
  }

  /* ---- state ---------------------------------------------------- */
  react(s: State, all = false) {
    const p = this.prev; this.prev = s; if (!this.camp) return;
    const ch = (k: keyof State) => all || s[k] !== p[k];
    if (ch('mode') || ch('layers') || ch('explode') || ch('section') || ch('cut') || ch('pick') || ch('level') || ch('walking')) this.dress(s);
    if (ch('hoverOrb')) { const h = this.points.geometry.attributes.hot as THREE.BufferAttribute; this.orbs.forEach((o, i) => h.setX(i, o.id === s.hoverOrb ? 1 : 0)); h.needsUpdate = true; this.redraw = true; return; }
    if (ch('measure') || ch('units')) this.redraw = true; else this.touch();
  }
  dress(s: State) {
    const pal = PALETTES[s.mode], L = s.layers, x = s.mode === 'xray';
    for (const [k, m] of this.mats) { m.color.set(pal[k]); }
    GROUND.uRoad.value.set(pal.road); GROUND.uPath.value.set(pal.path); GROUND.uRail.value.set(pal.rail); GROUND.uContour.value = s.mode === 'terrain' || s.mode === 'drawing' ? 1 : 0; GROUND.uHypso.value = s.mode === 'terrain' ? 1 : 0; GROUND.uAlpha.value = x ? 0.3 : 1;
    for (const k of ['terrain', 'side'] as const) { const m = this.mats.get(k)!; if (m.transparent !== x) { m.transparent = x; m.depthWrite = !x; m.needsUpdate = true; } }
    for (const k of ['plaster', 'inner', 'tile', 'floor', 'concrete', 'stone', 'wood', 'metal'] as const) { const m = this.mats.get(k)!; if (m.transparent !== x) { m.transparent = x; m.depthWrite = !x; m.needsUpdate = true; } m.opacity = x ? (k === 'tile' ? 0.1 : 0.2) : 1; }
    const f = this.far.userData as { tm: THREE.MeshStandardMaterial; rm: THREE.MeshStandardMaterial }; f.tm.color.set(pal.terrain); f.rm.color.set(pal.road);
    this.scene.background = new THREE.Color(pal.bg); document.documentElement.style.setProperty('--bg', pal.bg);
    this.sec.colors(pal.cutArch, pal.cutEarth); this.sec.set(s.section.on ? s.section : null, s.cut === null || s.explode > 0.001 ? null : s.cut - DATUM, CENTRE, L.terrain);
    const dw = s.mode === 'drawing'; for (const m of Object.values(this.lines)) { m.color.set(x ? '#4a5560' : dw ? '#1c1c1c' : '#3a3936'); m.opacity = x ? 0.35 : dw ? 0.8 : 0.36 + 0.12 * Math.min(2, this.dpr); } this.lines.near.opacity *= 0.7;
    for (const e of this.meshes) {
      const { m, p } = e, bl = p.b === 'tunnel' || p.b === 'portal' ? 'arrival' : (p.b as 'main');
      m.visible = L.architecture && L[bl] && !(p.layer === 'roofs' && !L.roofs) && !(p.layer === 'partitions' && !L.partitions) && !(p.layer === 'slabs' && !L.slabs); m.position.y = explodeOf(p) * s.explode;
      const hot = s.pick && p.id === s.pick; m.material = s.mode === 'research' && p.mat !== 'glass' ? this.conf.get(p.conf)! : this.mats.get(p.mat)!; m.userData.hot = hot; m.castShadow = p.mat !== 'glass' && !x;
            if (e.line) e.line.visible = !(x && p.layer === 'detail');
    }
    if (this.hot) { this.hot.removeFromParent(); this.hot = null; }
    if (s.pick) { this.hot = new THREE.Group(); const hm = new THREE.MeshBasicMaterial({ color: '#007aff', transparent: true, opacity: 0.16, depthWrite: false, clippingPlanes: this.sec.active, polygonOffset: true, polygonOffsetFactor: -2 }); for (const { m, p } of this.meshes) if (p.id === s.pick && m.visible) { const c = new THREE.Mesh(m.geometry, hm); c.position.copy(m.position); c.renderOrder = 40; c.raycast = () => {}; this.hot.add(c); } this.scene.add(this.hot); }
    const wide = VIEWS[s.view]?.wide ?? false;
    this.ground.visible = L.terrain; this.trees.visible = L.trees && L.landscape; const bare = VIEWS[s.view]?.bare && !s.walking; this.near.visible = L.context && !bare; this.far.visible = L.context && (wide || s.walking); if (s.view === 'exploded' && s.explode > 0 && !s.walking) this.ground.visible = false; this.figs.visible = L.figures; this.circ.visible = L.circulation; this.bound.visible = L.boundary;
    this.mats.get('tree')!.transparent = false; this.arch.updateMatrixWorld(true); this.shadowKey = ''; for (const l of this.dome) l.shadow.needsUpdate = true;
    const dr = s.mode === 'drawing'; this.sunI = dr || x ? 0 : 2.7; this.hemiI = dr || x ? 3.1 : 2.1; this.hemi.groundColor.set(dr || x ? '#ffffff' : '#ebe8e3'); this.aoK = dr ? 0.5 : x ? 0.12 : 1;
  }
  hot: THREE.Group | null = null; sunI = 2.3; hemiI = 1.55; aoK = 1;

  /* ---- views and walking ---------------------------------------- */
  go(id: string, dur = 2) {
    const v = VIEWS[id]; if (!v) return; const s = useStore.getState(); if (s.walking) { this.leave(() => this.go(id, dur)); return; }
    useStore.setState({ view: id, tool: s.tool === 'walk' ? 'orbit' : s.tool, ortho: v.pose.fov < 0.35, section: v.section ? { ...v.section } : { ...s.section, on: false }, cut: v.cut ?? null, level: v.level ?? null, explode: v.explode ?? 0, layers: { ...s.layers, circulation: !!v.circ, rooms: !!v.level && v.level !== 'site', ...(v.trees === false ? { trees: false } : { trees: true }), ...(v.roofs === false ? {} : { roofs: true }) } });
    this.rig.fit = v.fit ?? 1.25; this.rig.flyTo(v.pose, dur);
  }
  camera() { return this.fly || this.path || useStore.getState().walking ? this.wcam : this.rig.camera; }
  enter(o: Orb) {
    if (!this.walker) this.walker = new Walker(this.collider());
    const s = useStore.getState(), at = new THREE.Vector3(...W(o.at[0], o.at[1], o.at[2])); at.y += EYE; const fl = this.walker.floor(at.x, at.y - 0.4, at.z, 6); if (fl !== null) at.y = fl + EYE;
    const yaw = (o.look - 0) * R, cam = this.camera(), q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler((o.pitch ?? 0) * R, -yaw, 0, 'YXZ'));
    let p0: THREE.Vector3, q0: THREE.Quaternion, f0: number;
    if (s.walking) { p0 = this.wcam.position.clone(); q0 = this.wcam.quaternion.clone(); f0 = this.wcam.fov; }
    else { this.saved = structuredClone(this.rig.cur); if (cam === this.rig.orth) { this.rig.cur.fov = this.rig.goal.fov = 0.36; this.rig.apply(); } p0 = this.rig.persp.position.clone(); q0 = this.rig.persp.quaternion.clone(); f0 = this.rig.persp.fov; if (p0.distanceTo(at) > 500) { const d = this.rig.dir(); const h = this.rig.cur.h; f0 = 26; p0 = new THREE.Vector3(...this.rig.cur.t).addScaledVector(d, h / 2 / Math.tan(13 * R)); } }
    const dir = at.clone().sub(p0), blocked = !!this.walker.bvh.raycastFirst(new THREE.Ray(p0, dir.clone().normalize()), THREE.DoubleSide, 0, Math.max(0, dir.length() - 0.5)), near = p0.distanceTo(at);
    const c = p0.clone().lerp(at, 0.72); c.y = Math.max(at.y + Math.min(14, near * 0.12), c.y * 0.6 + at.y * 0.4);
    const begin = () => { this.fly = { p0, q0, f0, p1: at, q1, f1: this.fovWalk(), c: s.walking ? p0.clone().lerp(at, 0.5) : c, t: 0, dur: s.walking ? Math.min(2.4, 0.9 + near * 0.03) : 2.8, veil: blocked, done: () => { this.walker!.place(at, yaw, (o.pitch ?? 0) * R); } }; };
    useStore.setState({ walking: true, orb: o.id, tool: 'walk', panel: null, hoverOrb: null, pick: null, section: { ...s.section, on: false }, cut: null, level: null, explode: 0, layers: { ...s.layers, trees: true, roofs: true } }); begin();
  }
  fovWalk() { return this.w / this.h < 0.8 ? 72 : 56; }
  leave(done?: () => void) {
    this.path = null; const pose = this.saved ?? VIEWS.hero.pose, ortho = pose.fov < 0.35, v = structuredClone(pose); if (ortho) v.fov = 20; Object.assign(this.rig.cur, structuredClone(v)); Object.assign(this.rig.goal, structuredClone(v)); this.rig.fly = null; this.rig.apply();
    const p1 = this.rig.persp.position.clone(), p0 = this.wcam.position.clone(), up = p0.clone().lerp(p1, 0.28); up.y = Math.max(p0.y + 10, up.y); const blocked = !!this.walker?.bvh.raycastFirst(new THREE.Ray(p0, p1.clone().sub(p0).normalize()), THREE.DoubleSide, 0, 60);
    this.fly = { p0, q0: this.wcam.quaternion.clone(), f0: this.wcam.fov, p1, q1: this.rig.persp.quaternion.clone(), f1: this.rig.persp.fov, c: up, t: 0, dur: 2.2, veil: blocked, done: () => { useStore.setState({ walking: false, orb: null, tool: 'orbit', touring: null }); if (ortho) this.rig.flyTo(pose, 0.8); done?.(); } };
    (this.fly as Fly & { out?: boolean }).out = true;
  }
  /** The arrival film: one continuous move from Museum Drive through the tunnel and up into the museum. */
  arrival() {
    const pts = this.camp.film.map((p) => new THREE.Vector3(...p)); const start: Orb = { ...this.orbs.find((o) => o.id === 'portal')! }; this.enter(start); const f = this.fly!; const d = f.done;
    f.done = () => { d(); useStore.setState({ touring: 0 }); this.path = { c: new THREE.CatmullRomCurve3(pts, false, 'centripetal'), t: 0, dur: this.camp.filmTime, done: () => { const e = new THREE.Euler().setFromQuaternion(this.wcam.quaternion, 'YXZ'); this.walker!.place(this.wcam.position.clone(), -e.y, e.x); useStore.setState({ touring: null, orb: null }); } }; };
  }

  /* ---- loop ----------------------------------------------------- */
  loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop); if (this.paused) return; const raw = (now - this.last) / 1000, dt = Math.min(0.05, raw || 0.016); this.last = now; this.tick(dt);
    if (this.streak > 4 && raw < 0.3) { this.frameMs += (raw * 1000 - this.frameMs) * 0.06; this.fps = 1000 / this.frameMs; this.adapt(); }
  };
  /** use half the sky lights while moving */
  private lean = false; private adaptAt = 0;
  /** use fewer sky lights, then draw movement smaller, when it cannot hold about 45 frames a second; the still picture is always full size */
  adapt() { const t = performance.now(), q = this.post; if (t - this.adaptAt < 1000 || useStore.getState().quality !== 'auto') return; if (this.frameMs > 23 && !this.lean) { this.lean = true; this.adaptAt = t; } else if (this.frameMs > 23 && q.scale > 0.6) { q.scale = Math.max(0.6, q.scale * 0.85); this.adaptAt = t; } else if (this.frameMs < 13 && q.scale < 1 && t - this.adaptAt > 8000) { q.scale = Math.min(1, q.scale * 1.1); this.adaptAt = t; } }
  tick(dt: number) {
    const s = useStore.getState(); let moving = false;
    if (this.fly) {
      const f = this.fly; f.t = Math.min(1, f.t + dt / f.dur); const k = ease(f.t), a = f.p0.clone().lerp(f.c, k), b = f.c.clone().lerp(f.p1, k), kq = ease(Math.min(1, f.t * 1.05)); this.wcam.position.copy(a.lerp(b, k)); this.wcam.quaternion.copy(f.q0).slerp(f.q1, kq); this.wcam.fov = f.f0 + (f.f1 - f.f0) * k;
      const out = (f as Fly & { out?: boolean }).out, m = out ? 0.24 : 0.74; this.veil.style.opacity = f.veil ? String(Math.max(0, 1 - Math.abs(f.t - m) / 0.17)) : '0'; if (f.t >= 1) { this.fly = null; this.veil.style.opacity = '0'; f.done(); } moving = true;
    } else if (this.path) {
      const p = this.path; p.t = Math.min(1, p.t + dt / p.dur); const u = p.t, e = u < 0.04 ? (u * u) / 0.08 : u > 0.96 ? 0.96 - (1 - u) * (1 - u) / 0.08 : u - 0.02, k = Math.min(1, Math.max(0, e / 0.96)), a = p.c.getPointAt(k), l = p.c.getPointAt(Math.min(1, k + 0.045)); this.wcam.position.copy(a);
      if (k < 0.955) { const d = l.sub(a); d.y *= Math.hypot(d.x, d.z) < 0.6 * d.length() ? 0 : 0.6; if (Math.hypot(d.x, d.z) > 0.4) { const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), d, new THREE.Vector3(0, 1, 0))); this.wcam.quaternion.slerp(q, 1 - Math.exp(-dt * 1.9)); } }
      if (p.t >= 1) { this.path = null; p.done(); } moving = true;
    } else if (s.walking && this.walker) { moving = !this.walker.idle; if (moving) this.walker.update(dt, s.speed); this.wcam.position.copy(this.walker.pos); this.wcam.quaternion.setFromEuler(new THREE.Euler(this.walker.pitch, -this.walker.yaw, 0, 'YXZ')); this.wcam.fov += (this.fovWalk() - this.wcam.fov) * 0.2; }
    else moving = this.rig.update(dt);
    if (moving) this.post.n = 0; this.streak = moving ? this.streak + 1 : 0; this.since += dt;
    if (moving || this.dirty > 0) { this.dirty--; this.since = 0; this.draw(true, moving ? Math.min(1, 0.4 + 0.15 * this.streak) : 0.4); }
    else if (this.post.n < this.maxN || this.since < 60) this.draw(false, dt);
    else if (this.redraw) { const cam = this.camera() as THREE.PerspectiveCamera; this.post.output(); this.overlay(cam, cam === this.wcam, s); }
    this.redraw = false;
  }
  /** seconds since the camera came to rest, and set far ahead once the picture is finished */
  /** half the width the sun's shadow covers; it only grows during a move, so shadows never change sharpness on the way */
  private rad = 0; since = 0; private redraw = false;
  /** Point a light at c. The aim moves in whole shadow texels, so shadow edges hold still while the view pans. */
  aimLight(l: THREE.DirectionalLight, dir: THREE.Vector3, at: THREE.Vector3, rad: number) {
    const px = (2 * rad) / l.shadow.mapSize.x, ax = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), ay = dir.clone().cross(ax), a = at.dot(ax), b = at.dot(ay), c = at.clone().addScaledVector(ax, Math.round(a / px) * px - a).addScaledVector(ay, Math.round(b / px) * px - b);
    l.target.position.copy(c); l.position.copy(c).addScaledVector(dir, 420); l.target.updateMatrixWorld(); l.updateMatrixWorld(); const k = l.shadow.camera; if (k.right !== rad) { k.left = k.bottom = -rad; k.right = k.top = rad; k.near = 20; k.far = 900; k.updateProjectionMatrix(); } l.shadow.normalBias = rad * 0.0011; }
  static SUN = (() => { const az = 148 * R, el = 43 * R; return new THREE.Vector3(Math.sin(az + 0.7) * Math.cos(el), Math.sin(el), -Math.cos(az + 0.7) * Math.cos(el)); })();
  /** `k`: while moving, how far to go from the last frame to this one; at rest, the seconds since the last frame */
  draw(move: boolean, k = 1) {
    const s = useStore.getState(), cam = this.camera() as THREE.PerspectiveCamera, walk = cam === this.wcam; if (walk) { cam.aspect = this.w / this.h; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
    const h = this.rig.fly ? Math.max(this.rig.cur.h, this.rig.goal.h) : this.rig.cur.h, size = walk ? 50 : h * Math.max(1, this.rig.aspect * 0.8), need = size < 60 ? 55 : size < 130 ? 100 : size < 300 ? 200 : VIEWS[s.view]?.wide ? 700 : 330;
    const rad = (this.rad = this.streak ? Math.max(this.rad, need) : need), c = walk ? cam.position.clone() : new THREE.Vector3(...this.rig.cur.t); if (rad >= 200) c.set(0, 0, 0); else { const g = rad / 5; c.set(Math.round(c.x / g) * g, Math.round(c.y / g) * g, Math.round(c.z / g) * g); }
    this.sec.sync(); this.sun.intensity = this.sunI * (s.cut !== null && !walk ? 0.55 : 1);
    // under a roof the sky is shut out, so bounced light takes over
    if (walk && this.walker && !this.fly) { const c0 = cam.position, h = this.walker.bvh.raycastFirst(new THREE.Ray(c0.clone(), new THREE.Vector3(0, 1, 0)), THREE.DoubleSide, 0, 20), t = h ? 1 : 0; this.indoor += (t - this.indoor) * (move ? 0.12 : 1); if (Math.abs(t - this.indoor) < 0.01) this.indoor = t; } else if (!walk) this.indoor = 0;
    const cutaway = !walk && (s.section.on || s.cut !== null), I = Math.max(this.indoor, cutaway ? 0.45 : 0) * (this.sunI ? 1 : 0), amb = this.hemiI * (1 + 0.28 * I); this.fillA.intensity = 0.62 * I; this.fillB.intensity = 0.4 * I;
    const beauty = () => { this.r.setRenderTarget(this.post.beauty); this.r.render(this.scene, cam); };
    this.post.view(move ? this.post.scale : 1); LINE.uH.value = this.h;
    if (move) {
      // a fixed ring of sky lights stands in for the gathered sky, so nothing changes tone when the view comes to rest
      const flat = this.sunI === 0, share = flat ? 0.35 : 0.84 - 0.6 * I, gc = this.hemi.groundColor.clone(); this.hemi.intensity = amb * (1 - share); if (!flat) this.hemi.groundColor.multiplyScalar(3.2 - 2.1 * Math.min(1, I * 1.3));
      const some = this.lean && this.dome.length === 8, on = some ? 4 : this.dome.length; this.dome.forEach((l, i) => (l.intensity = some && ![0, 2, 5, 7].includes(i) ? 0 : (2 * this.hemiI * share) / on));
      this.sky.intensity = 0; this.sky.shadow.needsUpdate = false; this.aimLight(this.sun, Engine.SUN, c, rad); const key = [rad, c.x, c.y, c.z].join(); if (key !== this.shadowKey) { this.r.shadowMap.needsUpdate = true; this.shadowKey = key; }
      beauty(); this.hemi.groundColor.copy(gc); this.post.occlusion(cam as never, walk ? 1.1 + 0.9 * this.indoor : THREE.MathUtils.clamp(this.rig.cur.h * 0.03, 0.8, 6)); this.post.live(this.aoK * (flat ? 1 : 0.3 + 0.7 * I), k); this.post.output(); this.post.n = 0;
    } else {
      if (this.post.n < this.maxN) this.sample(cam, c, rad, amb, I, walk);
      // wait until the light has gathered, then bring it up gently
      const n = this.post.n, last = n >= this.maxN, up = THREE.MathUtils.smoothstep(n, Math.min(12, this.maxN / 3), this.maxN * 0.7); this.post.reveal(this.instant ? (last ? 1 : 0) : (1 - Math.exp(-Math.min(k, 0.1) * 7)) * up); this.done = last ? this.done + k : 0; if (this.done > 1.2) { this.since = 1e9; this.post.reveal(1); } this.post.output();
    }
    this.overlay(cam, walk, s);
  }
  private done = 0; private instant = false;
  /** one more sample of the sun disc and the sky dome */
  private sample(cam: THREE.PerspectiveCamera, c: THREE.Vector3, rad: number, amb: number, I: number, walk: boolean) {
      const i = this.post.n + 1, h2 = halton(i, 2), h3 = halton(i, 3), a = h2 * 6.283185, y = halton(i, 5), q = Math.sqrt(1 - y * y), t = new THREE.Vector3(0, 1, 0).cross(Engine.SUN).normalize(), b = Engine.SUN.clone().cross(t), sr = 0.02 * Math.sqrt(h3);
      this.aimLight(this.sun, Engine.SUN.clone().addScaledVector(t, Math.cos(a) * sr).addScaledVector(b, Math.sin(a) * sr).normalize(), c, rad);
      const flat = this.sunI === 0, share = flat ? 0.35 : 0.84 - 0.6 * I; this.aimLight(this.sky, new THREE.Vector3(q * Math.cos(i * 2.399963), Math.max(0.03, y), q * Math.sin(i * 2.399963)), c, rad); for (const l of this.dome) l.intensity = 0; this.sky.intensity = 2 * this.hemiI * share; this.hemi.intensity = amb * (1 - share); this.r.shadowMap.needsUpdate = true; this.shadowKey = '';
      const gc = this.hemi.groundColor.clone(); if (!flat) this.hemi.groundColor.multiplyScalar(3.2 - 2.1 * Math.min(1, I * 1.3));
      const jx = halton(i, 7) - 0.5, jy = halton(i, 11) - 0.5, bw = this.post.beauty.width, bh = this.post.beauty.height; cam.setViewOffset?.(bw, bh, jx, jy, bw, bh); this.r.setRenderTarget(this.post.beauty); this.r.render(this.scene, cam); cam.clearViewOffset?.(); this.hemi.groundColor.copy(gc); if (I > 0) this.post.occlusion(cam as never, walk ? 1.1 + 1.5 * h2 : 1.2 + 2 * h2, i * 2.4); this.post.accumulate(I > 0 ? Math.min(1, I * 1.25) : 0);
  }
  overlay(cam: THREE.PerspectiveCamera, walk: boolean, s: State) {
    const orbs = s.layers.orbs && !s.present && !s.section.on && s.cut === null && s.explode < 0.01 && !this.fly && !this.path && s.mode !== 'drawing';
    if (orbs) { const u = (this.points.material as THREE.ShaderMaterial).uniforms; u.uS.value.set(this.r.domElement.width, this.r.domElement.height); u.uPx.value = this.dpr; u.uO.value = walk ? 0.75 : 1; const c = this.r.autoClear; this.r.autoClear = false; this.r.setRenderTarget(null); this.r.render(this.over, cam); this.r.autoClear = c; }
    this.orbsOn = orbs;
    const v = new THREE.Vector3(), put = (el: HTMLElement, p: THREE.Vector3, on: boolean) => { v.copy(p).project(cam); const ok = on && v.z < 1 && Math.abs(v.x) < 1.02 && Math.abs(v.y) < 1.02; el.style.display = ok ? '' : 'none'; if (ok) el.style.transform = `translate(${((v.x + 1) / 2) * this.w}px,${((1 - v.y) / 2) * this.h}px) translate(-50%,-50%)`; return ok; };
    const far = walk ? 0 : this.rig.cur.h, used: [number, number, number][] = [];
    for (const { l, el } of this.labels) {
      const p = l.w ? new THREE.Vector3(...l.w) : new THREE.Vector3(...W(l.at![0], l.at![1], l.at![2]));
      let on = !this.fly && !walk && !s.present; if (l.kind === 'building') on &&= s.layers.labels && far < 420; else if (l.kind === 'street') on &&= s.layers.labels && far > 70; else if (l.kind === 'room') on &&= s.layers.rooms && far < 90 && (s.level ? l.lv === s.level : s.cut === null || l.at![2] < s.cut); else if (l.kind === 'level') on &&= s.layers.levels && far < 160 && (!s.level || l.lv === s.level);
      if (on && s.explode > 0.01 && l.kind !== 'street') p.y += (l.lift ?? 0) * s.explode;
      if (put(el, p, on)) { const x = ((v.x + 1) / 2) * this.w, y = ((1 - v.y) / 2) * this.h, w = el.textContent!.length * 3.4 + 8; if (used.some(([a, b, c]) => Math.abs(a - x) < c + w && Math.abs(b - y) < 17)) el.style.display = 'none'; else used.push([x, y, w]); }
    }
    const hp = CENTRE.clone(), sc = s.section; hp.addScaledVector(new THREE.Vector3(Math.cos(sc.angle * R), 0, -Math.sin(sc.angle * R)), sc.pos); hp.y = 32; put(this.handle, hp, sc.on && !s.present && !walk && s.tool === 'section');
    if (sc.on) { const n = new THREE.Vector3(Math.cos(sc.angle * R), 0, -Math.sin(sc.angle * R)), a = hp.clone().project(cam), b = hp.clone().addScaledVector(n, 5).project(cam); this.handle.style.setProperty('--a', Math.atan2((a.y - b.y) * this.h, (b.x - a.x) * this.w) + 'rad'); }
    this.drawMeasure(cam, s);
    const info: Info = { az: walk ? (this.walker ? (this.walker.yaw / R) % 360 : 0) : this.rig.cur.az + 180, scale: this.h / (this.rig.cur.h * this.rig.portrait), elev: (walk ? cam.position.y - EYE : this.rig.cur.t[1]) + DATUM, walking: walk, ortho: cam === (this.rig.orth as unknown), fps: this.fps }; if (walk && (this.fly || this.path)) { const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'YXZ'); info.az = -e.y / R; } this.listeners.forEach((f) => f(info));
  }
  orbsOn = false; mEl: SVGSVGElement | null = null;
  drawMeasure(cam: THREE.Camera, s: State) {
    if (!this.mEl) { this.mEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.mEl.setAttribute('class', 'measure'); this.ui.appendChild(this.mEl); }
    const { a, b } = s.measure; if (!a) { this.mEl.innerHTML = ''; return; } const P = (q: number[]) => { const v = new THREE.Vector3(...(q as [number, number, number])).project(cam); return [((v.x + 1) / 2) * this.w, ((1 - v.y) / 2) * this.h]; };
    const p = P(a), q = b ? P(b) : p; const dot = (c: number[]) => `<circle cx="${c[0]}" cy="${c[1]}" r="4.5" fill="#fff" stroke="#007aff" stroke-width="2"/>`;
    this.mEl.innerHTML = (b ? `<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}" stroke="#007aff" stroke-width="1.5"/>` : '') + dot(p) + (b ? dot(q) : '');
  }
  resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; const q = useStore.getState().quality, max = Math.min(devicePixelRatio || 1, 2); if (w !== this.w || h !== this.h || q !== 'auto') this.dpr = q === 'light' ? Math.min(1, max) : this.light ? Math.min(max, 1.6) : max;
    this.w = w; this.h = h; this.r.setPixelRatio(this.dpr); this.r.setSize(w, h); this.post.size(Math.floor(w * this.dpr), Math.floor(h * this.dpr)); this.rig.aspect = w / h; this.rig.portrait = this.rig.need(); this.rig.apply(); this.touch(3);
  }

  /* ---- input ---------------------------------------------------- */
  hit(x: number, y: number, all = true): (THREE.Intersection & { part?: Part }) | null {
    const cam = this.camera(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), cam as THREE.PerspectiveCamera);
    const list: THREE.Object3D[] = this.meshes.filter((e) => e.m.visible && e.p.mat !== 'glass').map((e) => e.m); const g = this.ground.children[0] as THREE.Mesh; if (all && this.ground.visible) list.push(g);
    if (!g.geometry.boundsTree) g.geometry.boundsTree = new MeshBVH(g.geometry); if (all && this.near.visible) list.push(this.near);
    for (const h of rc.intersectObjects(list, false)) { if (this.sec.active.some((p) => p.distanceToPoint(h.point) < -0.001)) continue; if (h.object === g && inVoid(this.camp.voids, h.point.x, h.point.y, h.point.z)) continue; return Object.assign(h, { part: h.object.userData.part as Part | undefined }); }
    return null;
  }
  orbAt(x: number, y: number, r = 20): Orb | null {
    if (!this.orbsOn) return null; const cam = this.camera() as THREE.PerspectiveCamera, v = new THREE.Vector3(); let best: Orb | null = null, bd = r; const pa = this.points.geometry.attributes.position as THREE.BufferAttribute;
    this.orbs.forEach((o, i) => { v.fromBufferAttribute(pa, i); const w = v.clone(); v.project(cam); if (v.z > 1) return; const px = ((v.x + 1) / 2) * this.w, py = ((1 - v.y) / 2) * this.h, d = Math.hypot(px - x, py - y); if (d < bd) { const h = this.hit(px, py); const o0 = new THREE.Vector3(v.x, v.y, -1).unproject(cam); if (h && h.point.distanceTo(o0) < w.distanceTo(o0) - 0.4) return; bd = d; best = o; } }); return best;
  }
  focus(p: THREE.Vector3, h: number) { const g = this.rig.goal; this.rig.flyTo({ ...g, t: [p.x, p.y, p.z], h }, 1.1); }
  frame(id: string) { const b = new THREE.Box3(); for (const e of this.meshes) if (e.p.id === id) b.expandByObject(e.m); if (b.isEmpty()) return; const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()); this.focus(c, Math.max(8, Math.max(s.y * 1.7, Math.hypot(s.x, s.z) * 1.05))); }
  bind() {
    const el = this.r.domElement, pt = new Map<number, { x: number; y: number }>(); let moved = 0, pan = false, pinch = 0, mid = { x: 0, y: 0 }, lastTap = 0, lastXY = [0, 0];
    const L = (t: EventTarget, n: string, f: (e: never) => void, o?: AddEventListenerOptions) => { t.addEventListener(n, f as EventListener, o); this.roots.push(() => t.removeEventListener(n, f as EventListener, o)); };
    const xy = (e: MouseEvent) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    L(el, 'contextmenu', (e: Event) => e.preventDefault());
    L(el, 'pointerdown', (e: PointerEvent) => { el.setPointerCapture(e.pointerId); pt.set(e.pointerId, xy(e)); moved = 0; pan = e.button > 0 || e.shiftKey; if (pt.size === 2) { const [a, b] = [...pt.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; moved = 99; } (document.activeElement as HTMLElement)?.blur?.(); });
    L(el, 'pointermove', (e: PointerEvent) => {
      const p = xy(e), q = pt.get(e.pointerId), s = useStore.getState(); if (!q) { if (e.pointerType === 'mouse') { const o = this.orbAt(p.x, p.y), id = o?.id ?? null; if (id !== s.hoverOrb) useStore.setState({ hoverOrb: id }); el.style.cursor = id ? 'pointer' : s.tool === 'measure' || s.tool === 'inspect' ? 'crosshair' : 'grab'; } return; }
      const dx = p.x - q.x, dy = p.y - q.y; pt.set(e.pointerId, p); moved += Math.abs(dx) + Math.abs(dy); if (this.fly || this.path) return;
      if (s.walking) { if (pt.size === 1) this.walker?.look((-dx / this.h) * 2.1, (dy / this.h) * 2.1); return; }
      if (pt.size === 2) { const [a, b] = [...pt.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; this.rig.pan(m.x - mid.x, m.y - mid.y, this.h); this.rig.zoom(pinch / Math.max(20, d), null); pinch = d; mid = m; }
      else if (moved > 3) { if (pan) this.rig.pan(dx, dy, this.h); else { if (this.rig.goal.fov < 0.35 && !s.section.on && !VIEWS[s.view]?.keep) { this.rig.goal.fov = 26; useStore.setState({ ortho: false }); } this.rig.rotate(dx, dy); if (s.view !== 'free' && !VIEWS[s.view]?.wide) useStore.setState({ view: 'free' }); } }
    });
    const up = (e: PointerEvent) => {
      const p = xy(e); pt.delete(e.pointerId); if (moved > 6 || e.type === 'pointercancel' || this.fly || this.path) return; const s = useStore.getState(), now = performance.now(), dbl = now - lastTap < 330 && Math.hypot(p.x - lastXY[0], p.y - lastXY[1]) < 14; lastTap = now; lastXY = [p.x, p.y];
      const o = this.orbAt(p.x, p.y, e.pointerType === 'touch' ? 30 : 20); if (o) { this.enter(o); return; } const h = this.hit(p.x, p.y);
      if (s.walking) { if (h && h.face && h.face.normal.y > 0.7 && this.walker) this.walker.goto = h.point.clone(); return; }
      if (s.tool === 'measure') { if (h) useStore.setState({ measure: !s.measure.a || s.measure.b ? { a: h.point.toArray(), b: null } : { a: s.measure.a, b: h.point.toArray() } }); return; }
      if (dbl) { if (h) { if (h.part && s.tool === 'inspect') this.frame(h.part.id); else this.focus(h.point, Math.max(9, this.rig.goal.h * 0.45)); } return; }
      if (s.tool === 'inspect') useStore.setState({ pick: h?.part ? (h.part.id === 'ribs' ? h.part.b : h.part.id) : null });
    };
    L(el, 'pointerup', up); L(el, 'pointercancel', up); L(el, 'pointerleave', () => { if (useStore.getState().hoverOrb) useStore.setState({ hoverOrb: null }); });
    L(el, 'wheel', (e: WheelEvent) => { e.preventDefault(); const s = useStore.getState(); if (s.walking || this.fly) return; const p = xy(e), k = Math.exp(THREE.MathUtils.clamp(e.deltaY * (e.deltaMode ? 18 : 1), -160, 160) * (e.ctrlKey ? 0.009 : 0.0016)); if (!this.wheelHit || now() - this.wheelAt > 250) this.wheelHit = this.hit(p.x, p.y)?.point ?? null; this.wheelAt = now(); this.rig.zoom(k, this.wheelHit); }, { passive: false });
    L(this.handle, 'pointerdown', (e: PointerEvent) => { e.stopPropagation(); this.handle.setPointerCapture(e.pointerId); const s0 = useStore.getState().section, n = new THREE.Vector3(Math.cos(s0.angle * R), 0, -Math.sin(s0.angle * R)), c = CENTRE.clone(), cam = this.camera() as THREE.PerspectiveCamera, a = c.clone().project(cam), b = c.clone().addScaledVector(n, 10).project(cam), dx = ((b.x - a.x) / 2) * this.w / 10, dy = (-(b.y - a.y) / 2) * this.h / 10, l = Math.max(0.4, dx * dx + dy * dy), x0 = e.clientX, y0 = e.clientY;
      const mv = (m: PointerEvent) => useStore.setState({ section: { ...useStore.getState().section, pos: THREE.MathUtils.clamp(s0.pos + ((m.clientX - x0) * dx + (m.clientY - y0) * dy) / l, -110, 110) } }), end = () => { this.handle.removeEventListener('pointermove', mv); this.handle.removeEventListener('pointerup', end); }; this.handle.addEventListener('pointermove', mv); this.handle.addEventListener('pointerup', end); });
    L(window, 'keydown', (e: KeyboardEvent) => { if ((e.target as HTMLElement).tagName === 'INPUT' && !useStore.getState().walking || e.metaKey || e.ctrlKey) return; const k = e.key.toLowerCase(); if (useStore.getState().walking && ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { this.walker?.keys.add(k); e.preventDefault(); } });
    L(window, 'keyup', (e: KeyboardEvent) => this.walker?.keys.delete(e.key.toLowerCase())); L(window, 'blur', () => this.walker?.keys.clear());
  }
  private wheelHit: THREE.Vector3 | null = null; private wheelAt = 0;
  /** render n finished frames synchronously, for captures */
  settle(n = this.maxN) { const m = this.maxN; this.maxN = n; for (let i = 0; i < 400 && (this.rig.fly || this.fly); i++) { if (this.fly) this.tick(0.05); else this.rig.update(0.05); } this.rig.update(5); this.post.n = 0; this.dirty = 0; this.draw(true); this.instant = true; while (this.post.n < n) this.draw(false); this.instant = false; this.since = 1e9; this.maxN = m; }
  dispose() { cancelAnimationFrame(this.raf); this.off(); this.roots.forEach((f) => f()); this.r.dispose(); this.r.domElement.remove(); this.ui.replaceChildren(); }
}
const now = () => performance.now();
const tick = () => new Promise((r) => setTimeout(r, 16));
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
export type { Void };
