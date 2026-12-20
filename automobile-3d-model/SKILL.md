---
name: automobile-3d-model
description: Build realistic, fully customizable 3D models of cars, trucks, SUVs, vans and EVs from engineering sources (DWG/DXF/SVG blueprints, dimension drawings, repair or material PDFs, OEM parts catalogs), vector or wireframe/mesh renders of the vehicle (used as the CAD base), and reference photos. The output is a spec-driven pipeline producing textured GLB files and a three.js viewer, with runtime paint finishes, swappable trim and interior materials, bolt-on part variants, working lights, opening closures, part-by-part mechanicals (engine, gearbox, suspension, brakes, exhaust) and a plant-order assembly simulation with a parts-catalog browser. Use this skill whenever someone wants a 3D model of any automobile, wants to turn a vehicle blueprint or parts catalog into GLB/glTF/three.js, wants a car built "part by part like the real one", wants a car configurator or paint visualizer, wants to make a vehicle model more realistic (body curves, grille, emblems, lamps, interior, photo-textured screens), or wants to add another vehicle to an existing models/<id> pipeline. Use it even for casual requests like "make a 3D model of my truck from these drawings" or "turn this DWG into something I can spin around in the browser". Also use it for region-by-region exterior fixes on an existing model ("the hood creases", "the windshield should be a trapezoid", "update the rear from this photo", "match the vectors"), and for the build's retrospective and skill updates.
---

# Automobile 3D model pipeline

Goal: **as realistic as possible, built from individual manufactured parts, with every superficial choice customizable at runtime** (paint, trim, interior materials, bolt-on parts, lights, closures). Every number lives in `models/<id>/spec.json` with provenance. Every piece of geometry is generated from it by generic builders, and the spec itself is authored by per-model generator scripts.

Three builds shaped this skill:
- Rivian R1T: master skin and lights.
- BMW i7/XM: surface fairing.
- Mercedes-AMG GT 43 X290: part-by-part build, gates and anticipation.
- Porsche 911 GT3: photo-only measurement, comparative sweeps.
- Cadillac Escalade IQ: own base, vector/wireframe CAD base, region passes, process over copies.

Read `references/process-retrospective.md` (especially §11–§13) once, and **`references/realism-checklist.md` before every phase**. The checklist lists the things users had to ask for on earlier builds. Do them without being asked.

## Bundled resources
| File | Read when |
|---|---|
| `scripts/bootstrap.sh <dir>` | Phase 0: installs the toolkit (CLI, builders, OpenSCAD libraries, viewer with assembly sim, tests, inspectors, review tools) |
| `references/realism-checklist.md` | **Every phase.** Preemptive checks and Phase 0 questions |
| `references/process-retrospective.md` | Once: why the phases are ordered this way; §11–§13 are the latest retrospectives (§13: Escalade callout ledger) |
| **`references/vector-cad-base.md`** | **Phase 1c, whenever vector drawings, wireframe/mesh renders or edge-loop images exist** (even one view): why they outrank photos for curves, what they can't tell you, the form-map sequence |
| **`references/region-passes.md`** | **Before the first hand-off and after every change request:** the exterior one region at a time (13 regions, in order), with the checks users asked for and the neighbour rule |
| `references/process-improvement.md` | Start of a build (improve the process, never copy a model), whenever the toolkit lacks a capability, and **at the end of every build or long session** (callout ledger, additive skill updates, ship hygiene) |
| `references/lessons-learned.md` | Before touching geometry: concrete failure modes and fixes |
| `references/part-by-part-builds.md` | Catalog sourcing, generators, OpenSCAD mechanical libraries, manufactured panels, closures, emblems, photo skins, assembly sequence |
| `references/reference-gathering.md` | Phase 1: photos, calibration, brief template |
| **`vehicle-photo-measurement` skill** | **Phase 1b and every sweep:** camera recovery per photo, multi-colour paint masks, rays to depth planes, view observability, per-part confidence scores, reverse-engineering a reference 3D model. Required whenever photos or a reference model are a shape source |
| `references/reference-model-track.md` | When a reference 3D model (GLB/FBX/OBJ) of the car exists: reverse-engineering track and outline loft |
| `references/exterior-surfacing.md` | Phase 3: master skin, sculpt, relief, panel splits, fairing |
| `references/lighting.md` | Phase 5: lamps as functional assemblies |
| `references/interior-from-imagery.md` | Phase 6: packaging from photos, lofted interior, textures |
| `references/customization.md` | Phase 7: material slots, variants, paints |
| `references/pipeline-spec.md` | Field-level schemas, gates, viewer API |
| `assets/toolkit/docs/automobile-model-process.md` | The vehicle-agnostic process: retrospectives of every build, phase table, project briefs, hypotheses, multi-vehicle sharing, source triage, definition of done. Vehicle-specific briefs live in their own projects |
| `assets/toolkit/` | Toolkit source, including `.claude/agents/vehicle-3d-modeler.md` |

**Directive: every vehicle gets its own base.** Never build a new model on top of another model: no
`cli new --from <other-id>`, no copying another model's `spec.json`, `gen/` scripts, tables, coordinates or parts.
Start from `cli new <id> --body <style>` (an empty spec plus a `required_parts` checklist: **no geometry**) and author every generator from **this vehicle's
sources** (drawings, wireframes, photos, research) following the process in this skill and its references. Earlier
builds are **process examples only**: read them to learn a technique or a builder's parameters, never as a starting
model. (User directive, Cadillac Escalade IQ build, 2026-10-29.)

**Directive: a wireframe / mesh render is a CAD base.** When the sources include a render of the vehicle's 3D mesh as
line art (quad-mesh wireframe, "vector model" views), treat it as the primary shape source, above photos: recover the
camera of each wireframe view (Phase 1b), then lift its edge loops into 3D: shut lines, character lines, the section
loops that give the true cross-section at each station, arch and lamp outlines, small details (vents, ribs, badges).
Pay attention to the distinctive curves it shows; they are more exact than anything traced from shaded photos.
Record it in the brief as `wireframe` provenance (between `source_file` and `photo_measured`).

**Caveat: when vector imagery is available, mine all of it before you build.** On the Escalade the wireframe was at hand
from the start, yet the user still had to ask region by region (side curves, hood creases, windshield, front, rear) for
it to be used. Vector loops show what photos can't: loop spacing gives curvature and roll radii, doubled loops mark
creases and hold edges, section loops give the true cross-sections, and closed loops give exact lamp, grille and vent
outlines. What they can't give is the **sign** of a relief (raised or sunk: read it from a same-camera shaded render),
the target trim, or badge and lamp detail. Run Phase 1c (`references/vector-cad-base.md`) and write a form map for
every region before the skin generator exists.

**Principle: improve the process, not the copy.** Each build should leave the skill, toolkit, gates and cue dictionary
better, and should leave nothing vehicle-specific to inherit. When the toolkit can't express something, add an opt-in
capability (regression-checked), not a hack in the model. When a defect is a class, add a gate or a checklist item.
Write lessons as they happen. Close each build with the callout ledger (`references/process-improvement.md`).

**Worked examples (process references only, see the directive above):**
- `/home/jfox/Projects/benz/models/amg-gt43-x290/` (part-by-part, generators in `gen/`, retrospective in `reports/retrospective.md`);
- `/home/jfox/Projects/bmw/models/bmw-i7-g70/` (surface fairing);
- `/home/jfox/Projects/rivian-model/models/rivian-r1t/`.

## Core design
- **Master skin, split into manufactured panels.** The painted body is one lofted, sculpted surface split along real shut lines. Each panel is then a **solid part**: `params.solid` adds thickness, hem or shut-face walls and inner frames. DLO trim and glass are split at the same shut lines, so each door owns its frame and windows.
- **Everything else is a component.**
  - Molded parts in OpenSCAD: grille, emblems, mirrors, vents, wheels, every mechanical part.
  - Procedural three.js: skin, glass, lamps, tyres, soft interior, photo-skinned panels.
  - Components are placed with `transform.snap` (ray-cast onto the built skin) or at hard points.
- **Generators author the spec** (`models/<id>/gen/*.py|mjs`, each owning a `generated` tag). Never hand-edit `spec.json`.
- **Customization is data:** paints, material slots, variants, lamp functions, closure articulations, assembly sequence, catalog refs.
- **Gates catch classes of defect; looking catches the rest.** `validate` (39+ checks) and the reference|model comparison panels run at the end of every phase, **before** you report.

## Workflow (gate at the end of every phase)

### Phase 0: Intake, access and decisions (one round)
1. Inventory the inputs: for each source, record which vehicle, year and variant it describes.
2. **Probe every external source** with one request each (curl, then Playwright): catalog, OEM media, drawings. Record what is blocked.
3. **Ask once** (AskUserQuestion), with evidence:
   - body or variant;
   - **detail ceiling** (web budgets, or maximum realism);
   - **brand marks** (neutral plates, or modelled emblems);
   - interior trim and photo skins;
   - which closures open;
   - the catalog access route if it's bot-protected (Chrome extension in their browser, saved pages, or a licensed export; never bypass bot protection);
   - output format.
4. If the project has no toolkit: `bash <skill>/scripts/bootstrap.sh <absolute-or-relative project dir>`, then `node tools/cli.mjs doctor`. If a sibling project has a newer toolkit, diff it and merge it first.
5. `node tools/cli.mjs new <id> --body <style> --name "Make Model"` (`--from` is retired and exits with an error). The new spec has **no parts**: only `required_parts` (id, name, category, assembly), a checklist that fails validation until each item is authored from this car's sources or listed in `coverage_omitted` with a reason. Copy (never move) sources to `models/<id>/sources/`.
   **Placeholder geometry is another vehicle's geometry.** Until 2026-11 `cli new` seeded ~140 placeholder parts (frame, pillars, roof rails, seats, lamps, wheels, tyres) taken from the R1T / BMW builds; on the DB12 Volante they rendered through the convertible's skin as an SUV frame with the wrong tyres. Never build, render or show a part that was not authored for this vehicle: the builder now skips `template_placeholder` parts, and an older spec that still has them is purged first (DB12 `gen/required_parts.py`). Show the user the measured body alone rather than a body padded with placeholders, and say which parts are still to build.

### Phase 1: References, research and ingest (parallel background agents)
- **Agents, with strict file ownership:**
  - reference photos and official drawing (`references/reference-gathering.md`);
  - specs, materials, paints and plant assembly order → `ingest/specs-research.json`;
  - parts catalog → `tools/catalog/scrape.mjs`, only if accessible or the user chose a route.
- **Ingest:**
  - DWG: `cli ingest`.
  - Vector SVG: `tools/ingest/extract-svg.mjs`.
  - Raster: `tools/ingest/trace-raster.mjs`.
  - Open every view render.
  - Read chains with `python3 tools/ingest/probe.py <model-dir> <view> list|cross|poly`.
- **Classify every drawing line** as one of:
  - a panel gap (seam);
  - a character line (shape; fit it as a smooth curve);
  - an outline (component).
- Write **`ingest/reference-brief.md`**, including the **feature inventory** (realism-checklist §Phase 1: bar counts, crease spacings, emblem positions, lamp graphics, closure children). Also write the **variant-difference list** (drawing vs target trim), `ingest/gaps.md` and `ingest/ingest-report.md`.

### Phase 1b: Photo measurement and reference model (load the `vehicle-photo-measurement` skill)
- **Wireframe renders first** (directive above): recover each wireframe view's camera from landmarks that the
  orthographic/side sources fix in 3D, then ray-cast the mesh lines onto the stations/planes they lie on and write them
  to `ingest/wireframe-lines.json` (per line: class seam | character | section | outline, points in spec mm, rms px).
- Recover a camera for every reference photo and check which features each view can actually observe. A side view, for example, cannot see a windshield base hidden behind the fender. Measure features with rays at their own depth plane, not near-orthographic scaling.
- If several colours share each camera, difference them for exact paint masks and shut lines.
- Translate every cue through the skill's **cue dictionary** before using it (what a silhouette, highlight or ridge really is in 3D, with the calibrated corrections). The default is **photo-only** measurement.
- **If a reference 3D model exists, treat it first as a calibration standard:** run `cue_calibration.py` and extend the cue dictionary. Use its sections for this car's skin only when the user wants this car to match it:
  - report it, scale it from published dimensions, align it, and validate it against the photos (outline within 1–2 px);
  - slice it into station outlines and drive the skin with the **outline loft** (`body_shell.outline_sections`, `references/reference-model-track.md`);
  - write the photo-versus-reference error table.
- Gate: `ingest/feature-inventory.md` with a method and expected error for every number; cameras with rms < 20 px; the observability of each defining feature stated.

### Phase 1c: Vector CAD base (`references/vector-cad-base.md`; whenever vector or wireframe imagery exists)
- Inventory the vector views and their same-camera shaded twins; register their cameras (Phase 1b).
- Trace and classify every loop: seam, crease or character line, outline, or flow (isoparm, not modelled).
- **Form map per region** (`references/region-passes.md` order) in `ingest/reference-brief.md`:
  - the loops and their class;
  - crease spacing at both ends;
  - the relief sign from shading;
  - roll radii from loop density;
  - the section loops to lift.
- Lift sections on station planes and characters on the skin (`wireframe` provenance). The generators read the lifts.
- Gate: every region has a form map; every defining crease has its sign and both-end spacing; the lift rms is recorded.
- **Full wireframe set (the car outlined from several viewpoints)?** Take the **full-wireframe track**
  (`references/vector-cad-base.md`): bundle-adjust every camera (< 5 px) in the asset's own frame, carve hull
  sections from all calibrated silhouettes into `outline_sections`, and triangulate the concave lines. Gate each view
  on aligned painted-body IoU > 0.95, **before** a trace-and-loft skin exists. On the DB12 the loft reached only
  0.53–0.74, and the user had to call it out three times.

### Phase 2: Spec skeleton via generators
- Dimensions with provenance, assumptions and anchors.
- `gen/body.py` (tables, zones on real shut lines, panel parts with `solid`).
- `gen/components.py`.
- `gen/biw.py` (members clamped by centreline + half-section).
- `gen/mechanical.mjs`.
- `gen/assembly.py`.
- Materials get a texture kind or a photo skin; slots and variants are planned.
- Every closure lists its children (`parent`).

### Phase 3: Master skin (`references/exterior-surfacing.md`)
- Loft, sculpt (flares, fitted character lines, hood ridges via `top_regions[].line_top`), relief and glass openings.
- **Highlight-line pass:** trace the reflection bands in two or three photos and set sculpt profiles from them.
- Turn fairing on.
- Centreline panels are single parts, so there are no seam walls at w = 0.
- Gate: `validate`, plus a zebra/gloss check of the side and nose.

### Phase 4: Structure and chassis
- OpenSCAD libraries (`tools/scad/powertrain.scad`, `suspension.scad`, `wheels.scad`), `$fn` ≤ 64 (96–128 for rotors and wheels).
- Body-in-white inside the skin.
- Gate: "hidden structure and interior inside the skin" (`tools/inspect/clearance.mjs` gives positions).

### Phase 5: Components
- Lamps as layered assemblies.
- **Molded** grille, emblems, mirrors and vents (`tools/scad/emblems.scad`), placed with `snap`.
- Wheels matching the target trim's photo.
- Gate: "attached to the body".
- Review the close-up panels, then the night-light renders.

### Phase 6: Interior (`references/interior-from-imagery.md`)
- Eye points in `spec.dimensions` first.
- Seats: `position` is the seat base.
- Lofted dash, console, door cards.
- **Photo skins** for displays, consoles, speaker grilles and switch panels (`image_panel` + `texture.type: image`).
- Template-material lint against the brief's palette.
- Gate: driver and rear renders vs photos.

### Phase 7: Closures, materials, assembly
- Render every closure **open** (`tools/render.mjs <id> --open ...`).
- Gate: "closures carry the parts inside their envelope".
- Paint matrix, slot and variant renders.
- The assembly sequence covers every part, with parents before children.

### Sweeps (after Phases 3, 5 and 7, and after every change request)
`gen/sweep.sh` (or the equivalent): regenerate, build, validate, export, then camera-matched renders. Before the first hand-off, run the **region passes** (`references/region-passes.md`) in order, unprompted. When vector imagery exists, also overlay the model's edges on each vector view: its loops should land on the model's creases, seams and outlines. Produce white and dark-paint composites against the photos, part-ID renders and per-part confidence (`part_scores.py`). Iterate until every observed exterior part meets the target: 0.6 by default, 0.8 for high-fidelity requests, about 0.9 for the defining parts. Log each sweep in `reports/visual-review.md`.

### Phase 8: Validate and ship
- `validate` (all gates), `npm test`, `export`, `npm run review <id>`, `node tools/review-compare.mjs <id>`.
- Open every image and log in `reports/visual-review.md`.
- Update the README.
- **Sync** any toolkit improvements back into `<skill>/assets/toolkit/` and add new lessons to the references.
- **Version and ship** in the user's git format: bump SemVer in the PR (minor for a new model or feature, patch for
  fixes), add a `CHANGELOG.md` section, and tag `vX.Y.Z` on the merge commit. If the project is unversioned, set it up
  first.
- **Retrospective, unprompted** (`references/process-improvement.md` §4): a callout ledger (callout → what went wrong →
  root cause → the prompt that would have prevented it → the preemption added). Add each preemption to the skill where
  it belongs. Updates are additive, with explicit supersede notes.

## Working loop for change requests
1. Locate the problem with a render or ray probe (`tools/inspect/ray-probe.mjs`).
2. Edit the **generator**, then `build`, `validate`, `export`.
3. Re-render the area and its neighbours.
4. Log it in `reports/visual-review.md`.
5. If the defect is a class (not a one-off), add a validate gate or a checklist item.
6. Find the request's region in `references/region-passes.md`. Run that region's full check list, not only the item
   asked for, and then its neighbours. A user who asks about the hood creases will look at the nose and the windshield
   next.
7. Note the callout for the end-of-session ledger: what the user had to say that the skill should have said.

Close-ups:
```
node tools/inspect/inspect.mjs models/<id>/build/<id>.glb /tmp/x front-3q --zoom 3 --target 0,0.85,0.7 --hide door-front-left
node tools/render.mjs <id> --views front-3q,rear-3q --open door-front-left-skin,hood-skin,liftgate-skin
node tools/review-compare.mjs <id> --only grille,headlamp
```
`--target` is in glTF metres: x = vehicle-left, y = up, z = forward.

## Parallelism and resources
- After Phase 1, run up to three workstreams with **strict file ownership**:
  - you: geometry and spec;
  - the viewer agent: `viewer/**`, `tests/**`, `tools/render.mjs`;
  - the texture agent.
- Give agents exact data contracts.
- Run **heavy steps one at a time**: OpenSCAD first builds (about 10 minutes for a full mechanical set), full builds, Chrome renders.
- Never `pkill -f` a pattern that matches your own shell.
- **Run a long pipeline as the background job itself**, not behind a separate waiter: `while pgrep -f "<pattern>"` matches
  the waiter's own command line and never ends (DB12 Volante: five waiters ran all day). Put the whole sweep with its
  standard checks in `models/<id>/gen/sweep.sh`, give every heavy step a `timeout`, and always write a status file
  (`ok` / `failed at <step>`), so the job always exits and says how. To wait on a known PID: `tail --pid=<pid> -f /dev/null`.
- Close Playwright browsers after use.
- A memory-constrained machine kills background watchers.

## Conventions (do not change)
- **Spec frame:** mm, +X forward, +Y up, +Z vehicle-left. Origin on the ground under the front axle; rear axle at X = -wheelbase. The frame is left-handed.
- **GLB root:** `VEHICLE_ROOT = rotY(-90deg) * scale(1,1,-1)`, so glTF = (Z, Y, X)/1000. The vehicle faces +Z with the driver side (LHD) on +X.
- **Paint:** `PAINT_BODY`, `PAINT_ACCENT`, `PAINT_CALIPER`. Never baked.
- **Lamp emitters:** `mat-lamp-<function>` with a `lamp` block. Lenses are thin and use opacity.
- **Brand marks:** neutral badge plates **unless the user chose modelled emblems in Phase 0** (`mb_star` etc.). Photo skins are allowed for screens; record crops and sources.

## Hand-off report
Report:
- what changed;
- the gate table (count and any failures) and the dimension table;
- provenance mix and parts with confidence < 0.5;
- the screenshots and comparison panels you viewed and what they showed;
- open decisions for the user;
- open items from the region passes, with their causes.

Point to `npm run serve` → `/viewer/?model=<id>` (Assembly panel, Parts drawer, closure controls) and `/viewer/manager.html`.
