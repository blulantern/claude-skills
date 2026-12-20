# Part-by-part builds: catalog, mechanicals, manufactured panels, closures, assembly

Use this reference when the user wants the car built **like the real one**: individual parts with researched dimensions and materials, assembled in plant order. The worked example is `/home/jfox/Projects/benz/models/amg-gt43-x290/` (285 parts), whose generators are in `gen/`.

## 1. Sources
| Source | How | Notes |
|---|---|---|
| OEM parts catalog (e.g. mbparts.mbusa.com, RevolutionParts sites) | `tools/catalog/scrape.mjs all --url <vehicle page> --model <id>` | Many are Cloudflare-protected: headless sessions are challenged after page one. Probe in Phase 0 and ask the user (their browser via the Chrome extension, saved pages, or a licensed EPC export). Categories alone still give `catalog.refs.slug` links. |
| Dimensions, materials, plant order | Background research agent → `ingest/specs-research.json` (value, unit, source, confidence, kind) | Use for wheelbase, track, tyres, brakes, engine bore and spacing, body material mix, paint list, assembly sequence |
| Drawing | Official press drawing first; else third-party vector art via `tools/ingest/extract-svg.mjs` (keeps layer per polyline) | Write the variant-difference list immediately |
| Photos | Reference agent, 25–45 images, `SOURCES.md` with variant flags | Pick a correct-trim photo for each component |

## 2. Generators, not hand edits
Author `spec.json` with scripts in `models/<id>/gen/`. Each one replaces the parts tagged with its own `generated` value, so they can be re-run in any order:
- `body.py`: dimensions, blueprint anchors, `body_shell` tables, zones and panel parts;
- `components.py`: lamps, grille, emblems, mirrors, trim, interior;
- `biw.py`: structure;
- `mechanical.mjs`: powertrain, chassis, wheels, exhaust;
- `assembly.py`: `assembly_sequence`.

Use `python3 tools/ingest/probe.py <model-dir> <view> list|cross|hcross|poly` to read drawing chains. `cli new` writes no parts, only a `required_parts` checklist; validation fails until each is authored for this vehicle (older specs: placeholder parts are skipped by the builder and must be purged, never shown).

## 3. Mechanicals (OpenSCAD libraries)
| Library | Modules |
|---|---|
| `tools/scad/powertrain.scad` | engine_block, cylinder_head, cam_cover, engine_cover, oil_sump, intake_manifold, exhaust_manifold_turbo, e_aux_compressor, transmission (ISG + gearbox), transfer_case, propshaft, differential, catalyst, muffler, tailpipe_tip, fuel_tank, radiator_core, fan_shroud, battery_12v, battery_48v, air_box, hvac_unit |
| `tools/scad/suspension.scad` | subframe, link, wishbone, knuckle, wheel_hub, air_strut, coil_spring, damper_unit, antiroll_bar, rotor (perforated, two-piece), caliper_fixed, caliper_floating, dust_shield, rack, steering_column, crosscar_beam, pedals, brake_booster, hydraulic_unit |
| `tools/scad/wheels.scad` | rim_multispoke (swirl or V-paired spokes, cast body + machined face layers), centre_cap |
| `tools/scad/emblems.scad` | mb_star (badge), panamericana_grille (molded surround + bars + lattice), mirror_head (housing / glass / arm layers), turbine_vent |
| `tools/scad/chassis.scad` | earlier generic parts (box_beam, control_arm, damper, rim variants, halfshaft) |

**Placement conventions:**
- Engine-local modules are authored at the crank axis / flywheel face and placed by `transform`.
- Hard-point modules (links, knuckles, bars) take absolute spec coordinates.
- Keep `$fn` ≤ 64 for multi-part assemblies (96–128 only for rotors and wheels). A full mechanical set at `$fn` 48–64 takes about 10 minutes the first time and is cached afterwards.

## 4. Manufactured panels
- `shell_zone` `params.solid = {thickness, edge_depth, inner_band, inner_material}` adds the back face, the return wall (hem, flange or shut face) and an inner frame band. Return walls head toward the vehicle axis, so flanges never stick out.
- Typical values:
  - steel doors: 0.8 mm skin, 95 mm shut face, 140 mm inner band;
  - aluminium hood: 1.0 mm, 42 mm hem, 130 mm band;
  - bumpers: 3 mm with 35 mm return;
  - glass: 4–5 mm with a black frit edge.
- Body-in-white and interior parts are fitted inside the skin automatically at assembly (6 mm margin). Placement errors are still fixed in the spec; the clearance gate reports them.

## 5. Closures
- Hinges are articulations on the closure skin (`pivot_mm` on the real hinge line):
  - doors: front shut line, axis Y;
  - hood: cowl, axis Z;
  - liftgate: roof trailing edge.
- **Children** (`parent: <closure>-skin`) move with it:
  - door: glass, vent glass, frame/DLO trim section, frame post, card, armrest details, handle, mirror (front), speaker and switch skins;
  - hood: star;
  - liftgate: glass, spoiler panel, inner tail lamps, CHMSL, star, closing panel.
- Split DLO trim and the rear quarter glass **at the door edge** with zone rules (`u` ranges / chain polygons) so that each piece has exactly one owner.
- Review with `tools/render.mjs <id> --open <ids>` and the closure gate.

## 6. Emblems and photo skins
- **Emblems:** `transform.snap = {view: rear|front|left|right|top, at: [a, b], offset_mm, align_axis}` ray-casts onto the built skin; `align_axis: [0,0,1]` tilts the badge onto the surface normal. Never use outline extremes (spoiler lips, bumper corners).
- **Lettered badges** (`tools/scad/badges.scad`, module `badge`): the AMG-style wordmark (`bd_kind: amg`) or font text (`bd_kind: text`, e.g. Montserrat ExtraBold for model designations), plus an optional backing plate (`bd_layer: 1`). Local frame: face +Z, reading -X. `rotation_deg`: left [0,0,0], right [0,180,0], rear [0,-90,0], front [0,90,0]. **Never mirror a lettered part**: the copy reads backwards, so give each side its own part.
- **Photo skins:**
  - Crop from reference photos into `models/<id>/textures/photo/` and record the crops in a README.
  - Materials take `texture: {type: 'image', file, emissive}` or `{type: 'image_tile', file, tile_mm}`.
  - Parts use the `image_panel` builder: `center`, `size`, `rotation_deg`, `bow_mm`, `flip_u`. It faces -X by default; rotate it for other faces.

## 7. Assembly simulation and catalog browser
- `spec.assembly_sequence = [{id, stage, name, description, parts[], from_mm, per_part_s, camera}]`, from the research agent's plant order:
  - body shop;
  - paint;
  - trim 1;
  - cockpit;
  - glazing;
  - underbody;
  - marriage (front, then rear);
  - exhaust;
  - front end and rear end;
  - interior;
  - doors;
  - closures;
  - wheels;
  - final.
- `models/<id>/catalog.json` with categories and `modeled_parts`. Parts carry `catalog.refs[{slug, category, part_number}]`, `material_note` and optional `dimensions_mm`.
- The viewer (`viewer/js/assembly.js`, `parts-ui.js`) plays, scrubs and steps the build and shows caption cards.
