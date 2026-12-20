# Vehicle viewer, model manager and dev server

Plain ES modules and three.js (0.186), served from `node_modules` through an import map, with no bundler.

## Run

```bash
npm run serve                     # http://127.0.0.1:5173/viewer/   (PORT=... to change)
#   viewer:   /viewer/index.html?model=rivian-r1t
#   manager:  /viewer/manager.html
npm test                          # regenerates the test fixture, then runs tests/*.spec.mjs (node:test + Playwright)
npm run render -- rivian-r1t      # headless PNGs -> models/rivian-r1t/reports/screenshots/<view>.png
node tests/screenshots.mjs        # UI screenshots for visual review -> tests/output/  (--only capture,ui,assembly,parts,manager)
```

### Viewer URL parameters

| param | meaning |
|---|---|
| `model=<id>` | Registry id. Defaults to the first model in the registry. |
| `full=1` | Load the raw `<id>.glb` instead of the optimised `<id>.min.glb` (the default when `cli export` has recorded `glb_min` in the registry). |
| `registry=<url>` | Registry JSON. Default `/models/registry.json`. Paths inside it resolve relative to this file. The tests use `/tests/fixtures/registry.json`. |
| `env=studio\|outdoor\|garage` | Initial environment. |
| `paint=<color>:<finish>` | For example `1f6f5c:matte`, `%231f6f5c`, `metallic`, or a `paints.json` preset id (`paint-candy-red`). A preset id may be single or two-tone (`kind: 'two_tone'`, sets body and lower body). Anything that is not a colour or one of the model's finishes is taken as a preset id; a preset that does not exist or is not offered for the loaded model shows an error. Also in capture mode. |
| `paint2=<color>:<finish>\|<preset>\|none` | The two-tone lower body (the model's split zone, normally `lower`), applied after `paint`: a colour/finish, a single preset id, or `none` / `same` to clear it ("same as body"). Errors on models without split meshes. Also in capture mode. |
| `lights=on\|off` | Master lamp switch on load (`on` = DRL + grille glow + tail + low beam). Also in capture mode. |
| `glow=1\|0` | Grille glow (`setLight('grille_glow', …)`) on load, independent of `lights`. Also in capture mode. |
| `scene=day\|night` | Day/night scene (see `setScene`). Also in capture mode. |
| `bloom=1\|0\|auto` | Forces the bloom pass on or off (`auto`, the default, turns it on in the night scene). Also in capture mode. |
| `brake=1`, `reverse=1`, `fog=1`, `signal=left\|right\|hazard` | Extra lamp state on load. In capture mode the signal is held lit (`steady`) so stills are deterministic. |
| `materials=<slot>:<id>,…` | Material-slot choices on load, for example `wheels:mat-wheel-bronze,cladding:PAINT_ACCENT`. Also in capture mode and in `__capture({ materials })`. |
| `variants=<slot>:<choice>,…` | Part-variant choices on load, for example `side_steps:boards,front_protection:offroad`. Also in capture mode and in `__capture({ variants })`. |
| `capture=1&view=<v>` | Capture mode (see below). Also accepts `paint`, `paint2`, `structure=1`, `explode=0.5`, `open=hood,tailgate`, `lights`, `scene`, `bloom`, `brake`, `reverse`, `fog`, `glow`, `signal` and `assembly=0..1` (the assembly simulation at that progress, without the highlight pulse). |
| `#s=<state>` | Share state: base64url of `exportState()`. The UI keeps it current. |
| `#assembly=<0..1>` | Opens the assembly simulation at that progress, alone or after the state (`#s=…&assembly=0.42`). While the simulation is open the UI appends it to the share hash. |

### Capture mode

`?capture=1&view=front|rear|left|right|top|front-3q|rear-3q|interior-driver` hides all UI and turns off orbit controls and animation. The camera is deterministic and is fitted to the model's bounding box. Front, rear, left, right and top use an **orthographic** camera:
- **Sides follow the vehicle, not the screen.** In glTF the vehicle faces +Z with +Y up, so its left is world **+X** (spec +Z = vehicle left; the pipeline's root transform, +90° about Y with an X mirror, guarantees this). `left` looks at the vehicle's left side, the driver side for LHD, with the front on the image's **left**. `right` shows the right side, with the front on the image's right.
- `front-3q` is the front-left three-quarter (driver side for LHD) and `rear-3q` the rear-right. `interior-driver` sits over the driver's seat (`seat…front…left` for LHD, `…right` for RHD per `spec.vehicle.handedness`). `interior-rear` sits behind the front passenger. Interior views use `spec.dimensions.driver_eye_point` / `driver_eye_target` (and `rear_eye_*`) when present and a wide 62° lens (`spec.camera.interior_fov_deg` overrides it); exterior perspective views use 35°.
- `top` has the front on the left and the vehicle's left at the bottom, so it lines up with the `left` view.
- For `top`, the studio environment is turned 90° so that flat roof panels do not reflect the overhead lightbox as pure white.

When the frame is on the canvas, the viewer sets `window.__ready = true`. To render more views without reloading, call `await window.__capture({ view, paint, paint2, structure, explode, open, environment, lights, scene, bloom, brake, reverse, fog, glow, signal, materials, variants })` (`paint`/`paint2` as the URL params or `setPaint` option objects, `lights: 'on'|'off'`, `scene: 'day'|'night'`, `bloom: '1'|'0'|'auto'`, `brake`/`reverse`/`fog`/`glow: '1'|'0'`, `signal: 'left'|'right'|'hazard'|'off'`). On a load failure it sets `window.__error`.

### `tools/render.mjs`

```
node tools/render.mjs <id> [--views front,left,...] [--paint color:finish|finish|preset-id]
                           [--paint2 color:finish|preset-id|none] [--out dir]
                           [--paint-matrix [--paint-view front-3q] [--paint-color '#hex']]
                           [--size 1600x1000] [--registry /models/registry.json] [--gpu]
                           [--lights on|off] [--scene day|night] [--bloom] [--materials slot:id,...]
                           [--brake] [--reverse] [--fog] [--glow] [--signal left|right|hazard] [--variants slot:choice,...]
                           [--assembly 0..1]
```
- It starts the server on an ephemeral port and launches Chromium.
- It looks for Playwright's bundled browser first. If that revision is not installed, it falls back to `/usr/bin/google-chrome` (or `CHROME_PATH`).
- It renders with SwiftShader (`--use-angle=swiftshader`) unless you pass `--gpu`. With the lamps on at night, SwiftShader needs several seconds per frame (up to ~24 spot lights plus bloom); `--gpu` is about 10× faster. The screenshot timeout is 180 s.
- `--paint-matrix` writes `paint-<finish>.png` for all 7 finishes.
- `--paint` also takes a `paints.json` preset id, single or two-tone, for example `--paint two-tone-black-sapphire-over-aventurine-red`. `--paint2` sets the two-tone lower body after `--paint` (`color:finish`, a single preset id, or `none`). A preset that does not exist or is not offered for the model (its `models` list) fails the render with `unknown preset "<id>"`.
- `--lights on` lights the grille glow with the DRL and tail; `--glow` lights only the grille glow (alone or with `--lights off`).
- `--assembly 0.4` renders every view with the assembly simulation at 40 % of the build (`spec.assembly_sequence`).
- `--variants side_steps:boards,front_protection:offroad` and `--materials interior_wood:mat-wood-ash-light` set part variants and material slots for every view.
- `--lights`, `--scene`, `--bloom`, `--brake`, `--reverse`, `--fog` and `--signal` set the lamp state for every view, for example `node tools/render.mjs rivian-r1t --views front-3q,rear-3q,rear --lights on --scene night --brake --out /tmp/lights`. A signal is captured lit. File names do not change, so use `--out` to keep lit renders apart from the default screenshots.
- You can also import it: `import { render, launchBrowser } from './tools/render.mjs'`.

### `tools/serve.mjs`

Serves static files from the repo root and binds to `127.0.0.1` only. It never serves dot-paths. Requests with a foreign `Host` or a cross-origin `Origin` get a 403.

| route | |
|---|---|
| `GET /api/registry` | `models/registry.json`, annotated with `_files` (thumbnail and GLB sizes that exist on disk) |
| `GET /api/config` | `{ modelsUrl, registryUrl, schemaUrl, commands, cli, managerTools }` |
| `GET /api/models/:id/spec` | Reads `spec.json` |
| `PUT /api/models/:id/spec` | Requires `Content-Type: application/json`. The body must `JSON.parse` to an object. Written atomically and pretty-printed. Limit 5 MB. |
| `GET /api/models/:id/sources` | Lists the source files |
| `POST /api/models/:id/sources?name=` | Uploads the raw body. Needs the header `X-Requested-With: vehicle-manager`. Limit 200 MB. The filename is sanitised and existing files are never overwritten (409). |
| `POST /api/run {cmd,args}` | Runs `node tools/cli.mjs <cmd> ...args` and streams stdout and stderr as chunked `text/plain`. The response ends with `[exit N]`. |

`/api/run` limits:
- Allowed commands: `new build validate render export list doctor`.
- Ids must match `^[a-z0-9-]+$`. They are required as the first argument of `new`, `build`, `validate`, `render` and `export`.
- Arguments must match `[A-Za-z0-9_.,:=@#+\-/]`, with no `..`.
- There is no shell, and runs time out after 30 min.

`MODEL_MANAGER_TOOLS` (shell environment, else `.env` at the repo root; copy `.env.example`) controls the manager.
Unset or `false` (the default): the manager shows the model cards and a slowly rotating preview of the selected model
(`setAutoRotate`), with no Pipeline, Spec, Parts or Files & exports tabs and no New model / CLI list / Doctor buttons;
the viewer hides part source data (Provenance, Source and Confidence in the info card, the Parts drawer and the Inspect
tree, plus the low-confidence filters; `main.js` reads `/api/config`, and static hosting counts as off); and the server
refuses `PUT /api/models/:id/spec`, `POST /api/models/:id/sources` and `POST /api/run` with 403. `true` shows the tools.

`startServer({ port, root, modelsDir, cliPath, managerTools })` is exported for tests (`managerTools` overrides the
environment).

## GLB contract (input)

- **Files:** `models/<id>/build/<id>.glb`, units in metres.
- **Root and axes:** `VEHICLE_ROOT` is rotated −90° about Y, so the car faces +Z. Inside it, axes follow the spec frame: +X forward, +Y up, +Z left, with the origin at the front axle on the ground.
- **Assembly groups:** `FRAME`, `BODY_IN_WHITE`, `INTERIOR`, `CLOSURES`, `EXTERIOR_BODY`, `EXTERIOR_TRIM`, `GLASS_LIGHTING`, `WHEELS_TIRES`. These map to the assembly ids `frame` … `glass_and_lighting`, `wheels_tires`.
- **Meshes:** each mesh, or each part Group with child meshes, carries extras `{partId, assembly, materialId, materialClass, paintable, paintZone, provenance, confidence}`. Materials are named by material id.
- **Paint materials:** all paintable meshes use `PAINT_BODY`, `PAINT_ACCENT` or `PAINT_CALIPER`. On load the viewer replaces them with one shared `MeshPhysicalMaterial` per slot (one per `paints.json` zone, including split zones such as `PAINT_LOWER`). Other materials are de-duplicated by name.
- **Two-tone paint (split zones):**
  - GLB: the painted body is pre-split along the coachline. The lower sub-meshes keep material `PAINT_BODY` (and `materialId: 'PAINT_BODY'`) and carry mesh extras `paintSplit: 'lower'`. A mesh exported with material `PAINT_LOWER` is treated the same way (re-assigned to `PAINT_BODY` and flagged).
  - `paints.json` zone: `"lower": { "material": "PAINT_LOWER", "label": "Lower body (two-tone)", "default": null, "split": "lower" }` (optional `base`, default `body`: the zone whose meshes are split). The zone owns the `base` zone's meshes whose `paintSplit` equals `split`.
  - Unset (`null`, the default): those meshes render with `PAINT_BODY`, so the car is one colour. Set: they switch to `PAINT_LOWER`, which takes all 7 finishes and the same params as any paint zone.
  - A split zone with no flagged meshes in the GLB is dropped for that model: it is not in `getModelInfo().paintZones`, `setPaint({ zone: 'lower' })` throws, the UI has no lower-body tab and two-tone presets are not offered.
  - `PAINT_LOWER` is a paint material everywhere else too: x-ray and structure view treat it like `PAINT_BODY`, it cannot be used as a `setMaterial` id, and `setMaterial(part, null)` on a split mesh restores `PAINT_LOWER` while the zone is set (`PAINT_BODY` otherwise).
- **Paint presets (`paints.json` `presets`):**
  - Single: `{ id, name, color, finish, oem_code?, years?, verified?, models? }`. Two-tone: `{ id, kind: 'two_tone', name, upper, lower, models? }`, where `upper` and `lower` are ids of single presets anywhere in `paints.json` (they need not be offered for the model themselves).
  - `models: [modelId, …]` limits a preset to those models; a preset without `models` is offered for every model. Presets not offered for the loaded model are not listed (`getPaintPresets()`, `getModelInfo().presets` / `twoTonePresets`, the UI) and `setPaint({ preset })` throws for them like for an unknown id (the message adds `(not offered for model "<id>")`).
  - Two-tone presets are offered only when the model lists them and has a split zone for the body, and both `upper` and `lower` resolve to single presets (otherwise a console warning). Unknown `kind`s are skipped with a warning.
  - Zone defaults (`zones.<zone>.default`, `spec.defaults.paint`) may name any preset in `paints.json`; a two-tone default for the body also sets the lower zone.
- **Closures:** `<partId>__pivot` nodes carry `extras.articulation = {type:'hinge'|'slide', axis, limits_deg|limits_mm}`. The axis is in pivot-local, spec-frame coordinates.
- **`spec.json`** (optional but recommended) supplies:
  - part names, parents and `structural.gauge_mm`;
  - `assemblies` and the `explode` vectors (mm);
  - `defaults.paint`, `vehicle.handedness` and `dimensions.driver_eye_point` (`[x,y,z]` mm, if present).
- **Lamps:**
  - Emitter meshes use the materials `mat-lamp-drl|low|turn|fog|tail|brake|reverse|grille-glow`. Each has a `lamp` block in `materials.json`: `{ function, off_base_color, on_emissive, on_intensity }`. Top-level `lamp_functions` gives display names.
  - Mesh extras may carry `lampFunction` (same strings) and `lampSide` (`left`, `right` or `center`). Without them the viewer uses the material's `lamp.function`, and infers the side from the mesh centre (spec Z > 50 mm is left, < -50 mm is right, otherwise center).
  - Reflectors, bezels and housings (`mat-lamp-reflector`, `mat-lamp-bezel`, `mat-lamp-housing`) are never switched. Lens meshes (`mat-lamp-lens-*`) over emitters of the same part (or, failing that, overlapping emitters within 30 mm) get their own material instance per part and a faint glow in the lit emitters' colour (see below).
  - **Grille glow** (illuminated kidney-grille contour): `materials.json` `lamp_functions.grille_glow = "Kidney grille glow"` and a material such as `mat-lamp-grille-glow` with `lamp: { function: 'grille_glow', off_base_color: '#2a2c2e', on_emissive: '#f4f7ff', on_intensity: 2.6 }`. The GLB emitter meshes (the contour rings or strips) carry extras `lampFunction: 'grille_glow'` and `lampSide: 'center' | 'left' | 'right'` (one per kidney is typical). Without such emitters the function is simply absent (no chip, `setLight('grille_glow', …)` throws as for any function the model lacks).
  - **Light sources are derived from the emitter geometry** at load; nothing is hand-placed. See *How lamps light the scene* below.
  - Optional `spec.lamp_sources`: entries `{ function, side, intensity, color, angle_deg, penumbra, distance_m }` override the derived sources' parameters by function + side (an entry without `side` applies to every side). `position_mm`, `direction` and `type` are ignored. `distance_m` applies to beams only.
- **Material slots** (optional, `spec.options.material_slots`): `{ slotId: { label, group: 'exterior'|'interior', default, choices: [materialId | 'PAINT_ACCENT' …], assemblies? } }`.
  - **Ownership:** a slot owns every mesh whose original `materialId` (from the GLB, recorded at load) equals `default`. Group `interior` limits this to the `interior` assembly, and `exterior` to every other assembly. An explicit `assemblies` array overrides the group. Optional `parts` (an allow-list) and `exclude_parts` narrow ownership further, for example to keep functional liners out of a styling slot. Lamp emitters and paint meshes are never owned.
  - **Choices:** a choice that already exists as a GLB material is reused, with its baked textures. Otherwise it is built from `materials.json`. When the definition has baked texture files, `texture.files` (`basecolor`, `normal`, `orm`, and `repeat` / `uv_unit_mm` / `gltf_factors`, written by `tools/lib/postprocess.mjs`, with paths relative to the model directory), they are loaded once per URL:
    - base colour in sRGB; normal and ORM linear (ORM drives ao/roughness/metalness);
    - `RepeatWrapping`, `normalScale = texture.normalStrength`, and `gltf_factors` as the factors.
    - Meshes whose original GLB material was textured use their pipeline UVs (1 unit = `uv_unit_mm`, repeat = `files.repeat`). Other meshes get viewer box-projected `uv1` in metres, with repeat × 1000 / `uv_unit_mm`.
    - Texture variants follow the mesh: a mesh whose GLB material is `mat-leather-black~perforated` gets `mat-leather-sand~perforated` (`files.variants`).
  - Without files, a small procedural normal map is the fallback, so a material never carries two normal maps. A `PAINT_*` choice reuses the live shared paint material: no textures, and it follows `setPaint` for that zone. The paint material's only normal map is the flake map.
- **Part variants** (optional, `spec.options.part_variants`): `{ slotId: { label, group, default, choices: { choiceId: { label, parts: [partId] } } } }`.
  - One choice per slot is current, starting with `default`.
  - A part listed in another choice of the slot, and not in the current one, is hidden (`node.visible = false`). It is not drawn, so it casts and receives no light; its lamp sources are off and it cannot be picked. A part shown by any slot's current choice wins.
  - The camera/ground bounds are fitted at load to the visible parts only.
  - Choice parts that are not in the GLB are reported in `listVariants()` (`missing`).
  - **Legacy zones:** when the spec has slots, the `seats`/`interior_trim` zones are not used and `getModelInfo().materialZones` is `{}`.
- **Paint and material libraries:** `paints.json` and `materials.json` are read from `spec.materials_ref` and `spec.paints_ref`, or from beside `spec.json`.

## JavaScript API

```js
import { VehicleViewer } from '/viewer/js/viewer.js';
const viewer = await VehicleViewer.create(canvasOrContainer, { model: 'rivian-r1t', registryUrl: '/models/registry.json' });
// also available as window.vehicleViewer
```

All calls validate their inputs. Bad arguments throw a `TypeError` or `RangeError`; unknown parts, zones, finishes, colours, views or events throw an `Error` with a clear message. The UI in `ui.js` uses only this API.

### Core API (section 10)

| method | notes |
|---|---|
| `setPaint({ color, finish, zone = 'body', preset, params })` | `color` is `#rgb` or `#rrggbb`. `finish` is one of `matte satin gloss metallic pearlescent candy iridescent`. `zone` is `body`, `accent`, `caliper` or a split zone (`lower`) present in the model. `preset` is the id of a preset offered for the loaded model (see *Paint presets*); others throw like unknown ids. `params` are fine overrides: `metalness roughness clearcoat clearcoatRoughness sheen iridescence flakeStrength flakeScale` (`null` clears one). Changing the finish resets the overrides. Returns the zone state. Two-tone: a single preset on the body also resets the lower zone to "same as body" (colour, finish and params edits do not); a two-tone preset (body zone only, not combinable with `color`/`finish`/`params`) sets the body to its `upper` and the lower zone to its `lower` preset and returns `{ body, lower }`. On a split zone, editing `finish` or `params` alone starts from the body's colour; `color: null` clears it (same as `clearPaintZone`). Emits one `paintChange { zone, color, finish, params, overrides, preset? }` per changed zone (`color: null` for a cleared zone). |
| `clearPaintZone(zone)` | Unsets a split zone (`'lower'`): its meshes go back to `PAINT_BODY`, the car is one colour again. Non-split or unknown zones throw. Emits `paintChange { zone, color: null }`. Returns `null`. |
| `getPaint()` | `{ body: {color, finish, params, overrides}, accent: …, caliper: …, lower: {…} \| null }`. An unset split zone is `null`. |
| `getPaintPresets()` | Presets offered for the loaded model: `[{ id, kind: 'single' \| 'two_tone', name, color, finish, oem_code, years, verified, models, upper, lower, resolved? }]` (fields as in `paints.json`; `oem_code` is `null` when absent). Two-tone entries add `resolved: { upper, lower }`, each `{ id, name, color, finish, oem_code }`. |
| `setMaterial(slotOrPartOrZone, materialId \| null)` | A **material slot** id from `spec.options.material_slots`, a part id, or (only when the spec has no slots) a legacy zone: `seats` (every mesh whose materialId is `mat-leather-black`, `mat-leather-sand` or `mat-fabric-knit`) or `interior_trim`. A slot choice must be in the slot's `choices`, or it throws. `null` restores the original. `PAINT_*` choices are allowed only through slots. Returns the number of meshes changed. |
| `getMaterials()` | `{ slotId: materialId }` for every slot. Without slots it returns `{ seats, interior_trim }` (the override or `null`). |
| `setVariant(slotId, choiceId \| null)` | Picks a part-variant choice; `null` restores the default. An unknown slot or choice throws. Emits `variantChange { slot, choice, variants }`. Returns the choice id. |
| `getVariants()` | `{ slotId: choiceId }` for every variant slot. |
| `listVariants()` | `[{ id, label, group, default, current, choices: [{ id, label, parts, missing }] }]` (also `getModelInfo().variants`). |
| `listMaterialSlots()` | `[{ id, label, group, default, current, meshes, parts, choices: [{ id, name, color, paint?, available }] }]`. `color` is `pbr.baseColor`, or the live zone colour for a `PAINT_*` choice. `available` is false when `materials.json` does not define that choice. |
| `setVisible(partIdOrAssembly, bool)` | Accepts an assembly id (`frame`) or a group name (`FRAME`). |
| `setExplode(0..1)` | Moves each assembly by `spec.explode[asm]` × t (mm, spec frame). Without spec vectors it uses defaults. |
| `setOpen(closureId, 0..1, { animate = true, duration = 600 })` | Returns a `Promise` that resolves after the ease-in-out animation. A child part id resolves to its pivot. |
| `setStructureView(bool)` | Frame and body-in-white meshes take `structural_legend[materialClass].color`, with the material's `structural_overlay_color` as fallback. Everything else is ghosted at 7% opacity. Turning it off restores every material. |
| `setCamera(view, { projection = 'perspective', animate })` | Views: `front rear left right top front-3q rear-3q interior-driver interior-rear`. Aliases: `side`, `three-quarter`, `interior`. |
| `setEnvironment('studio' \| 'outdoor' \| 'garage' \| url)` | Async. `studio` is the PMREM RoomEnvironment. `outdoor` is a procedural sky and sun. `garage` is a procedural strip-light room. A URL may point to `.hdr`, `.exr`, `.jpg`, `.png` or `.webp`; for blob URLs, append `#.hdr` and so on. |
| `setBackground('#hex' \| 'transparent' \| null)` | Overrides the environment background (lighting unchanged); `transparent` shows the page behind the canvas, `null` restores the environment's own. Survives `setEnvironment` and `setScene`. |
| `setAutoRotate(on, { speed = 0.5 })` | Slow turntable orbit (OrbitControls `autoRotate`; speed 2 = one turn per 30 s). Renders continuously only while on. |
| `screenshot({ width, height, transparent }) → Promise<Blob>` | PNG. Width and height are integers from 16 to 8192. |
| `loadModel(id)` | Loads through the registry and replaces the current model. |
| `on(event, fn) → off()` / `off(event, fn)` | Events: `loaded partClick paintChange materialChange visibilityChange explodeChange openChange structureViewChange xrayChange cameraChange environmentChange exposureChange lightsChange sceneChange bloomChange variantChange assemblyStep assemblyComplete assemblyChange focusChange progress error change`. `progress` is `{ phase: 'registry'|'model'|'done', progress, id, name, outline }` (outline = URL of the model's side-view silhouette for a loading graphic, or null). `change` fires for every state change (not for the per-frame `assemblyChange` or for `focusChange`). |
| `exportState()` / `importState(objOrJson)` | Round-trips: paint (every zone; an unset split zone is `null`, which `importState` applies with `clearPaintZone`, and ignores on models without that zone), material overrides (non-default slot choices; on import, slots missing from the state go back to their default), hidden, isolated, x-ray, structure view, explode, open closures, environment, exposure, camera, `lights` (`{ master, headlights, functions, turnSignal }`), `scene`, `bloom` (`true`, `false` or `'auto'`) and `variants` (non-default choices; on import, slots missing from the state go back to their default). |

### Lights

Lamp functions: `drl grille_glow low_beam turn fog tail brake reverse`, plus any other `lampFunction` found in the model. Every call below validates its input, emits `lightsChange` with the `getLights()` result, and only re-renders when something changes.

| method | notes |
|---|---|
| `setLights(on, { headlights = true })` | Master switch. `true` turns on DRL, grille glow and tail, plus low beam when `headlights` is true (the DRL then drops to its *position* level), and switches everything else off. `false` turns every function off and cancels the turn signal. Returns `getLights()`. |
| `setLight(fn, on)` | One function. An unknown function throws. `setLight('drl', true)` alone gives full daytime DRL. `setLight('grille_glow', on)` switches the grille glow on its own: it is a separate function (not an alias of `drl`) and is not dimmed by the low beam or a turn signal. |
| `getLights()` | `{ master, headlights, functions: { drl: bool, … }, turnSignal, sequence: 'welcome' \| null, present: [functions with emitters in the model] }` |
| `setTurnSignal('left' \| 'right' \| 'hazard' \| 'off', { steady = false })` | Blinks the `turn` emitters on that side (by `lampSide`) at 1.5 Hz: fast on (~25 ms), hold, slow fade (~130 ms), off — about 60/40. Hazard blinks both sides in phase. The DRL on a signalling side (both for hazard) dims to 20% of its level while it runs; centre DRL (light bar) is unchanged. `steady: true` holds the signal lit without blinking (stills). Turn emitters on the other side follow `functions.turn`. |
| `setBrake(on)`, `setReverse(on)` | Shortcuts for `setLight('brake' \| 'reverse', on)`. |
| `playLightSequence('welcome')` | The grille glow lights first, sweeping from the centre of the grille outward across both kidneys (~500 ms, every grille emitter regardless of side); the front light bar and the rear tail strip sweep on from the centre outward (~800 ms), the side lamps fade in, then everything settles to the current light state (~1.8 s). Returns a `Promise` that resolves at the end. `getLights().sequence` is `'welcome'` meanwhile. |
| `listLampFunctions()` | `[{ id, label, count, sources }]` for the functions present. `label` comes from `materials.json` `lamp_functions`; `sources` counts the derived light sources serving the function. |
| `getLampSources()` | `[{ id, role: 'beam' \| 'glow', functions, side, part, active, intensity, color, angle, position, direction, emitterBox: { min, max } }]` in world space (m). `active` = in the scene now. |
| `setScene('day' \| 'night')`, `getScene()` | `night` scales the environment to 10%, darkens the background and the key light, hides the shadow catcher, and shows a matte ground that receives lamp light. It persists across `setEnvironment`. It does not switch the lamps. Emits `sceneChange` (and `bloomChange` when automatic bloom flips). |
| `setBloom(true \| false \| 'auto')`, `getBloom()`, `getBloomMode()` | `UnrealBloomPass` through an `EffectComposer`. `'auto'` (the default) turns it on in the night scene only; `true`/`false` override that until `'auto'` is set again. `getBloom()` is the effective boolean, `getBloomMode()` the setting. Day: strength 0.32, radius 0.25, threshold 1.1. Night: strength 0.45, radius 0.3, threshold 0.35, so red and amber lamps bloom too. The composer is created on first use and resized with the canvas. `screenshot()` includes bloom unless `transparent` is set. Emits `bloomChange`. |

How a lamp switches (emitter materials):
- **Off:** `emissiveIntensity = 0` and `color = lamp.off_base_color`.
- **On:** `emissive = lamp.on_emissive`, `emissiveIntensity = full × level`, and the original base colour comes back. `full = min(lamp.on_intensity, cap)` with caps turn 2, tail 2, brake 2.4, low beam 2.5, others 4, so amber and red keep their hue under ACES. Tail is further limited to `brake full / 2.75`, so the brake step always reads.
- **Levels:** 1 for most functions; DRL 0.35 while the low beam is on (position level), ×0.2 on a signalling side; turn follows the blink wave.
- A lit emitter ignores punctual (direct) light, and so does every emitter of a lamp unit whose sources are on. It reads by its emission and does not catch a specular hotspot from its own source.
- Lens instances glow at `0.1 × emitter emissive` while an emitter under them is lit, and go back exactly to their library values when it goes off.
- Emitter and lens materials carry a lateral reveal mask (`onBeforeCompile`, uniforms `uLampLat`/`uLampSweep`) used by the welcome sweep; it is a no-op otherwise.
- The on/off appearance is stored in `material.userData.lamp` at load. Each `(material, side)` pair gets its own material instance, so the left and right turn signals can blink independently. The material keeps its library name.
- On load every lamp is off (a parked vehicle). The lamp state belongs to the viewer and carries over to the next `loadModel()`.

How lamps light the scene (`_buildLampSources`, at load):
- Emitters are grouped by **lamp unit**: the topmost node that still carries the emitter's `partId` (for example `tail-light-bar`, `headlamp-left`). Interior emitters and emitters with a bbox diagonal under 12 mm get no source.
- For each unit the viewer takes the world-space triangles of its emitters. The outward **facing** is the area-weighted average vertex normal of the triangles that face away from the vehicle centre (horizontally). The source **position** is the area-weighted centroid of those triangles, moved 15 mm *behind* the emitting surface (inside the lamp). In front of it, the glossy lens would catch a pinpoint specular hotspot, because three.js clamps attenuation at 0.1 m; behind it, lens and emitter face away from the light, while the cone still starts at the lamp.
- **Beams** (one SpotLight per function per unit): low beam aimed straight ahead and 7° down (24°, penumbra 0.55, 180 cd); fog forward, slightly outward and 10° down (55°, 50 cd); reverse straight back and 15° down (60°, 40 cd).
- **Glows** (drl, grille_glow, tail, brake, turn): wide SpotLights (65° half-angle, penumbra 0.7, 2.2 m reach), so light leaves only the lamp's front hemisphere and does not leak into the bed or through the body. The axis is the facing blended with the vehicle's longitudinal direction, so wrap-around corner lamps light behind and beside the vehicle, dipped 5°. Strips get one sample per ~0.35 m of lateral extent (up to 5, each at its slice centre), for example 5 along the R1T tail bar. One glow serves every glow function of its unit and mixes their colours by level (tail + brake + turn in a corner lamp). Defaults (cd): drl 0.6, grille_glow 0.5 (cool white `#f4f7ff`; a soft, wide spot from each kidney's contour), tail 1.5, brake 4.2 (always at least 2.75 × tail), turn 2.5; strip samples × 0.7.
- Every source is a child of its unit's node, so it follows closures (the R1T tail bar on the tailgate), explode and visibility. Shadows are off. A shared budget keeps at most 24 sources (the densest strip, by spacing per sample, is thinned first; on the R1T the short light-bar wraps drop to one sample each, so the tail bar keeps 5). A source is in the scene only while one of its functions can light, so blinking changes intensity, not the light count (no shader recompiles).
- Animation is render-on-demand: while a signal blinks, frames are drawn only on the blink edges, with a timer to the next edge; the welcome sequence draws frames only while it plays.

**Paint panel (`ui.js`):** one tab per paint zone; a split zone's tab ("Lower body", tooltip = the zone `label`) exists only for models with split meshes. On that tab a "Same as body" chip (`[data-paint-clear]`, `aria-pressed` when unset) calls `clearPaintZone`, and colour, finish and preset edits set the lower body. Preset swatches show only the presets offered for the model; the tooltip is `name (oem_code, finish) years` and the accessible name includes the OEM code. Two-tone presets get their own "Two-tone" group (`.swatch-two-tone[data-two-tone]`, upper over lower colour) only when the model offers some; clicking one switches to the body tab.

**Trim & materials panel (`ui.js`):** shown when the spec has material slots (in place of the Interior picker) or part variants. Slots are grouped as Exterior, then Interior. Each part-variant slot is a segmented row (`.seg-btn[data-variant-slot][data-choice]`) above the material swatches of its group; it follows `variantChange`. Each slot is a row of swatches: the colour is `pbr.baseColor`, or the live paint colour for `PAINT_*` with a striped mark, and the tooltip is the material name. Choices missing from `materials.json` are disabled. The panel follows `materialChange` and `paintChange`.

**Lights panel (`ui.js`):**
- A master "Lights on" toggle.
- One chip per function present in the model, named from `lamp_functions` (for example "Kidney grille glow"). The master toggle's label lists the grille glow when the model has it. The tooltip shows the emitter and light-source counts.
- Turn-signal buttons: Left, Hazard, Right and Off.
- Hold-to-light Brake and Reverse buttons, driven by pointer or Space/Enter.
- A "Play welcome sequence" button.
- A Day/Night scene switch and a Bloom checkbox (checked automatically at night until you change it).

The panel uses only the public API and follows `lightsChange`, `sceneChange` and `bloomChange`, so API calls keep it in sync. The state goes into the `#s=` share hash.

### Extensions (used by the UI)

| method | notes |
|---|---|
| `getModelInfo()` | Assemblies with part ids, part table, closures, paint zones (`paintZones`: ids; `paintZoneInfo`: `[{ id, label, material, split, base }]`), finishes, `presets` (single presets offered for the model, as `getPaintPresets()`), `twoTonePresets`, `materialSlots`, legacy material zones and their options, structural legend, environments, cameras, `lampFunctions`, `turnModes`, `lightSequences` and `scenes`. |
| `getPart(id)` | `{id, name, assembly, category, materialId, materialClass, paintable, paintZone, provenance, sourceRef, confidence, gauge, closure, inModel, currentMaterial, catalog: { refs: [{ part_number, name, category, slug, diagram }], note }, materialNote, dimensions: { length, width, height, source: 'spec' \| 'bbox' } \| null}`. `dimensions` (mm) come from the spec part's `dimensions_mm`, else from the part's own meshes' bounding box in the spec frame (length = X, width = Z, height = Y). |
| `focusPart(id, { animate, margin = 1.6 })` | Frames the camera on a part: the orbit target moves to the centre of its meshes and the camera keeps its viewing direction, at a distance fitted to the part (at least 0.9 m so small parts keep some context). An orthographic view switches back to perspective. Unknown parts and spec-only parts throw. Emits `focusChange { id, center, distance }` and `cameraChange { view: null, part }`. Returns `getPart(id)`. |
| `loadCatalog() → Promise<catalog \| null>` | `catalog.json` next to the spec (`spec.catalog_ref` overrides the path), cached per model. It is fetched only when `spec.catalog_ref` is set or a part has `catalog.refs`, and a missing or malformed file resolves to `null`. Each diagram gains `image_url` (its `image` resolved against the catalog file). |
| `catalogDiagramFor({ slug, diagram })` | `{ category, diagram }` from the loaded catalog for a part's catalog ref (by `slug`, falling back to the category name), or `null`. |
| `select(id \| null)`, `pickAt(ndcX, ndcY)` | Highlight a part, or raycast and emit `partClick`. |
| `isolate(partIdOrAssembly \| null)`, `isVisible(target)` | |
| `setXray(bool)` | Exterior body and closures drop to 15% opacity. |
| `setExposure(0.05..4)`, `getExposure()`, `getEnvironment()`, `getCamera()`, `getExplode()`, `getOpen(id)`, `listClosures()`, `getStructuralLegend()`, `listModels()` | |
| `requestRender()`, `renderNow()`, `dispose()` | |
| Read-only properties | `scene`, `renderer`, `camera`, `controls`, `model` |

### Assembly simulation

Builds the car part by part from `spec.assembly_sequence`:

```jsonc
"assembly_sequence": [
  { "id": "biw", "stage": 1, "name": "Body-in-white", "description": "…",
    "parts": ["biw-floor", "biw-a-pillar-left"],   // installed in this order
    "from_mm": [0, 1500, 0],                        // spec-frame offset each part flies in from (default [0, 1500, 0])
    "per_part_s": 0.35,                             // seconds per part at 1× (default 0.35)
    "camera": "three-quarter" }                     // optional camera preset, applied when playback enters the stage
]
```

- **Timeline.** Each stage opens with a 0.6 s title hold, then its parts fly in one after another, each for `per_part_s`, moving from `from_mm` to their home position with an ease-out and fading in. The whole build maps to progress 0..1. A part is hidden until its turn and sits at its exact home transform once installed. Parts not listed in any stage, in spec order, form a final derived stage, `{ id: 'remaining', name: 'Remaining parts', derived: true }`. A part listed twice is installed in its first stage. Ids that are not in the GLB are reported in the stage's `missing`. Non-current part variants are left out, and the plan is rebuilt when `setVariant` changes them.
- **What moves.** Each part's top node moves in its parent's frame, with `from_mm` converted from the spec frame (the root-local frame that `spec.explode` vectors also use). For a closure, the part content inside its `<id>__pivot` moves, so the hinge or slide keeps working during the build. A child part (spec `parent`) moves with its parent while the parent flies in.
- **Coexistence.** Entering assembly mode resets explode to 0 and shows every part: the user's hidden and isolate state is parked, and `exportState()` keeps reporting it. Paint, materials, variants, lights, closures, x-ray and structure view keep working. Fading and the highlight pulse use per-mesh clones of the effective material, so shared materials never change. They are rebuilt when materials change and dropped when a part lands. Rendering stays on demand: frames run only while playing.

| method | notes |
|---|---|
| `getAssemblySequence()` | `[{ index, id, stage, name, description, camera, from_mm, per_part_s, parts, missing, derived, start, end, start_s, end_s }]`, including the derived "Remaining parts" stage. `start`/`end` are fractions of the whole build; `start_s`/`end_s` are seconds at 1×. It does not enter assembly mode. |
| `setAssemblyProgress(0..1)` | Deterministic and scrub-able. `0` = nothing installed (nothing visible), `1` = everything installed at its exact original transform. Enters assembly mode. Playback continues if it was playing. Returns `getAssemblyState()`. |
| `setAssemblyStep(stageIndex, partIndex?)` | Without `partIndex`: the stage's title hold (earlier stages installed, nothing of this one). With `partIndex`: the moment that part has just been installed (it is the current part). Both are integers; out-of-range values throw a `RangeError`. |
| `playAssembly({ speed = 1, loop = false })` | Plays from the current position, or from the start when the build is complete. `speed` is in (0, 16]. With `loop`, the finished car holds for 1.5 s, then the build restarts. Unknown options throw. |
| `pauseAssembly()` | Stops the clock; the scene stays as it is. |
| `stopAssembly()` | Leaves assembly mode: every part goes back to its exact original transform and material, and the previous visibility (hidden parts, isolate) is restored. Returns `false` when not assembling. |
| `isAssembling()` | `true` from the first `setAssemblyProgress` / `setAssemblyStep` / `playAssembly` until `stopAssembly()`. |
| `getAssemblyState()` | `{ active, playing, speed, loop, progress, time_s, duration_s, stage, stageId, stageName, stageDescription, partId, partIndex, indexInStage, total, installed, inFlight: [{ partId, k }] }`. |
| `setAssemblyHighlight(bool)` | Emissive pulse (theme amber) on the part in flight. On by default; capture mode turns it off. |

Events:
- `assemblyStep { stage, stageId, stageName, stageDescription, partId, partIndex, indexInStage, total, installed }` fires when the current part or stage changes. `stage` is the stage index. During a stage's title hold, `partId` is `null` and `partIndex` is `-1`.
- `assemblyComplete { total, duration }` fires when the build reaches 1.
- `assemblyChange` (the `getAssemblyState()` object) fires on every update, including each played frame, and on play, pause and stop.

**UI.** The Assembly panel section has play/pause, previous/next part, Exit (stopAssembly), the speed selector (0.5×, 1×, 2×, 4×), loop, a timeline scrubber with one tick per stage (click a tick to jump to that stage), a readout, and the current stage's name and description. Over the 3D view, a caption card shows the part being installed: name, id, catalog part numbers, material note and dimensions (`(bbox)` when measured from the mesh). On narrow screens the caption moves to the top.

### Parts catalog browser

The **Parts catalog** button (top right) opens a drawer. It is a full-screen sheet at ≤ 700 px.
- **Parts tab.** Every `spec.parts` entry, grouped by assembly, then by the category of its first catalog ref ("Uncatalogued" last). Search matches name, id and part numbers, with or without separators: `190-421-12-00`, `1904211200` and `A 190 421 12 00` are equal. There is also a low-confidence filter (< 0.5).
- **Detail card.** Clicking a row selects the part and frames it (`focusPart`), and opens the card: Focus / Isolate / Show all, id, assembly, category, material id and class, material note, dimensions, provenance and source, a confidence badge, catalog refs, and a thumbnail of each referenced catalog diagram. Click a thumbnail to enlarge it; Esc closes it. A click on the car also opens the card while the drawer is open.
- **Catalog tab.** Every `catalog.json` category, grouped by `group`, rendered when opened. Each diagram shows its thumbnail and lines (callout, part number, name/description/side, price). Part numbers that appear in some part's `catalog.refs` are marked **modeled**, and clicking the mark opens that part. The summary shows modeled / total part numbers. The search box filters categories and lines.
- **No catalog.** Without `catalog.json`, the Catalog tab says so and thumbnails are omitted.

`catalog.json`: `{ categories: [{ group, category, slug, url, diagrams: [{ index, title, image: 'catalog/diagrams/<file>', parts: [{ callout, name, part_number, description, side, price_usd }] }] }] }`. Image paths are relative to the model directory.

### Rendering notes

- **Rendering:** ACES Filmic tone mapping, sRGB output, pixel ratio capped at 2 and render-on-demand. Frames are drawn only while orbit damping or an animation is running.
- **Ground:** a key directional light casts onto a `ShadowMaterial` catcher, with a radial contact-shadow decal underneath.
- **Flake:** a seeded procedural canvas normal map of tilted facets (`paint.js → makeFlakeNormalMap`). It has no mipmaps, so it sparkles. Metallic, pearlescent and candy use it.
  - It samples `uv1`, a box projection in metres that the viewer generates for paint meshes, so pipeline UVs are untouched.
  - Flake size is `flake.scale` (mm) × `FLAKE_VISUAL_GAIN` (2.5), so flakes stay visible at viewing distance.
- **Candy:** saturates and darkens the base colour (`baseColorMode: saturate_dark`) under a thick clear coat.
- **Pearlescent:** a sheen tinted with a hue shift (`sheenColorMode: tint_shift`) plus some iridescence.
- **Library textures:** library materials with baked `texture.files` load those textures on `setMaterial` (see Material slots). Materials with only a procedural `texture.kind` (leather grain, weave, brushed) get a small procedural normal map instead.

## Tests and fixture

- **Fixture:** `tests/fixtures/make-fixture.mjs` builds `tests/fixtures/test-vehicle/` and `tests/fixtures/registry.json`.
  - The GLB has 82 parts and follows the contract above, with group parts, hinge and slide pivots, and all three paint slots. `body-lower` is split along a coachline into `body-lower_upper` and `body-lower_lower` (`paintSplit: 'lower'`), both `PAINT_BODY`. Its root uses the pipeline transform (+90° about Y, X mirror), so vehicle-left is world +X.
  - `spec.options.part_variants` has `side_steps` (none / running boards) and `front_protection` (standard plate / off-road guard).
  - `texture.files` paths in the fixture's `materials.json` point at the source library's built PNGs (`models/rivian-r1t/build/textures/`) when those PNGs exist. Otherwise they are dropped, and the texture test passes trivially.
  - Lamps: at least one emitter for each of the 8 functions (including `kidney-glow-left/right`, two thin forward-facing rings with `lampFunction: 'grille_glow'`) (turn on left and right, front and rear), clear and red lenses, reflectors and mesh extras `lampFunction`/`lampSide`. As on the R1T, the rear tail strip, a brake strip and their red lens hang from the tailgate pivot. `spec.lamp_sources` carries 7 legacy entries that now act only as overrides.
  - `spec.json` has 4 `material_slots`: seats, interior_wood, wheels, and cladding (an exterior slot with a `PAINT_ACCENT` choice). `spec-noslots.json` and `registry-noslots.json` are the same vehicle without slots, used by the legacy-zone tests.
  - `spec.json` and `registry.json` are written by the script; `materials.json` and `paints.json` are copied from `models/rivian-r1t` when it exists, else from `tools/templates/` (`FIXTURE_SOURCE=<id>` picks `models/<id>`). A model under construction in the repo is never used implicitly, so the tests do not depend on it. If the copied library has no lamp emitter definitions (or no `mat-lamp-grille-glow`), the script adds fallback ones.
  - Assembly and catalog: `spec.assembly_sequence` has 4 stages (`biw`, `marriage` with an unknown id `no-such-part`, `closures` listing `floor-pan` again, `brakes`), and the other parts form the derived "Remaining parts" stage. Five parts carry `catalog.refs` (calipers, front-left rotor, hood, front-left door), and some carry `material_note`; the hood has `dimensions_mm`. `badge-front` and `display-center` have confidence 0.3. `catalog.json` has 3 categories (one diagram has no image) with generated line-art PNGs in `catalog/diagrams/`.
  - `paints.json`: the library's single presets made universal (their `models` dropped) plus guaranteed fallbacks, and fixture presets for the filter and two-tone: `paint-fixture-blue-ridge` (OEM code `C1X`, `models: ['test-vehicle']`), `paint-plain-only-green` (`test-vehicle-plain` only), `two-tone-midnight-black-over-candy-red` (test-vehicle), `two-tone-white-over-blue-ridge` (both) and `two-tone-other-model` (neither). Zone `lower` follows the two-tone contract.
  - `registry-plain.json` / `spec-plain.json` / `build/test-vehicle-plain.glb`: the same vehicle as id `test-vehicle-plain`, without the grille-glow emitters and without the split flag (no lower zone, no two-tone).
- **`tests/viewer.spec.mjs`:** every API function, the UI wiring, capture mode, the 390×844 layout, and zero console errors or warnings. The lights tests cover:
  - off/on appearance against `materials.json` (capped intensities, DRL position level);
  - lens glow and exact restore, with reflectors and non-lamp materials untouched;
  - the blink wave (side, duty, fast-on/slow-off, hazard phase, evaluated over time so slow SwiftShader frames don't matter), frames while blinking and none when idle;
  - the DRL dim on the signalling side;
  - derived sources: within 60 mm of their emitter bbox, facing outward, parented to their lamp part, beams aimed correctly, ≤ 24;
  - tailgate-mounted sources following the open tailgate;
  - the brake step (emissive and sources);
  - the welcome sweep, its settle and idle afterwards;
  - automatic night bloom, day/night, validation, state round-trip, the Lights panel and the capture parameters.

  Part-variant tests cover default hiding at load, bounds that ignore hidden parts, swaps, hidden parts not drawn or pickable, events, validation, state round-trip, UI rows and the `variants=` capture param. The textured-swap test covers colour spaces, wrapping, repeat, `uv1`, factors, URL caching, `PAINT_*` staying untextured, and paint carrying only the flake normal map. The camera test checks that `left`/`front-3q` are on +X, `right`/`rear-3q` on −X, the driver eye is over the left seat, and the rear eye is on the right.
- **`tests/customization.spec.mjs`:** the grille glow (listing, per-side indexing, derived sources, independent `setLight`, master switch, welcome sweep from the centre, state/URL/UI), model-filtered presets (listing, `setPaint` rejection, OEM code in the UI, the plain model's own list), two-tone paint (unset = single colour, two-tone presets, single preset reset, all finishes on the lower zone, clearing, validation, x-ray/structure/material restore, state/hash/URL/capture round-trips, UI) and `tools/render.mjs` (two-tone `--paint` + `--paint2`, `--lights on`, `--glow`, rejection of an unknown preset).
- **`tests/assembly.spec.mjs`:** the assembly simulation and the parts browser: the sequence (order, derived stage, missing ids, duplicates, variants), progress 0 (nothing visible, explode reset), progress 1 (every world matrix equal to the original within 1e-6, same parts shown, no fade material left), a mid-stage state (the current part displaced toward `from_mm` by the eased amount, on a transparent clone while the shared material is untouched; earlier parts at home, later ones hidden), closures under a pivot, `stopAssembly` restoring transforms, materials, hidden parts and isolate, the `assemblyStep` / `assemblyComplete` events (scrub and playback), input validation, coexistence with paint, variants, lights and explode, `getPart` catalog fields and dimensions, `focusPart`, the Assembly panel and caption, `#assembly=0.42`, parts search by part number, the detail card, thumbnail and lightbox, isolate and show all, the low-confidence filter, the Catalog tab with modeled marks and search, a missing `catalog.json`, and the 390×844 layout.
- **`tests/manager.spec.mjs`:** registry cards, streamed CLI logs (through `tests/fixtures/fake-cli.mjs`), spec editor validation and save, and the part tree with its low-confidence filter.
- **`tests/serve.spec.mjs`:** static serving and traversal, the API whitelist and id validation, `PUT` validation, upload sanitising, and local-only guards.
