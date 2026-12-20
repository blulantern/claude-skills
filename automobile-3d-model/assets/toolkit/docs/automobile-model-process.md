# Automobile 3D model process: retrospectives and optimized workflow

This is the **vehicle-agnostic** process for every build in this pipeline. It records what happened on each build, what went wrong and why, what worked, and the workflow to use for every future vehicle.

The reusable skill `~/.claude/skills/automobile-3d-model` implements this process:
- `SKILL.md` gives the run order;
- `references/realism-checklist.md` lists the checks to run without being asked;
- `references/part-by-part-builds.md` covers catalog, mechanicals, closures and assembly.

**Vehicle-specific facts never go in this document.** They go in a per-project brief (§7.1) and in `models/<id>/ingest/`.

| Version | Date | From |
|---|---|---|
| 2.1 | 2026-10-08 | Rivian R1T retrospective: inspector and review pack, assembly budgets, accessory tagging, change-request loop, definition of done, skill evals |
| 2.2 | 2026-10-08 | BMW i7 (G70) and XM (G09) brief: project-brief rules, DWG triage, hypotheses checklist, multi-vehicle order and sharing, realism-first budgets, surface fairing |
| **3.0** | **2026-10-09** | Mercedes-AMG GT 43 (X290) part-by-part build: Phase 0 access and decisions, generators, manufactured panels, closures, molded components, photo skins, mechanicals, assembly simulation, six new validation gates. Merges the agnostic parts of the BMW brief, which is now BMW-only (it lives in the BMW project) |
| **3.1** | **2026-11-02** | Cadillac Escalade IQ: own base per vehicle (no copies of another model), vector/wireframe imagery as the CAD base (Phase 1c form map), region passes run unprompted, end-of-session callout-ledger retrospective, additive skill updates, versioned releases |

---

## 1. What has been built

| Build | Result | Signature lessons |
|---|---|---|
| **Rivian R1T** (pickup, EV) | 215 parts, about 830k triangles, 34 gates, 70 tests | Master skin split into panels; lamps as functional assemblies; interior from photos; data-driven customization |
| **BMW i7 / XM** (sedan EV, PHEV SUV) | About 205 / 235 parts each, built one after the other | Per-view DWG triage; surface fairing (C1 tables, shell-wide normals, zebra review); raster tracing of missing views; copy-then-diverge sharing between vehicles |
| **Mercedes-AMG GT 43 X290** (4-door liftback, ICE AWD) | 285 parts (96 mechanical, 58 solid body panels, 93 components and interior, 30 body-in-white), about 5.7M triangles, 39 gates, 119 tests, 18-stage assembly simulation | Part-by-part as manufactured; closures carry their children; emblems snapped to the surface; photo skins; clearance and attachment gates; parts-catalog links |
| **Cadillac Escalade IQ** (full-size SUV, EV) | 260 parts, about 3.4M triangles, 39 gates, 143 tests, 20 sweeps | Own base; wireframe as the CAD base (loops lifted on station planes); relief sign from same-camera shaded twins; greenhouse taper read in the front view; production wordmark as a polygon face; app versioning |

## 2. Timelines in brief

- **R1T.**
  - A seven-line prompt became the pipeline. The DWG was illustrative, with a different scale per view.
  - After the first build, every user request was something the process should have planned for: photos, functional lights, swappable pieces, real surface shape, interior packaging.
  - The first build was geometry-accurate but not *realistic*.
- **BMW i7 and XM.**
  - Two DWGs in different versions; one lacked a plan view, which was traced from a press-kit raster.
  - Built strictly one after the other, sharing toolkit, materials and slot names and diverging everything measured.
  - Zebra reviews exposed stepped reflections, which led to the fairing work.
- **AMG GT 43.**
  - Source: a parts-catalog URL (bot-protected).
  - The only drawing was third-party line art of a **sibling variant** (GT 63).
  - Built part by part: OpenSCAD mechanicals, a master skin split into **solid** panels, molded components, an interior with photo skins, a plant-order assembly simulation.
  - The user still had to call out nine classes of defect, listed in §3.3. Each is now a gate or a checklist item.

## 3. What went wrong (and the prevention now in the process)

### 3.1 Rivian R1T
| # | Problem | Root cause | Prevention |
|---|---|---|---|
| W1 | Empty prompt file found only at the start | Inputs not checked | Phase 0 checks that inputs exist and are not empty |
| W2 | DWG and PDF described different vehicles | Sources not checked against the target | The inventory states the vehicle, variant and market of each source; ask about mismatches |
| W3 | Inverted lofts, mirrored vehicle, BVH face order, end caps | Engine bugs found only by rendering | Engine fixed; lessons file; per-zone winding check; driver-side check |
| W4 | DWG guide lines drawn as black seams | Every line treated as a panel gap | Classify every line: gap, character line or outline |
| W5 | Windows only partly glass; body-in-white visible | Zones traced too tightly; no interior trims | Daylight opening = glass; pillar and roof-rail trims are standard parts |
| W6 | Seats misplaced; rear seats outside the cab | Interior packaged without photos; no fore-aft check | Photos in Phase 1; cabin X/Y/Z gate; driver-eye render required |
| W7 | Interior boxy | Boxes as the default | Lofts by default; boxes only for small details |
| W8 | Flat lamp plates; light from the wrong place | Lamps were decoration | Multi-layer lamps; light sources derived from emitters and parented to the lamp |
| W9 | Pieces not individually customizable | Slots keyed by shared material | Every customizable piece is its own part and slot (`parts:` allow-list); variants are `category: accessory` |
| W10 | Flat front, grille corner steps, reflection seam, structure poking through | Relief applied twice; no clearance check | One shared relief offset function; `smooth_with`; clearance review (now a gate, §3.3) |
| W11 | Jagged arch band, stepped joints | Zone polygons cut quads diagonally | Snap zone boundaries to station and row breaks |
| W12 | Accessory was a flat slab | Placeholder never revisited | Real builders (`bent_plate`); close-up review |
| W13 | Late textures; swaps lost textures | Texturing an afterthought | Texture kind assigned when a material is created; swaps load files |
| W14 | Stale triangle budgets | Set before the builders matured | Per-assembly budgets; an overrun is a failure until deliberately raised |
| W15 | Ad-hoc debug renders | No inspection tool | `tools/inspect/inspect.mjs`, `tools/review-pack.mjs` |
| W16 | Camera presets left/right swapped | Convention untested | A test asserts `left` = driver side |
| W17 | Long serial orchestration | Independent work kept serial | Parallel workstreams with strict file ownership |
| W18 | Inspector showed every accessory | Visibility only in the viewer | `userData.category`; accessories hidden unless `--accessories` |
| W19 | Inspector timeouts under parallel load | SwiftShader is slow | Timeouts raised; heavy renders run one at a time |
| W20 | Numeric "smoothness" rated the buggy face smoother | Numeric proxies miss shading | Judge surfaces from matched renders against known-good and known-bad references |

### 3.2 BMW i7 / XM
| # | Problem | Prevention |
|---|---|---|
| B1 | Agent file pointed to a missing manual and contained R1T-only facts | The agent is now generic and loads the skill; vehicle facts live only in the project brief |
| B2 | Two DWG versions (AC1021 / AC1032) with different reader support; one view missing | Source triage (§5.2) with a fallback ladder; raster trace (`trace-raster.mjs`) for missing views |
| B3 | Stepped, zig-zag reflections | `body_shell.fairing` (C1-smoothed tables, denser rows, pinned crease rows, shell-wide normals); zebra review |
| B4 | Risk of copying grille, lamps and dimensions between sibling vehicles | Cross-vehicle traps (§7.3): reuse builders, never parameters |

### 3.3 Mercedes-AMG GT 43 (each row was a user callout, so each is now preempted)
| # | Problem | Root cause | Prevention (implemented) |
|---|---|---|---|
| A1 | The toolkit installed into the skill folder; the skill toolkit was older than a sibling project | Relative path in `bootstrap.sh`; improvements never synced back | Bootstrap resolves an absolute path and refuses the skill dir; **sync the toolkit back to the skill at the end of every build** |
| A2 | Catalog blocked by Cloudflare after a 25-minute run | Access not probed at intake | Phase 0 probes every source and asks for the access route in one round; never bypass bot protection |
| A3 | Drawing showed a sibling variant | No official drawing; no difference plan | **Variant-difference list** in Phase 1; photo overrides planned on day one |
| A4 | Body panels were zero-thickness surfaces | Default was skin zones only | `shell_zone` `solid` (thickness, hem or shut face, inner frame) by default |
| A5 | Seats, pillars, rails and the HVAC box poked through or blocked views | No clearance gate; members clamped by centreline only; seat base treated as H-point | Clearance gate; fit-inside-skin step; clamp by centreline + half-section; eye points in spec |
| A6 | 33/33 gates passed with visible defects | Gates covered dimensions and hygiene only | New gates: simple polygons, template placeholders, empty parts, hidden structure inside the shell, attachment, closure envelope |
| A7 | Grille jagged; logo wanted; hood grooves too close | Grille projected rather than molded; "no logos" assumed; spacing not measured | Brand-marks question; molded grille, emblems, mirrors and vents (`emblems.scad`); feature inventory with measured spacings |
| A8 | Rear emblem on the spoiler, then floating behind the car | Placed from outline extremes | `transform.snap` ray-casts onto the built skin; attachment gate |
| A9 | Side looked flat | Drawing lines only; raw chains with kinks | Highlight-line pass from photos; fitted character lines |
| A10 | Generic interior (boxes, teal quilt from another car) | Template materials; no photo skins | Photo skins (`image_panel`, `texture.type: image`); template-material lint; placeholder gate |
| A11 | Hood opened as strips; liftgate left a panel; door frames and vent glass stayed | Self-intersecting zone polygon; closure children missing; no open render | Open-state renders (`render.mjs --open`); closure gate; DLO trim and glass split at shut lines |
| A12 | Renders showed old geometry; decals upside down | The viewer loads `.min.glb`; glTF V axis | `render.mjs` falls back to the full GLB when `.min` is stale; V flip in `image_panel` |
| A13 | Builds killed; watchers reaped | `$fn` doubled; `pkill -f` matched its own shell; parallel heavy jobs on a 15 GB machine | `$fn` ≤ 64; heavy steps one at a time; self-safe kills; close Playwright browsers |

## 4. What went right (keep doing this)
- **Spec-driven everything, authored by generators** (`models/<id>/gen/*`). Every change is a generator edit plus a rebuild (about 1 minute with the OpenSCAD cache).
- **Per-view, per-axis blueprint scaling** from labelled dimensions, plus anchor remapping.
- **Two engines.** OpenSCAD for molded and prismatic parts; three.js for skin, glass, lamps, tyres, soft interior and decals. Materials and names are assigned only at assembly.
- **Master skin split into panels**, now solid manufactured parts.
- **Validation measured from the built GLB**, now including fit and attachment gates.
- **Visual review after every change**, now including reference|model panels (`tools/review-compare.mjs`).
- **Parallel agents with strict file ownership and exact data contracts:** references, research, catalog, viewer, textures.
- **Reference brief from photos**, now with a feature inventory and a variant-difference list.
- **Data-driven customization and behaviour:** slots, variants, paints, lamp functions, closures, assembly sequence, catalog refs.

## 5. Design answers

### 5.1 Model every part individually, then assemble?
**Yes.** The painted outer skin is the one exception in *construction*, not in *ownership*.
- **Components** are modelled individually with their own builder, materials, named sub-meshes and mount:
  - lamps, grille, emblems, mirrors, handles, vents, wheels, tyres, brakes, suspension, powertrain, exhaust;
  - seats, dash, console, steering wheel, door cards, displays.
  - Molded shapes come from OpenSCAD libraries. Placement uses hard points or `transform.snap`.
- **Body panels** come from one master surface (so curvature and gaps are continuous), split along real shut lines. Each panel is then a **solid** part (thickness, hems or shut faces, inner frames).
- **Closures** (doors, hood, liftgate or trunk) own everything that moves with them:
  - glass, including fixed vent lights in the door frame;
  - DLO trim, handles, mirrors, cards, lamps, badges, spoiler.
- **Assembly** applies materials, mirroring, pivots and variant tags, and fits hidden parts inside the skin. `spec.assembly_sequence` replays the plant order in the viewer.

### 5.2 Lights
Every lamp is a **functional assembly**: housing, metallised reflector, per-function emitters, bezel, thin lens (opacity). Light sources are derived from emitter geometry and parented to the lamp, so they follow closures.

Behaviour, as on the real vehicle:
- DRL drops to position level with headlights on;
- brake is about 2.75× tail;
- turn blinks at 1.5 Hz and dims the DRL on its side;
- hazard, reverse and an optional welcome sweep.

Rendering rules:
- Keep red and amber emissive ≤ about 2.2 under ACES.
- Use spot glows, not point lights.
- Light-guide graphics are ribbons along drawing chains.
- Projection depth must reach round the corner wraps.

### 5.3 Interiors from imagery
1. **Photos in Phase 1:** 12–20 interior shots, dark and light trims.
2. **Calibrate** from known objects (steering wheel about 370 mm, screen diagonal, seat width about 540 mm) and the cabin envelope.
3. **Package before styling:** H-points, wheel centre, eye points (`driver_eye_point`/`driver_eye_target` in the spec), dash depth. The seat builder's `position` is the seat base.
4. **Lofts** for dash, seats and console; boxes only for small details.
5. **Textures and photo skins:** procedural kinds (leather, perforated quilt, wood, carpet, brushed metal) plus photo skins for screens, console tops, speaker grilles and switch panels. Every trim family gets its own material id.

### 5.4 Surfaces
- Fairing on: C1 tables, pinned crease rows, shell-wide normals.
- Character lines are **fitted curves**.
- **Highlight-line pass:** the reflection bands in two or three photos set the sculpt profiles.
- Hood ridges use `top_regions[].line_top`.
- Judge from matched gloss renders. Zebra shows kinks at creases, but very dense lofts show probe noise.

---

## 6. The optimized workflow (every vehicle)

Realism inputs come **before** geometry; every phase ends with a gate. "Must" and "never" rules are gates; "should" rules are defaults you may depart from if you log the reason. **Never build before the Phase 0 and Phase 1 gates pass.**

| Phase | Do | Gate |
|---|---|---|
| **0. Intake, access, decisions** | Check inputs exist and are not empty; inventory which vehicle, variant and market each source shows (look, don't trust file names); **probe access** to every external source; ask once: variant, detail ceiling, brand marks, interior trim and photo skins, closures, catalog access route, output; bootstrap (sync from a newer sibling toolkit if one exists); `cli new` (template parts are placeholders) | Inventory and triage written; all mismatches and decisions resolved |
| **1. References, research, ingest** | Background agents: photos and official drawing, specs research (`specs-research.json`), catalog; source triage (§5.2 below); ingest (`extract-dwg` / `extract-svg` / `trace-raster`); classify every line; reference brief with **feature inventory**, **variant-difference list**, hypotheses status (§7.2) | `blueprint.json`; views opened; `reference-brief.md`, `gaps.md`, `ingest-report.md` |
| **1c. Vector CAD base** (when vector or wireframe imagery exists) | Register the wireframe cameras; classify the loops (seam, crease, outline, section, flow); write a **form map per region** (loops, crease spacing at both ends, relief sign from a shaded twin, roll radii); lift sections (`wireframe` provenance) | A form map for every region; lift rms recorded |
| **2. Spec via generators** | `gen/body.py`, `components.py`, `biw.py`, `mechanical.mjs`, `assembly.py`; dimensions with provenance and tolerance; anchors; zones on real shut lines (DLO split per door); materials with texture kinds or photo skins; slots and variants; closure children | Schema valid; refs resolve; simple polygons; no placeholders |
| **3. Master skin** | Loft, sculpt (fitted lines, highlight pass, hood ridges), relief, glass, panel split, `solid`, fairing; centreline panels single | Review renders and zebra/gloss vs photos; no stray seams; winding outward |
| **4. Structure and chassis** | OpenSCAD libraries (powertrain, suspension, wheels); body-in-white clamped by half-section; fit-inside | Hidden-structure gate; wheel centres exact |
| **5. Components** | Lamps (functional), molded grille, emblems, mirrors and vents, wheels per the target trim, accessories with real builders; `snap` placement | Attachment gate; close-up panels; night lights |
| **6. Interior** | Eye points, packaging, lofts, photo skins, palette check | Cabin fit; driver and rear renders vs photos |
| **7. Closures, materials, assembly** | Open renders of every closure; textures; slots, variants, paints; assembly-sequence check | Closure gate; paint matrix; swaps keep textures |
| **8. Validate and ship** | `validate` (all gates), `npm test`, `export`, review pack, `review-compare`, README, review log; **sync the toolkit back to the skill**; add new lessons; **region passes** run in order before the hand-off; version bump, changelog and tag; **callout-ledger retrospective, unprompted** (skill `references/process-improvement.md`) | Definition of done (§6.3) |

**Parallelism.**
- Phase 1 runs background agents for references, research and catalog.
- After Phase 2, up to three workstreams run with strict file ownership: geometry and spec (you); viewer, lights and UI (`viewer/**`, `tests/**`, `tools/render.mjs`); textures (`textures.mjs`, `postprocess.mjs`).
- Mechanical OpenSCAD work can run alongside the body.
- **Heavy steps run one at a time:** first OpenSCAD builds, full builds, Chrome renders.

**Review discipline.** After each phase:
- run `validate` and `node tools/review-compare.mjs <id>` (plus `npm run review <id>`);
- open every image and log findings in `reports/visual-review.md`;
- do this **before** reporting to the user.

**Budgets.** Ask for the detail ceiling.
- **Web-friendly:** raw GLB ≤ 30 MB, `.min` ≤ 20 MB, ≤ 1M triangles.
- **Realism first:** set `spec.triangle_budget` per assembly to what realism needs and record why. An overrun still fails until the budget is deliberately raised. The `.min.glb` must still orbit smoothly (aim for ≥ 30 fps at 1080p) and its size is reported.

### 6.1 Change-request loop
1. **Locate:** render the area (`inspect.mjs --zoom --target`, `render.mjs --open`, `ray-probe.mjs`) and name the parts.
2. **Diagnose:** check `lessons-learned.md` and decide the level (generator value, zone rule, generic builder or library, viewer). Prefer the generator; change builders only for new, generic capability.
3. **Fix**, then `build`, `validate`, `export`.
4. **Re-render** the same views plus the neighbouring areas.
5. **Log** a row in `visual-review.md`.
6. **Generalize:** if the defect is a class, add a gate or a checklist item.
7. **Batch** related requests. If the fix is in shared code, rebuild and validate **every** vehicle that uses it.

### 6.2 Metrics per model
- **Revision loops** per area after the first review: ≤ 2. The R1T took 4–6; the GT 43 needed nine user callouts, which this version now preempts. Each later vehicle should need fewer loops than the one before; if it doesn't, find out which lesson was not carried over.
- **Estimated share** of values ≤ 25%.
- **Images viewed:** all of them.
- **Gate pass rate:** 100%. Triangles, GLB sizes and viewer fps reported.
- **Turnaround:** render → diagnose → fix → re-render in one cycle, without regressions.

### 6.3 Definition of done (per model)
- [ ] `validate` passes every gate (dimensions from the GLB, cabin fit, symmetry, budgets, paint coverage, gltf-validator, simple polygons, no placeholders, no empty parts, hidden structure inside, attachment, closure envelope). Never loosen a tolerance to pass.
- [ ] `npm test` is green.
- [ ] Review pack and comparison panels rendered and **every image opened**:
  - exterior, nose, tail, arches, side highlights;
  - cabin (driver and rear);
  - night lights (on, brake + signal, reverse);
  - every closure open;
  - paint matrix.
  Findings are logged.
- [ ] No drawing guide lines visible; only real panel gaps.
- [ ] Every customizable piece has a slot or variant; swaps keep textures.
- [ ] Every hypothesis (§7.2) is resolved or listed as open.
- [ ] `export` done; sizes and fps reported.
- [ ] README, `gaps.md` and the open decisions are updated. The toolkit is synced back to the skill.

## 7. Projects, briefs and multiple vehicles

### 7.1 Per-project brief (vehicle-specific; lives in the project, not here)
A project may add `docs/<project>-brief.md` with its scope, run order and vehicle facts. Rules:
- The **skill owns the mechanics** (CLI, builders, schemas, conventions). The brief owns **scope, order and targets**. If they disagree on a mechanic, the skill wins; if they disagree on scope, the brief wins. Record any conflict in `reports/visual-review.md`.
- The brief records the user's Phase 0 answers with dates.
- The brief contains **no dimensions**. Numbers come from sources with provenance.
- Check the project's agent file at the start: a dangling manual reference or another vehicle's facts must be fixed or ignored, and the user told.

### 7.2 Vehicle facts are hypotheses
Every vehicle-specific expectation, whether from a brief, from general knowledge or from a sibling model, is a **hypothesis** until a source confirms it. Typical items:
- body style and closure type (trunk vs liftgate vs tailgate);
- grille shape and illumination;
- lamp arrangement;
- frameless glass;
- charge port, fuel filler and exhaust;
- wheel and tyre sizes by trim;
- roof features;
- interior screens.

Mark each one in `ingest/gaps.md` as `confirmed by drawing`, `confirmed by photo`, `public spec, unverified` or `not found`. Only build what a source supports.

### 7.3 Cross-vehicle traps
- Reuse **builders**, never parameters. Grille shape, lamp outlines, wheel design, interior packaging and every measured value are per vehicle.
- Check the template carry-over: parts, materials and palettes scaffolded from earlier vehicles are placeholders (now a gate).
- Sibling variants differ in the details users notice: aprons, intakes, diffusers, tips, vents, wheels, brakes. Use the variant-difference list.

### 7.4 Several vehicles in one project
- **Build one after another, simplest first:** the easier drawing format and simpler body style prove the chain at lower risk. Only cheap work runs in parallel: Phase 0 triage of all sources, and background photo gathering for the next vehicle. Never run two geometry builds at once.
- **Share by copy, then diverge** (never symlink; each model must build alone):

| Share (copy from the first vehicle, then diverge) | Never share |
|---|---|
| `materials.json` library (paint base, brightwork, glass, rubber, leather, wood, metal, `mat-lamp-*`), `paints.json` finishes | `spec.json` dimensions, anchors, body-shell tables, zones |
| Lamp behaviour block (adjust per-lamp geometry) | Body skin, panel splits, shut lines |
| Texture kinds, trim-family names, slot names and `parts:` patterns (consistent viewer UI) | Lamp outlines, grille shape, wheel size and design |
| Toolkit: viewer, tests, gates, review tools, generic builders and libraries | Interior packaging; provenance values; any measured value |

- Fixes to shared code go into the toolkit once. **Every** shipped vehicle must still pass `validate` and `npm test` afterwards.
- Don't edit a shipped vehicle except to apply a shared fix; log it.

## 8. Source intake and triage

### 8.1 Drawings
1. **Prefer the official press dimension drawing.**
2. Otherwise use third-party vector art via `extract-svg.mjs`, which keeps the layer of every polyline; a raster drawing goes through `trace-raster.mjs`.
3. For DWG, use `cli ingest` (libredwg-WASM).
4. Write `ingest/triage.md` per drawing:
   - **Units:** check the header and the labelled L/W/H for factor-10 or factor-25.4 errors.
   - **Views:** which ones exist; repeats or crops; handedness of each.
   - **Scale:** per view and per axis, from each view's own labels.
   - **Labels:** which dimension labels exist.
   - **Layers and line types.**
   - **Identity:** model or variant text; embedded images or OLE objects.
5. Open every view render and confirm orientation by eye.
6. **Fallback ladder** when parsing fails or entity counts look implausibly low:
   1. a newer reader;
   2. convert to DXF or an older DWG version;
   3. ask the user for DXF or PDF.
   Log each attempt. **Stop** and report if there is no side view with labelled overall length and height.
7. **Scale and disagreement rules:**
   - Labelled values come first.
   - If a measured value and a published value differ by more than 2%, use the published one, remap profiles piecewise between anchors (nose, axles, tail), scale overhangs from the drawing's ratio, and log both values.
   - With no published value, keep the measured one as `estimated`.
8. Write the **variant-difference list** whenever the drawing shows another trim or variant.

### 8.2 Photos and research
- **Photos:** 25–45 photos per vehicle (exterior and interior, dark and light trims), with `SOURCES.md` flagging each photo's variant. Choose a **correct-trim** photo for every component close-up.
- **Research:** dimensions, materials, mechanical facts, paint list and plant assembly order, with source, confidence and kind.
- **Missing photos:** if photos can't be obtained, tell the user the cost before Phase 2: a higher estimated share and more review loops.

### 8.3 Catalogs and protected sites
- Probe each site with one request in Phase 0.
- On a bot challenge, **stop and ask**: the Chrome extension in the user's browser, saved pages, or a licensed export. Never work around the protection.
- Category structure alone still yields useful `catalog.refs`.

## 9. Component catalogue (standard parts for any vehicle)

| Assembly | Parts | Builder | Customization |
|---|---|---|---|
| Exterior body (master skin, split, **solid**) | hood, fenders, doors, quarters, roof, rear panel, bumper covers, liftgate/trunk, spoiler panel | `shell_zone` + `solid`, `sculpt`, relief, `smooth_with` | Paint zones; per-panel slots |
| Exterior trim | grille (**molded**), emblems (**snap**), mirrors (molded), handles, vents, DLO trim per door, sill inserts, diffuser, tips, wipers, plates | `scad_module` (`emblems.scad`), `surface_feature`, `sweep_tube` | Slots per piece; brightwork |
| Glass and lighting | windshield, door glass, vent glass, quarter and rear glass, roof glass, headlamps, tail lamps (split body/liftgate), CHMSL, markers, reflectors | `shell_zone` (glass, `solid`), layered `surface_feature` | Lights API; lens tint |
| Wheels and tyres | rims (body + machined face), tyres, centre caps, hubs | `wheels.scad`, `tire` | Wheel finish slot; caliper paint |
| Mechanicals | engine sections, gearbox, transfer case, propshafts, diffs, half shafts, subframes, links, knuckles, springs/dampers, anti-roll bars, rotors, calipers, rack, column, exhaust, fuel tank, cooling, batteries, HVAC | `powertrain.scad`, `suspension.scad`, `sweep_tube` | Structure view; catalog refs |
| Body-in-white | sills, pillars, rails, roof bows, firewall, floors, towers, bulkheads, beams | `sweep_tube` (clamped), `rounded_boxes` | Structure view (material classes) |
| Interior | dash, screens (photo skins), vents (molded), wheel, console (photo skin), seats, door cards, pillar and roof trims, headliner, carpet, mats | `dash`, `seat_sculpted`, `steering_wheel`, `loft_layers`, `image_panel`, `shell_offset` | Seats, inserts, wood, metal slots |
| Accessories | running boards, guards, racks, covers, plates | `bent_plate`, real builders | `part_variants` |

## 10. Tooling summary

| Tool | Purpose |
|---|---|
| `tools/cli.mjs` | new / ingest / build / validate / render / export / list / doctor |
| `tools/ingest/extract-dwg.mjs`, `extract-svg.mjs`, `trace-raster.mjs`, `probe.py`, `grid-view.mjs`, `chain-curves.mjs` | Drawings → blueprint; read, chain and probe drawing lines |
| `tools/catalog/scrape.mjs` | RevolutionParts-style OEM catalog scraper (respects bot protection) |
| `tools/scad/*.scad` | chassis, powertrain, suspension, wheels, emblems libraries |
| `tools/inspect/inspect.mjs`, `surface.mjs`, `clearance.mjs`, `ray-probe.mjs`, `extent-probe.mjs`, `shell-zones.mjs`, `overlay.mjs` | Close-ups, zebra and gloss, clearance, ray and extent probes, zone and overlay views |
| `tools/review-pack.mjs`, `tools/review-compare.mjs` | Standard review set; reference|model panels from `reports/compare.json` |
| `tools/render.mjs` | Viewer-accurate renders (lights, paint, variants, `--open` closures, `--assembly t`; stale-`.min` guard) |
| `tools/lib/validate.mjs` | Gates measured from the GLB |
| `viewer/` | Paint, slots, variants, lights, structure view, closures, assembly simulation, parts and catalog browser, JS API |

## 11. Evaluating and improving the skill
The skill is tested like code.
1. **Realistic prompts** in `evals/evals.json` with assertions:
   - a new vehicle from a drawing;
   - a part-by-part build from a catalog;
   - adding a variant;
   - a lamp-behaviour fix;
   - a surface or shading fix;
   - a closure or emblem fix.
2. **Fair baselines:**
   - Each prompt runs with and without the skill, in isolated copies.
   - Strip everything carrying the skill's knowledge (CLAUDE.md, `docs/`, `.claude/agents`, pipeline specs), so the comparison measures the skill.
3. **Bug injection** for fix prompts, so the bug exists in each copy. Examples:
   - flat single-material lamps;
   - an un-wrapped nose relief;
   - an emblem placed off the surface;
   - a door frame not parented to the door.
4. **Grading:**
   - **Scripted assertions:** GLB exists, part counts, lamp functions, `validate` PASS (including the fit, attachment and closure gates), tests, real screenshots.
   - **Visual judgement:** fixed-camera renders against known-good and known-bad references.
5. **Record per run:** timing, tokens and `grading.json`; aggregate into the benchmark.
6. **Improve.** Look for:
   - assertions that don't discriminate between with and without the skill;
   - helper scripts every run rewrote (bundle them);
   - places runs ignored the skill (tighten the wording).
   Then iterate.
