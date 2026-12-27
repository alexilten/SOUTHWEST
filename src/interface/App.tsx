import { useCallback, useEffect, useRef, useState } from 'react';
import { Engine, type Info } from '../engine/Engine';
import { ELEMENTS, SOURCES, FACTS } from '../data/research';
import { FILM, LEVELS, ORBS, VIEWS, VIEW_GROUPS } from '../data/places';
import { DATUM, M2FT } from '../data/frame';
import { CONF_COLOR, CONF_TEXT, type Mode } from '../materials/look';
import { useStore, type LayerKey, type Tool } from '../store';
import { Icon } from './icons';

const len = (m: number, u: 'm' | 'ft') => { if (u === 'm') return `${m.toFixed(2)} m`; const t = Math.round(m * M2FT * 12), f = Math.floor(t / 12); return `${f}′ ${t % 12}″`; };
const lev = (m: number, u: 'm' | 'ft') => (u === 'm' ? `${m.toFixed(1)} m` : `${Math.round(m * M2FT)} ft`);
const MODES: [Mode, string][] = [['model', 'Model'], ['drawing', 'Drawing'], ['material', 'Material'], ['xray', 'X-ray'], ['terrain', 'Terrain'], ['research', 'Research']];
const TOOLS: [Tool, string, string][] = [['orbit', 'Orbit', 'O'], ['views', 'Views', 'V'], ['plans', 'Plans', 'P'], ['section', 'Section', 'X'], ['explode', 'Explode', 'E'], ['walk', 'Walk', 'W'], ['layers', 'Layers', 'L']];
const LAYERS: [string, [LayerKey, string][]][] = [
  ['Architecture', [['main', 'Main building'], ['caracol', 'Caracol Tower'], ['torrance', 'Torrance Tower'], ['poole', 'Poole Wing'], ['braun', 'Braun Library'], ['grounds', 'Terraces and stairs'], ['arrival', 'Tunnel and elevator']]],
  ['Components', [['roofs', 'Roofs'], ['partitions', 'Interior walls'], ['slabs', 'Floors']]],
  ['Site', [['terrain', 'Ground'], ['trees', 'Trees'], ['context', 'Surroundings'], ['figures', 'Scale figures']]],
  ['Notes', [['orbs', 'Viewpoints'], ['labels', 'Names'], ['rooms', 'Rooms'], ['levels', 'Floor elevations'], ['circulation', 'Arrival route']]]
];
let engine: Engine | null = null;

export function App() {
  const host = useRef<HTMLDivElement>(null), ui = useRef<HTMLDivElement>(null), s = useStore(); const [err, setErr] = useState('');
  useEffect(() => {
    let e: Engine; try { e = engine = new Engine(host.current!, ui.current!); (window as unknown as { sw: unknown }).sw = { e, store: useStore }; e.load().catch((x) => setErr(String(x))); } catch (x) { setErr(String(x)); return; }
    return () => { e.dispose(); engine = null; };
  }, []);
  const tool = useCallback((t: Tool) => {
    const st = useStore.getState(), e = engine; if (!e || !st.ready || e.fly) return;
    if (st.walking && t !== 'walk') { e.leave(() => tool(t)); return; }
    const same = st.tool === t, clear = { section: { ...st.section, on: false }, cut: null, level: null, explode: 0 };
    if (t === 'section') { if (same) useStore.setState({ tool: 'orbit', ...clear }); else useStore.setState({ tool: t, panel: null, ...clear, section: { ...st.section, on: true } }); return; }
    if (t === 'explode') { if (same) { useStore.setState({ tool: 'orbit', explode: 0 }); } else { useStore.setState({ tool: t, panel: null, ...clear }); e.go('exploded', 1.8); useStore.setState({ tool: t, explode: 0 }); glide(0.55); } return; }
    if (t === 'walk') { if (st.walking) e.leave(); else useStore.setState({ tool: same ? 'orbit' : t, panel: null, ...clear }); return; }
    if (t === 'measure' || t === 'inspect') { useStore.setState({ tool: same ? 'orbit' : t, pick: null, measure: { a: null, b: null }, panel: null }); return; }
    if (t === 'orbit') { useStore.setState({ tool: t, ...clear, panel: null, pick: null, measure: { a: null, b: null }, layers: { ...st.layers, roofs: true } }); if (st.ortho || st.level) e.go('hero', 1.6); return; }
    useStore.setState({ tool: same ? 'orbit' : t, panel: null });
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return; const st = useStore.getState(), q = e.key.toLowerCase();
      if (q === 'escape') { if (st.present) st.set({ present: false }); else if (st.panel) st.set({ panel: null }); else if (st.walking) engine?.leave(); else tool('orbit'); return; }
      if (st.walking || (e.target as HTMLElement).tagName === 'INPUT') return;
      const m = TOOLS.find((t) => t[2].toLowerCase() === q); if (m) tool(m[0]); else if (q === 'h') home(); else if (q === 'tab') return; else if (q === 'f') st.set({ present: !st.present }); else if (q === 'm') tool('measure'); else if (q === 'i') tool('inspect'); else if (q === 't') toggleOrtho(); else if (/^[1-6]$/.test(q)) st.set({ mode: MODES[+q - 1][0] });
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [tool]);
  const quiet = s.present;
  return (
    <div className={`app${quiet ? ' present' : ''}${s.walking ? ' walking' : ''}`} data-mode={s.mode}>
      <div className="stage" ref={host} /><div className="marks" ref={ui} />
      <Hover />
      <header className="id"><h1>Southwest</h1><p>Los Angeles, California</p></header>
      <nav className="util glass" aria-label="Utilities">
        <Btn n="info" t="Information" on={s.panel === 'info'} f={() => s.set({ panel: s.panel === 'info' ? null : 'info' })} />
        <Btn n="ruler" t="Measure (M)" on={s.tool === 'measure'} f={() => tool('measure')} />
        <Btn n="target" t="Inspect (I)" on={s.tool === 'inspect'} f={() => tool('inspect')} />
        <Btn n="settings" t="Settings" on={s.panel === 'settings'} f={() => s.set({ panel: s.panel === 'settings' ? null : 'settings' })} />
        <Btn n="full" t="Full screen" f={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())} />
      </nav>
      <Side /><Tray tool={tool} />
      <div className="dock glass" role="toolbar" aria-label="Explore">{TOOLS.map(([t, n, k]) => <button key={t} className={s.tool === t ? 'on' : ''} onClick={() => tool(t)} title={`${n} (${k})`} aria-pressed={s.tool === t}><Icon n={t} /><span>{n}</span></button>)}</div>
      <Status /><Compass />
      {s.walking && <WalkUi />}
      {quiet && <button className="unpresent" onClick={() => s.set({ present: false })} aria-label="Show the interface">esc</button>}
      <div className={`loading${s.ready ? ' done' : ''}`}><b>Southwest</b>{err ? <p>This browser could not start the model. {err}</p> : <i><u style={{ width: `${s.progress * 100}%` }} /></i>}</div>
    </div>
  );
}
const Btn = ({ n, t, f, on }: { n: string; t: string; f: () => void; on?: boolean }) => <button className={on ? 'on' : ''} title={t} aria-label={t} aria-pressed={on} onClick={f}><Icon n={n} s={18} /></button>;
const home = () => { const st = useStore.getState(); if (st.walking) engine?.leave(() => engine?.go('hero')); else engine?.go('hero'); };
const toggleOrtho = () => { const e = engine; if (!e || useStore.getState().walking) return; const o = e.rig.goal.fov < 0.35; e.rig.flyTo({ ...e.rig.goal, fov: o ? 28 : 0.3 }, 0.9); useStore.setState({ ortho: !o }); };
let gl = 0; const glide = (to: number) => { cancelAnimationFrame(gl); const from = useStore.getState().explode, t0 = performance.now(); const f = (n: number) => { const k = Math.min(1, (n - t0) / 1700), q = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; useStore.setState({ explode: from + (to - from) * q }); if (k < 1) gl = requestAnimationFrame(f); }; gl = requestAnimationFrame(f); };

function Tray({ tool }: { tool: (t: Tool) => void }) {
  const s = useStore(), sec = s.section, set = (p: Partial<typeof sec>) => s.set({ section: { ...sec, ...p } });
  if (s.walking) return null;
  if (s.tool === 'views') return <div className="tray glass views">{VIEW_GROUPS.map(([g, ids]) => <section key={g}><h2>{g}</h2><div>{ids.map((id) => <button key={id} className={s.view === id ? 'on' : ''} onClick={() => engine?.go(id)}><Thumb id={id} /><span>{VIEWS[id].name}</span></button>)}</div></section>)}</div>;
  if (s.tool === 'plans') return <div className="tray glass row">{LEVELS.map((l) => <button key={l.id} className={`chip${s.level === l.id || (l.id === 'site' && s.view === 'site') ? ' on' : ''}`} onClick={() => engine?.go(l.view)}>{l.name}</button>)}<i className="sep" /><button className={`chip${s.layers.rooms ? ' on' : ''}`} onClick={() => s.layer('rooms')}>Rooms</button><button className={`chip${s.layers.levels ? ' on' : ''}`} onClick={() => s.layer('levels')}>Elevations</button></div>;
  if (s.tool === 'section') return <div className="tray glass sec">
    <div className="row">{(['long', 'cross', 'arrivalSection'] as const).map((id) => <button key={id} className={`chip${s.view === id ? ' on' : ''}`} onClick={() => { engine?.go(id); }}>{VIEWS[id].name}</button>)}<i className="sep" /><button className="chip" onClick={() => { const a = ((sec.angle + (sec.flip ? 0 : 180)) + 720) % 360; engine?.rig.flyTo({ ...engine.rig.goal, t: engine.rig.goal.t, az: 90 - a + 180 + 180, el: 0, fov: 0.3, h: Math.min(engine.rig.goal.h, 110) }, 1.6); s.set({ ortho: true }); }}><Icon n="draw" s={15} />Draw square on</button><button className="chip" onClick={() => set({ flip: !sec.flip })}><Icon n="flip" s={15} />Flip</button><button className="chip" onClick={() => tool('section')}>Done</button></div>
    <label><span>Position</span><input type="range" min={-110} max={110} step={0.1} value={sec.pos} onChange={(e) => set({ pos: +e.target.value })} /><output>{len(Math.abs(sec.pos), s.units)}</output></label>
    <label><span>Angle</span><input type="range" min={-90} max={90} step={0.1} value={sec.angle} onChange={(e) => { let a = +e.target.value; for (const q of [-90, 0, 90, 31.4, -58.6]) if (Math.abs(a - q) < 1.6) a = q; set({ angle: a }); }} /><output>{sec.angle.toFixed(0)}°</output></label>
    <label><span>Height</span><input type="range" min={145} max={205} step={0.1} value={s.cut ?? 205} onChange={(e) => s.set({ cut: +e.target.value >= 204.8 ? null : +e.target.value })} /><output>{s.cut === null ? 'Off' : lev(s.cut, s.units)}</output></label></div>;
  if (s.tool === 'explode') return <div className="tray glass slim"><label><span>Assembled</span><input type="range" min={0} max={1} step={0.002} value={s.explode} onChange={(e) => { cancelAnimationFrame(gl); s.set({ explode: +e.target.value }); }} aria-label="Separate the levels" /><span>Exploded</span></label></div>;
  if (s.tool === 'walk') return <div className="tray glass places"><button className="film" onClick={() => engine?.arrival()}><Icon n="play" s={18} /><span><b>Arrive as visitors did</b><small>{FILM}</small></span></button><div>{ORBS.map((o) => <button key={o.id} onClick={() => engine?.enter(o)}>{o.name}{o.concept && <em>interpreted</em>}</button>)}</div></div>;
  if (s.tool === 'layers') return <div className="tray glass layers"><div className="modes" role="radiogroup" aria-label="Display">{MODES.map(([m, n]) => <button key={m} className={s.mode === m ? 'on' : ''} role="radio" aria-checked={s.mode === m} onClick={() => s.set({ mode: m })}>{n}</button>)}</div>
    {s.mode === 'research' && <Key />}<div className="cols">{LAYERS.map(([g, l]) => <section key={g}><h2>{g}</h2>{l.map(([k, n]) => <label key={k} className="sw"><span>{n}</span><input type="checkbox" checked={s.layers[k]} onChange={() => s.layer(k)} /><i /></label>)}</section>)}</div></div>;
  if (s.tool === 'measure') { const { a, b } = s.measure; const d = a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0; return <div className="tray glass note">{a && b ? <><strong>{len(d, s.units)}</strong><span>{len(Math.hypot(a[0] - b[0], a[2] - b[2]), s.units)} across, {len(Math.abs(a[1] - b[1]), s.units)} up. Measured on the model, not a surveyed figure.</span></> : <span>{a ? 'Pick the second point.' : 'Pick two points on the model.'}</span>}</div>; }
  if (s.tool === 'inspect' && !s.pick) return <div className="tray glass note"><span>Pick any part of the building.</span></div>;
  return null;
}
const Key = () => <div className="key">{(['A', 'B', 'C', 'D'] as const).map((c) => <p key={c}><i style={{ background: CONF_COLOR[c] }} /><b>{CONF_TEXT[c][0]}</b><span>{CONF_TEXT[c][1]}</span></p>)}</div>;
const Thumb = ({ id }: { id: string }) => <img src={`${import.meta.env.BASE_URL}thumbs/${id}.jpg`} alt="" loading="lazy" onError={(e) => { (e.target as HTMLElement).style.visibility = 'hidden'; }} />;

function Side() {
  const s = useStore(), el = s.pick ? ELEMENTS[s.pick] : null;
  if (s.panel === 'info') return <aside className="side glass"><button className="x" onClick={() => s.set({ panel: null })} aria-label="Close"><Icon n="close" s={16} /></button><h2>Southwest Museum</h2><p className="sub">234 Museum Drive, Mount Washington</p><dl>{FACTS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><h3>Confidence</h3><Key /><h3>Sources</h3><ul>{SOURCES.map((x) => <li key={x.id}><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a><small>{x.by}</small></li>)}</ul></aside>;
  if (s.panel === 'settings') return <aside className="side glass small"><button className="x" onClick={() => s.set({ panel: null })} aria-label="Close"><Icon n="close" s={16} /></button><h2>Settings</h2>
    <Seg t="Units" v={s.units} o={[['ft', 'Feet'], ['m', 'Meters']]} f={(v) => s.set({ units: v as 'm' })} /><Seg t="Lens" v={s.ortho ? 'o' : 'p'} o={[['p', 'Perspective'], ['o', 'Orthographic']]} f={toggleOrtho} /><Seg t="Quality" v={s.quality} o={[['auto', 'Automatic'], ['high', 'High'], ['light', 'Light']]} f={(v) => { s.set({ quality: v as 'auto' }); engine?.resize(); }} />
    <label className="rng"><span>Walking speed</span><input type="range" min={0.7} max={3.2} step={0.05} value={s.speed} onChange={(e) => s.set({ speed: +e.target.value })} /></label>
    <button className="act" onClick={() => s.set({ present: true, panel: null })}><Icon n="eye" s={17} />Presentation mode<kbd>F</kbd></button><button className="act" onClick={() => void save()}><Icon n="down" s={17} />Export geometry (GLB)</button></aside>;
  if (el) return <aside className="side glass small"><button className="x" onClick={() => s.set({ pick: null })} aria-label="Close"><Icon n="close" s={16} /></button><h2>{el.name}</h2><p className="sub">{el.date}</p><p>{el.text}</p><dl>{el.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === 'number' ? len(v, s.units) : v}</dd></div>)}</dl><p className="conf"><i style={{ background: CONF_COLOR[el.conf] }} />{CONF_TEXT[el.conf][0]}. {el.why}</p><ul>{el.src.map((id) => { const x = SOURCES.find((q) => q.id === id)!; return <li key={id}><a href={x.url} target="_blank" rel="noreferrer">{x.title}</a></li>; })}</ul><button className="act" onClick={() => engine?.frame(s.pick!)}><Icon n="target" s={17} />Frame this part</button></aside>;
  return null;
}
const Seg = ({ t, v, o, f }: { t: string; v: string; o: [string, string][]; f: (v: string) => void }) => <div className="segrow"><span>{t}</span><div className="modes">{o.map(([k, n]) => <button key={k} className={k === v ? 'on' : ''} onClick={() => k !== v && f(k)}>{n}</button>)}</div></div>;
async function save() {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js'); const { Group, Mesh, MeshStandardMaterial } = await import('three'); const g = new Group(), m = new Map<string, InstanceType<typeof MeshStandardMaterial>>();
  for (const { p } of engine!.meshes) { if (!m.has(p.mat)) m.set(p.mat, new MeshStandardMaterial({ name: p.mat, color: '#f4f1ea' })); const x = new Mesh(p.geo, m.get(p.mat)); x.name = [p.b, p.lv, p.layer, p.id].join('__'); x.userData = { building: p.b, level: p.lv, layer: p.layer, element: p.id, confidence: p.conf }; g.add(x); }
  const b = await new GLTFExporter().parseAsync(g, { binary: true }); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b as ArrayBuffer], { type: 'model/gltf-binary' })); a.download = 'southwest-museum.glb'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function useInfo() { const [i, set] = useState<Info | null>(null); useEffect(() => { let last = 0, t = 0; const w = setInterval(() => { if (engine && !t) { t = 1; engine.on((x) => { const n = performance.now(); if (n - last > 70) { last = n; set({ ...x }); } }); } }, 200); return () => clearInterval(w); }, []); return i; }
function Status() {
  const s = useStore(), i = useInfo(); if (!i) return null; const orb = ORBS.find((o) => o.id === s.orb), name = s.walking ? orb?.name ?? 'Walking' : s.level ? LEVELS.find((l) => l.id === s.level)?.name : VIEWS[s.view]?.name ?? 'Free view';
  const nice = s.units === 'ft' ? [5, 10, 20, 50, 100, 200, 500].map((f) => [f / M2FT, `${f} ft`] as const) : [1, 2, 5, 10, 20, 50, 100, 200].map((m) => [m, `${m} m`] as const), bar = nice.find(([m]) => m * i.scale > 46) ?? nice[nice.length - 1];
  return <div className="status"><b>{name}</b>{i.walking ? <span>Floor at {lev(i.elev, s.units)}</span> : <span className="bar"><i style={{ width: bar[0] * i.scale }} />{bar[1]}{!i.ortho && ' at center'}</span>}</div>;
}
function Compass() {
  const i = useInfo(); return <div className="corner"><button className="glass rose" title="Face north" aria-label="Face north" onClick={() => { const e = engine; if (e && !useStore.getState().walking) e.rig.flyTo({ ...e.rig.goal, az: 180 }, 1); }}><svg viewBox="-20 -20 40 40" style={{ transform: `rotate(${-(i?.az ?? 0)}deg)` }}><path d="M0-12L3.600 0H-3.600z" fill="#191919" /><path d="M0 12L3.600 0H-3.600z" fill="#c9c7c2" /><text y="-13.500" textAnchor="middle" fontSize="6.500" fontWeight="600" fill="#191919">N</text></svg></button><button className="glass" title="Home (H)" aria-label="Home view" onClick={home}><Icon n="home" s={18} /></button></div>;
}
function Hover() {
  const s = useStore(), r = useRef<HTMLDivElement>(null); useEffect(() => { const m = (e: PointerEvent) => { if (r.current) r.current.style.transform = `translate(${e.clientX}px,${e.clientY - 34}px) translate(-50%,-50%)`; }; addEventListener('pointermove', m); return () => removeEventListener('pointermove', m); }, []);
  const o = ORBS.find((x) => x.id === s.hoverOrb); return <div ref={r} className={`tip glass${o ? ' on' : ''}`}>{o?.name}{o?.concept && <em>interpreted</em>}</div>;
}
function WalkUi() {
  const s = useStore(), k = useRef<HTMLDivElement>(null), o = ORBS.find((x) => x.id === s.orb);
  const mv = (e: React.PointerEvent) => { const b = k.current!, r = b.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } b.style.setProperty('--x', x * 26 + 'px'); b.style.setProperty('--y', y * 26 + 'px'); const w = engine?.walker; if (w) { w.input.x = x; w.input.y = -y; } };
  const end = () => { const w = engine?.walker; if (w) w.input.x = w.input.y = 0; k.current?.style.setProperty('--x', '0px'); k.current?.style.setProperty('--y', '0px'); };
  return <><button className="leave glass" onClick={() => engine?.leave()}><Icon n="back" s={16} />Return to model</button>{o?.concept && <p className="concept">{o.concept}</p>}<div className="stick glass" ref={k} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); mv(e); }} onPointerMove={(e) => e.buttons && mv(e)} onPointerUp={end} onPointerCancel={end}><i /></div><p className="hint">Drag to look. W A S D or arrows to walk. Click the floor to go there.</p></>;
}
void DATUM;
