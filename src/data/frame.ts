/**
 * Coordinate frames.
 * World (three.js): x = east, y = up, z = south, metres. Origin E 388773, N 3773945 (EPSG:26911),
 * y = 0 is 175.00 m elevation (NAVD88).
 * Building frame: u along the main facade (positive toward the Caracol Tower), v toward the courtyard,
 * rotated 31.4 deg counter-clockwise from east. The angle was fitted to the eaves in the USGS 2023 lidar.
 */
export const DATUM = 175;
export const ANGLE = (31.4 * Math.PI) / 180;
export const CA = Math.cos(ANGLE), SA = Math.sin(ANGLE);
export type V2 = [number, number];
export type V3 = [number, number, number];
/** building (u, v, elevation in metres NAVD88) to world */
export const W = (u: number, v: number, elev: number): V3 => [u * CA - v * SA, elev - DATUM, -(u * SA + v * CA)];
/** world x,z to building u,v */
export const toUV = (x: number, z: number): V2 => [x * CA - z * SA, -x * SA - z * CA];
export const M2FT = 3.280839895;
