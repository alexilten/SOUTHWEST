# Working on Southwest

**Rule one: existing conditions only.** Never redesign the building, and never show a proposal as if it exists. Never invent an inaccessible interior, a measurement or a source. No security or operational infrastructure.

## Look
White competition model. Background `#F5F5F3`, architecture `#FAF9F6`, ground `#E9E8E4`, secondary `#E1E1DE`, text `#191919` and `#858585`, one accent `#007AFF`. No game-engine look, heavy outlines, saturated color, bloom or dashboards. American spelling, plain full sentences, no em dashes in the interface.

## Code
| Path | What it holds |
| --- | --- |
| `src/data/frame.ts` | Coordinate frames. World is x east, y up, z south, meters, y = elevation minus 175. The building frame (u along the facade, v toward the courtyard) is turned 31.4 degrees. |
| `src/architecture/kit.ts` | Solid modeling kit: walls with openings, flights, roofs, profiles. Every part carries building, level, layer, material and confidence. |
| `src/architecture/campus.ts` | The museum itself, in building coordinates and true elevations. |
| `src/terrain`, `src/landscape` | Survey ground, neighbors, streets, planting. |
| `src/engine/Engine.ts` | Rendering, section cuts with solid caps, walking, picking. `post.ts` accumulates sun and sky light while the view is still and blends it in; `shown` is what is on screen, and a raw light sample must never reach it. `src/materials/line.ts` draws the light edge lines. |
| `src/cameras/rig.ts` | One rig that runs from perspective to parallel projection by dolly zoom. |
| `src/export` | Everything the Export panel does. `drawing.ts` makes hidden-line drawings; `model.ts` makes the polygon model; `surfaces.ts` turns facets back into whole faces and arcs, `nurbs.ts` writes those as Rhino polysurfaces; `rhino.ts`, `cad.ts`, `paper.ts` write files. On claude.ai, `save()` zips types the host will not save. |
| `src/interface` | React panels. `src/store.ts` holds the state. |
| `src/data/places.ts`, `research.ts` | Views, eye-level points, labels; sources, facts and confidence notes. |
| `scripts` | Python that rebuilds `public/data` from the public surveys. |
| `tools` | Browser checks. See below. |

## Checking work
Run `npm run build` first, then:
- `node tools/shot.mjs out 1280x800 12 hero long @sprague hero:drawing` renders views, eye-level points and display modes to pictures. Look at them.
- `node tools/settle.mjs out 480x300 42 hero` (with `N=30`) flies to a view and reports how much each frame changes. Expect a smooth rise and fall, with no spikes.
- `node tools/walk.mjs` walks 13 routes, including stairs and the tunnel.
- `node tools/export.mjs out model:3dm model:dwg long,pUp:pdf` writes the files the Export panel would save.

Without a graphics card each lighting sample takes one to three seconds, so keep sample counts low and split runs.

## Traps
- `vite.config.ts` patches the DWG writer (a linear search stalls on large models) and keeps class names (the DXF writer looks them up). Do not remove either.
- The DWG library's polyface mesh and 3D polyline write broken files. The model is written as 3D faces, contours as light polylines.
- A hatch with touching holes fills wrongly in some CAD programs. `holeless()` splits regions first.
- Overlapping holes in one wall break its triangulation.
- After changing geometry, regenerate `public/thumbs`.

## Documents
Keep RESEARCH, SOURCES, DIMENSIONS, ASSUMPTIONS, MODEL_STATUS, VALIDATION, ROADMAP and CHANGELOG current with the model. Only record a check in VALIDATION.md if it was done.
