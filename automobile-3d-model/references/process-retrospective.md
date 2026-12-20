# Automobile 3D model process: retrospective and optimized workflow

This document is based on the Rivian R1T build, the first model made with this pipeline. It records:
- what happened during the build;
- what went wrong and why;
- what worked;
- the improved process to use for every future vehicle.

The reusable skill `~/.claude/skills/automobile-3d-model` implements this process.

**Version 2.1 (2026-10-08).** This version adds the process changes made after the retrospective:
- inspector and review-pack tooling;
- assembly-level budgets;
- accessory tagging;
- a change-request loop;
- a definition of done;
- a skill-evaluation method (§10).

---

## 1. What we built (R1T, final state)

| Area | Result |
|---|---|
| Parts | 215 parts in 8 assemblies, about 830k triangles. GLB is 29.6 MB with textures; the web `.min.glb` is 19.5 MB |
| Construction methods | Body shell (49 zones), mirrored parts (58), OpenSCAD hard parts (23), rounded boxes (27), projected surface features (21), sweeps (16), plus specialized builders: grille, dash, sculpted seats, steering wheel, tyre, bent plate |
| Provenance | Drawing 83 parts, estimated 71, R2 analogy 33, photo-measured 24, public spec 4 |
| Customization | Paint (7 finishes); 12 material slots (seats, inserts, wood, metal, wheels, grille, brightwork, bumpers, rockers, fenders); 3 part variants (side steps, front protection, rear steps); working lights (DRL, low beam, turn, fog, tail, brake, reverse, welcome sequence) |
| Validation | 34 gates (dimensions measured from the GLB, symmetry, cabin fit, budgets, paint coverage, gltf-validator) and 70 viewer, manager and server tests |

## 2. Timeline: how the build actually went

1. **Brief.** A 7-line prompt was turned into a 400-line pipeline spec. A project agent was created.
2. **Ingest.** The DWG was parsed with libredwg-WASM. It proved illustrative, with each view at a different scale, so views were scaled from their own labels. Measured and published wheelbase disagreed.
3. **First build (L2).** The body was lofted from envelopes, split into zones, with seams projected on. OpenSCAD built the chassis, and blocky interior parts were added. Ten visual defects were fixed: winding, BVH, caps, handedness and others.
4. **The user then asked for (in this order):**
   - interior fit, full glass, and body curves from the drawing lines;
   - photo-based interior, working lights, and a realistic grille;
   - rear seats fitting in the cabin, and no visible guide lines;
   - separate body pieces, realistic light behaviour, and a luxury interior with textures;
   - a front end matched to a reference image, tow bars, grille corners and the fascia reflection seam;
   - the arch black band replaced by a bumper-to-fender joint;
   - a real off-road skid plate.
5. Each request was handled spec-first, rebuilt and rendered. Viewer work ran in parallel through agents with strict file ownership.

**Key observation.** Nearly every user request after the first build covered something the process should have caught or planned for up front:
- reference photos;
- lights as functional assemblies;
- swappable pieces;
- real surface shape instead of drawn lines;
- interior packaging from photos.

The first build was geometry-accurate but not *realistic*. Realism came only from repeated feedback loops.

## 3. What went wrong (and the root cause)

| # | Problem | Root cause | Prevention (now in the process) |
|---|---|---|---|
| W1 | The empty prompt file was discovered only at the start | No check that input files were complete | Phase 0 checks that inputs exist and are not empty |
| W2 | The R1T DWG and the R2 PDF covered different vehicles | Sources not checked against the target vehicle | Inventory must state which vehicle each source describes; ask about mismatches |
| W3 | Inverted lofts, mirrored vehicle, BVH face order, end caps | Geometry engine bugs found only by rendering | Engine fixed. Lessons file; per-zone winding check; driver-side check in the review pack |
| W4 | DWG guide lines drawn as black seams | Every drawing line was treated as a panel gap | Classify drawing lines up front: panel gap, character line (shape) or outline. Only gaps become seams (`seams.keep_near`) |
| W5 | Windows only partly glass; body-in-white visible | Zones traced too tightly; no interior trims | Daylight opening = glass. Pillar and roof-rail trims are standard parts |
| W6 | Interior wrong: seats at the B-pillar and too low; rear seats outside the cab | Interior packaged without photos; validation did not check fore-aft | Reference photos gathered in Phase 1. `interior in cabin` gate checks X/Y/Z. Driver-eye render is a required review |
| W7 | Interior boxy | Box primitives were the default for interior parts | Interior builders are lofts by default (dash layers, sculpted seats, console tub); boxes only for small details |
| W8 | Lights were flat coloured plates, then light came from the wrong place | Lamps modelled as decoration; light sources hand-placed | Lamps are multi-layer assemblies with per-function emitters; sources derived from emitter geometry and parented to the lamp |
| W9 | Pieces not individually customizable (bumpers, fenders, rockers) | Material slots keyed by shared material, not by part | Every customizable piece is its own part and slot (`parts:` allow-list). Variants are their own `category: accessory` parts |
| W10 | Front end flat; grille corner steps; fascia reflection seam; hidden structure poking through | Flat end caps; relief applied twice (cap vs ring); hidden-structure clearance never checked | `front_relief` uses one shared offset function for cap and rings; `smooth_with` for shading across panels; hidden-structure clearance review after any skin change |
| W11 | Black arch band jagged; bumper/fender joint stepped | Zone polygons cut across quads diagonally | Snap zone boundaries to station/row breaks (`extra_stations_u`, `side_breaks_v`). Prefer vertical/horizontal joints, or add a shut-line part |
| W12 | Off-road guard was a flat slab | Accessory placeholder never revisited | Accessory parts use real builders (`bent_plate` etc.) and get a close-up review |
| W13 | Textures arrived late; trim swaps lost textures; GLB size grew | Texturing was an afterthought | Texture kinds are assigned when a material is created. Swap path loads texture files. Budget: raw GLB ≤ 30 MB, `.min` ≤ 20 MB |
| W14 | Triangle budgets stale (many "over budget" warnings ignored) | Budgets set before builders matured | Budgets per assembly only (`spec.triangle_budget`), and a failed budget is a real failure. Per-part budgets removed *(implemented: build output is now clean)* |
| W15 | Ad-hoc debug renders kept in a scratchpad | No inspection tool in the toolkit | `tools/inspect/inspect.mjs` (hide, target, zoom) and `tools/review-pack.mjs` (standard review set) *(implemented: `npm run inspect`, `npm run review`)* |
| W16 | Camera presets left/right swapped; docs described the root transform differently | Convention not tested | Test asserts `left` = driver side; one canonical statement of the transform |
| W17 | Long serial work by the orchestrator | Some independent work stayed serial | Run geometry, viewer and textures in parallel from the start, with strict file ownership |
| W18 | The raw inspector showed every bolt-on accessory at once | Variant visibility existed only in the viewer | Parts carry `userData.category`; the inspector hides `accessory` parts unless `--accessories` *(implemented)* |
| W19 | The inspector timed out (30 s) when several builds and renders ran in parallel | SwiftShader is slow under load | Screenshot timeout raised to 300 s. Under parallel load, expect renders to take minutes *(implemented)* |
| W20 | A geometric "smoothness" metric could not tell the fascia bug from the fix (the flat, buggy face scored smoother) | Numeric proxies miss reflection and shading artefacts | Judge surface quality from identical close-up renders against a known-bad and a known-good reference; use numbers only for hard facts (dimensions, parts, functions) |

## 4. What went right (keep doing this)

- **Spec-driven everything.** One `spec.json` with provenance per value. Every change is a spec edit plus a 3–10 s rebuild, so iterating on user feedback was fast and repeatable.
- **Per-view, per-axis blueprint scaling** from labelled dimensions, plus anchor remapping (nose, axles, tail). This handled an illustrative drawing robustly.
- **Two engines.** OpenSCAD for prismatic hard parts, three.js lofts for skin, glass, interior and textures, with materials and names assigned only at assembly.
- **The body shell as a master surface split into zones.** Panels share one continuous surface, so gaps and continuity are correct by construction, and each zone is still its own part.
- **Visual review after every change.** Most real defects were invisible to tests. The habit of rendering, looking and fixing caught them.
- **Validation measured from the built GLB**, not the spec. This caught real regressions: bumper overhang, running-board width, rear seats behind the cab, accessory hooks.
- **Parallel agents with strict file ownership.** Viewer, lights, materials, textures and references ran concurrently without conflicts.
- **Reference brief from photos** (`ingest/reference-brief.md`), with calibrated dimensions and a prioritized top-10. It turned vague "make it realistic" requests into numbers.
- **Data-driven customization.** Material slots, part variants, paint finishes and lamp functions are all spec data, and the viewer is generic.

## 5. Answers to the key design questions

### 5.1 Should every part be modelled individually, textured, then assembled?
**Yes, with one important exception: the outer body skin.**

- **Model individually, texture, then assemble:** lamps, grille, wheels, tyres, mirrors, handles, bumpers' trim inserts, skid plates and all accessories, seats, dash, console, steering wheel, door cards, displays, and all chassis parts.
  - Each one is a **component** with its own builder, materials (with texture kinds), named sub-meshes, an anchor (where it mounts), and optional variants. This gives maximum customization: swap the part, swap its materials, toggle it.
- **The exception (master-surface then split):** the painted outer skin (fenders, doors, hood, quarters, bumper covers, fascia).
  - Modelling these separately creates gaps, mismatched curvature and reflection seams. That was the cause of W10 and W11.
  - Build one continuous master surface from the blueprint, sculpt it (flares, creases, nose relief), then **split it into panel parts** along real shut lines. Each panel is still an individual, swappable part with its own material slot. The panels share normals across joints (`smooth_with`) and get thin shut-line parts where they meet.
- **Assembly** attaches components to anchors on the skin or chassis: lamp outlines projected from the drawing, mirror points, wheel centres, seat H-points. Assembly also applies materials and textures, mirroring, closure pivots and variant tagging.

### 5.2 How should lights work?
Treat every lamp as a **functional assembly**:
1. Layers from back to front: housing → metallised reflector → **emitters per function** (`mat-lamp-drl|low|turn|fog|tail|brake|reverse`, each with on/off colour and intensity) → bezel ring → thin lens (opacity, not transmission).
2. The viewer **derives light sources from emitter geometry**: position from the emitter centroid, direction from its normal. Sources are parented to the lamp, so they follow closures (tailgate).
3. **Behaviour model**, as on the real vehicle:
   - DRL drops to position level when headlights are on;
   - brake is about 2.75× tail;
   - turn blinks at 1.5 Hz (fast on, slow off) and dims the DRL on its side;
   - hazard blinks both sides;
   - reverse lights white segments plus wide rear spots;
   - an optional welcome sweep.
4. Keep red and amber emissive ≤ about 2.2 under ACES. Use spot "glow" lights rather than point lights, which leak through the body. Enable bloom automatically at night.
5. Review renders: night lights-on, brake plus signal, reverse, in front-3q, rear-3q and rear views.

### 5.3 How should interiors be modelled from imagery?
1. **Gather 12–20 interior photos in Phase 1**, not after the first build. Needed shots: dash from the rear seat, driver view, wheel close-up, console, front seats in side view, rear bench, door card, headliner/roof, and trim detail. Get a dark and a light trim.
2. **Calibrate from known objects:** steering wheel about 370 mm, screen diagonal from the spec sheet, seat width about 540 mm, plus the cabin envelope from the body shell. Write `ingest/reference-brief.md` with positions in spec coordinates, a materials palette (hex), and a top-10.
3. **Package before styling.** Place the H-points, steering wheel centre, eye point and dash depth first, and check them with the interior-driver camera and the `interior in cabin` gate (X/Y/Z).
4. **Build with lofts:** layered dash, sculpted seats with separate inserts, console tub. Boxes are only for small details.
5. **Texture as you go:** wood (walnut or ash), leather grain, perforated quilt, knit or suede, carpet, brushed and knurled metal. Every trim family gets its own material id so it can become a material slot.

---

## 6. The optimized workflow (use this for every vehicle)

The phases are ordered so that realism inputs come *before* geometry. Each phase ends with a gate.

| Phase | Do | Gate |
|---|---|---|
| **0. Intake** | Check inputs exist and are not empty; bootstrap the toolkit; `cli new <id> --body`; copy sources. List which vehicle and variant each source describes. Ask about mismatches and the output format | Inventory written, all mismatches resolved with the user |
| **1. References and ingest** | Ingest DWG/PDF. **Download 25–30 reference photos** (exterior and interior, dark and light trims) with a sources table. Write the reference brief (exterior surfaces, front/rear detail, interior packaging, palette, top-10). Classify every drawing line: gap, character line or outline | `blueprint.json`, view PNGs viewed, `reference-brief.md`, `gaps.md` |
| **2. Spec skeleton** | Dimensions with provenance; anchors; body-shell tables; zones split along **real shut lines**; part list from the body-style template; material library with texture kinds; material slots and part variants planned | Schema valid, references resolve, every customizable piece is its own part |
| **3. Master skin** | Loft, sculpt (flares, creases, tucks), nose and tail relief, glass openings, panel split, shut lines, `smooth_with` groups. Inspect zone colours in L1 | Review pack (exterior and close-ups) vs reference photos; no stray seams; winding 100% outward |
| **4. Structure and chassis** | OpenSCAD frame, suspension, brakes, rims; body-in-white sweeps 50–100 mm inside the skin | Clearance: nothing hidden pokes through (front/rear/side ortho); wheel centres exact |
| **5. Components** | Lamps (functional assemblies), grille, mirrors, handles, wheels, plates, accessories (`category: accessory`) | Close-ups vs photos; night light renders |
| **6. Interior** | Package from the brief, then lofted dash, seats, console, door cards, trims; textures | Interior-driver and cabin cutaway renders vs photos; cabin-fit gate |
| **7. Materials and customization** | Textures baked; slots (`parts:` allow-lists); variants; paints | Paint matrix; slot and variant renders; swaps keep textures |
| **8. Validate and ship** | `validate` (all PASS), `npm test`, `export`, full review pack, README, visual-review log | All gates pass; screenshots viewed and logged |

**Parallelism.** After Phase 2, run three workstreams at once, each owning different files:
- geometry and spec (orchestrator);
- viewer, lights and customization UI (agent, `viewer/**`, `tests/**`);
- textures and materials (agent, `tools/lib/textures.mjs`, `postprocess.mjs`, texture blocks).

A fourth agent can do reference gathering in Phase 1.

**Review discipline.** Run `npm run review <id>` (or `--quick`) after each phase, open every image, and log findings in `reports/visual-review.md`.

### 6.1 Change-request loop (after the first ship)
Most of the R1T time went into user change requests. Handle each one the same way:
1. **Locate.** Render the area first with `npm run inspect -- <glb> /tmp/x <views> --zoom 3 --target …`, so you see what the user sees. Name the parts involved (node names = part ids).
2. **Diagnose.** Check `lessons-learned.md`; most visual bugs are listed there.
   - Decide the level: spec value, zone rule, generic builder, or viewer.
   - Prefer a spec change. Change a builder only when a new capability is needed, and keep it generic for every vehicle.
3. **Fix**, then `build` (3–10 s), then `validate`.
4. **Re-render the same views**, plus the neighbouring area; fixes often expose hidden structure or shift adjacent panels. Open the images.
5. **Log** the change as one row in `visual-review.md`, and add a lesson if the cause is new.
6. **Batch** related requests (e.g. all front-end issues) into one rebuild and review cycle.

### 6.2 Definition of done (per model)
- [ ] `validate` passes every check (dimensions measured from the GLB, cabin fit, symmetry, per-assembly budgets, paint coverage, gltf-validator).
- [ ] `npm test` is green.
- [ ] The full review pack was rendered and every image opened. Exterior, nose, tail, arches, cabin, night lights (on, brake + signal, reverse) and the paint matrix were checked against reference photos.
- [ ] No drawing guide lines are visible; only real panel gaps are.
- [ ] Every customizable piece has a slot or variant, and swaps keep textures.
- [ ] `export` gives `.min.glb` ≤ 20 MB.
- [ ] README and `gaps.md` are updated, and open decisions are listed for the user.

## 7. Component catalogue (standard parts for any vehicle)

| Assembly | Parts | Builder | Customization |
|---|---|---|---|
| Exterior body (master skin, split) | hood, front fenders, doors (skin/frame), quarters/rear fenders, roof, fascia, tailgate/trunk, bed sides | `shell_zone` + `body_shell.sculpt`, `front_relief`, `smooth_with` | Paint zones; per-panel slots (body/accent/black/matte) |
| Exterior trim | front/rear bumper covers, rocker cladding, grille, mirrors, handles, badges (neutral), skid strip, tow covers, wipers, roof rails | `shell_zone`, `grille`, `surface_feature`, `extrude_side_profile`, `rounded_boxes` | Slots per piece; brightwork slot |
| Glass and lighting | windshield, door/rear/roof glass, headlamps, DRL bar and wraps, outer lamps, fogs, tail bar, corner tails, CHMSL, reflectors | `shell_zone` (glass), `surface_feature` with layered lamps | Lights API; lens tint |
| Wheels and tyres | rims, tyres, centre caps, brakes | `scad_module` (rim), `tire`, `lathe` | Wheel finish slot; caliper paint |
| Frame and BIW | pack, rails, crossmembers, arms, dampers, drive units, pillars, rails, castings | `scad_module`, `sweep_tube`, `rounded_boxes` | Structure view (material classes) |
| Interior | dash (layered), displays, wheel, console, seats (front/rear/centre), door cards, pillar/roof trims, headliner, carpet, mats, overhead | `dash`, `seat_sculpted`, `steering_wheel`, `loft_layers`, `shell_offset`, `rounded_boxes` | Seats, inserts, wood, metal slots |
| Accessories | running boards, skid guards, step pads, racks, bed covers | `bent_plate`, `rounded_boxes`, `sweep_tube` | `part_variants` |

## 8. Tooling summary

| Tool | Purpose |
|---|---|
| `tools/cli.mjs` | new / ingest / build / validate / render / export / list / doctor |
| `tools/ingest/extract-dwg.mjs`, `grid-view.mjs`, `chain-curves.mjs` | DWG to blueprint; mm grids for tracing; chain drawing curves (arches, character lines) |
| `tools/inspect/inspect.mjs` | Close-up debug renders (hide, target, zoom; accessories hidden unless `--accessories`) |
| `tools/review-pack.mjs` | Standard review renders after each phase |
| `tools/render.mjs` | Viewer-accurate renders (lights, scene, variants, materials, paint matrix) |
| `tools/lib/validate.mjs` | Gates measured from the GLB |
| `viewer/` | Paint, slots, variants, lights, structure view, JS API |
| `npm run review <id> [-- --quick]` / `npm run inspect` | Shortcuts for the review pack and the inspector |
| `<skill>-workspace/grade.mjs` | Scripted grader for skill evals (§10) |

## 9. Metrics to track per model
- Revision loops per area (exterior, front, interior, lights). Target: at most 2 after the first review pack. The R1T took 4–6 per area.
- Share of values from source files or photos versus estimates. Target estimated ≤ 25%; the R1T was 33%.
- Review-pack images viewed per phase (must be all of them).
- GLB size (raw ≤ 30 MB, `.min` ≤ 20 MB), triangles (≤ 1M), gate pass rate (100%).
- Change-request turnaround: render → diagnose → fix → re-render in one cycle, with no regressions in neighbouring areas.

## 10. Evaluating and improving the skill
The skill itself is tested like code. The method, from the first eval round:

1. **Realistic prompts covering the main task types:**
   - a new vehicle from a drawing;
   - adding a variant to an existing project;
   - a lamp-behaviour fix;
   - a surface or shading fix.
   Keep them in `evals/evals.json`, with assertions.
2. **Fair baselines.** Each prompt runs twice in parallel, with and without the skill, each in its own isolated copy of the project.
   - **Strip everything that carries the skill's knowledge** from both copies: CLAUDE.md, `docs/`, `.claude/agents`, the pipeline spec. The comparison then measures the skill, not the project docs.
   - Runs may not read the original project or other eval directories.
3. **Bug injection for fix prompts.** Fix-type prompts need the bug to exist, so re-introduce it in the copy:
   - single-material flat tail lamps;
   - an un-wrapped nose relief without `smooth_with`.
   Pre-build the copies so runs start from the user's state.
4. **Grading.**
   - **Scripted assertions** for hard facts: the GLB exists, part counts, lamp functions per unit read from GLB `userData`, `validate` PASS, tests green, registry entries, reported screenshots that really exist.
   - **Visual judgement** for surface quality: identical grader renders (`inspect.mjs`, fixed camera) compared with a known-bad and a known-good reference render. Don't trust numeric smoothness proxies (W20).
5. **Record per run:** timing and tokens (captured when each run finishes), `grading.json` (`text`/`passed`/`evidence`), then aggregate into the benchmark and review it in the eval viewer.
6. **Improve.** Look for:
   - assertions that pass with and without the skill (they don't discriminate);
   - helper scripts every run rewrote (bundle them);
   - places where runs ignored or misread the skill (tighten the wording).
   Then iterate into `iteration-<n+1>/` with the same prompts.


---

## 11. Version 3 (2026-10-09): part-by-part build retrospective (Mercedes-AMG GT 43 X290)
The full project write-up is at `/home/jfox/Projects/benz/models/amg-gt43-x290/reports/retrospective.md`.

**The build:** 285 parts (96 mechanical, 58 body panels as manufactured solids, 93 components and interior, 30 body-in-white), an 18-stage plant-order assembly simulation, catalog links, photo-skinned cockpit and working closures.

**User callouts (each now preempted):**

| Callout | Preemption |
|---|---|
| Build the exterior pieces individually, like a real car | Panels default to `solid`; closures carry their children; assembly sequence |
| No triangle budget | Phase 0 "detail ceiling" question |
| Parts poke through; panels lack curves; do a realism sweep | Clearance gate; `review-compare.mjs` after every phase |
| Recreate the logo; match the grille; hood grooves too close | Brand-marks question; molded grille and emblem library; feature inventory with spacings |
| Rear emblem on the body / not floating | `transform.snap` + attachment gate |
| Use the photos' shading and lines for the side curves | Highlight-line pass + fitted character lines |
| Photo skins for the dash, screens and gauges | `image_panel` + image textures by default |
| Seat quilting; all closures open with glass and frames | Template-material lint; open renders; closure gate; DLO and glass split at shut lines |

**Process changes:**
1. Phase 0 probes source access and asks every decision in one round.
2. Phase 1 writes a feature inventory and a variant-difference list.
3. Generators author the spec.
4. Every phase ends with `validate` + `review-compare` viewed **before** reporting.
5. The skill toolkit is re-synced from the project at the end of each build (it had fallen behind a sibling project).

See `references/realism-checklist.md` and `references/part-by-part-builds.md`.

---

## 12. Version 4 (2026-10-10): photo-only GT3, comparative sweeps, reverse-engineering as a calibration standard
**Build:** Porsche 911 GT3 992.2 from 24 configurator renders (7 views × 3 paints) plus 3 interior shots, with no drawings. 343 parts. Later, a reference GLB supplied by the user was used to calibrate.

**User callouts (each now preempted):**
| Callout | Preemption |
|---|---|
| Headlights too long and flat; bonnet curves leading into the lights too flat | Measure the lamp through recovered cameras; the crest comes from the trace (never a low-order fit across the lamp); lamp pods are their own sections |
| Too many grooves and hills on the bonnet | No stacked sculpt regions on the lid; C1 tables; zebra check after every lid change |
| Bonnet slots should be real vents | Openings are zones plus relief pockets (holes), not projected decals |
| Roof, windshield and rear fuller, rounder, wider; windshield convex | Per-station sections (outline loft); windshield base from a view that sees it; convexity check on the windshield profile |
| Rear needs definition (lights, exhaust, bumpers) | Relief regions for the plate recess, shoulder step and band inset; louvred lid from measured extents |
| Constantly compare with the imagery from every angle | `sweep.sh`: camera-matched white and dark-paint composites plus per-part confidence after every change |
| Confidence ≥ 0.8 (defining parts ≈ 0.9) | `part_scores.py` material agreement → confidence in provenance; the sweep log |
| Brand marks (crest, PORSCHE, GT3) | Phase 0 brand-marks question; `tools/scad/badges.scad` (layered crest, lettering with OFL fonts) placed with `transform.snap` |
| Reverse-engineer a GLB, then make the process photo-only | The `vehicle-photo-measurement` skill: cue dictionary calibrated against the reference; the reference track is optional |

**Process changes:**
1. Phase 1b (the `vehicle-photo-measurement` skill) is required: cameras, observability, rays, cue dictionary.
2. Sweeps after Phases 3, 5 and 7 and after every change request, with per-part confidence targets.
3. If a reference model exists, first calibrate the cues with it (to extend the dictionary); only then, if asked, drive the outline loft from it.
4. New builder capabilities: outline loft (`outline_sections`), `offset: 'view'` features, `scale_by_u`/`offset_by_u`, C1 sculpt tables, `plan_half.scale_by_u`, `section_profile.upper_fullness`.

---

## 13. Version 5 (2026-11-02): Cadillac Escalade IQ, vector CAD base, region passes, process over copies
**Build:** Cadillac Escalade IQ from a full wireframe set ("vector model" views), a calibrated multiview, a top view,
3/4 renders, studio front and rear photos, and close-ups the user supplied mid-build. 260 parts, 3.38 M triangles, 20
sweeps. It shipped as PR #1 (app v0.2.0).

**Theme:** the richest source, the vector imagery, was used as a *check* rather than as the *base*. The exterior was
reviewed only where the user pointed: 17 callouts, 11 of them "now do region X properly". The fixes are a vector
CAD-base phase (`vector-cad-base.md`), region passes run unprompted (`region-passes.md`), and an end-of-session
retrospective (`process-improvement.md`), so the next user doesn't have to drive the review.

**Callout ledger:**
| # | Callout (user) | What went wrong | Root cause | Prompt that would have prevented it | Preemption |
|---|---|---|---|---|---|
| 1 | "instead of referring to old models … make its own base" | Scaffolded from scout-terra; copied generators | `--from` offered as a shortcut | "Scaffold fresh; use other builds only as process" | Own-base directive; `process-improvement.md` §1 |
| 2 | "There is a whole vector model … use that as a CAD base" | Wireframe treated as a secondary reference | No track for vector input | "Treat the wireframe as CAD: lift every loop first" | Phase 1c, `vector-cad-base.md` |
| 3 | "rear glass and D-pillar … too flat … wing not assembled" | Backlight read from the side silhouette (the spoiler) | No SUV backlight cue; rear loops not lifted | "Read the backlight from the see-through band and the rear loops" | Region pass 7; lessons |
| 4 | "reanalysis of the side curves using the vectors" | Sections from the silhouette and plan | Section loops not lifted before lofting | "Lift each shut-line section and loft from those" | Region pass 2; Phase 1c step 5 |
| 5 | "windshield more complex as it approaches the hood" | Simple base curve and corners | Base not read from the vector | "Take the windshield base curve from the front-3/4 loops" | Region pass 5 |
| 6 | "hood … remove the indentation … rounder edge into the grille" | Step between hood lip and brow | Nose roll radius unmeasured | "Match the nose roll to the loop density" | Region pass 3 |
| 7 | "add the curves on the hood … from the source imagery" | Hood creases never modelled | Feature inventory didn't mine the hood loops | "Inventory every loop on each panel" | Form map, region pass 4 |
| 8 | "roof rail … lowered enough to touch the roof" | Rails floated 25–51 mm | Path height from the side-view top edge | "Seat add-ons on the skin along their length" | Region pass 6; checklist |
| 9 | "creases wider toward the windshield … middle poke up … smooth" | Constant spacing, centre sunk, step blend | No spacing-at-both-ends or sign rule; polygon edge on w = 0 | "Measure crease spacing at both ends; read the sign from shading; luxury = soft" | Region pass 4; vector caveats |
| 10 | "use the multiview rear to update the font and text" | IQ instead of IQL; font silently missing | Badges not read at zoom; no font check | "Read every badge at 8×; verify the font loads" | Region pass 12 |
| 11 | (close-ups supplied: wordmark, tail lamp) | Generic letterforms and lamp graphics | No close-up request at intake | "Ask for close-ups of badges, lamps and grille" | Phase 0 question |
| 12 | "windshield … wider base … trapezoid … shift the A-pillar" | Near-rectangular pane, wide pillars | Greenhouse never checked in the front view | "Read the glass taper in the front view" | Region pass 5; observability row |
| 13 | "… correct details for the grille and the bumper" | Generic grille; plate recess; template leftovers | Trim not identified; no leftover lint | "Identify the trim; strip template variants" | Phase 0 trim; region pass 10 |
| 14 | "update the rear … shape and design … curves of the vectors" | Tail rounded in plan; generic bumper | Top-view trace trusted at the corners | "Square the plan where the end views show a flat face" | Region passes 1 and 8 |
| 15 | "skip the license plates" | Plate recesses were modelled | Not asked at intake | "No plates" | Phase 0 question (plates: none by default) |
| 16 | "commit … following my global rules" | Subject without a blank line | Message built without a heredoc | "Use the global commit format" | `process-improvement.md` §5 |
| 17 | "update the app version with the PR …" | App was unversioned | No ship step for versioning | "Bump the version and changelog in every PR" | Phase 8 step; global CLAUDE.md |

**What went right (keep it):**
- Calibrated end views (`px-scales.json`) made every later photo registration a two-number fit.
- Same-camera grey/white/wireframe triplets gave the relief sign.
- Library growth stayed opt-in (Cadillac badge parameters), so regressions stayed clean.
- Cross-sections settled the hood "valley" in one pass, where renders alone had not.
- Every sweep was logged with the renders viewed.

**Process changes:**
1. Phase 1c, the vector CAD base, runs whenever vector or wireframe imagery exists. It writes the form map per region.
2. The region passes (13 regions, in order, with the neighbour rule) run before the first hand-off and after changes.
3. Phase 0 also asks for close-ups (badges, lamps, grille, wheels), the target trim, and licence plates (default none).
4. Phase 8 adds the version bump, changelog and tag, and an unprompted end-of-session retrospective with a callout
   ledger.
5. Skill updates are additive, with explicit supersede notes. Topics with their own sequence get their own reference
   file.

---

## 14. In-build ledger (DB12 Volante S, 2026-11-03; written as it happens, per process-improvement.md §2)
| Callout (user) | What went wrong | Root cause | Prompt that would have prevented it | Preemption |
|---|---|---|---|---|
| "there are clearly some differences in the shape and form that need to be fixed that should be in the queue" | Measured differences sat only in log "open" lines | No tracked queue | "Keep a shape queue from the first overlay" | `reports/shape-queue.md` (vector-cad-base.md pitfalls) |
| "the red lines you are using as a reference are clearly off" / "every single red line used in the analysis is off" | The overlay projected a published-scale model through cameras fitted to published-dimension landmarks, without the silhouette alignment, and the colours weren't explained | Skipped the measurement skill's residual-alignment step; worked in the published frame instead of the asset's | "Align on the paint mask, report the IoU, say what red is" | full-wireframe track step 5; `gen/overlay.py` |
| "I want the measurements to be more exact, truly mapping to the true form of the vehicle" | A loft from 2D traces and 2 lifted sections reached IoU 0.53–0.74 only | A trace-and-loft method used where a full wireframe set allows measurement | "Calibrate every view, carve hull sections, triangulate the lines" | full-wireframe track steps 1–4 |
| "these are the preemptive things that can be done to improve the process, especially when the vehicle is so thoroughly outlined" | The skill only said to "mine the vectors" | The vector track had no reconstruction sequence | – | this section; realism-checklist Phase 0 item |
