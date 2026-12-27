import { useState } from 'react';
import { LEVELS, VIEWS } from '../data/places';
import type { Engine } from '../engine/Engine';
import type { DrawingFormat, ModelFormat } from '../export';
import { useStore } from '../store';
import { Icon } from './icons';

type Kind = 'model' | 'drawings' | 'images';
const MODEL: [ModelFormat, string, string][] = [['3dm', 'Rhino 9', 'NURBS solids or mesh'], ['dwg', 'DWG', 'AutoCAD 2018 and later'], ['dxf', 'DXF', 'Most CAD programs'], ['glb', 'GLB', 'Blender, web and real-time'], ['obj', 'OBJ', 'Any 3D program'], ['stl', 'STL', '3D printing']];
const DRAW: [DrawingFormat, string, string][] = [['dwg', 'DWG', 'Layered lines at real size'], ['3dm', 'Rhino 9', 'Curves on layers at real size'], ['pdf', 'PDF', 'One sheet per drawing, to scale'], ['svg', 'SVG', 'Illustrator, Figma and web'], ['dxf', 'DXF', 'Most CAD programs']];
const SETS: [string, string[]][] = [['Plans', ['site', 'pTun', 'pSub', 'pLow', 'pUp', 'pMez', 'pTop']], ['Sections', ['arrivalSection', 'long', 'cross']], ['Elevations', ['south', 'east', 'north', 'west']], ['Views', ['hero', 'aerial', 'tower', 'court', 'axon', 'exploded']]];
const label = (id: string) => LEVELS.find((l) => l.view === id)?.name ?? VIEWS[id].name;
const Seg = ({ v, o, f }: { v: string; o: [string, string][]; f: (v: string) => void }) => <div className="modes">{o.map(([k, n]) => <button key={k} className={k === v ? 'on' : ''} aria-pressed={k === v} onClick={() => f(k)}>{n}</button>)}</div>;

export function ExportPanel({ engine, close }: { engine: Engine | null; close: () => void }) {
  const s = useStore(), [kind, setKind] = useState<Kind>('model'), [mf, setMf] = useState<ModelFormat>('3dm'), [df, setDf] = useState<DrawingFormat>('dwg'), [mesh, setMesh] = useState(false), [shown, setShown] = useState(false), [around, setAround] = useState(true), [here, setHere] = useState(true), [ids, setIds] = useState<string[]>([]), [k, setK] = useState<number | null>(null), [msg, setMsg] = useState('');
  const n = ids.length + (here ? 1 : 0), formats = kind === 'model' ? MODEL : DRAW, fmt = kind === 'model' ? mf : df, busy = k !== null, flip = (id: string) => setIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const run = async () => {
    if (!engine || busy) return; setK(0); setMsg(''); await new Promise((r) => setTimeout(r, 60)); const was = engine.paused; engine.paused = true; // hold the view still so the export has the processor
    try { const x = await import('../export'), list = [...(here ? [null] : []), ...SETS.flatMap(([, l]) => l).filter((id) => ids.includes(id))]; const f = kind === 'model' ? await x.exportModel(engine, mf, { shown, surroundings: around, mesh }, setK) : kind === 'drawings' ? await x.exportDrawings(engine, list, df, setK) : await x.exportImages(engine, list, setK); const d = await x.save(f); setMsg(d ? `${d.name}, ${d.size > 1e6 ? `${(d.size / 1e6).toFixed(1)} MB` : `${Math.ceil(d.size / 1e3)} KB`}` : 'Nothing was saved.'); }
    catch (x) { console.error(x); setMsg(/^This page/.test((x as Error)?.message) ? (x as Error).message : 'The export did not finish. Try fewer views, or another format.'); } engine.paused = was; engine.touch(4); setK(null);
  };
  return <aside className="side glass small export"><button className="x" onClick={close} aria-label="Close"><Icon n="close" s={16} /></button><h2>Export</h2>
    <Seg v={kind} o={[['model', '3D model'], ['drawings', 'Drawings'], ['images', 'Images']]} f={(v) => { setKind(v as Kind); setMsg(''); }} />
    {kind === 'model' ? <><div className="segrow"><span>Include</span><Seg v={shown ? 's' : 'a'} o={[['a', 'Whole museum'], ['s', 'As shown']]} f={(v) => setShown(v === 's')} /></div>{shown && <p className="hint2">Keeps the section cut, floor cut, lifted levels and hidden layers on screen now.</p>}
      <label className="sw"><span>Ground, trees and neighbors</span><input type="checkbox" checked={around} onChange={(e) => setAround(e.target.checked)} /><i /></label></>
      : <div className="pick"><button className={here ? 'on' : ''} aria-pressed={here} onClick={() => setHere(!here)}>View on screen</button>{SETS.map(([t, l]) => <div key={t}><h3><button onClick={() => setIds((c) => (l.every((x) => c.includes(x)) ? c.filter((x) => !l.includes(x)) : [...new Set([...c, ...l])]))}>{t}</button></h3>{l.map((id) => <button key={id} className={ids.includes(id) ? 'on' : ''} aria-pressed={ids.includes(id)} onClick={() => flip(id)}>{label(id)}</button>)}</div>)}</div>}
    {kind !== 'images' && <><h3>Format</h3><div className="fmt" role="radiogroup">{formats.map(([id, t, d]) => <button key={id} role="radio" aria-checked={fmt === id} className={fmt === id ? 'on' : ''} onClick={() => (kind === 'model' ? setMf(id as ModelFormat) : setDf(id as DrawingFormat))}><b>{t}</b><span>{d}</span></button>)}</div>
      {kind === 'model' && mf === '3dm' && <><div className="segrow"><span>Geometry</span><Seg v={mesh ? 'm' : 'n'} o={[['n', 'NURBS solids'], ['m', 'Mesh']]} f={(v) => setMesh(v === 'm')} /></div><p className="hint2">{mesh ? 'Everything as polygon meshes.' : 'Editable polysurfaces with true arcs. The ground and trees stay meshes.'}</p></>}</>}
    <button className="go" disabled={busy || (kind !== 'model' && !n)} onClick={() => void run()}>{busy && <i style={{ transform: `scaleX(${k})` }} />}<span>{busy ? 'Exporting' : kind === 'model' ? 'Export model' : n ? `Export ${n} ${kind === 'images' ? 'image' : 'drawing'}${n > 1 ? 's' : ''}` : 'Choose a view'}</span></button>
    <p className="hint2" role="status">{msg || (kind === 'images' ? 'High-resolution PNG.' : fmt === 'glb' && kind === 'model' ? 'GLB is always in meters.' : `In ${s.units === 'ft' ? 'feet' : 'meters'}. Change units in Settings.`)}</p></aside>;
}
