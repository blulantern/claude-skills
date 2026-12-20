# Lessons learned (Rivian R1T build)

These are real failures from the first build, with how each was caught and fixed. Check for them early.
Most were invisible in tests and only showed up when the render was **looked at**.

## Ingest
- **Blueprints are illustrative and not drawn to one scale.** In the R1T DWG, every view had its own per-axis
  scale (1.08 to 1.31 drawing units per mm), and labelled text overrode the measured DIMENSION values. So:
  - Scale each view from its *own* labels (`extract-dwg.mjs` does this).
  - Treat unlabelled measurements as lower confidence.
  - When a measured value (e.g. wheelbase 3591) disagrees with a public spec (3450) by more than 2%, use the public spec and remap profiles piecewise between anchors (front tip, front axle, rear axle, rear tip) with `blueprint.x_anchors_side_u`. Log the decision in `assumptions`.
- **View handedness is easy to get backwards.**
  - Front view: sheet-right = vehicle-left.
  - Rear view: sheet-left = vehicle-left.
  - Plan view with the nose at sheet-left: sheet-bottom = vehicle-left.
  - Side view with the nose at sheet-left: you are looking at the vehicle's left side.
- Use `tools/ingest/grid-view.mjs` to render a mm grid over a view region, then read coordinates for doors, windows, lamps, handles and arches. Probing line heights at chosen stations (intersect polylines with a vertical line) gives precise values for the bottom, belt, rail and roof tables.
- A source PDF can describe a *different* vehicle (the R2 guide for an R1T). Use it only for the taxonomy (material classes, legend colours sampled from the page PNG) and tag the result `analogy_*` with low confidence.

## Coordinate system
- **+X forward, +Y up, +Z left is a left-handed frame.** Building in it and exporting with only a rotation mirrors the vehicle: the driver ends up on the right. The fix in `assemble.mjs` is a single deliberate reflection on `VEHICLE_ROOT`, `rotY(-90deg) * scale(1,1,-1)`, giving glTF = (Z, Y, X)/1000. Spec points and axes then stay valid inside the root. Verify with the interior driver camera: the centre display should be on the driver's right in an LHD vehicle.

## Body shell (`body-shell.mjs`)
- **Winding.** After any change to ring order, run a per-zone "outward %" check: the sum of triangle normals compared with the direction from the body centre. Inverted lofts render as "missing" panels, because you see the black inner parts (frunk liner, door cards) through them.
- **MeshBVH reorders triangles**, so `faceIndex` is not stable. Store lookup data (e.g. zone id) as a per-vertex attribute and read it through `hit.face.a`.
- **Collapsed segments.** Segments that collapse where they don't apply (cavity wall and floor outside the cabin and bed) must be reclassified as the surface they become (`top`). Otherwise the hood centre gets the carpet material.
- **End caps.**
  - Triangulate in 2D.
  - Clip the cap into cells at the zone break lines (`body_shell.cap_breaks`) so boundaries are straight.
  - Use longest-edge bisection, not 4-way subdivision; skinny triangles explode the count (97k vs 16k).
  - Orient caps by the *summed* normal.
- **Stair-stepped boundaries.** Horizontal zone boundaries step unless ring rows sit on them (`side_breaks_v`). Vertical boundaries are hidden under the projected seam ribbons.
- **Seam ribbons.** Break a ribbon whenever consecutive ray hits jump in depth (more than about 60 mm), or it will bridge the windshield to the cab back. Wind each ribbon to face the surface normal.

## Features and parts
- Projected features (lamps, plates, grilles) need **interior vertices** that are raycast onto the surface. A face triangulated only from its outline spans the surface flat and the body pokes through. Use the snapped-grid face in `builders.mjs`.
- Limit feature rays to a maximum depth behind the outermost surface for that view (`max_depth`). Otherwise a rear-view ray that passes under the bumper lands on a wheel well.
- Body-in-white sweep paths must sit 50-100 mm inside the skin. Check them in the front, side and rear ortho renders.
- Anything mirrored must be baked into geometry (`mirrorObject`). Do not use negative scales per part. The single root reflection is the only exception.
- Validation bounding boxes must be exact (`setFromObject(o, true)`) for rotated meshes, and the symmetry check must ignore seam ribbons.

## Process
- Build an L1 shell with zone colours first (one material per zone) and render front-3q, rear-3q and the orthographic side view before adding any parts. It is the fastest way to spot classification mistakes.
- Rebuilds take about 3 s once the OpenSCAD outputs are cached, so iterate in small steps and re-render each time.

## Second pass: realism (sculpting, glass, lamps, interior)
- **Character lines are shape, not ink.** Blueprint lines around arches and along the doors describe surface changes. Use `tools/ingest/chain-curves.mjs` (`arch <cu> <cv>` / `box ...`) to chain polylines into curves. Feed them to `body_shell.sculpt`:
  - `arches`: `opening` / `flare_edge` / `outer`, plus `amount`, `lip_proud`.
  - `regions` with `below_line` / `offset` / `ramp` for crease-and-tuck surfaces.
  - Sculpt curves are removed from seam projection automatically. Keep seams only for real panel gaps.
- **The plan envelope already contains the flares.** Pull the surrounding surface *in* rather than pushing the flare out. Otherwise overall width fails validation.
- **Whole openings are glass.** Zone the full daylight opening as glass. Make frames thin gloss-black surrounds (`exterior_trim`), not painted bands. Cover visible body-in-white with interior pillar and roof-rail trims.
- **Real lamps are stacks of layers:**
  - housing, metallised reflector, emitters (one material per *function*: `mat-lamp-drl|low|turn|fog|tail|brake|reverse`, each with a `lamp` block), bezel ring (`hole_size`), thin lens.
  - The lens should be a thin cover: `sink: -(depth-2.5)`. Use opacity rather than transmission; a transmissive slab hides everything behind it.
  - `spec.lamp_sources` gives the viewer real spot and point lights.
  - Keep amber and red emissive intensity low (≤2.2), because ACES tone mapping shifts them towards yellow.
- **Interior packaging comes from photos.** Scale from known objects: wheel about 370 mm, a 15.6 in screen, seat about 540 mm. Check with the interior-driver camera, with the eye about 650-700 mm above the seat H-point. Seats that are too low make the dash look like a wall.
- **Customization is data.** `spec.options.material_slots` (`default` + `choices`) makes any material swappable in the viewer. Give every trim family its own material id: wood, metal accent, cladding, grille, brightwork, wheels.
- **Grilles** use the `grille` builder: hex cells raycast onto the fascia, a recessed backing and a gloss surround. Check the front-3q view against a photo.

## Winding check snippet (run after any loft change)
```js
// per zone: % of triangles whose normal points away from the body centre
for (const [z, p] of shell.zones) { let out = 0, n = 0;
  for (let t = 0; t < p.length; t += 9) { const u=[p[t+3]-p[t],p[t+4]-p[t+1],p[t+5]-p[t+2]], v=[p[t+6]-p[t],p[t+7]-p[t+1],p[t+8]-p[t+2]];
    const N=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]; const c=[(p[t]+p[t+3]+p[t+6])/3+1800,(p[t+1]+p[t+4]+p[t+7])/3-900,(p[t+2]+p[t+5]+p[t+8])/3];
    if (N[0]*c[0]+N[1]*c[1]+N[2]*c[2] > 0) out++; n++; }
  console.log(z, Math.round(100*out/n)); }   // painted panels must be ~100 (cavity/liner zones face inward by design)
```

## Third pass (separate pieces, lights, front relief, accessories)
- **Front-end relief** must use one offset function for both the cap and the corner rings (`noseOffset`). The cap's base plane is the *un-relieved* station X. Applying the offset twice made the walls and the hood ridge.
- **Plan curvature** (`plan_bulge`) belongs on the fascia only. Fade it out above the light bar, or the hood forms a beak.
- **After any change to the nose,** check that the bumper beam, front rails and nodes stay inside the skin.
- **Black lip bands** cut by diagonal zone polygons look jagged. Prefer painted flares, and put joints on station-aligned lines with a shut-line part.
- **Per-piece slots** need a `parts` allow-list. Material-keyed slots recolour everything sharing the material (liners, the dash lip, the steering wheel).
- **Accessories** need real builders and `category: 'accessory'`, and must be excluded from stock dimension gates.
- **Light sources** come from emitter geometry and are parented to the lamp node. Use spot glows, not point lights, which leak through the body.

## Fourth pass: surface quality (BMW i7/XM, 2026-10-09)
- "Lumpy" bodies came from the loft, not the triangle count: piecewise-linear envelope tables (slope break at every vertex), a raster plan trace with 5 mm pixel steps, a hard step in the section profile (`below` scale), sculpt regions that switched on at a fixed u, unweighted vertex normals over refinement slivers, and per-panel normals at every shut line. Fix with `body_shell.fairing` (see exterior-surfacing.md 7), not with more stations.
- Diagonal crisp features (arch lips) alias on the station grid; widen the transition and keep rows smooth along u.
- A door cut that coincides with a sculpt curve is still a real gap: keep it via `keep_near`.
- Zebra renders (`tools/inspect/surface.mjs`) find in minutes what the studio renders hide.

## Fifth pass: part-by-part build (Mercedes-AMG GT 43 X290, 2026-10-09)
- **Validation passing is not "done".** 33/33 gates passed while seats, pillars and rails poked through the skin, the hood half-opened, the rear star floated and door frames stayed put. The gates now added (clearance, attachment, closure envelope, empty parts, simple polygons, template placeholders) caught nine further defects on their first run. Keep adding a gate whenever a user finds a class of defect.
- **Self-intersecting zone polygons fail silently.** Concatenating a chain that spans both sides of the car (the cowl, top chain 26) with a half-width polygon folded it over itself, and the even-odd test dropped part of the hood. Cut centreline-spanning chains at w = 0. Order chains centre → outer → up.
- **Outline extremes are not surfaces.** The rear-most outline point at a height can be a spoiler lip 85 mm behind the panel. Place badges and lamps with `transform.snap` (ray onto the built skin).
- **Clamp members by half-section, not centreline.** `inside(path, margin)` on a 150 mm sill still left 75 mm outside. Use `margin + max(section)/2`. Keep members out of the wheel wells.
- **The seat builder's `position` is the seat base,** not the H-point. Using the H-point raised seats about 185 mm, into the roof.
- **Wheel liners are inner surfaces.** Clearance against them flags carpet and door cards beside the rear wheelhouse. Test hidden parts against the outer shell only.
- **The viewer loads `.min.glb`.** Export after every build that you will render (render.mjs now falls back to the full GLB when `.min` is stale).
- **glTF image V runs from the top.** Plane UVs from three.js must be flipped for decals (built into `image_panel`).
- **Third-party drawings show a sibling variant.** The dimensions.com art was the GT 63: apron, intakes, diffuser, tailpipes, vents and wheels all needed photo overrides. Write the difference list on day one.
- **Raw traced chains carry kinks.** Fit character lines (least squares, degree 2) before using them as pinned sculpt rows.
- **The zebra probe shows high-frequency noise at very high loft density**, even with sculpting off and on other builds. Judge smoothness from gloss renders at matched angles. Use zebra for kinks at creases, not for fine noise.
- **Operations.**
  - First OpenSCAD runs of a full mechanical set take about 10 to 13 minutes: keep `$fn` ≤ 64, cache, and don't restart builds.
  - `pkill -f "<pattern>"` also matches the calling shell. Use `pgrep` + kill with a self-PID check.
  - Close Playwright MCP browsers after scraping.
  - Run heavy steps one at a time: background watchers were killed under memory pressure on a 15 GB machine.

## Sixth pass: photo-only build, comparative sweeps, reverse-engineering calibration (Porsche 911 GT3 992.2, 2026-10-10)
- **Same-camera multi-colour renders are a measuring instrument.** |white − black| per pixel isolates paint exactly. Thin dark ridges inside the paint are shut lines. A pixel bright in both colours is a reflection: mask it out of every score.
- **Recover a camera for every photo before measuring.** Near-orthographic scaling put the headlamp 37 mm high and the mirror 92 mm narrow; rays through recovered cameras to the feature's own depth plane land within 10–20 mm. High or aerial views need seeded PnP (the unseeded solve lands under the ground). A wrong left/right labelling shows as rms > 50 px.
- **Know what a view cannot see.** The windshield base is hidden behind the fender crest in a side view; it was 208 mm late, which pushed the roof front 80–110 mm low and flattened the windshield. The side roof edge is the camera-side tangent about 270 mm off the centreline. Use the cue dictionary in the `vehicle-photo-measurement` skill.
- **One shared section profile × plan cannot make a 911.** Shoulder roll, tumblehome and tail rounding vary by station. Silhouette fits compensate in the wrong place (they over-widened the glass by 30%). Use per-station sections: the outline loft from a reference, or highlight/3/4-view section cues.
- **Outline loft from sliced sections:** slice per station with an angular envelope, then smooth **as one surface**, r(θ, u) on a common angular grid with Gaussian smoothing along u (about 60 mm) and θ (about 1°). Independently cleaned stations rippled into vertical striations visible in dark paint.
- **The cabin cavity must stay inside the measured tumblehome:** `inner_half = min(cavity, belt-crossing z − 40)`. Otherwise the carpet and door cards poke out.
- **Zone order matters more in outline mode.** Real lofts produce triangles where table lofts left collapsed rows: claim specific zones (louvres, tail band) before generic ones, and give derived panels `optional` or explicit surround polygons.
- **Sweeps must stop on a failed build.** Two sweeps scored stale GLBs after the build threw; `sweep.sh` now exits.
- **Density versus memory:** the outline loft at 2 mm refinement and 10 mm stations reached 9.6 M skin and 16.5 M total triangles and ran Node out of its default heap. Use `--max-old-space-size=11000`, 4 mm refinement, 12 mm stations, and run heavy steps one at a time.
- **Smooth every sculpt table (C1).** Piecewise-linear `profile`/`offset_by_u`/`scale_by_u` tables showed as zebra blotches across the bonnet; a 15 mm wobble over 300 mm in a traced crest rippled the whole lid. Fit the crown behind the lamps with a smooth curve.
- **Don't stack sculpt regions onto a traced crest** (centre panels, nostril lips, brows). Each blend edge reads as a groove or hill. The 911 lid is one continuous section that slopes into the vents and rolls into conical lamp pods.
- **`pkill -f <pattern>` matched the calling shell twice.** Use `pgrep` with a self-PID check.

## Seventh pass: "dent-looking" curves on a reference-sectioned skin (911 GT3)
The user saw ripples on the hood, a distorted windshield and dents on the doors and rear bumper. Zebra renders (`tools/inspect/surface.mjs --mode zebra`) located each one; the causes and fixes were:
1. **Sparse slices of big triangles.** The reference windshield is a few large triangles. Keeping only the two edge crossings per triangle left most 1-degree envelope bins empty, so the envelope fell through to the dashboard. That made the windshield dent and station-to-station jitter everywhere. **Fix:** sample every cut segment every 4 mm (`ref_slice.py`). Cabin roughness dropped from 33 mm to 0.6 mm.
2. **Linear blending between stations.** This kinks the surface at every measured station, which shows as jagged zebra lines. **Fix:** Catmull-Rom between stations, plus a light gaussian on each resampled point's path along u (`outline_smooth_stations`, generic in `body-shell.mjs`).
3. **Noise vs shape.** A plain gaussian on r(theta, u) moved real shape by 20-90 mm (arches, glass corners, features sliding in angle). **Fix:** soft thresholding. Remove only the part of the difference to a strongly smoothed surface that lies within plus or minus t (1.5-3 mm). Ripples go; nothing moves more than t. The same idea, applied as a height field Y(u, z), fairs the lid, roof and deck.
4. **End faces.** A constant-u slice runs almost parallel to the nose and tail faces, so those sections crumple. **Fix:** rebuild them as contours of a smoothed depth map (rasterised sections, or the rearmost reference-skin point per cell for the last centimetres). Blend into the normal sections over 100 mm. Carry the loft to within 5 mm of the true tail, so the flat end cap is small and at the right depth.
5. **Holes in the reference.** Skipping the plate material left a pit; the slices fell into it and the body-in-white beam poked through. **Fix:** keep flat inserts (plates) in the skin, and re-check BIW clearance after every skin change. Morphological closing of the depth map removes narrow pits (narrower than 180 mm) that the real car doesn't have.
6. **Photo-era reliefs** (shallow steps, recesses) stacked on reference sections create patches. Remove a relief once the sections carry the shape. The same goes for local pinches added only to raise a photo score: a 35 mm corner pinch for an outlet slot made a visible fold.
Gate: before scoring, look at zebra renders of the hood, side-graze, front-3q, rear-3q and tail-low. A part that scores well but shows rings in zebra is not done.

## Eighth pass: smoothing that ate real shape (sweeps 27-31)
- **u-smoothing blurs cut-outs into solid body.** A gaussian along u (sigma ~60 mm) on the section radii bled the front wheel-arch cut-out ~100 mm into the bumper corner ahead of it; the tyre showed through in the front view (tyre score 0.67 -> 0.93 after the fix). Keep theta-only smoothing where the u-smoothed surface moved IN by more than a few mm, restricted to below the crest. An unrestricted |difference| test brings back blotchy zebra on hoods and fenders.
- **Depth-map end faces: contour at the midpoint level.** A depth map holding "most extreme station containing each cell" has section u's boundary halfway to the next station outward; contouring at level u traces the neighbour and shrinks the side walls 10-40 mm. Extend the outermost depth laterally (not downward) before blurring, or the constant background drags the walls in too.
- **A colour zone can't make a recess.** Rear-facing slots with a painted fin outboard (911 rear outlets) read black from behind and paint from the side on the same skin points; only a real stepped recess satisfies both views.
- **Unzoned openings stay painted.** A pocket relief without a matching black zone (mesh under the ducktail lip) and a deep recess the outer-envelope slicer filled in (dark band above the lip, 350-500 mm deep on the reference) both scored as paint. Zone them from the photo (pix2plane rows) and check the reference materials per height.

## Ninth pass: a recess the loft rounded away (sweeps 32-38)
- **Symptom:** a rear-facing outlet slot beside a painted fin. A colour zone on the loft's slanted corner (normal only ~40% rearward) was black in the side photo and paint in the rear photo. No colour rule satisfies both.
- **A facing filter alone (`nx` on a zone rule) is not enough** when the lofted surface never actually faces the view: the reference envelope keeps the fin's outer edge and smooths the slot away, so the corner is a slant and nothing reaches nx <= -0.5.
- **Fix: relief `to_u`** flattens the region onto the plane u = to_u, moving points only outward along the view axis. The slant becomes a face square to the view, and the blend band at the outline becomes a wall parallel to X: the fin. Rules for it:
  - Put the colour-zone outline 1-2 mm inside the relief outline with blend ~3 mm, so the wall stays paint.
  - Start `u_min` ahead of where the skin first enters the outline. Otherwise the u-ramp, not the outline, builds a long wall, and it is coloured like the slot.
  - Gate the flattening by facing (`min_nx`), or arch lips inside the outline get dragged into spikes.
  - Pick to_u where the inboard edge of the slot already lies on the skin (no step). Pushing the face further back helps the near-side 3/4 view but makes the face stick out on the far corner, where the real bumper hides the slot.
- **Read the slot position at the plane you will build on** (`pix2plane rear X=<to_u plane>`). The earlier outline read on the old slanted surface was 25 mm too far outboard.

## Tenth pass: placement errors that only one view shows (sweeps 39-44)
- **Lamps on the wrong surface:** the CHMSL had been put on the visible lip below the real one. A rear-view `surface_feature` ray takes the first surface at that height, so read the lamp's height with pix2plane and check it against the reference's material regions.
- **Glass outlines:** read the zone edges where the photo's glass texture (defroster wires, reflections) ends, using pix2skin on the rear view. Moving the rear-glass top edge 60 mm forward and its sides out to the pylons took the roof panel from 0.82 to 0.90 and the C-pillar from 0.60 to 0.73.
- **Wing endplates are blades, not slabs:** the rear view shows the lean and the span over the endplate tops. `ep_lean` (aero.scad) shears each endplate outward below its top edge.
- **Don't refit a camera on a feature whose shape you haven't confirmed:** adding an endplate corner as a landmark pulled the rear-wheel residual from 6 px to 24 px. The endplate shape was wrong, not the camera.
- **Shell hygiene:** an `until ! pgrep -f "sweep.sh sNN"` waiter matches its own command line and never exits. Use `pgrep -f "[s]weep.sh sNN"`.

## Eleventh pass: mirror head and wing section (sweeps 45-49)
- **A dark blob below a mirror in the side photo isn't necessarily the foot:** the 3/4 views put the real foot ~65 mm inboard, at the window base. To find a part's sideways position, combine the two 3/4 views: the sign of each camera's image-x axis turns opposite pixel offsets into the same direction.
- **Two-tone shells (painted rear / black nose):** check every view before painting part of a shell. The painted rear strip showed under the black nose in the front view and below the glass in the rear view, and cost more than it gained from the side.
- **Wing thickness from the rear view:** the camera sits below the wing, so the rear view sees the underside directly. A main plane 25 mm too deep scored 0.65; thinning it from 50 to 38 mm took it to 0.68.

## Twelfth pass: the ducktail was the wing (sweeps 50-51)
- **Symptom:** the ducktail lip looked too big, with its rear face at the wrong angle. Centreline slices showed a 140 mm hump (peak Y 1066 at u 4280) where the reference and side photo have a flat deck at ~885-905 and a short lip at u ~4440.
- **Cause:** the slicer kept the outermost point per 1-degree bin, and over the tail that was the wing, not the deck beneath it. A later Y > 1035 clip emptied those bins, and interpolation filled them as a hump spanning exactly the wing chord.
- **Fix:** remove appendages BEFORE taking the outermost points. Here the wing shared materials with the body, so it was removed by connected mesh piece (pieces entirely behind X -2850 with lowest point above Y 975, plus the pylon material).
- **Two more smoothing traps for small sharp features:**
  - The u-blur (~60 mm) flattened the 100 mm up-flick. Edge preservation must run in both directions in that zone.
  - A depth map ("rearmost station per (z, y) cell") cannot represent a deck that dips and then rises into a lip; it fills the dip at lip height. Keep the sliced sections above the lip's base height (`keep_y`).
- **Check:** overlay centreline and off-centre slices of the model, the reference skin and the photo silhouette before trusting a part score; the ducktail scored 0.72 while 140 mm too tall.

## Thirteenth pass: smoothing vs real edges, folding reliefs (sweeps 52-60)
- **Arch flares were eaten by smoothing:** check each smoothing stage's maximum half-width against the raw slices. A 1-degree theta blur took 6-16 mm off the flare corner, and the u-blur of the round arch opening took more (u 3300 Y 700: reference 918, table 845; the haunch read ~35 mm narrow in the rear view).
  - Fix: over the arch u ranges, between Y 560 and 800, let the sliced radius win wherever the smoothed one lies inside it.
  - Result: all four tyres went from 0.90-0.93 to 0.94-0.96, with no zebra regressions.
- **Depth-map terraces:** a tail depth map filled from 20 mm stations is stepped on a near-flat face, and its contours bunch into blotchy zebra. Fill it with the reference skin's rearmost point per cell over the whole range.
- **u-smoothing of the outline paths smeared a sharp lip edge ~30 mm forward:** `outline_smooth_hold: [[u0, u1]]` keeps those stations as measured.
- **Reliefs that move along the surface normal fold on sharp or wrap-around edges.** Use `dir: "view"`, a height field along the view axis that cannot fold. The same applies to stacked lamp layers (`offset: "view"`). Crumpled light-strip ends and a spiky mesh pocket both came from this.
- **Part scores hide geometry defects:** the crumpled tail-light ends scored 0.95. Do a close-up shaded render of every area you changed, not just the score table.

## Fourteenth pass: rear face quality (sweeps 61-70)
- **A face nearly square to the loft axis needs dense stations:** with 20 mm stations the whole rear face had ~5 outlines and the loft bridged them with pillows. 5 mm stations over the face (filled by the depth-map contour step), with loft rings on each, made the plate panel and lower edge read as real shapes.
- **Small fittings copied from a reference skin become blobs after blurring** (plate frame, sensors, reflectors, lamp housing, lettering). A median filter (~44 mm) on the depth map before the gaussian removes them and keeps wide steps.
- **When decals or lamps look shredded, hide them and look at the skin underneath.** Here the skin was crumpled, because the reference's lamp bumps were copied in and a band-inset relief then folded them. The lamp-layer settings were not the cause.
- **Depth-discontinuity rejection in projected features:** drop face triangles with 3D edges longer than about 4× the grid step plus 25 mm. It is harmless elsewhere (front lamps and vents unchanged).
- **Colour zones are classified on the UNDISPLACED surface.** A wall made by a relief inherits the facing of the slant it came from, so a facing filter cannot separate wall from face. Keep the colour outline a few mm inside the relief outline instead.
- **Edits made with an assertion-guarded script can fail silently inside a backgrounded sweep chain:** the sweep then rebuilds the old spec. Verify the edit (grep) before launching.

## Fifteenth pass: measure small features from the photo's own pixels (sweeps 70-79)
- **Small lamps and reflectors:** threshold the photo's colour (red: r > 120, r-g > 50, r-b > 40), take the pixel extents and convert them with pix2plane. The bumper reflectors were centred 16 mm high and 15 mm outboard; fixing that took them from 0.66 to 0.97 / 0.89.
- **Thin features swing with global alignment:** a 3 px shift in the scorer's whole-image dy cost a 17 px-tall lamp 0.2 MA. Whenever a thin part drops with no change to the part, check the per-view alignment before touching geometry.
- **Paint/black boundaries (diffuser edge):** trace them per column in the white photo (first run of 8 dark pixels below a start row chosen past lamps and plate shadow). Check that the zone's u range covers where the surface really is at the corners: the outer bottom corner wrapped ahead of the rule's u limit and stayed paint. Diffuser 0.87 -> 0.97.
- **Side-view black details (air-curtain channel behind the bumper corner, blade above the arch):** pix2skin the photo's dark pixels to (u, v) and add zones. Front bumper side view 0.80 -> 0.97.
- **Wing seen from the rear:** a droop toward the tips (`w_droop` in aero.scad) was visible as an inverted red/blue pattern between centre and tips.
- **Low-memory machines:** split a sweep into build and scoring halves and run each in the foreground. Background jobs can be reaped under memory pressure while the session is idle.

## Sixteenth pass: truncated nose, rear-face grooves, centreline ridges (sweeps 80-99)
- **"The front looks truncated" = a missing splitter, not a short nose.** Tabulate the frontmost X per (|z|, y) cell for the model and the reference. Here the faces matched within 20 mm, but the reference lip at Y 117-150 stood 100-135 mm ahead of the model's bottom edge. A lip projected onto the skin follows the skin's tuck-under, so build it as its own plan-view solid traced from the reference (`plan_blade` in aero.scad: front edge X per |z|, bottom Y, a leaning upper band). Splitter 0.99-1.00; the nose read as a GT3 again.
- **The nose needs the same continuous depth as the tail:** dense 5 mm stations plus the frontmost reference-skin point per cell, but only above the intakes (`skin_y`). Otherwise the intake recess and lip get copied into the loft and fight the reliefs. This cleared the jagged streaks along the bumper bar.
- **A full-width step on an end face (upper bumper overhanging the plate panel by ~45 mm) cannot come from the loft.** Contours of a step running parallel to the stations turn into pillows. Close it fully in the depth map (closing larger than the step height, limited to its Y band with `close_ylo`) so the base is smooth, then cut the step as a `dir: view` relief. Watch two things:
  - Keep the step's lower edge ~20 mm above the black zone below; otherwise the ledge face is classified black (blue band in the error map).
  - Extend the step out to the neighbouring recess (outlet), so its end wall does not hide the lamps from 3/4 views.
- **Relief polygons are matched on |w|, but the blend also fades at a w = 0 edge.** A polygon written as [[0, v0], [w1, v0], ..., [0, v1]] leaves a ridge down the centreline. This showed as a column of studs in the front intake and a vertical line on the rear step. Write centre-spanning polygons symmetric (-w..+w).
- **Undercuts below a lip (envelope slices fill them with spikes):** push the skin in with a view relief, then cover the opening with a flat panel at the reference depth (`view_panel`), rather than trying to make the slices follow the undercut. Ducktail 0.77 -> 0.90.
- **Groove-type details (lid shut line) work as narrow band reliefs:** offset the outline polyline ±3 mm in the view plane, depth -3, `dir: normal`, limited in u so the band hits the skin only once. Refinement drives the cost: fine 1.5 mm added ~940k triangles, 2.5 mm ~320k with the same look.
- **Facing (`nx`) zone filters give ragged boundaries on diagonal corners.** Per-triangle facing flickers across a curved corner (nx 0.8 bit jagged white notches into the intakes), so prefer a view polygon or a u/v boundary.
- **Fairing tolerance matters as much as fairing reach:** raising `fair_top` t_mm from 2.5 to 5 (lid) / 4 (roof) calmed the blotchy lid reflections and lifted the ducktail. Wider ranges that left the cowl streaks unchanged showed those streaks come from elsewhere.
- **Mottled windshield in renders:** check whether it is the interior showing through the tinted glass before smoothing the glass.
- **Guard every sweep stage:** a syntax error in body.py inside `... | tail -1` let the sweep rebuild the old spec silently. Fail the sweep script when a generator exits non-zero.

## Seventeenth pass (sweeps 100-110): nose roll, hood ducts, shut-line gaps

- **u_range[0] silently drops stations.** body-shell keeps only stations with u >= u_range[0]; dense nose stations at u 0-15 were
  discarded while u0 was 20, so the frontmost 20 mm of the bumper bar was a *flat end cap* (a darker flat oval with a torn edge).
  Start the loft where the body starts (u0 0) and keep the cap to what really is flat (here the centre-intake face: floor the
  depth map of the bar to >= 2 so the u0 contour stops at the intake edge). Stations 1 mm apart give sliver triangles whose
  normals flip a solidified panel's edge wall outward (validation caught +29 mm length) - keep >= 3 mm spacing.
- **End reliefs double-count once sections come from a reference skin.** The side-photo nose profile (front_relief) still pushed
  the bumper bar +16 mm and cut off at max_v (a hard lid/bumper corner). Zero it where the stations carry the shape. The tail
  profile was *not* the cause of the rear ripples (fading it moved the face 15 mm back and failed the length) - check before
  assuming symmetry.
- **Panels split from one skin look fused.** Cut the shut lines as 5 mm x 4 mm grooves (relief_regions now accept view 'top'
  [u, |z|] and 'side' [u, y], moved along the normal). Side/top-view polygons project straight through the car: give them an
  abs_z window or the refinement chops every surface in the band (+1.6 M triangles). solidifyPanel: vertex normals at groove
  walls can tip into the body - fall back to the radial direction or inner frames poke out (+8 mm width).
- **Lid-to-glass:** the photo shows paint right up to the glass; a black "cowl" band scored 0.03. Paint the greenhouse strip as the
  lid and put the separation where it really is: a ~28 mm black frit band along the glass edge.
- **Bonnet scoops (992 GT3):** relief with `depth_by_u` - a duct sunk ~16 mm at the nostril, flush around u 520, ~10 mm proud
  over the rear half, fading at the cowl; crisp inner wall (blend 5) at |w| 118 measured from the front photo.
- Rear outlets read as housed once a black backing panel sits at the recess floor behind the slats (inside the slot walls,
  or it shows through the fin in the 3/4 view).

## Eighteenth pass (sweeps 111-117): rear face, pillars, intake top, deck bosses

- Concentric "half-circle" ridges on a near-flat end face come from loft rings sliding off their level (per-index u-smoothing).
  Fix: export the smoothed end depth map from ref_tables (`tail_field`) and set face X from it per ring point, gated by slope
  (|grad u| < 1.5-3 so the corner wrap is untouched). A morphological closing over a bumper step left a dome-shaped footprint -
  fill the step column-wise from the face above instead and cut the step as a relief.
- Glass outlines: inset from the *photo-fitted* outline, not from a table (roof_half) - the table was 20-40 mm narrower than the real
  roof edge and the "thicker" A-pillar painted over glass (MA 0.14). 10 mm inset made the pillars visible (0.48 / 0.59).
- Reference slices carry fittings (wing-pylon mounting bosses) as domes on the deck: smooth along u only (large su, small sz,
  t ~25 mm) over that |z| band.
- Bumper solid edge walls 10 mm deep sprouted fin-like hairs where sliver strips sit at an intake edge: 3 mm walls.

## Cadillac Escalade IQ (2026-10-29): own base, wireframe as CAD base
- **Never start from another model** (`cli new --from`, copied gen/ or spec): user directive. Scaffold `--body <style>`
  and write each generator from this vehicle's sources; earlier builds are process references only.
- **Wireframe renders are a CAD base.** Crop each view, recover its camera from landmarks the orthographic/side sources fix
  in 3D (telephoto views: expect f ~5-6 k px, 13-14 px rms), then lift seams on their station plane (a door shut line at
  X = shut station gives the true body section; both side views agreed within 20 mm). Lateral lifts carry the camera's
  error (+-60 mm): take shapes and heights from the lift, widths from near-orthographic end views. Provenance `wireframe`.
- **Third-party assets can be off-scale**: the Escalade asset was ~5 % narrower than the published width (top view,
  lifted sections and mirror/body ratio agreed). Keep the published envelope; normalise the asset's shapes.
- **Long-lens side views**: the free calibrateCamera solve runs off to an orthographic camera (f ~1e11). Use seeded PnP;
  the look-at seed must be upright (`xx = cross(z, [0, 1, 0])`; the old `[0, -1, 0]` built an upside-down seed that made
  the solver prefer the wrong side; camera_fit.py fixed).
- **Read the backlight on a 6x zoom, not from the outline.** The side silhouette over the liftgate is the spoiler; the
  glass is the light (see-through) band behind the D pillar, and on SUVs it is nearly upright (Escalade ~22 deg from
  vertical). A first pass that ran the glass from under the spoiler root at 45 deg made the spoiler a big flat deck
  "not assembled to the vehicle" (user callout). Also look for the liftgate shut line crossing the D pillar: lamps behind
  it ride on the liftgate's wrap-around wings. Build spoilers as lofted wings (narrowing planform, rounded ends), not
  constant-width extrusions, and keep the greenhouse belt inside the tail shoulder where the wings land.
- **Published height = the highest point** (antenna fin), and **tyres must not dip below the ground** (wheel centre >=
  tyre radius) or the height gate counts the dip.
- **Body width excludes mirrors by name** (`mirror-(housing|arm|glass|lower|band)`): name mirror repeaters `mirror-lower-*`.
- **Arch flare outer edge** within ~70 mm of the band edge ripples the quarter panel; keep it 140 mm or more out.
- **Template steel shows through wheel wells**: chassis parts in black e-coat, BIW members kept out of the arch openings.
- **Side sections from the wireframe**: lift each door shut line on its station plane and normalise by its max; that gives
  the true section (shoulder height, tumblehome, lower tuck) that the side silhouette can't. Confirm the shoulder crease
  with the side render's highlight edge (sky-lit upper plane above it) and pin a ring row on it.
- **Never loft from a raw raster plan trace**: 1 px steps and lamp notches ripple the whole side in zebra. Fair it (monotone
  C1 spline through control points) and put the flare widths in the plan; then arch sculpt only needs a radial band profile
  (the `amount` u-window pull made vertical banding at its ramps).

## Cadillac Escalade IQ, sweeps 13-20 (2026-10-30 to 11-02): hood, greenhouse, badges, ends
- **Sculpt polygons on the centreline must be mirrored.** `poly_top` is tested with |w|, and `blend` is the distance to
  the nearest polygon edge. An edge lying on w = 0 therefore fades the lift to zero along the middle of the hood: a 24 mm
  groove, then a 150 mm valley. Give the polygon both halves (w < 0 and w > 0).
- **Read the relief sign from shading, not lines.** Two crease lines can frame a raised centre or a sunk one. The
  same-camera grey/white renders showed the Escalade's centre stands proud by about 8 mm. Luxury hoods want a soft blend
  of 100–150 mm (`profile_smooth_mm` 80), not a 24 mm step.
- **Crease spacing changes along the hood**: |w| 335 at the nose to 575 at the cowl on the Escalade. Measure both ends
  and let the polygon splay.
- **Check cross-sections, not just renders**, for small reliefs. Sample |w| 0–850 every 50 mm at five stations. A 4 mm
  valley is invisible at 2× but obvious in the numbers.
- **Seat long add-ons on the skin.** Roof rails placed from the side-view top edge floated 25–51 mm. Probe the built
  skin under the rail at about 11 stations and set the path from that. Re-measure whenever the roof tables change.
- **The greenhouse needs a front-view check.** `roof_half` was near-constant (735 → 782), which made the windshield a
  rectangle with about 200 mm of pillar beside it. The front view shows a trapezoid (glass about 880 at the base, 704 at
  the header). The side view can't show this.
- **OpenSCAD fonts fail silently.** Without `use <fonts/X.ttf>`, text renders in the fallback face. Check the OpenSCAD
  log for font warnings, and look at the badge in an OpenSCAD preview.
- **Production wordmarks are custom faces.** When no OFL font matches, draw the glyphs as polygons in cap-height units,
  with glyph positions measured from a close-up (`bd_font = "block"`, `bd_glyph_x`). A bevel (`bd_bevel`) gives the
  chrome edge highlight.
- **Read badge text at 8× or more.** The second line was IQL, not IQ. A suffix digit (1000E**4**) is easy to miss.
- **A badge near the end-view outline sinks into the turn-under.** If the model's flat face is narrower than the
  source's, move the badge inboard and log it, or widen the face.
- **Plate recess walls read as a chrome box** in renders. Model plates only if the user wants them (Phase 0); otherwise
  remove the recess.
- **Zone boundaries on relief steps fleck.** A body-colour/black split exactly on a relief step leaves body-colour
  flecks. Use a `poly_front` / `poly_rear` zone that clears the step by 15 mm or more.
- **Squaring the plan detaches lamp wraps.** After any plan change near the corners, extend the lamp outline and the
  wrap so they still meet.
- **Red rear turn signals**: duplicate the brake emitter as `mat-lamp-turn-red` with function `turn`. The viewer's turn
  control still drives it.
- **Template leftovers**: after scaffolding, list `options.part_variants` and each variant's parts. Remove any entry
  that names parts this model doesn't have.

- **Placeholder parts are another car's parts** (DB12 Volante, 2026-11-03). `cli new --body` seeded ~140 placeholder parts
  from the R1T / BMW builds and the build rendered them: an SUV frame, pillars, roof rails and crash boxes through a
  convertible's skin, with the wrong tyres. The validate failure was the only guard and it does not stop a render. Fix:
  `cli new` writes `required_parts` (a checklist, no geometry), `assemble.mjs` skips any `template_placeholder` part, and the
  Volante's were purged by `gen/required_parts.py` (94 to build, 45 not on the car). Rule: a part not yet built is absent
  and listed in the hand-off, never stood in for.

## DB12 Volante, components and roof (2026-11-03)
- **Read every feature pixel at its true depth.** A ray onto one flat plane misplaces anything near a corner: at the
  DB12's tail the skin sits 200-500 mm forward of the tail centre at |Z| 700-860, so tail-lamp tips and exhaust tips
  read on X = tail came out 15-30 mm narrow and the tips stuck out of the body. Intersect the ray with the visual hull
  instead (`gen/px3d.py on_hull`: first point inside the 9-view hull), and fall back to a plane only where the ray misses.
- **In outline (visual-hull) mode the greenhouse follows the hull's top**, which over an open cockpit is the bridge over
  the seats and hoops: the windscreen came out a low hump with free-standing pillar "horns". Build the screen as its own
  part from three views (side pillar line, front header/base heights, plan curvature) - a bowed `bent_plate`
  (`bow: {x, y}`, opt-in) with the pillars and header as body-colour tubes - and retire the shell's greenhouse zones.
- **A pivot chain needs linked motion.** A folding roof is several nested hinges that must move as one: use
  `articulation.drive: {by: <controller pivot>, map: [[t_driver, t], ...]}` (viewer + assembler, opt-in). Hang the deck
  lid and the side glass on the same controller so the whole cycle (glass down, lid up, Z-fold, stow, lid shut) plays
  from one control. Omit the raised top from a gate build compared against roof-down sources.
- **When the source asset and the published figures disagree, ship the published figure and keep the asset's in the
  gate build.** The asset's mirrors stood ~130 mm wider each side than the published width with mirrors (2135 mm);
  the gate build keeps the asset placement so the overlays still compare like with like.
- **Hidden structure is authored, then checked against the skin.** First-guess crash beams and rockers poked through
  the nose, tail corners and sill bottoms (white slabs in the renders). Pull them inside, then confirm with the
  "inside the skin" gate.
- **Builder edge cases:** a `dash` end station computed as `-hw + 2hw*i/N` can land a hair beyond `hw` (non-dyadic
  half-widths), and `Math.max(0.15, NaN)` is NaN - clamp distances before `sqrt`. `NAN_DEBUG=1 cli build` names the meshes.
- **Outline (measured-section) mode switched the side sculpt off silently** (`body-shell.mjs`: `sculpt = outline_sections
  ? null : ...`): the DB12's door-bottom scoop crease, sill crest and haunch undercut were authored, logged and never
  built - the door and sill came out flat and the user had to point at the side view. Now `sculpt.on_outline: true` applies
  them over the sections, and the shell warns when regions exist but are off. Rule: after adding any sculpt / relief,
  **probe the built surface across the line** (`ray-probe.mjs` at a few heights) and confirm the step is there; a white
  silhouette render will not show a missing 15 mm crease.
- **Compare the side view panel by panel against the source and the matching 3/4 wireframe before reporting**
  (shut lines, every crease, the sill, arch shapes, wing lines, bumper corners), not only the silhouette numbers. The
  gate's outline percentages stayed good while every character line on the side was missing.

## DB12 Volante, sweeps 32-51 (2026-11-05)
- **Find what a gate cluster is before changing anything.** Cluster the gate's outside-contour pixels (connected
  components of `dt_out > tol` on the silhouette edge), then name each cluster's part: a part-ID render through the same
  camera (`match.mjs --mode id --ids <ids.json>`; the ids file must sit under the repo root, and it goes stale as soon
  as a part is added - regenerate it from the spec for every render). Confirm with a **hide test** (`match.mjs --hide
  <part>` and re-score): nearest-ID attribution named the far A-pillar trim for a band that hiding the trim did not
  change at all (it was the far pillar, header end, visor and glass together).
- **Know when it is the camera.** A far-side feature's perspective drop depends on the camera distance, which landmarks
  on the near side barely pin: a 10 px band under the far screen frame survived a 29 mm narrowing that moves it 0.3 px.
  When two end views disagree on a height by 70+ mm (the DB12's mirror heads), or a far-side residual does not respond
  to shape, keep the side view / published figures and log it as camera error instead of chasing it.
- **The side silhouette's front-most point is the near corner, not the centreline.** At |Z| ~800 perspective throws the
  bumper corner ~38 px further from the principal point than the centre; read nose and tail silhouettes on the
  corner's plane (or ray-probe the model) before moving the cap profile.
- **A visual hull is carved by views that look into an open cockpit.** The DB12's door-top shoulder rolled in 130 mm
  more over the front seats than ahead and behind (a long dent in black paint). Restore such bands to the stations'
  upper envelope of the roll's *shape* (inward offset from each station's own width), never of absolute |Z| - an
  absolute envelope pulled the wings' and haunches' widths onto the narrower doors (plan gate 3.8 -> 9.7 %).
- **Surface features projected from a view break on surfaces that do not face it.** A band laid on recess walls came
  out a sawtooth; outlines whose rays hit nothing fall back to the first valid hit (spikes); fins projected onto a
  downward-facing underside hung as hooks. For thin parts on steep or wrapping surfaces use a swept tube or loft whose
  path is ray-probed onto the built skin, and **delete the legacy feature layer once a loft replaces it** (the DB12's old
  splitter blade and winglets lived on beside the new lofts and stood as spikes in plan).
- **Zone polygons that nearly touch make teeth.** An 8 mm paint sliver between the grille and intake polygons, on a
  4 mm refine, broke into a row of white triangles; so did the recess's blend wall split between two zones. Let the
  dark zone take the whole relief wall and keep any deliberate bar between zones >= 4-5x `zone_refine_mm`.
- **A closed loft is a volume.** A roof tail built as elliptic tube sections enclosed the rear bulkhead and the well's
  trim, which the "inside the skin" gate then read as outside (185-657 mm). Surfaces are open plates (`bent_plate`,
  `corner_radius` gives a rounded plan end).
- **A raised soft top covers the tonneau.** The top-up sources showed the roof's rear running onto the curved deck
  shut; the model's square-ended roof left the tonneau's headrest fairings bare. Check the roof-up views against the
  roof-up sources separately from the roof-down gate.
- **Pocketed features need the pocket depth checked against the part in it.** A 70 mm exhaust pocket dug into a hull
  corner that already sat at the tips' faces left the tips 65-110 mm out of the floor (tubes); the source rims stand
  15-20 mm proud. A moulding block added to "frame" them read as a brick - shape the surround with the skin instead.
- **Python generator edits:** an inline comment pasted into a dict line swallowed the rest of it and the sweep died on
  its first step. `gen/sweep.sh` now byte-compiles every generator before the gate build.
- **Look at mid-tone close-ups, not only black and white.** `inspect.mjs <glb> <out> front-3q --zoom 3.5 --target ...` in
  the viewer's mid-green showed teeth, hooks, spikes, sawtooth frames and see-through structure that the black-paint
  hero renders and the white gate renders both hid.
- **`sweep_tube.smooth` is a resample count, not a strength** (Catmull-Rom through the path, `getSpacedPoints(n)`):
  `smooth: 2` rebuilds any path from three points. The DB12's A-pillars, screen header, trims and diffuser frame were two
  straight segments for 20 sweeps, and the frame's "legs" drew as straight rods across the diffuser. Use 24-48, or leave
  it out for a polyline that is already dense.
