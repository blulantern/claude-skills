# Vector / wireframe imagery as the CAD base (Phase 1c)

**Read this whenever the sources include vector drawings, a wireframe or mesh render, an edge-loop render, or a
"vector model" image of the vehicle**, even when only one view has it. It was written after the Cadillac Escalade IQ
build (2026-10-29 to 11-02). That build had a full wireframe set, but used it mostly as a check on the photos. The user
then had to ask region by region ("reanalyse the side curves using the vectors", "update the rear ... using the curves
of the vectors"), and each pass found shape the first build had missed.

How to read the line cues themselves (isoparms versus creases, the sign of a relief, camera registration) is covered in
the `vehicle-photo-measurement` skill, `references/vector-imagery.md`.

## Why vector imagery outranks shaded photos for form
A shaded photo shows the shape only indirectly, through reflections and silhouettes. A wireframe draws the surface's own
structure:

- **Loop spacing is curvature.** Loops bunch where the surface turns tightly (a nose roll, a crease, a wheel-arch lip)
  and spread out on flat panels. So the spacing on the hood's leading edge gives the roll radius, which no silhouette
  shows.
- **Loop direction is flow.** Loops run along the panel's main curvature, so they show where a crease starts, splays,
  fades, or turns a corner.
- **Doubled or tripled loops are hold edges.** On subdivision meshes, a crease, a shut line or a crisp feature line is
  held by 2–3 tightly spaced parallel loops. A single isolated loop is just topology.
- **Seams and openings are closed loops.** Lamp, grille, vent, badge and glass outlines are drawn exactly, including the
  parts a photo loses in black-on-black.
- **Sections are visible.** A loop that crosses the car at one station (a door shut line, a pillar edge) is the true
  body section at that station. Lifted on its station plane, it gives the shoulder, tumblehome and tuck, which the side
  silhouette can't.

So the rule is: **the vector is the primary source for curves, grooves, creases and detail outlines.** Photos confirm
paint, finish, lamp graphics and trim, and give the sign of a relief where the vector is ambiguous. Published dimensions
fix the envelope: a third-party asset can be off-scale (the Escalade asset was about 5% narrow), so keep its shapes and
rescale them to the published numbers.

## Caveats (what vector imagery cannot tell you)
| Caveat | Guard |
|---|---|
| **Sign of a relief**: a line pair can be a raised panel or a groove | Read the shaded render from the same camera (grey/white/wireframe triplets are common), or the photo highlights. The Escalade hood centre was first modelled as an indent; the shaded pair showed it stood proud. |
| **Isoparms are not features**: evenly spaced loops on a smooth panel are mesh topology | Model a feature only where loops bunch, double or change direction, or where a photo shows a highlight break. |
| **Depth along the ray**: one view gives a 2D curve | Lift it on a known plane (station X, centreline, the lamp face) or ray it to the built skin; cross-check in a second view. Lateral lifts carry the camera error (±60 mm on the Escalade). Take shapes and heights from the lift, and widths from near-orthographic end views. |
| **Variant and trim**: the asset may be a different trim (Sport vs Luxury, a concept, an earlier year) | Compare its grille, bumpers, lamps and wheels against photos of the target trim. Model the other trim as a part variant rather than mixing the two. |
| **Asset simplifications**: badges, lamp internals and lettering are often blobs or missing | Take these from close-up photos (Phase 0 asks for them). Read lettering at 8× or more. |
| **Scale and proportion**: some assets are off-scale or stretched | Keep the published envelope and normalise the lifted shapes into it. |

## Sequence (do this before writing the skin generator)
1. **Inventory.** List every vector or wireframe image with its view, and whether a shaded or photo twin shares its
   camera. Record the list in `ingest/views.md`.
2. **Register cameras.** Recover each view's camera from 7–12 landmarks (vehicle-photo-measurement step 3). Long-lens
   views need seeded PnP. Near-orthographic end and top views get a px→mm scale from the published width, with the
   centre column and ground row (`ingest/px-scales.json`).
3. **Trace loops** (`gen/trace_views.py`-style). Per view, extract the dark-line chains and classify each one as:
   - a **seam** (closed loop or shut line);
   - a **character line or crease** (bunched or doubled loops, or a highlight break in the twin);
   - an **outline** (lamp, grille, vent, glass, badge);
   - **flow** (isoparm), which you don't model, but which gives curvature direction.

   Store the classified loops in `ingest/wireframe-lines.json`.
4. **Form map, region by region.** Write a section per region into `ingest/reference-brief.md`, using
   `references/region-passes.md` for the order. Per region, record:
   - every loop and its class;
   - where creases start and end;
   - **spacing at both ends** (creases that splay make a trapezoid; on the Escalade hood, |w| went from 335 to 575);
   - the relief sign from the shaded twin;
   - the loop density at each roll (which gives the radius);
   - the section loops to lift.

   This is the checklist the user would otherwise have to ask for region by region.
5. **Lift.** Lift section loops on their station planes and character lines on the skin. Set provenance `wireframe`
   with a confidence (lift rms, plus the camera error). Use `gen/wire_lift.py` → `gen/wire_lines.json`.
6. **Drive the generators from the lifts.**
   - Sections go to the loft (`outline_sections`, or `roof_half` / `belt_half` / `plan_half` tables, faired to C1).
   - Creases go to `sculpt.top_regions` with `poly_top` mirrored across w = 0.
   - Seams go to zones.
   - Outlines go to components.

   Never loft directly from a raw raster trace: fair it first.
7. **Overlay check.** After every sweep, compare the model's edges against the vector in the same camera
   (`compare_views.py`, with cyan model edges over the wireframe). The loops should land on the model's creases, seams
   and outlines, not just its silhouette. Log the result per region in `reports/visual-review.md`.

## Done when
For every region of the form map, the model shows each modelled loop in the overlay. Each one has the right sign,
spacing at both ends, and roll radius. Any deviation is logged with its cause, for example "asset is Sport, target is
Luxury", or "hidden in every view".

## Full-wireframe track: reconstruct first, never loft from traces (added 2026-11-03, DB12 Volante S)
When the vector imagery outlines the **whole car from several viewpoints** (3/4 views on both sides, ideally an elevated
view, plus near-orthographic side, front, rear and plan renders of the same asset), the true form can be *measured*. A
loft from 2D traces plus a few lifted sections is the wrong tool. On the DB12 that loft scored a painted-body IoU of
only 0.53–0.74 against the sources, and the user had to point out three times that the overlays were off ("every single
red line is off"; "more exact, truly mapping to the true form"). Do this from the start:

1. **Calibrate every viewpoint precisely before any geometry.**
   - Solve all cameras together (bundle adjustment) on 15–25 landmarks seen in several views: wheel centres and contact
     patches, both mirror tips, badges, lamp tips, exhaust centres, splitter corners, screen-header corners, door-handle
     ends.
   - Read them on zoomed tiles (`gen/lm_tiles.py`: 3×, 10 px grid). Target rms < 5 px in every view.
   - Shaded twins share their wireframe's camera; register them with `gen/twins.py`.
2. **Work in the asset's own frame, then scale.** Leave the landmark 3D positions free in the bundle adjustment and fix
   only the gauge (the wheelbase). The asset's own proportions then come out of the solve (the DB12 asset was 1.4–3 %
   smaller than published). Normalise to the published envelope only when the spec tables are written. Cameras fitted to
   published-dimension landmarks project the model outside the asset's silhouette on every side.
3. **Carve the station sections from all calibrated silhouettes** (visual hull; the plan, elevated and 3/4 views cut
   what the end views cannot). Drive the skin with `body_shell.outline_sections`. Never use an end-view silhouette as a
   body section: below the belt it is the tyres, and at mid-height it is the haunch over the wheel.
4. **Triangulate the concave forms** (creases, scoops, undercuts, grille lips) from the wireframe lines seen in 2+
   views. Apply them as sculpt on the hull loft.
5. **Gate every view:**
   - align the model render to the source's **painted-body mask** with a 2D similarity first (`gen/overlay.py`);
   - IoU > 0.95 per view, with a residual map;
   - only then read shape differences;
   - say in every overlay that red is the **model's** outline, not a reference.

### Pitfalls met (DB12)
| Pitfall | Cost | Guard |
|---|---|---|
| Spec frame is left-handed (+Z = vehicle-left); OpenCV PnP assumes right-handed | camera solved behind the car, rms 78 px | fit in (X, Y, −Z); convert back |
| Near/far labels swapped in a 3/4 view (the near mirror is the one above the near door) | rms 253 px | label each landmark by the part next to it, not by image side |
| Overlay drawn without the silhouette alignment | the user read the model's outline as a wrong reference; all red lines off | align on the paint mask first, report the IoU, label the colours |
| Single section profile for a waisted car | slab sides, then banding when stations were added raw | `section_profile.by_u` with smoothing, or (better) hull `outline_sections` |
| Shape differences fixed one at a time from overlays | slow convergence; the user had to drive the queue | keep `reports/shape-queue.md` from the first overlay: every measured difference, its evidence, cause, fix, status |

### Full-wireframe track, step 3b: measure the surface by photo-consistency (added 2026-11-03, DB12)
The visual hull is an upper bound everywhere: it bulges on the lower sides, **and on the top**. With 3/4 and plan views
only, the hull over-crowned the DB12's bonnet and deck by a median of 48 mm. The wireframe lines are the asset's mesh
drawn on its surface, a dense high-contrast pattern, so with bundle-adjusted cameras the surface itself can be measured:
- from each hull surface point, search inward along the normal; score tangent-plane patches projected into every view
  that sees the point (NCC); keep unique peaks (`gen/mvs.py`);
- drop search-limit hits and points inconsistent with their neighbourhood (`gen/mvs_clean.py`).

DB12 result: a median error of +0.3 mm against independently triangulated shut lines, 19 mm per-point spread (sections
average hundreds of points). Anonymous-loop plane searches alias on a regular mesh: use named curves (epipolar
triangulation) or patch photo-consistency, never "find the plane of this mesh line".

### Full-wireframe track, step 3c: make the hull exact before lofting from it (added 2026-11-03, DB12 sweep 13)
A hull that "reprojects at IoU 0.95" can still be 40–140 mm wrong locally: IoU hides thin errors. Gate in **both
directions**: model contour outside the source (camera rms + 1 px), and source body-paint edge outside the model. Then,
for every misfit, find the view that causes it **before** changing anything. Project candidate points (and their
mirror images) into each view and list the views that reject them. Every DB12 fix below came from that attribution.

| Defect | Symptom | Fix |
|---|---|---|
| Grid shorter than the car | 20 % of skin vertices outside the hull at the nose | grid bounds from the BA nose / tail landmarks + margin |
| **Mirror shadow** | doors 40–60 mm wide at the mirror X; no view can carve under the mirror head | bridge the plan mask's body edge across the mirror band (mirrors are components) |
| **Perspective asymmetry** | the side camera carves its near corners, nothing carves the far ones (10 : 1) | the car is symmetric: hull ∩ mirror image |
| Mask dilation with bundle-adjusted cameras | every edge only one view carves sits at the dilation + half a voxel outside | no dilation; 5 mm voxels; sub-voxel contour at 0.5 |
| Shaded-twin threshold drops studio highlights at the paint / background edge | a bright crown cut 10–25 px short | add the wireframe's own silhouette pixels near the twin's edge |
| **Oblique camera extrapolated past its landmarks** | rear 3/4s (landmarks to the front axle) cut the front corners 100 mm narrower than the plan / front 3/4s agree | each 3/4 view carves, and is gated, only inside its landmark X span (margin 0); better: add far-end landmarks |
| Bottom table from the side trace | chin 30 px below the front render | bound the bottom by the hull's centre-band floor (outer corners hide behind the tyres) |
| Broad end face read on centreline rays | tail ~60 mm long (its side silhouette is the near corners) | bound the end anchor by the hull |
| Convex sculpt on a measured loft | bonnet dome stacked +7–9 mm on the hull's own dome | in outline mode keep only concave sculpt (channels, scoops) |
| Gate camera / mask artefacts | plan read 67 % outside (tilted BA plan camera); front counted mask holes | straight-down gate camera from the ortho mapping; fill source silhouette holes |

What a correct hull still cannot give: the surface **between** silhouettes. Tops and decks carved by few views are
cone-intersection facets, which gloss paint shows as crumples. The gate passes, but the shaded render does not. Look at a
gloss render before reporting a hull loft, and take the surface between outlines from step 3b and the section loops.
