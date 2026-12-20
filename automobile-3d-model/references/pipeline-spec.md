> **Note (v2):** the phase order in SKILL.md supersedes sections 2–7 below. References and photos now come in Phase 1, the master skin is split into panels, lamps are functional assemblies, and the interior is packaged from photos. This file remains the field-level reference for schemas, gates and the viewer API.

# Skill: Vehicle Model Creation Pipeline

Build a detailed, customizable 3D automobile model from source files, using a repeatable, spec-driven pipeline. Output is procedural three.js geometry exported to `.glb`, plus a browser viewer and a model manager. Works for any car; the **Rivian R1T** is the worked example.

You are an AI coding agent. Execute the phases below in order. Do not skip a gate. Do not report "done" without the evidence listed in section 14.

---

## 0. Ground rules

1. **Spec-driven.** Every piece of geometry is generated from `spec.json` by code. No hand-placed magic numbers in builders; no geometry exists that is not described in the spec.
2. **"AutoCAD" in the original request means OpenSCAD-style parametric CAD.** AutoCAD and Blender are NOT available; **OpenSCAD 2021.01 (`openscad` CLI, MCAD library) IS installed**. Use the two-engine split in section 7.0: parametric OpenSCAD for frame/structural/hard-surface parts, procedural three.js (Node 24) for curvy body surfaces and paint panels. Python 3 is allowed for ingestion/tooling. You may `npm install` / `pip install`. OpenSCAD 2021.01 limits: no 3MF-with-colour reliance, no `import` of GLB, slow CGAL booleans (use `--enable=...` only if supported; prefer few, simple booleans, `$fn` <= 64 by default, and run `openscad` per part, not per vehicle).
3. **Provenance is mandatory.** Every dimension and every part records where it came from (`source_file`, `public_spec`, `photo_measured`, `estimated`) and a confidence (0-1). Say plainly in reports which values were not from the supplied files.
4. **Never invent silently.** If a source cannot be read or data is missing, log it in `ingest/ingest-report.md`, fall back down the provenance ladder (section 3), and flag affected parts `confidence < 0.5`.
5. **Units:** millimetres in the spec and in builder code; convert to metres only at GLB export (scale 0.001). Angles in degrees in JSON.
6. **Coordinate system (fixed for all models):** right-handed, **+X forward (toward the front bumper), +Y up, +Z toward the vehicle's left (driver side in LHD)**. Origin: on the ground plane (Y=0), at the longitudinal midpoint of the front axle centreline (X=0), on the vehicle centreline (Z=0). Rear is negative X. Left/right symmetric parts are built once and mirrored across Z=0 (`mirror: "z"`).
7. **Licensing/IP.** Personal, visual, non-commercial use. Do not embed manufacturer logos, badges or trademarked wordmarks unless the user asks; use a neutral placeholder plate node (`badge_front`, `badge_rear`) instead. Note this in the README.
8. **Work incrementally.** Commit-sized steps; after each phase run its gate. If a gate fails, fix and re-run; do not proceed.
9. Ask the user only for blockers that cannot be resolved by the fallback ladder (e.g. which trim/variant when sources conflict). Otherwise choose, record the choice in `spec.json -> assumptions[]`, and continue.

---

## 1. Repository layout

```
<repo>/
  package.json                    # scripts: new, ingest, build, validate, render, serve, test
  tools/                          # generic, vehicle-agnostic pipeline code
    cli.mjs                       # `node tools/cli.mjs <new|ingest|build|validate|render|export|list>`
    ingest/                       # dwg/pdf/image extractors
    lib/                          # geometry builders, materials, paint, glb export
    schema/vehicle-spec.schema.json
    scad/                         # shared OpenSCAD libs (fasteners, beams, tubes, wheel/brake helpers) using MCAD where useful
    templates/                    # scaffold used by `new` (empty spec, README, sample builders)
  models/
    registry.json                 # index of all models (see 11.2)
    <make-model>/                 # e.g. rivian-r1t
      spec.json                   # single source of truth (section 4)
      materials.json              # material library (section 5)
      paints.json                 # paint preset library (section 6)
      README.md                   # status, provenance summary, known gaps, IP note
      sources/                    # untouched originals (dwg, pdf, photos)
      ingest/                     # extracted artifacts: dxf, json, page PNGs, ingest-report.md
      parts/                      # per-part builders: <part_id>.mjs exporting build(spec, ctx) -> THREE.Object3D (three engine), or <part_id>.scad (openscad engine)
      cache/                      # generated intermediates: scad params (.json/-D args), STL/OFF/3MF per part, content-hashed
      build/                      # generated: frame.glb, interior.glb, exterior.glb, <vehicle>.glb, build-report.json
      reports/                    # validation + screenshots/<phase>/<view>.png
  viewer/                         # web app (section 10); loads models/<id>/build/*.glb via registry
```

For the R1T, existing files `rivian-r1t-dimensions-mm.dwg` and `Rivian_SG_R2-Material-Matrix-Repair-Guide(5-28-26).pdf` in the project root are **copied** (originals left in place, never altered) into `models/rivian-r1t/sources/`. Never modify files in `sources/`.

---

## 2. Phase 0 - Intake and plan

1. Inventory `sources/`: file name, type, size, hash, description. Write `ingest/inventory.json`.
2. Declare the **vehicle brief** at the top of `spec.json`: make, model, year/trim, body style, drivetrain, doors, seats, target LOD (section 8).
3. State, in `README.md`, what each source is *for*. R1T example:
   - `.dwg` = authoritative exterior/package dimensions (orthographic side/front/top + callouts).
   - Material Matrix PDF (R2, a **different vehicle**) = taxonomy and layout reference for structural material classes only. **Never use it for R1T geometry or claim its colour-coding as R1T fact.** Mark any R1T material assignment derived from it `provenance: "analogy_r2"`, confidence <= 0.4.
4. Create the model via `node tools/cli.mjs new <make-model>` (section 11) if the folder does not exist.

**Gate 0:** inventory exists; brief filled; every source has a stated purpose.

---

## 3. Phase 1 - Input ingestion (extract before modeling)

### 3.1 Provenance ladder (use highest available, record which)
1. `source_file` - measured/extracted from supplied files
2. `public_spec` - manufacturer/spec-sheet value (cite URL or document name in `source_ref`)
3. `photo_measured` - scaled from a reference image with a known dimension (state the scale reference)
4. `estimated` - proportional/engineering estimate (state the reasoning)

### 3.2 DWG (AutoCAD 2004 format)
1. Try in order until one succeeds; log each attempt in `ingest-report.md`:
   a. `@mlightcad/libredwg-web` (libredwg compiled to WASM, `npm i`, works in Node with no system install) - parse entities directly, no DXF step needed; or `dwg2dxf` from a system libredwg.
   b. ODA File Converter (if present on PATH) -> DXF.
   c. `pip install ezdxf` only reads DXF; use it after a successful conversion.
   d. If all fail: strings-scan the DWG for text/dimension values, record them as `source_file` with confidence 0.5 and proceed with public specs. Tell the user.
2. Parse DXF with `ezdxf` (Python) or `dxf-parser` (npm). Dump to `ingest/dwg-entities.json`: layers, blocks, LINE/LWPOLYLINE/ARC/CIRCLE/SPLINE/TEXT/MTEXT/DIMENSION entities with coordinates and layer.
3. **Identify views:** cluster entities by bounding box into side, front, rear, top (and any section/detail views). Record each view's bbox and which axes it maps to. Determine the view-to-world mapping explicitly (e.g. side view: drawing X -> world -X or +X; drawing Y -> world Y).
4. **Extract dimension callouts:** read DIMENSION entity measurements and nearby TEXT. Build `ingest/dimensions.json`: `{label, value_mm, view, entities[], confidence}`. Map to canonical keys (section 4.2). Cross-check: dimension value vs. measured geometry distance; flag mismatches >1%.
5. **Extract outlines:** export key silhouettes (body side profile, roofline, greenhouse, wheel arches, front/rear profile, top plan) as ordered point/spline lists in world coordinates (mm) to `ingest/profiles/<name>.json`. Simplify with tolerance <= 1 mm, keep tangent breaks (creases) as flagged corner points.
6. Render each view to PNG (matplotlib or SVG->PNG) to `ingest/views/<view>.png` and **look at them** (Read the image) to confirm the interpretation before using them.

### 3.3 PDF
1. Text: `pdftotext -layout` (poppler) or PyMuPDF. Save `ingest/pdf-text.json` per page.
2. Render every page to PNG at 150 dpi (`pdftoppm -r 150 -png`, or PyMuPDF) into `ingest/pdf-pages/`. **View each page image** - colour-coded legends and diagrams are not in the text layer.
3. Extract the legend: material class -> colour swatch (sample pixel hex) -> label. Extract any allowed-operations table. Save `ingest/material-taxonomy.json`.
4. R1T example: the taxonomy seeds the structural material classes in 5.1 (conventional steel, AHSS, UHSS, press-hardened steel, aluminum sheet, aluminum casting, plastic/composite) and the repair-operation vocabulary. It does not supply R1T part positions.

### 3.4 Photos / reference images
Place in `sources/photos/`; for each, log: view (front/side/rear/3-4/interior-dash/etc.), estimated focal length if known, known-dimension scale reference. Use only for proportions, surface shape, colour/texture, and detail inventory. Produce `reference/` crops used later in visual comparison.

### 3.5 Missing data
If any key dimension in 4.2 is missing from files, fill from public specs (web search permitted), then estimates. Write each into `spec.json` with provenance. Produce `ingest/gaps.md`: list of every value not from `source_file`.

**Gate 1:** `dimensions.json`, profiles, page images and taxonomy exist; you have viewed the rendered DWG views and PDF pages; `gaps.md` written; wheelbase, overall L/W/H and track are each resolved with provenance.

---

## 4. `spec.json` - the single source of truth

Validate against `tools/schema/vehicle-spec.schema.json` (JSON Schema draft 2020-12; use `ajv`). Keys are `snake_case`; ids are `kebab-case` or `snake_case` unique across the file.

### 4.1 Top-level
```json
{
  "schema_version": "1.0.0",
  "vehicle": { "id": "rivian-r1t", "make": "Rivian", "model": "R1T", "year": 2025, "trim": "Quad (assumed)",
               "body_style": "pickup", "doors": 4, "seats": 5, "drive": "AWD", "handedness": "LHD" },
  "units": "mm", "coordinate_system": "x_fwd_y_up_z_left_origin_front_axle_ground",
  "dimensions": { },
  "assumptions": [ { "id": "A1", "text": "...", "reason": "..." } ],
  "assemblies": [ ], "parts": [ ], "materials_ref": "materials.json", "paints_ref": "paints.json",
  "defaults": { "paint": "paint-solid-gloss-default", "wheel": "wheel-standard" },
  "lod_target": "L2", "triangle_budget": { "frame": 60000, "interior": 250000, "exterior": 350000, "total": 700000 }
}
```

### 4.2 `dimensions` (canonical keys; each is `{value, unit, provenance, source_ref, confidence, tolerance_mm}`)
`overall_length`, `overall_width_excl_mirrors`, `overall_width_incl_mirrors`, `overall_height`, `wheelbase`, `track_front`, `track_rear`, `front_overhang`, `rear_overhang`, `ground_clearance`, `approach_angle_deg`, `departure_angle_deg`, `tire_section_width`, `tire_aspect_ratio`, `wheel_diameter_in`, `tire_outer_diameter`, `bed_length` / `cargo_length` (if applicable), `bed_width_between_arches`, `door_opening_heights`, `seat_h_point` (front/rear X,Y), `steering_wheel_center` (X,Y,Z), `windshield_base_xy`, `a_pillar_top_xy`, `roof_apex_xy`, plus any vehicle-specific keys. Default tolerance: +/-0.5% (or 5 mm, whichever is larger) for DWG-sourced values, +/-1% otherwise.

### 4.3 `assemblies` and `parts`
Fixed top-level hierarchy (build/export order):
1. `frame` - skateboard/chassis: frame rails, crossmembers, subframes, battery pack enclosure, suspension pickup points & arms, springs/dampers, axles, motors/drive units, brakes (rotors+calipers), steering rack
2. `body_in_white` - floor, rockers, pillars A/B/C(/D), roof bows/rails, cowl, firewall/bulkheads, wheel houses, bed/cargo structure, shock towers
3. `interior` - dash, instrument/centre display, steering wheel, centre console, seats (front/rear), door cards, headliner, carpet/floor, pedals, HVAC vents, grab handles, mirror (interior), seat belts, trim panels
4. `closures` - doors (4), hood/frunk, tailgate/liftgate/trunk, bed cover/tonneau, fuel/charge port door, door handles, hinges (pivot data for opening)
5. `exterior_body` - paintable outer panels: hood, fenders, door skins, roof, quarter panels, bed sides, tailgate skin, bumpers (painted portions)
6. `exterior_trim` - grille/fascia inserts, cladding, mouldings, mirrors (housing paintable flag), roof rails, running boards, light surrounds, plates, wipers, antennas
7. `glass_and_lighting` - windshield, door/quarter/rear glass, sunroof, headlamps, tail lamps, DRL strips, fog lamps, markers
8. `wheels_tires` - 4 wheels, 4 tires, spare (if any), centre caps

Each part:
```json
{
  "id": "door-front-left-skin", "name": "Front left door outer skin",
  "assembly": "exterior_body", "parent": "door-front-left", "children": [],
  "category": "body_panel",
  "paintable": true, "paint_zone": "body",
  "material": "mat-aluminum-sheet", "material_class": "aluminum_sheet",
  "mirror_of": null,
  "transform": { "position_mm": [x,y,z], "rotation_deg": [rx,ry,rz], "scale": [1,1,1], "pivot_mm": [x,y,z] },
  "bbox_mm": { "min": [x,y,z], "max": [x,y,z] },
  "construction": { "engine": "openscad|three",
                    "method": "scad_module|loft_sections|extrude_profile|sweep|lathe|revolve|panel_from_surface|box|primitive_array|imported_profile",
                    "profile_refs": ["side_profile"], "sections": [ ], "params": { }, "thickness_mm": 1.2,
                    "builder": "parts/door-front-left-skin.mjs",
                    "scad": { "file": "parts/x.scad", "module": "x", "export": "stl|off|3mf", "fn": 48 } },
  "textures": { "normal": "procedural:brushed|none", "pattern": null },
  "lod": "L2", "tri_budget": 8000,
  "articulation": { "type": "hinge|slide|none", "axis": [0,1,0], "limits_deg": [0,70] },
  "structural": { "gauge_mm": 1.2, "repair_ops": [] },
  "provenance": { "geometry": "source_file|public_spec|photo_measured|estimated", "source_ref": "...", "confidence": 0.7 },
  "notes": ""
}
```
Rules: every part has exactly one parent (or `null` for assembly roots); no cycles; `material` must exist in `materials.json`; `paintable: true` only for parts that receive the paint finish; symmetric parts use `mirror_of` instead of duplicating data; every part has a bbox so the validator can check fit.

**Gate 2 (spec):** JSON validates against the schema; unique ids; all refs resolve; hierarchy acyclic; every assembly non-empty; a part-coverage checklist (4.3 list) has no unaddressed category (explicitly `omitted` with reason is acceptable).

---

## 5. `materials.json` - material library

Materials are physical/PBR definitions, **separate from paint presets**. Each:
```json
{ "id": "mat-aluminum-sheet", "name": "Aluminum sheet", "material_class": "aluminum_sheet",
  "category": "structure|body|trim|glass|rubber|fabric|leather|plastic|metal_finish|light|display",
  "pbr": { "baseColor": "#b8bcc0", "metalness": 0.9, "roughness": 0.45, "clearcoat": 0, "clearcoatRoughness": 0.1,
           "sheen": 0, "sheenColor": "#ffffff", "sheenRoughness": 0.5, "transmission": 0, "ior": 1.5, "thickness": 0,
           "iridescence": 0, "iridescenceIOR": 1.3, "emissive": "#000000", "emissiveIntensity": 0, "opacity": 1,
           "side": "front" },
  "texture": { "type": "none|procedural", "kind": "brushed|knurled|leather_grain|weave|stitch|carbon|rubber_grain|wood_open_pore",
               "scale_mm": 4, "normalStrength": 0.3 },
  "structural_overlay_color": "#4aa3ff",
  "provenance": {...}, "notes": "" }
```
### 5.1 Required structural material classes (drive the "material-layer view")
`conventional_steel`, `ahss`, `uhss`, `press_hardened_steel`, `aluminum_sheet`, `aluminum_casting`, `plastic_composite`, plus vehicle-specific (`carbon_fiber`, `magnesium`, `glass`, `rubber`). Each has a distinct `structural_overlay_color` (colour-blind-safe palette; sample from the PDF legend where available and note it). Provide a legend object in `materials.json -> structural_legend`.

### 5.2 Required material set (minimum)
Structure classes above; glass (clear, privacy-tinted, windshield-tint), rubber/seals, textured black plastic, gloss black plastic, chrome/satin metal trim, brushed aluminum trim, anodized trim, tire rubber, brake rotor (cast iron), caliper (painted), headlamp lens, lamp emissive (white/amber/red), leather/vegan-leather (2 colourways), fabric/knit, open-pore wood, carpet, headliner, display screen (emissive), stitching. Names are stable: `mat-<kebab>`.

---

## 6. `paints.json` - paint presets

A paint preset = parameters applied to `MeshPhysicalMaterial` on every `paintable` mesh. Paint is **runtime-swappable**, not baked in the GLB.

```json
{ "finishes": {
    "matte":       { "metalness": 0.0,  "roughness": 0.85, "clearcoat": 0.0, "clearcoatRoughness": 0.0, "sheen": 0.0 },
    "satin":       { "metalness": 0.0,  "roughness": 0.45, "clearcoat": 0.3, "clearcoatRoughness": 0.35 },
    "gloss":       { "metalness": 0.0,  "roughness": 0.35, "clearcoat": 1.0, "clearcoatRoughness": 0.03 },
    "metallic":    { "metalness": 0.85, "roughness": 0.35, "clearcoat": 1.0, "clearcoatRoughness": 0.03, "flake": {"scale": 0.0006, "strength": 0.4} },
    "pearlescent": { "metalness": 0.3,  "roughness": 0.3,  "clearcoat": 1.0, "clearcoatRoughness": 0.03,
                     "sheen": 1.0, "sheenRoughness": 0.3, "sheenColorMode": "tint_shift", "iridescence": 0.25, "iridescenceIOR": 1.3, "iridescenceThicknessRange": [150, 400] },
    "candy":       { "metalness": 0.9,  "roughness": 0.25, "clearcoat": 1.0, "clearcoatRoughness": 0.02, "baseColorMode": "saturate_dark", "attenuation": {"color": "base", "distance": 0.6} },
    "iridescent":  { "metalness": 0.6,  "roughness": 0.25, "clearcoat": 1.0, "clearcoatRoughness": 0.03,
                     "iridescence": 1.0, "iridescenceIOR": 1.6, "iridescenceThicknessRange": [100, 800] }
  },
  "presets": [ { "id": "paint-solid-gloss-default", "name": "...", "color": "#...", "finish": "gloss" } ] }
```
Values above are **starting points**; tune by viewing renders so each finish is visibly distinct under the viewer's environment lighting (matte shows no highlight; metallic shows flake sparkle/high-metalness reflection; pearlescent and iridescent show view-angle colour shift; candy is deep, saturated, and reads darker at the edges of curvature). Where three.js lacks a feature (flake), implement via a small procedural normal/roughness map or `onBeforeCompile`, and document it. Ship at least 12 presets spanning every finish, plus a free colour picker. Paint must change **only** `paintable` meshes (never glass, rubber, trim, lamps, interior).

Node/material naming for the web UI: all paintable meshes share one `THREE.Material` named `PAINT_BODY` (and optionally `PAINT_ACCENT`, `PAINT_WHEEL`, `PAINT_CALIPER`) so one update repaints the vehicle; the GLB stores each as `KHR_materials_clearcoat`, `_sheen`, `_iridescence`, `_transmission` where supported. `userData` (exported via `extras`) on every mesh: `{partId, assembly, materialClass, paintable, paintZone}`.

---

## 7. Phased build (frame -> interior -> exterior -> assembly)

Each phase: builders in `parts/`, run via `node tools/cli.mjs build <model> --phase <name>`, output `build/<phase>.glb` + `build/build-report.json` (per-part tri count, bbox, build time, NaN check). Then run the **phase gate**.

### 7.0 Two-engine authoring split (applies to every phase)

| Engine | Use for | Do not use for |
|---|---|---|
| **OpenSCAD** (`engine: "openscad"`) | skateboard/frame rails, crossmembers, battery enclosure, subframes, suspension arms, drive units, brake rotors/calipers, fasteners, seat/dash internal frames, wheel rims/spokes, bolted/prismatic hard-surface parts, repeated patterns | smooth body skin, paint panels, glass curvature, anything needing G2 surfaces, materials, UVs |
| **three.js procedural** (`engine: "three"`) | body-in-white outer shell, hood/fenders/doors/roof/bumpers (all `paintable` panels), glass, lamp lenses, tires, seats' soft surfaces, dash skin, interior trim, extruded/lofted/swept sections from DWG profiles | high-count prismatic boolean work better done in SCAD |

Rules:
1. **Pipeline per OpenSCAD part:** Node reads `spec.json` -> writes `cache/<part>.params.json` and builds `-D` args (mm values, from the spec only; never hardcode in `.scad`) -> `openscad -o cache/<part>.stl -D 'key=value' parts/<part>.scad` (STL default; use OFF/3MF only if needed; ASCII STL is fine, binary preferred if supported) -> hash inputs and skip unchanged parts -> fail the build on non-zero exit, empty output, non-manifold warnings, or bbox outside the spec bbox by > tolerance.
2. **OpenSCAD output carries no materials, UVs, names or hierarchy.** All of those are assigned at **GLB assembly (Phase D)** in Node: load STL/OFF/3MF with three.js `STLLoader` / `OFFLoader` (or gltf-transform for conversion), apply the part's `transform` (units mm -> m at export), assign `material` from `materials.json`, set node `name = part id` and `extras` userData, generate UVs (box/triplanar projection scaled by `texture.scale_mm`) where a texture is declared, weld vertices and compute normals with a crease angle (OpenSCAD STL has faceted flat normals; smooth only where the spec says `smooth:true`).
3. **Mixed assemblies:** SCAD parts and three.js parts share one coordinate system (section 0.6) and one spec. A SCAD part never imports a three.js part, and vice versa; interfaces (mounting points, hinge pivots, wheel centres) come from `spec.json` for both.
4. **Tessellation:** SCAD `$fn`/`$fa`/`$fs` come from `construction.scad.fn` and the part's LOD; check triangle counts after load against `tri_budget`.
5. Body panels needing precision from DWG profiles are built in three.js from `ingest/profiles/*.json`; SCAD may be used only for the *structure behind them* (e.g. door inner frame, intrusion beam, hinge brackets).
6. `doctor` must verify `openscad --version` and report the version; if `openscad` fails at runtime, record the failure and fall back to the three.js engine for that part (set `engine:"three"` and note it in `assumptions`).

### Phase A - Frame / structure (`frame` + `body_in_white`)
- Frame, suspension, drive units, brakes, battery enclosure, bulkhead/crossmembers: **OpenSCAD**. Body-in-white outer shell, pillars, roof, wheel houses, cowl: **three.js lofts**, with SCAD-built reinforcements inside as needed.
- Build the skateboard, battery enclosure, rails, crossmembers, suspension arms, drive units, brakes, then the body-in-white shell (floor, pillars, roof structure, cowl, bulkheads, wheel houses, bed structure).
- Use wheelbase, track, wheel/tire sizes, ground clearance and pillar/roof profiles from `spec.json` to position everything. Wheel centres must land at X=0 (front) and X=-wheelbase (rear), Y = tire radius.
- Colour every structural part by `material_class` in a debug mode so the structural map can be inspected (see viewer "Structure view").
- **Gate A:** wheelbase/track/ground clearance/tire OD within tolerance; wheel centres exact; overall frame bbox inside the overall envelope; frame is symmetric about Z=0 within 0.5 mm; no part lacks a material; `frame.glb` validates; render + view top-down and side orthographic screenshots of the frame.

### Phase B - Interior
- Build in this order: floor/carpet, dash and cowl trim, display(s), steering wheel+column, pedals, centre console, front seats, rear seats, door cards, headliner, pillar trims, vents, belts, small detail (stitching, buttons grid, speaker grills).
- Constrain to the cabin volume derived from the body-in-white (no interior part outside the cabin envelope except by design, e.g. door cards).
- Position anchors from spec: seat H-points, steering wheel centre, dash top height. Driver reach/legroom sanity: steering wheel to H-point 300-500 mm in X; headliner to H-point >= 900 mm.
- Materials: leather/fabric/wood/plastic from library with stitching and grain normal maps (procedural).
- **Gate B:** every interior part inside cabin bbox; seats count == `vehicle.seats`; anchor distances within range; interior tri count within budget; `interior.glb` validates; view 4 interior renders (driver view, rear seat view, overhead, centre console close-up).

### Phase C - Exterior
- Build outer skin in this order: greenhouse/roof, hood and fenders, doors, quarter panels/bed, bumpers and fascia, then trims, glass, lighting, mirrors, wheels/tires.
- Panels follow the DWG/spec profiles: side profile, plan view, front/rear section stations (>= 12 stations along X for the main loft; denser at A-pillar, cowl and rear shoulder). Keep creases (character lines) as hard edges; smooth elsewhere (computeVertexNormals with a crease angle ~30 degrees).
- Panel gaps: 3-5 mm between closures and body; panel thickness from `construction.thickness_mm`; door/hood/tailgate pivot data set for opening.
- Separate paintable meshes (`paintable:true`) from trim/glass/rubber at the part level (not merged).
- Wheels: spoke pattern, rim lip, tire sidewall text-free tread (normal-mapped or modeled), brake visible through spokes.
- **Gate C:** overall L/W/H, front/rear overhang, ground clearance, hood and roof height each within tolerance of `dimensions`; panels do not intersect the frame/interior (bbox/mesh-sample check, report overlaps > 5 mm); paintable set is exactly the intended parts; `exterior.glb` validates; renders from 8 standard cameras compared with reference images (section 9).

### Phase D - Assembly and export
- First run the SCAD stage (7.0 rule 1) for all `engine:"openscad"` parts, then import the cached meshes and apply materials, UVs, node names and `extras` here (7.0 rule 2). Phase A-C GLBs are produced by the same assembly code on the subset of parts in that phase.
- Assemble into one scene graph following the 4.3 hierarchy, with named groups: `FRAME`, `BODY_IN_WHITE`, `INTERIOR`, `CLOSURES`, `EXTERIOR_BODY`, `EXTERIOR_TRIM`, `GLASS_LIGHTING`, `WHEELS_TIRES`. Closures are children of pivot nodes at hinge axes so they rotate correctly.
- Export with three.js `GLTFExporter` (Node: install `three` and use a minimal DOM/canvas polyfill or run the export in headless Chromium via Playwright). Produce: `frame.glb`, `interior.glb`, `exterior.glb`, `<vehicle-id>.glb` (full), and optionally a `<vehicle-id>.draco.glb` / meshopt-compressed version via `gltf-transform` for the web. Embed `extras` (4.3 userData) and a top-level `extras.specHash`.
- Scale to metres at export. glTF is +Y up and an asset's front faces **+Z**. The spec frame (+X fwd, +Y up, +Z left) is left-handed, so `VEHICLE_ROOT = rotY(-90deg) * scale(1,1,-1)`: glTF = (Z, Y, X)/1000, the vehicle faces glTF +Z and its left (driver side, LHD) is glTF +X. A rotation alone would mirror the vehicle. Document the transform in README and verify in the viewer that the driver sits on the left.
- **Gate D:** full-vehicle GLB loads in the viewer; scene graph names match spec ids; total triangles within budget; file size reported (target <= 25 MB uncompressed, <= 8 MB compressed); all gates A-C still pass.

---

## 8. Level of detail and budgets

| LOD | Meaning | Use |
|---|---|---|
| L1 | Blocked-in volumes, correct envelope | scaffolding only |
| L2 (default) | Correct shapes, panel splits, gaps, wheels with real spokes, seats with bolsters, dash with display/vents, lamp internals suggested | deliverable minimum |
| L3 | Fasteners, stitching geometry, vent slats, brake detail, light projector internals | only for hero parts: wheels, headlamps, steering wheel, seats, dash |

Default total budget 700k triangles (frame 60k, interior 250k, exterior 350k, remainder wheels/misc). Mesh instancing for repeated parts (bolts, vents, tread). Every part obeys its `tri_budget`; the report lists the 10 heaviest parts. Draw calls target < 400; merge non-interactive, same-material static trim per assembly if over.

---

## 9. Validation and visual verification

Implement `node tools/cli.mjs validate <model> [--phase X]` which writes `reports/validation.json` (pass/fail per check) and `reports/validation.md`.

**Automated checks**
1. Schema validity; reference integrity; unique ids; acyclic hierarchy.
2. Dimension checks: measure the built scene (bbox, wheel-centre positions, track from wheel centres, overhangs) vs `spec.dimensions` with tolerances; table of expected/actual/delta/%.
3. Geometry hygiene: no NaN/Infinity positions; no zero-area triangles above 0.1%; normals present; UVs present where a texture is used; no degenerate scale; no mesh with > 65k verts lacking 32-bit indices.
4. Coverage: every `parts[].id` exists as a node and vice versa; every paintable part uses the paint material; no non-paintable part uses it.
5. Budget: per-assembly and total triangles vs budget.
6. GLB: `npx gltf-validator <file>` - zero errors (warnings reported).
7. Symmetry: mirrored pairs match within 0.5 mm.
8. Collision/overlap report between assemblies (informational for fasteners/gaskets, failing for panel vs interior > 5 mm).

**Visual checks (mandatory; "tests pass" is not enough)**
- Render headlessly with Playwright (Chromium, `--use-gl=swiftshader` or `--use-angle=swiftshader` if no GPU) loading the viewer with a `?capture=1` mode, deterministic camera & lighting.
- Standard cameras: front, rear, left, right (orthographic, matching DWG views), top, front-3/4, rear-3/4, interior-driver. Save to `reports/screenshots/<phase>/<view>.png`.
- **Open each image with the Read tool and examine it.** Compare against DWG orthographic view renders and reference photos: silhouette, proportions, wheel placement, stance, panel splits. Produce a side-by-side or overlay image for the side and top views (model silhouette outline over DWG outline) and report max deviation in mm. Anything visibly wrong (inside-out normals, floating parts, z-fighting, missing glass, dark interior) must be fixed before the gate passes.
- Paint test: render the same view in each of the 6 finishes plus 3 colours; confirm they are visually distinct and glass/trim unaffected.
- Record in `reports/visual-review.md` what you saw and what you changed.

---

## 10. Web viewer (`viewer/`)

Stack: plain ES modules + three.js (npm, bundled by Vite or served as static import map), no framework required. Must run with `npm run serve` and work offline after install (bundle HDR/environment locally).

**Core**
- `GLTFLoader` with `DRACOLoader`/`MeshoptDecoder` if compressed. Loading progress UI and error panel.
- `OrbitControls` (damping, min/max distance, polar clamp so the camera stays above ground), auto-framing from bbox, preset camera buttons (front, side, rear, top, 3/4, interior-driver, interior-rear).
- Lighting: `RoomEnvironment` via `PMREMGenerator` by default, with an optional HDR upload/selector (studio, outdoor, garage; ship >= 2 small HDRs or generated environments); ground shadow catcher/contact shadow; ACESFilmic tone mapping, sRGB output, exposure slider; renderer `antialias:true`, device pixel ratio capped at 2.
- Resize handling; render-on-demand (not a hot loop) when idle.

**Customization UI (left panel, vanilla JS/DOM, no heavy framework)**
- Paint: colour picker, finish selector (matte, satin, gloss, metallic, pearlescent, candy, iridescent), preset swatches from `paints.json`, secondary-zone pickers (accent, wheels, calipers), roughness/clearcoat fine sliders under "Advanced".
- Wheels: choose from `spec.options.wheels` if defined.
- Interior: colour/material set picker (seat, trim) from `materials.json` variants.
- Visibility: tree view of assemblies/parts (from spec hierarchy) with checkboxes; solo/isolate; "X-ray exterior" (opacity 0.15 on exterior_body/closures).
- Explode: slider 0-100% moving assemblies along fixed vectors from `spec.explode` (default: frame down, interior up, closures outward).
- Closures: toggle each door, hood, tailgate open/close, animated (ease, 600 ms) using `articulation` data; interior camera preset auto-opens driver door optionally.
- **Material-layer view:** toggle "Structure view" to replace materials with `structural_overlay_color` by `material_class` on frame + body_in_white (exterior ghosted); show the legend; hover/click a part to show id, material class, gauge, provenance and confidence.
- Screenshot button (PNG, transparent background option); copy/share-state as URL hash (paint, finish, view).

**JavaScript API (global `window.vehicleViewer` and ES export), documented in `viewer/README.md`**
```js
const viewer = await VehicleViewer.create(canvasOrContainer, { model: 'rivian-r1t', registryUrl: '/models/registry.json' });
viewer.setPaint({ color: '#1f6f5c', finish: 'pearlescent', zone: 'body' }); // zone optional
viewer.getPaint();                      // { body: {color, finish, params}, ... }
viewer.setMaterial(partIdOrZone, materialId);
viewer.setVisible(partIdOrAssembly, true|false);
viewer.setExplode(0..1);
viewer.setOpen('door-front-left', 0..1);    // closures
viewer.setStructureView(true|false);
viewer.setCamera('front'|'side'|'rear'|'top'|'three-quarter'|'interior');
viewer.setEnvironment('studio'|'outdoor'|'garage'|url);
viewer.screenshot({ width, height, transparent }) -> Promise<Blob>;
viewer.loadModel(id);                       // switch vehicles through the registry
viewer.on('partClick'|'paintChange'|'loaded', fn);
viewer.exportState() / viewer.importState(json);
```
All API calls validate inputs and throw clear errors for unknown parts, finishes or colours. UI uses this API only (no UI-only back doors), so third-party pages can customise the model identically.

**Viewer gates:** no console errors/warnings on load; each API function exercised by an automated Playwright test (`npm test`) with assertions (e.g. after `setPaint(finish:'matte')` the PAINT_BODY material has roughness >= 0.8 and clearcoat 0); screenshots of UI taken and viewed; usable at 1280x720 and at 390x844 (panel collapses).

---

## 11. Model manager (new vehicles, same pipeline)

### 11.1 CLI (required)
```
node tools/cli.mjs new <make-model> [--body pickup|suv|sedan|hatch|coupe|wagon|van]   # empty parts + required_parts checklist; --from retired
      # scaffolds models/<id>/ with templates, empty spec with all required keys, sources/ dir, README, adds to registry (status: "draft")
node tools/cli.mjs ingest <id>      # runs section 3 against sources/
node tools/cli.mjs build <id> [--phase frame|interior|exterior|assembly|all]
node tools/cli.mjs validate <id> [--phase ...]
node tools/cli.mjs render <id> [--views ...]
node tools/cli.mjs export <id> [--compress]
node tools/cli.mjs list             # table: id, status, phase gates passed, tri count, last build
node tools/cli.mjs doctor           # checks tools: node, python, openscad (2021.01+), libredwg, poppler, playwright browsers, gltf-validator
```
Scaffolding includes body-style templates (default part list per body style, so a sedan scaffold has no bed) so a new model starts with a correct skeleton.

### 11.2 `models/registry.json`
```json
{ "models": [ { "id": "rivian-r1t", "name": "Rivian R1T", "status": "draft|ingested|frame|interior|exterior|complete",
                "spec": "rivian-r1t/spec.json", "glb": "rivian-r1t/build/rivian-r1t.glb", "thumbnail": "rivian-r1t/reports/screenshots/exterior/three-quarter-front.png",
                "gates": { "0": true, "1": true, "A": false }, "tri_count": 0, "updated": "ISO-8601", "spec_hash": "..." } ] }
```
The CLI keeps it current after every command.

### 11.3 Manager UI (`viewer/manager.html`)
Browser page (served by `npm run serve`, with a tiny Node dev API for file operations; local use only, bound to 127.0.0.1) providing: model list/cards with thumbnail and status; create-new form (make, model, year, body style, upload sources); per-model phase checklist with gate results and a button per CLI step that streams logs; spec editor (JSON editor with schema validation and a form for key dimensions); part-tree browser with provenance/confidence badges and a "low-confidence parts" filter; open-in-viewer; export/download GLBs; duplicate-from-template. The manager invokes the same CLI functions - one implementation, two front-ends.

---

## 12. R1T worked example (specifics to apply first)

1. Copy the two source files into `models/rivian-r1t/sources/`.
2. Ingest the DWG; expect orthographic views with overall length ~5,500 mm, width ~2,000 mm, height ~1,990 mm, wheelbase ~3,450 mm (approximate public figures). **Labelled DWG dimensions win.** Values only *measured* from the drawing (not labelled) are lower confidence: blueprint-style sheets are often illustrative, with each view at a slightly different scale and proportions that drift (the R1T sheet measures a ~3,590 mm wheelbase). Scale each view per axis from its own labelled dimensions; when a measured value disagrees with a public spec by > 2%, use the public spec, remap the drawing's profiles piecewise between anchors (bumper, axles, bumper) so they fit it, and log the decision in `assumptions`.
3. Pickup architecture: 4-door crew cab, short bed (~1,370 mm), frunk, tailgate, gear tunnel between cab and bed, skateboard battery pack, four wheels with 21-22 in options. Capture a stadium-shaped headlamp bar and full-width tail lamp as `glass_and_lighting` parts with emissive materials.
4. Structural material map: derive classes from the R2 PDF taxonomy; mark all R1T assignments `analogy_r2` unless a better source exists.
5. Paint: default `paint-solid-gloss-default`; include an R1T-like set (deep green, blue, white, black, red) as generic colours, not trademarked names.
6. Unknown-variant rule: if sources conflict (e.g. trims), pick the DWG-supported one and log it as an assumption.

---

## 13. Quality bar and anti-patterns

- Don't: expect OpenSCAD to provide materials, UVs, smooth normals or node names, or use it for the painted outer skin.
- Do: parametric builders reading only from spec; one function per part; shared helpers in `tools/lib/` (`loftSections`, `extrudeProfile`, `sweepAlongPath`, `roundedBox`, `filletedPanel`, `mirrorZ`, `makeWheel`, `makeSeat`, `makeLamp`).
- Do: deterministic builds (same spec -> identical GLB bytes except timestamp); seed any randomness.
- Do: keep `README.md` current with status, gate results, known gaps, and the provenance summary (counts by provenance type).
- Don't: bake paint colour into non-paint materials; merge paintable and non-paintable meshes; use `DoubleSide` to hide bad normals; leave z-fighting coplanar faces; hardcode dimensions in builders; embed manufacturer logos; claim R2 data as R1T fact; declare done on tests alone without viewing screenshots.

---

## 14. Deliverables and Definition of Done

Complete only when all are true and evidenced in your final report:

- [ ] `models/<id>/spec.json`, `materials.json`, `paints.json` valid and schema-checked; provenance and confidence on every dimension and part; `ingest/gaps.md` lists non-source values
- [ ] `ingest/` artifacts (DXF, entities, dimensions, profiles, rendered views, PDF page PNGs, taxonomy) and `ingest-report.md`
- [ ] Parametric builders for every part in `parts/` (`.scad` for frame/hard-surface, `.mjs` for body/paint panels), SCAD parameters sourced only from `spec.json`, and the SCAD -> mesh -> GLB stage reproducible via `build`
- [ ] `build/frame.glb`, `interior.glb`, `exterior.glb`, `<id>.glb` (+ compressed variant), all passing `gltf-validator`
- [ ] `reports/validation.md` with all dimension checks within tolerance (or each exception explained), tri budgets met
- [ ] Screenshots from 8 exterior + 4 interior cameras, per-finish paint tests, and an outline overlay versus the DWG, all **viewed** and described in `visual-review.md`
- [ ] Viewer with orbit, environment lighting, paint + finish picker, visibility tree, explode, openable closures, structure view, screenshot, documented JS API, Playwright tests passing
- [ ] Model manager: CLI (`new/ingest/build/validate/render/export/list/doctor`), `registry.json`, manager UI; demonstrated by scaffolding a throwaway second model (`node tools/cli.mjs new test-sedan --body sedan`) and then deleting it
- [ ] `README.md` (usage, pipeline, coordinate system, IP note, known gaps), `viewer/README.md` (API)
- [ ] Final report to the user: what was built, gate results table, provenance breakdown (% of dimensions from file / public spec / estimate), list of parts with confidence < 0.5, and recommended next improvements

**Final report format:** short summary; table of gates (A/B/C/D, pass/fail, key numbers); dimension table (spec vs built); file list with absolute paths; open issues. No claims without the command or screenshot that proves them.

## Gates added 2026-10-09 (tools/lib/validate.mjs)
| Gate | Check |
|---|---|
| 2 | zone and relief polygons are simple (no self-intersection) |
| 2 | no unreplaced `template_placeholder` parts |
| 2 | required parts authored for this vehicle (`required_parts` minus `coverage_omitted`) |
| D | every non-group part has geometry (a projected feature that misses the surface builds nothing) |
| B | hidden structure and interior inside the outer shell (centre-axis rays; liners and underbody excluded) |
| C | exterior trim, lamps and emblems within 25 mm of the body (`allow_floating: true` to exempt) |
| C | closures carry the parts inside their envelope (`fixed_to_body: true` to exempt) |

**New spec fields:**
- `transform.snap {view, at, offset_mm, align_axis}`: `align_axis` (part-local, after `rotation_deg`) is turned onto the skin normal at the hit, so badges follow curved panels;
- `construction.post_bend {bend_mm, half_mm, z0}`;
- `construction.params.solid {thickness, edge_depth, inner_band, inner_material, edge_material}`;
- `sculpt.top_regions[].line_top`;
- `texture.type: image | image_tile`;
- `assembly_sequence[]`;
- `catalog.refs[]`, `material_note`, `dimensions_mm`;
- `fit_inside_skin {margin_mm}` (default for body_in_white and interior).
