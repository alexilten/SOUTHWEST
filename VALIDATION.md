# Validation

Checks actually done, December 27, 2026, in Chromium with software graphics.

## Looked at
- Views: hero, aerial, facade, tower, courtyard, context, arrival, relief, site plan, four elevations, long, cross and street-to-tower sections, axonometric, exploded, plans of the lower, main and mezzanine levels.
- Eye level: street portal, tunnel, entry terrace, entrance hall, upper lobby, Sprague Hall, Plains Hall, two Caracol rooms, Torrance Tower, courtyard.
- All six display modes. Phone at 390 x 844, tablet at 820 x 1180, desktop panels.
- Compared against the 2004 drawings, the laser survey, photographs and the interior scan. Corrections are in CHANGELOG.md.

## Ran
- 13 walking routes, including stairs, tunnel and spiral stair, without falling through or getting stuck.
- The arrival film plays from the street to the courtyard and hands back control.
- Measuring returns the distance between picked points.
- Export: Rhino 9 files read back with McNeel's library, every object valid. DWG read with LibreDWG and DXF with ezdxf, no errors, entity counts match. The NURBS model has 2,398 polysurfaces, all valid and closed, and its surface area and volume agree with the mesh on every layer (within 0.4 and 0.6 percent). PDF, DWG and DXF pages rendered and looked at.
- Hosted page: loads, and the Rhino export reaches the save prompt, in a local copy of the claude.ai viewer.

- Settling: frame-to-frame change while a view comes to rest rises and falls smoothly, with no spikes (average change never above 1 of 255 at 480 x 300). Moving and resting pictures compared at the main view, courtyard and Sprague Hall.

## Not checked
- Opening exports in Rhino or AutoCAD themselves.
- Frame rate on real graphics hardware, and Safari or Firefox.
- Physical phones and tablets.
- Any dimension on site. No one has measured the building for this model.
