/** Palettes for the six display modes, keyed by material. */
import type { Conf, Mat } from '../architecture/kit';
export type Mode = 'model' | 'drawing' | 'material' | 'xray' | 'terrain' | 'research';
export type Key = Mat | 'terrain' | 'road' | 'path' | 'rail' | 'context' | 'tree' | 'cutArch' | 'cutEarth' | 'bg' | 'side' | 'person';
type Pal = Record<Key, string>;
const model: Pal = {
  plaster: '#faf8f4', inner: '#f8f6f2', tile: '#eeeae3', floor: '#e9e5de', concrete: '#e8e5df', stone: '#e3dfd8', wood: '#dcd6cc', glass: '#cfd8da', metal: '#cfccc6',
  terrain: '#e6e3dc', road: '#f3f1ec', path: '#f6f4f0', rail: '#d9d6cf', context: '#f1efeb', tree: '#dad9cf', cutArch: '#2b2a28', cutEarth: '#cdc7bc', bg: '#f5f5f3', side: '#d8d3c9', person: '#8d8a84'
};
export const PALETTES: Record<Mode, Pal> = {
  model,
  drawing: { ...model, plaster: '#ffffff', inner: '#ffffff', tile: '#ffffff', floor: '#ffffff', concrete: '#ffffff', stone: '#ffffff', wood: '#ffffff', metal: '#ffffff', glass: '#eef1f2', terrain: '#fbfbfa', road: '#ffffff', path: '#ffffff', rail: '#f0f0ee', context: '#ffffff', tree: '#f3f3f0', cutArch: '#191919', cutEarth: '#dddbd6', bg: '#fdfdfc', side: '#efeeea' },
  material: { ...model, plaster: '#f1e9d8', inner: '#f4efe4', tile: '#b5684a', floor: '#c2a98a', concrete: '#cfc7b8', stone: '#bfb29d', wood: '#6a4f3a', glass: '#7f9aa3', metal: '#4d4a46', terrain: '#c9bb98', road: '#a9a59d', path: '#d8cfbd', rail: '#97918a', context: '#e6e0d5', tree: '#8b9a72', cutArch: '#3a322b', cutEarth: '#a08a68', side: '#b29d7a' },
  xray: { ...model },
  terrain: { ...model, terrain: '#dcd6c8', road: '#f4f1ea', cutEarth: '#bcae95', side: '#c4b8a2' },
  research: { ...model, tree: '#e4e3dc' }
};
export const CONF_COLOR: Record<Conf, string> = { A: '#3f8f6b', B: '#6fa8c9', C: '#e3b45c', D: '#cf6d5b' };
export const CONF_TEXT: Record<Conf, [string, string]> = {
  A: ['Documented', 'Read from a measured drawing or the 2023 laser survey'],
  B: ['Corroborated', 'Agrees across several independent sources'],
  C: ['Inferred', 'Worked out from photographs and known dimensions'],
  D: ['Unresolved', 'Not enough evidence; placeholder kept simple']
};
