import { create } from 'zustand';
import type { Mode } from './materials/look';

export type Tool = 'orbit' | 'views' | 'plans' | 'section' | 'explode' | 'walk' | 'layers' | 'inspect' | 'measure';
export type LayerKey = 'architecture' | 'main' | 'caracol' | 'torrance' | 'poole' | 'braun' | 'grounds' | 'arrival' | 'roofs' | 'partitions' | 'slabs' | 'terrain' | 'landscape' | 'trees' | 'context' | 'figures' | 'orbs' | 'labels' | 'rooms' | 'circulation' | 'boundary' | 'levels';
export type Section = { on: boolean; angle: number; pos: number; flip: boolean };
export interface State {
  ready: boolean; progress: number; tool: Tool; panel: null | 'info' | 'settings' | 'layers' | 'export'; view: string; mode: Mode;
  section: Section; cut: number | null; level: string | null; explode: number;
  layers: Record<LayerKey, boolean>; walking: boolean; orb: string | null; hoverOrb: string | null; ortho: boolean;
  units: 'm' | 'ft'; present: boolean; pick: string | null; measure: { a: number[] | null; b: number[] | null };
  speed: number; quality: 'auto' | 'high' | 'light'; touring: number | null; toast: string | null;
  set: (p: Partial<State>) => void; layer: (k: LayerKey, v?: boolean) => void;
}
export const DEFAULT_LAYERS: Record<LayerKey, boolean> = {
  architecture: true, main: true, caracol: true, torrance: true, poole: true, braun: true, grounds: true, arrival: true,
  roofs: true, partitions: true, slabs: true, terrain: true, landscape: true, trees: true, context: true, figures: false,
  orbs: true, labels: false, rooms: false, circulation: false, boundary: false, levels: false
};
export const useStore = create<State>((set) => ({
  ready: false, progress: 0, tool: 'orbit', panel: null, view: 'hero', mode: 'model',
  section: { on: false, angle: 0, pos: 0, flip: false }, cut: null, level: null, explode: 0,
  layers: { ...DEFAULT_LAYERS }, walking: false, orb: null, hoverOrb: null, ortho: false,
  units: 'ft', present: false, pick: null, measure: { a: null, b: null }, speed: 1.35, quality: 'auto', touring: null, toast: null,
  set: (p) => set(p), layer: (k, v) => set((s) => ({ layers: { ...s.layers, [k]: v ?? !s.layers[k] } }))
}));
