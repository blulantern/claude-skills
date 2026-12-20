# Automobile 3D model pipeline

Spec-driven pipeline that turns vehicle source files (DWG blueprints, PDFs, photos) into a detailed,
customizable 3D model: per-assembly **GLB** files plus a **three.js viewer** with a JS customization API,
and a **model manager** for adding new vehicles the same way. First model: **Rivian R1T** (`models/rivian-r1t`).

```
npm install
node tools/cli.mjs doctor                 # check toolchain (node, openscad, libredwg wasm, poppler, chrome)
node tools/cli.mjs ingest rivian-r1t      # DWG -> ingest/blueprint.json (+ view PNGs), PDF -> text + page PNGs
node tools/cli.mjs build rivian-r1t       # spec.json -> build/{frame,interior,exterior,rivian-r1t}.glb
node tools/cli.mjs validate rivian-r1t    # gates 0-2, A-D -> reports/validation.md
node tools/cli.mjs render rivian-r1t      # headless screenshots -> reports/screenshots/
node tools/cli.mjs export rivian-r1t      # quantized/deduped rivian-r1t.min.glb
npm run serve                             # http://127.0.0.1:5173/viewer/?model=rivian-r1t  and  /viewer/manager.html
npm test                                  # viewer / manager / server Playwright tests
node tools/cli.mjs new <id> --body sedan  # scaffold another vehicle
```

## How it works
| Stage | Code | Notes |
|---|---|---|
| Ingest | `tools/ingest/extract-dwg.mjs` | libredwg (WASM) reads the DWG; entities split into side/front/top/rear views; each view scaled **per axis from its own labelled DIMENSIONs** (blueprints are rarely drawn to one scale). `grid-view.mjs` renders mm grids for tracing features. |
| Spec | `models/<id>/spec.json` | Single source of truth: dimensions (with provenance + tolerance), assumptions, blueprint mapping, body-shell config, ~190 parts. Schema: `tools/schema/vehicle-spec.schema.json`. |
| Body shell | `tools/lib/body-shell.mjs` | Section loft driven by the side/top/front envelopes. Wheel arches, cabin opening and bed are segments that collapse where unused. Quads are classified into **zones** (doors, hood, glass, pillars...) by declarative rules; zones become parts. DWG polylines are raycast onto the shell as **panel-seam** ribbons. |
| Hard parts | `tools/scad/chassis.scad` via `tools/lib/scad.mjs` | OpenSCAD for battery pack, beams, arms, dampers, drive units, brakes, rims. Params come only from the spec (`-D`), cached by hash. |
| Other parts | `tools/lib/builders.mjs` | Surface features projected from blueprint views (lamps, handles, plates), sweeps (body-in-white), seats, steering wheel, dash, tyres... |
| Assembly | `tools/lib/assemble.mjs` | Materials (MeshPhysicalMaterial from `materials.json`), mirroring, closure pivots, hierarchy, export. |
| Validation | `tools/lib/validate.mjs` | Schema, references, dimensions measured **from the GLB**, symmetry, budgets, paint coverage, gltf-validator. |
| Viewer / manager | `viewer/`, `tools/serve.mjs`, `tools/render.mjs` | See `viewer/README.md` for the `VehicleViewer` API. |

## Coordinate system
Spec: millimetres, +X forward, +Y up, +Z vehicle-left, origin on the ground under the front-axle centre
(rear axle at X = -wheelbase). That frame is left-handed, so `VEHICLE_ROOT` in the GLB is
`rotY(-90deg) * scale(1,1,-1)`: glTF = (Z, Y, X) / 1000, the vehicle faces glTF +Z, vehicle-left is +X.
Spec points/axes remain valid inside `VEHICLE_ROOT`.

## Paint
All paintable meshes share `PAINT_BODY` (plus `PAINT_ACCENT`, `PAINT_CALIPER`). Finishes (matte, satin, gloss,
metallic, pearlescent, candy, iridescent) are applied at runtime from `paints.json`; nothing is baked.

## IP note
Personal / visual use. No manufacturer logos or wordmarks are modelled (neutral badge plates instead).
The R2 material PDF is used only as a material-class taxonomy (`analogy_r2`).

## Process docs
`model-creation-skill.md` (original brief) -> `model-creation-skill.optimized.md` (full pipeline spec) ->
`.claude/agents/vehicle-3d-modeler.md` (project agent).
