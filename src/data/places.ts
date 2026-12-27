/** Curated views, floor plans, eye-level places, labels and scale figures. */
import type { Pose } from '../cameras/rig';
import type { Section } from '../store';
import { AXIS, FL, TUNNEL, TUNNEL_LENGTH } from '../architecture/campus';
import { W, type V3 } from './frame';

export interface View { name: string; pose: Pose; section?: Section; cut?: number; level?: string; explode?: number; wide?: boolean; keep?: boolean; bare?: boolean; circ?: boolean; trees?: boolean; roofs?: boolean; /** width to height that has to stay in view */ fit?: number }
export interface Orb { id: string; name: string; at: V3; look: number; pitch?: number; concept?: string }
export interface Label { t: string; kind: 'building' | 'room' | 'level' | 'street'; at?: V3; w?: V3; lv?: string; sub?: string; lift?: number }

/** Compass bearings of the building's own faces: the facade looks 148.6 degrees, the courtyard side 328.6. */
const S = 148.6, E = 58.6, N = 328.6, WW = 238.6, O = 0.3;
const CEN = W(0, 12, 181), cut = (angle: number, p: V3, flip = false): Section => { if (angle > 90) { angle -= 180; flip = !flip; } const a = (angle * Math.PI) / 180; return { on: true, angle, flip, pos: (p[0] - CEN[0]) * Math.cos(a) - (p[2] - CEN[2]) * Math.sin(a) }; };
// heading of the tunnel in the world, and the plane that contains it
const A0 = W(...TUNNEL.portal, 0), A1 = W(...TUNNEL.room, 0), th = (Math.atan2(-(A1[2] - A0[2]), A1[0] - A0[0]) * 180) / Math.PI;
const mid = (k: number, z: number): V3 => { const s = TUNNEL_LENGTH * k; return W(TUNNEL.portal[0] + AXIS[0] * s, TUNNEL.portal[1] + AXIS[1] * s, z); };
const plan = (level: string, name: string, z: number, h = 92, t: V3 = W(-3, 13, z)): View => ({ name, pose: { t, az: S, el: 90, h, fov: O }, cut: z, level, keep: true, bare: true, trees: false });

export const VIEWS: Record<string, View> = {
  hero: { name: 'Arroyo view', pose: { t: W(0, -2, 180), az: 122, el: 17, h: 66, fov: 24 } },
  aerial: { name: 'Aerial', pose: { t: W(-3, 8, 178), az: 166, el: 38, h: 112, fov: 24 } },
  context: { name: 'Neighborhood', pose: { t: W(-10, -10, 170), az: 150, el: 34, h: 620, fov: 24 }, wide: true },
  site: { name: 'Site plan', pose: { t: W(-22, -6, 180), az: 180, el: 90, h: 215, fov: O }, level: 'site', keep: true },
  axon: { name: 'Axonometric', pose: { t: W(-3, 8, 181), az: 194, el: 35.26, h: 82, fov: O }, keep: true },
  arrival: { name: 'Museum Drive', pose: { t: W(-66, -24, 149), az: 214, el: 9, h: 36, fov: 34 } },
  facade: { name: 'Principal facade', pose: { t: W(-3, -8, 184), az: 156, el: 5, h: 42, fov: 26 } },
  tower: { name: 'Caracol Tower', pose: { t: W(25.5, -4, 186), az: 112, el: 6, h: 48, fov: 26 } },
  court: { name: 'Courtyard', pose: { t: W(-5, 17, 183), az: 292, el: 32, h: 46, fov: 30 } },
  south: { name: 'South', section: cut(121.4, W(0, -18.5, 0)), pose: { t: W(0, 0, 184), az: S, el: 0, h: 50, fov: O }, keep: true, bare: true, trees: false },
  east: { name: 'East', pose: { t: W(0, 16, 184), az: E, el: 0, h: 50, fov: O }, keep: true, bare: true, trees: false },
  north: { name: 'North', section: cut(121.4, W(0, 32, 0), true), pose: { t: W(0, 0, 187), az: N, el: 0, h: 50, fov: O }, keep: true, bare: true, trees: false },
  west: { name: 'West', section: cut(31.4, W(-32.5, 0, 0)), pose: { t: W(0, 14, 187), az: WW, el: 0, h: 50, fov: O }, keep: true, bare: true, trees: false },
  arrivalSection: { name: 'Street to tower', pose: { t: mid(0.585, 172), az: 90 - th + 90, el: 0, h: 84, fov: O }, section: cut(th + 90, A0), fit: 1.8, keep: true, bare: true, trees: false },
  long: { name: 'Long section', pose: { t: W(0, -2, 183), az: S, el: 0, h: 48, fov: O }, section: cut(31.4 + 90, W(0, -3.5, 0)), keep: true, bare: true, trees: false },
  cross: { name: 'Cross section', pose: { t: W(0.7, 14.5, 181), az: E, el: 0, h: 50, fov: O }, section: cut(31.4, W(0.72, 0, 0), true), keep: true, bare: true, trees: false },
  relief: { name: 'Cut through the hill', pose: { t: mid(0.6, 168), az: 90 - th + 125, el: 24, h: 88, fov: 26 }, section: cut(th + 90, A0), trees: false },
  exploded: { name: 'Exploded', pose: { t: W(-1, 8, 194), az: 184, el: 24, h: 92, fov: O }, explode: 0.55, keep: true, bare: true, trees: false },
  pSub: plan('sub', 'Sub-basement', 176.7), pLow: plan('low', 'Lower level', 179.55), pUp: plan('up', 'Main level', 183.95), pMez: plan('mez', 'Mezzanine', 188.95), pTop: plan('top', 'Tower rooms', 194.0),
  pTun: plan('tun', 'Tunnel', 146.0, 110, W(-36, -18, 146))
};
export const VIEW_GROUPS: [string, string[]][] = [['Museum', ['hero', 'aerial', 'facade', 'tower', 'court']], ['Site', ['context', 'site', 'arrival', 'relief']], ['Drawings', ['axon', 'south', 'east', 'north', 'west', 'exploded']]];
export const LEVELS: { id: string; name: string; view: string }[] = [{ id: 'site', name: 'Site', view: 'site' }, { id: 'tun', name: 'Tunnel', view: 'pTun' }, { id: 'sub', name: 'Sub-basement', view: 'pSub' }, { id: 'low', name: 'Lower level', view: 'pLow' }, { id: 'up', name: 'Main level', view: 'pUp' }, { id: 'mez', name: 'Mezzanine', view: 'pMez' }, { id: 'top', name: 'Tower rooms', view: 'pTop' }];

const F = FL, tun = (s: number, n = 0): V3 => [TUNNEL.portal[0] + AXIS[0] * s - AXIS[1] * n, TUNNEL.portal[1] + AXIS[1] * s + AXIS[0] * n, TUNNEL.z0 + ((TUNNEL.z1 - TUNNEL.z0) * Math.max(0, s)) / TUNNEL_LENGTH], into = 90 - th;
const later = 'Room shape from the 2004 drawings. Finishes are simplified.';
export const ORBS: Orb[] = [
  { id: 'portal', name: 'Museum Drive entrance', at: [tun(-8.5)[0], tun(-8.5)[1], 142.8], look: into, pitch: 4 },
  { id: 'tunnel', name: 'Tunnel', at: tun(22), look: into },
  { id: 'waiting', name: 'Elevator waiting room', at: [0.6, -9.7, TUNNEL.z1], look: into, concept: 'Size read from the dotted outline on the 2004 plan. Finishes are not recorded in the sources used.' },
  { id: 'terrace', name: 'Entry terrace', at: [-19.6, -15.7, F.terrace], look: 45, pitch: 9 },
  { id: 'eastterrace', name: 'Below the Caracol Tower', at: [15.5, -14.6, F.terrace], look: 40, pitch: 16 },
  { id: 'lobby', name: 'Entrance hall', at: [0.7, -10.6, F.low], look: N, pitch: 10 },
  { id: 'landing', name: 'Upper lobby', at: [3.1, 1.2, F.up], look: 170, pitch: -4 },
  { id: 'sprague', name: 'Sprague Hall', at: [-5.2, -2.1, F.up], look: WW, pitch: 4 },
  { id: 'plains', name: 'Plains Hall', at: [6.6, 0.6, F.up], look: 66, pitch: 4 },
  { id: 'store', name: 'Museum store', at: [-7.5, 0.9, F.low], look: 228 },
  { id: 'swhall', name: 'Southwest Hall', at: [9, 1.2, F.low], look: 76 },
  { id: 'caracol', name: 'Caracol, main level', at: [22.75, -1.25, F.c5], look: 160, concept: 'Gallery, stairs and cases follow the 2026 interior scan; their sizes are estimated.' },
  { id: 'caracoltop', name: 'Caracol, top room', at: [28.7, -0.9, F.c7], look: 178, pitch: 8, concept: 'Gallery and stair follow the 2026 interior scan; their sizes are estimated.' },
  { id: 'torrance', name: 'Torrance Tower', at: [-17.6, 5, F.up], look: 262, pitch: 14 },
  { id: 'mezz', name: 'Torrance mezzanine', at: [-17.2, 4.4, F.m1], look: 268, pitch: -8 },
  { id: 'courtyard', name: 'Courtyard', at: [-7, 23, F.court], look: 168, pitch: 6 },
  { id: 'walk', name: 'Covered walk', at: [0.7, 28.5, F.court], look: S },
  { id: 'poole', name: 'Poole Wing', at: [10, 8.2, F.up], look: N, pitch: 4, concept: 'The display cases follow the 2004 plan. Their contents are not modelled.' },
  { id: 'braun', name: 'Braun Library', at: [-7, 36, F.up], look: 246, concept: later },
  { id: 'street', name: 'Museum Drive, looking up', at: [tun(-14, -6)[0], tun(-14, -6)[1], 142.3], look: 62, pitch: 18 }
];
export const FILM = 'Portal, tunnel, elevator, stair hall, courtyard';

const b = (t: string, at: V3, sub?: string): Label => ({ t, kind: 'building', at, sub });
const r = (lv: string, z: number) => (t: string, u: number, v: number, sub?: string): Label => ({ t, kind: 'room', lv, at: [u, v, z], sub });
const lo = r('low', F.low + 1), hi = r('up', F.up + 1), su = r('sub', F.stone + 1), me = r('mez', F.m1 + 1), to = r('top', F.c7 + 1), tu = r('tun', TUNNEL.z1 + 1);
const l = (t: string, lv: string, u: number, v: number, z: number): Label => ({ t, kind: 'level', lv, at: [u, v, z], lift: z });
export const LABELS: Label[] = [
  b('Main building', [-12, -2, 191.5], '1912 to 1914'), b('Caracol Tower', [25.5, -4.2, 203.5], '1912 to 1914'), b('Torrance Tower', [-22.2, 7.2, 197.5], '1912 to 1914'), b('Poole Wing', [10, 19, 189.5], '1940 to 1941'), b('Braun Library', [-17.3, 39.5, 194.5], '1977'), b('Entrance portal', [-77, -27.3, 151], '1919 to 1920'), b('Covered walks', [0.7, 21, 186.2], 'about 1977'),
  lo('Entrance hall', 0.7, -10.2), lo('Museum store', -11.5, -4.4), lo('Southwest Hall', 13, -2.2), lo('Caracol 4', 28.6, -4.2), lo('Offices', -22.5, 0), lo('Kitchen, office', -18.6, 9), lo('Basketry storage', 10, 23), lo('Basketry display', 11, 9.3), lo('Elevator', 5.9, -9.5),
  hi('Sprague Hall', -14.2, -2.1), hi('Upper lobby', 0.7, 1.4), hi('Plains Hall', 13.4, -2.1), hi('Caracol 5', 28.6, -4.2), hi('Van Nuys Hall', -23.4, 7.1), hi('Poole Wing', 10, 18.3), hi('Braun Library', -20, 39.5), hi('Vestibule', 0.7, 5), hi('Courtyard', -8, 19),
  su('Stone room', -9.6, -4.9), su('Offices', -23, -4.6), su('Conservation', -18.6, 7), su('Unexcavated', 12, -2), me('Mezzanine', -27.4, 7.1), me('Caracol 6', 28.6, -4.2), me('Braun archives', -17, 39.5), to('Caracol 7', 28.6, -4.2), to('Mezzanine 2', -27.4, 7.1),
  tu('Tunnel', tun(38)[0], tun(38)[1]), tu('Waiting room', 2, -9.4), tu('Portal', -76, -27),
  l('Tunnel', 'tun', -40, -19, 144.4), l('Lower level', 'low', -8, -14, F.low), l('Main level', 'up', -8, 3.4, F.up), l('Courtyard', 'up', -6, 12, F.court), l('Terrace', 'low', 5, -15, F.terrace), l('Caracol 7', 'top', 31, -4, F.c7), l('Caracol 6', 'mez', 31, -4, F.c6), l('Caracol 4', 'low', 31, -4, F.c4), l('Sub-basement', 'sub', -23, -5, F.sub)
];
export const FIGURES: [number, number, number, number][] = [[-7, -14.6, F.terrace, 40], [-6.2, -14.9, F.terrace, 210], [9, -14, F.terrace, 120], [-11, -15.4, F.terrace, 300], [-3.9, -10.4, F.landing, 90], [22.4, -14, 176.2, 180], [-6, 20, F.court, 60], [-7.1, 20.6, F.court, 200], [0.4, 26, F.court, 10], [tun(-7, 0.7)[0], tun(-7, 0.7)[1], 142.8, 40], [tun(-7.6, -0.5)[0], tun(-7.6, -0.5)[1], 142.8, 300], [tun(18, 0.3)[0], tun(18, 0.3)[1], tun(18)[2], 60], [1.6, -9.9, TUNNEL.z1, 150], [2.4, -9.9, F.low, 20], [-13, -2.6, F.up, 80], [-14, -1.7, F.up, 250], [13, -2.2, F.up, 0], [1.6, 1.6, F.up, 330], [10, 18, F.up, 110], [28.4, -6.8, F.c7, 60], [-20.5, 4.2, F.up, 130], [-16, 39, F.up, 90]];
