---
name: vehicle-photo-measurement
description: Turn reference photos of a car into calibrated 3D measurements and a part-by-part analysis from the photos alone. It covers camera recovery per photo, multi-colour paint masks, pixel-to-3D rays, a calibrated cue dictionary (what a silhouette, highlight, ridge or shadow in an image really corresponds to in 3D), per-part confidence scores and error budgets. It also covers an optional calibration track that uses a reverse-engineered reference model (GLB/OBJ/FBX) as a standard, to extend the cue dictionary. Use it whenever a vehicle model is being built or corrected from photos, renders, configurator screenshots, press images, wireframe / vector-model line renders, or a reference 3D file. That includes measuring a part ("where exactly is the headlamp / mirror / wing"), checking a 3D model against photos ("does my model match the car", "comparative sweep", "confidence per part"), using a reverse-engineered GLB to learn what photo cues mean ("what does this edge / highlight / dark line actually correspond to"), and diagnosing a shape that "looks off". It is a required phase of the automobile-3d-model skill; trigger it even when the user only says "use the photos to get the shape right".
---

# Vehicle photo measurement and part analysis

Photos are the richest shape source a car modeller usually has, and the easiest to misread. This skill turns them into numbers with known error bars, from the photos alone, and says which numbers a given photo set **cannot** deliver.

**The goal is photo-only measurement.** A reverse-engineered reference model is not an input to future builds. It is a **calibration standard**: when one exists, it is used to learn what each image cue means in 3D (`references/cue-dictionary.md`, built with `cue_calibration.py`), so the next car can be measured without one. Read the cue dictionary before measuring anything. **If any source is vector or wireframe imagery** (a mesh render, "vector model" views, edge-loop line art), also read `references/vector-imagery.md`: line cues measure form (curvature, creases, sections) more directly than any shaded photo, with caveats of their own.

The method was built and validated on a 2026 Porsche 911 GT3. It used 24 configurator renders in three paint colours and a reverse-engineered reference GLB. Each technique below carries its measured error from that study (`references/case-study-911-gt3.md`).

Scripts live in `scripts/`. Copy the Python ones into `models/<id>/gen/`, where they resolve paths relative to the model directory and take the model id from the folder name. Copy the `.mjs`/`.html` ones into `tools/inspect/`.

## The core ideas (why the steps are ordered this way)

1. **A photo measures a ray, not a point.** One pixel only fixes a 3D point once you also know the camera *and* the depth (a plane or a surface). Every measurement therefore needs a recovered camera, and every height or width needs an explicit depth plane. Treating a perspective photo as an orthographic drawing caused most of the case-study errors, typically 30–90 mm.
2. **Know what each view can observe.** A side photo cannot see a windshield base hidden behind the fender crest; that one assumption put the greenhouse 208 mm too far back. Before measuring a feature, check `references/observability.md` for which view shows it, and say so when no view does.
3. **Multiple paint colours of the same camera are a measuring instrument.** If the same scene is rendered or photographed in two colours from an identical camera, `|light − dark|` per pixel isolates painted body panels exactly. Glass, tyres, black trim, lamps and background cancel out. That gives clean panel masks, shut lines (thin dark ridges inside the paint) and opening outlines.
4. **Silhouettes constrain outlines, not sections.** Five horizontal views pin the outline in each view but not the mid-car tumblehome or shoulder roll. Visual hulls bulge. Silhouette fits over-widen the glass to compensate for mask errors (+30% in the case study). Cross-sections need more than outlines: a top or aerial view, rays from 3/4 views to shut lines and character lines, and highlight comparisons in metallic paint. The cue dictionary says what each of those really measures.
5. **Highlights carry curvature.** On dark gloss paint (jet black, deep metallics), reflection bands show where a surface bends. Compare a camera-matched render of the model in the **same dark paint** against the dark photo. Reflections that bend differently mean a different curvature, even when the silhouettes agree.
6. **Every cue has an origin; translate it before you measure.** An outline edge is where the surface turns away from the camera (the normal is perpendicular to the ray), not "the edge at the plane I had in mind". A dark line is a gap only if it is thin and the same in every paint. A bright patch that is bright in every paint is a studio reflection. `references/cue-dictionary.md` gives, per cue, what it really is in 3D, the correction and the residual error, in normalised form (fractions of wheelbase, overhang, half-width, height) so it carries over to a new car.
7. **Line imagery draws the form; shading gives its sign.** In a wireframe or vector view, loop spacing is curvature, doubled loops are creases or seams, a loop across the car is the true section, and closed loops are exact outlines. Evenly spaced isoparms aren't features. A line pair can't say whether the strip between is raised or sunk; read that from a shaded render from the same camera, or from the photo highlights. On the Escalade, the hood centre was first modelled sunk; the shaded twin showed it standing proud.
8. **Score per part, and state confidence.** Every exterior part gets a photo-agreement score, from camera-matched part-ID renders, and a confidence. The model is not done until each part meets the target (0.6 minimum; 0.8 when the user asks for high fidelity; 0.9 for the defining parts, e.g. a 911's front lid and headlamps).

## Workflow

### 1. Inventory the views (10 min)
List every image with the vehicle variant, colour, camera type (render, photo or press shot) and approximate viewpoint. Group images that share a camera across colours: same filename in different colour folders, background difference < 3 grey levels (`photo_masks.py` prints it). For interior photos, work out the camera **position and look direction** before reading handedness; a rear-facing shot from the dash mirrors left and right.

Write `ingest/views.md`: a view, its colours, and which features it observes (fill this in from `references/observability.md`).

### 2. Masks from colour differencing
- `photo_masks.py` builds paint masks and diff images per view.
- `silhouette.py` builds the whole-car mask: paint, plus black trim connected to it, with wall lines removed and holes filled.
- Fill each row between its outer edges for front and rear views, where black aprons merge with dark studios. Don't do this for side views, where it would fill the gap under the car.

Open every mask overlay. A wrong mask poisons every later number.

### 2b. Line imagery (when vector or wireframe views exist)
- Pair each wireframe view with any same-camera shaded twin (background diff < 3 grey levels, silhouette within 1 px).
- Trace and classify the chains (`references/vector-imagery.md` §1): seam, crease, outline, section, or flow (not modelled). Record them in `ingest/wireframe-lines.json`.
- Measure crease spacing **at both ends**, and roll radii from loop pitch. Take the relief sign from the twin.
- Register near-orthographic end views once (`ingest/px-scales.json`). Map every later photo of that end onto them with a two-number fit per axis, checked on two features at different heights.

### 3. Recover each camera
`camera_fit.py`: 7–12 landmarks per view whose 3D positions you already trust (wheel centres, tyre contact, lamp centres, mirror head, badge, tail-strip ends, tailpipes), read on `grid.py` zooms.
- For near-horizontal views, use `cv2.calibrateCamera` with the principal point fixed and no distortion.
- For high or aerial views, use **seeded PnP**: the unseeded solve converges to the mirror pose under the ground. Check that the camera height is positive.
- Check side assignment: the car's left in the image depends on the view. Getting it wrong gives rms > 50 px and a camera below ground.
- Expect rms 2–20 px. Then measure the residual 2D shift/scale by aligning a model render with the photo mask (`part_scores.py` does this). Apply it in every later projection.

### 4. Recognise, translate, then measure with rays
For every feature, run the same four-step loop and write each step down:
1. **Recognise the cue.** What in the image are you reading: an outline edge, a thin dark ridge, a paint-mask edge, a highlight band, a dark patch? Check it in all paints, because a cue that changes shape between paints is a reflection, not geometry.
2. **Translate it** with `references/cue-dictionary.md`: which 3D point really produced it, and at what depth? Examples:
   - The side-view roof edge behind the windshield is the shoulder at about 0.29 B off the centreline. Over the windshield it reads 80–110 mm below the centreline.
   - An end-view outline below the belt comes from the widest station over the wheels, not the bumper.
   - A feature near an end-view outline sits on the corner wrap, not the end face.
3. **Measure** with a ray to the translated depth (below), or a ray to the skin.
4. **Attach the residual error** from the dictionary. That error sets the confidence (step 6).

If the dictionary has no entry for the cue, say so, measure it two independent ways, and add the result as a provisional entry.

`pix2plane.py <view> X=<mm>|Y=|Z= "x,y;..."` intersects the photo ray with a chosen plane. Use it to read each feature on its true depth plane: mirror head (X), wing span (X at the wing), lamp outline (X at the lamp face), tail strip and badges (X at the tail).
- Use the view that sees the feature most squarely.
- Cross-check with a second view whenever possible; if they disagree by more than 2%, report both.
- `pix2skin.py` intersects with the current model surface instead. It is only valid once that surface is already close.

Record every number with its view, method and expected error in `ingest/feature-inventory.md`.

### 5. Compare model and photo from the same cameras
- `tools/inspect/match.mjs` renders the model through each recovered camera. Use `--mode id` for part-ID images and `--paint #hex --suffix black` for dark-paint highlight renders.
- `compare_views.py` overlays them on the photo: red = model silhouette, cyan = model edges, plus a 50% blend. Pass `--color black --model black` for the highlight comparison, and `--crop` for close-ups.
- Look at every panel. Note anything that differs, then fix it in the spec and generators, not by hand.

### 6. Score every part
`part_scores.py` measures **material agreement (MA)**: the fraction of a part's visible pixels whose photo class (painted versus not painted) matches the model.
- Excluded: reflections (bright in both colours), boundary pixels, and parts with fewer than 150 px.
- Confidence = `0.30 + 0.60·(MA − 0.60)/0.15`, clipped to 0.30–0.95.
- `--write-spec` stores it in `provenance.photo_score` / `provenance.confidence`.

Parts no photo shows (the far side, hidden mechanicals) are listed as **unobserved**: their confidence comes from symmetry, research or reference data, never from this score. Iterate (measure → fix → sweep) until every observed exterior part meets the target. Keep a per-sweep log in `reports/visual-review.md`.

### 7. Fit what silhouettes can fit (and stop there)
`fit_shell.py` adjusts loft parameters (plan by region, shoulder radii, section fullness, greenhouse widths and crown) to maximise silhouette IoU over all calibrated views. It uses a coarse preview loft, about 12 s per evaluation.
- Use it for outline-level corrections.
- Don't trust it for widths that no view sees edge-on: clamp the glass inside the shoulder.
- Retire its multipliers as soon as section data arrives (step 8).

### 8. Growing the cue dictionary from a reference model (calibration standard, optional)
A reverse-engineered model of the photographed car is **not a measurement input**. It is a ruler for the photo method: it shows what each cue really was, so the next car needs no reference. Copying one reference's sections into one build makes that car match, but teaches nothing about the next car. That use is a separate, car-specific choice: see the automobile-3d-model skill's reference-model track.

What to do with a reference:
- `cue_calibration.py` renders the reference's true depth and normals through the recovered photo cameras. It measures:
  - the silhouette origin per view and height;
  - the studio highlight map per paint (leave-one-view-out R²);
  - line-cue precision and recall;
  - scaling biases.
- `photo_vs_ref.py` scores every photo-only measurement against the reference and names the cause of each error.
- Write the findings into `references/cue-dictionary.md` **in normalised form**, with the residual error, and add worked translations for the biggest errors.

Preparing the reference (read `references/reference-model.md`):
1. `glb-report.mjs` gives the structure, materials, textures and units.
2. Scale from three or more published dimensions (wheelbase, length, height, tyre diameter), which should agree within 0.5%. Find the origin from the wheel-node bounds. Then align with `glb-align.mjs`.
3. **Validate it against the photos** through the same cameras: its outline should sit within 1–2 px of the photo edges. A reference that fails this is a different variant or badly scaled; use it only for topology.
4. `ref_slice.py` and `ref_tables.py` give the exterior skin, station sections, crest, roof and belt tables. The calibration uses these to name *which station* produced an outline, and to derive proportion priors (cue dictionary §5).
5. Run `cue_calibration.py` and `photo_vs_ref.py` (above). Then update the dictionary.

Record the reference's licence and provenance. Don't ship its meshes or textures unless the licence allows it.

### 9. Report
For the hand-off include:
- the per-part confidence table, worst first, with an unobserved list;
- for every feature, the cue read, its translation (dictionary entry) and the residual error;
- the photo-versus-reference error table and the dictionary entries it added, if a reference was used for calibration;
- the feature inventory with its methods;
- the comparison panels viewed.

State plainly which features rest on estimates.

## Pitfalls that cost the most in the case study
| Pitfall | Cost | Guard |
|---|---|---|
| Greenhouse start read from the side silhouette | windshield base 208 mm late; roof 80–110 mm low near it | observability table: use a 3/4 view, aerial view or reference |
| Near-ortho front/rear scale with a ground row fitted to other views | headlamp 37 mm high | rays through a recovered camera at the feature's depth |
| Perspective guess for an outboard feature | mirror 92 mm narrow; wing span 1890 instead of 1440 | `pix2plane` at the feature's own X |
| Silhouette fit of the greenhouse | glass +30% too wide | clamp inside the shoulder; prefer sections |
| Visual hull from 5 horizontal views | mid-car width at the global maximum | use hulls for outlines only |
| Piecewise-linear sculpt tables | zebra blotches across the bonnet | C1 tables (smoothTable with smoothing) |
| Sculpt regions stacked on a traced crest | grooves and hills the car doesn't have | one continuous section; smooth crest fits |
| `pkill -f <pattern>` | kills the calling shell | `pgrep` + kill with a self-PID check |
| Reference model includes tyre rings / wing / mirrors | cross-sections polluted | cut by material and region before slicing |
| End-view feature assumed to lie on the end face | rear outlets placed 450 mm too far back; their surface zone was empty | near the end-view outline means the corner wrap: ray to the skin |
| Side-view part nearer the camera than the calibration plane | wing leading edge 70 mm too far back | re-project with the part's own \|z\| |
| Wireframe used as a check instead of as the base | user had to ask region by region for the vector curves (Escalade: 11 of 17 callouts) | mine every loop into a form map per region before building (automobile skill Phase 1c) |
| Relief sign read from a line pair | hood centre modelled sunk; it stands proud | shaded twin from the same camera |
| Crease spacing measured at one end | parallel creases where the car's splay into a trapezoid | measure the spacing where each crease starts and ends |
| Greenhouse checked only in the side view | rectangular windshield, ~200 mm pillars; the car's glass tapers (880 → 704 half-width) | windshield plan shape from the front view |
| Plan corners from a top-view trace | rounded tail where both end views show a flat face | cross-check the plan corners against the end views |
| Badge text read at low zoom | "IQ" for IQL; suffix digit missed | read text at 8× or more, or from close-ups |
| Measuring from a reference instead of learning from it | the next car has no reference, and nothing was learned | turn every reference finding into a normalised cue-dictionary rule |
