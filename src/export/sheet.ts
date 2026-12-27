/** Paper sizes, standard scales and layer settings used by every 2D format. */
import { M2FT, type V2 } from '../data/frame';
import type { Cad, Drawing } from './drawing';

export type Units = 'ft' | 'm';
export const per = (u: Units) => (u === 'ft' ? M2FT : 1);
export const LAYERS: Record<Cad, { rgb: [number, number, number]; w: number; note: string }> = {
  'S-CUT': { rgb: [25, 25, 25], w: 0.5, note: 'Cut construction' }, 'A-WALL': { rgb: [40, 40, 40], w: 0.15, note: 'Walls' }, 'A-WALL-INTR': { rgb: [70, 70, 70], w: 0.15, note: 'Interior walls' }, 'A-FLOR': { rgb: [80, 80, 80], w: 0.15, note: 'Floors' },
  'A-ROOF': { rgb: [55, 55, 55], w: 0.15, note: 'Roofs' }, 'A-FLOR-STRS': { rgb: [80, 80, 80], w: 0.15, note: 'Stairs' }, 'A-DETL': { rgb: [115, 115, 115], w: 0.09, note: 'Windows, rails and trim' }, 'L-SITE': { rgb: [105, 105, 105], w: 0.15, note: 'Site walls, steps and paths' },
  'C-TOPO': { rgb: [170, 168, 162], w: 0.09, note: 'Contours' }, 'C-TOPO-GRND': { rgb: [70, 70, 70], w: 0.35, note: 'Ground line' }, 'C-ROAD': { rgb: [140, 140, 140], w: 0.15, note: 'Streets' }, 'L-CTXT': { rgb: [150, 150, 150], w: 0.13, note: 'Neighboring buildings' }, 'L-PLNT': { rgb: [175, 175, 170], w: 0.09, note: 'Tree crowns' },
  'A-ANNO-LEVL': { rgb: [120, 120, 120], w: 0.13, note: 'Level marks' }, 'A-ANNO-ROOM': { rgb: [90, 90, 90], w: 0.13, note: 'Room names' }, 'A-ANNO-TTLB': { rgb: [40, 40, 40], w: 0.13, note: 'Titles' }
};
export const FILL = { cut: [38, 38, 38], earth: [222, 220, 214] } as const;
const FT: [number, string][] = [[48, '1/4" = 1\'-0"'], [64, '3/16" = 1\'-0"'], [96, '1/8" = 1\'-0"'], [128, '3/32" = 1\'-0"'], [192, '1/16" = 1\'-0"'], [240, '1" = 20\''], [360, '1" = 30\''], [480, '1" = 40\''], [600, '1" = 50\''], [720, '1" = 60\''], [1200, '1" = 100\''], [2400, '1" = 200\''], [4800, '1" = 400\'']];
const MT: [number, string][] = [50, 100, 200, 250, 500, 1000, 2000, 5000].map((n) => [n, `1:${n}`]);
/** a drawing placed on a sheet: millimetres of paper, y up */
export function place(d: Drawing, u: Units) {
  const W = u === 'ft' ? 914.4 : 841, H = u === 'ft' ? 609.6 : 594, m = 22, foot = 26, bw = d.box[2] - d.box[0], bh = d.box[3] - d.box[1], need = Math.max(bw / (W - 2 * m), bh / (H - 2 * m - foot)) * 1000, std = d.scaled ? (u === 'ft' ? FT : MT).find(([n]) => n >= need) : null;
  const ratio = std ? std[0] : need, k = 1000 / ratio, ox = W / 2 - (k * (d.box[0] + d.box[2])) / 2, oy = m + foot + (H - 2 * m - foot) / 2 - (k * (d.box[1] + d.box[3])) / 2;
  return { W, H, m, k, ox, oy, scale: std ? std[1] : 'Not to scale', ratio, at: ([x, y]: V2): V2 => [ox + x * k, oy + y * k] };
}
export const PLACE = 'Southwest Museum, 234 Museum Drive, Los Angeles', BASIS = 'Existing conditions from public records, survey data and photographs. Not a measured survey.';
export const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
