# Reference-model track and the outline loft

Use this when a 3D model of the same car is available (GLB, or FBX/OBJ converted to GLB).

**First use it as a calibration standard.** The default goal is to build cars from photos alone. A reference's lasting value is what it teaches about reading photos: run the `vehicle-photo-measurement` calibration (`cue_calibration.py`, `photo_vs_ref.py`) and add normalised rules to its cue dictionary before anything else. The loft-from-reference path below is a **car-specific option**. Use it only when the user wants this car to match the reference, and label those numbers `reference_measured`. The measurement and validation steps live in the `vehicle-photo-measurement` skill (`references/reference-model.md` there); this page covers how the pipeline consumes the result.

## Why
On the 911 GT3, a skin lofted from photo tables (one front-view section profile × plan, plus sculpts) matched the photo silhouettes to about 0.88 IoU. Its cross-sections were still 50–250 mm wrong at some stations: shoulder roll, tumblehome, tail rounding, and a windshield base 208 mm too far back. Sliced sections from a validated reference fixed all of it in one step. The section overlay (`plot_sections.py`) went from visibly different to coincident.

## Outline loft (`body_shell.outline_sections`)
- **Data:** `[{u, pts: [[z, y], ...]}]`, left half, ordered bottom-outer → up the side → over the shoulder → across the top to the centreline (z = 0). About 200 points per station; stations every 20 mm. Produced by `ref_slice.py` + `ref_tables.py`.
- **Builder** (`tools/lib/body-shell.mjs`):
  - Each station is resampled to 240 points by arc length, and a station between two measured ones blends them point for point.
  - **Lower ring:** the bottom, well and arch segments are as before; side and shoulder rows follow the outline from the arch top (`ya`). Then:
    - inside the cabin cavity, they stop at the belt, run level to `inner_half`, and continue into the cavity walls and floor;
    - inside the greenhouse range but outside the cavity, they stop at the belt and the top runs level to the centre, hidden under the glass;
    - elsewhere, side + shoulder + top + cavity rows follow the outline to the centreline.
  - **Greenhouse ring:** follows the outline from the belt crossing to the centreline.
  - `side(y)` = the outline's outer crossing at height y, so the arches and well stay consistent.
  - **Disabled in outline mode:** sculpt tables (arches, regions, top_regions) and the corner wrap and plan bulge of the end reliefs. The sections already contain those shapes. The end reliefs still shape the end caps.
  - **Still used:** zones, relief regions (pockets, recesses), seams and caps.
- **Greenhouse start:** take it from the reference, the u where the centreline top leaves the cowl level. That was u 1360 on the 911, over the rear of the front tyre.
- **Density:** the outline loft is denser than a table loft. With 2 mm zone refinement and 10 mm stations the 911 skin reached 9.6 M triangles and ran Node out of memory (default heap). Use 4 mm refinement and 12 mm stations, or raise `--max-old-space-size`.

## Components from the reference
Measure lamp lenses, tail glass, mirrors, wing, badges and wheels on the reference by material plus region (`photo_vs_ref.py`), and prefer those numbers where the photo method is weak (see the photo-measurement skill's observability table). Keep photo values where the reference is a different model year or variant.

## Licensing
Treat a downloaded reference (Sketchfab, game extraction) as a measurement source. Record its provenance, and don't ship its meshes or textures in the GLB unless the licence allows it.
