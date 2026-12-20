# Interior from imagery (Phase 6)

## 1. Package before you style
From the reference brief (calibrated photos) and the cabin envelope:
- **Seats:** front H-point and cushion-top Y (cushion top is typically 300–350 mm above the floor); rear bench X with a clear gap to the cab back. Recline 11–25°.
- **Steering wheel:** centre and rake. The column must run **forward and down**.
- **Dash:** depth (windshield base → occupant lip) and layer heights.
- **Camera:** `dimensions.driver_eye_point` (about 650–700 mm above the H-point) and `driver_eye_target` for the viewer's interior camera.

Gate: `validate` "interior parts inside cabin envelope" checks X (nothing behind the cab-back inner face), Y and Z. Then render `interior-driver` and a cabin cutaway with the inspector, hiding the doors, roof, glass and pillars.

## 2. Build with lofts (boxes only for small details)
| Part | Builder | Notes |
|---|---|---|
| Dash | `dash` with `layers[]` (section_uv per layer) | Topper, lip, wood band, slot bezel and slot, metal sweep, knee panel. `end_round`, `wrap`, `bow` give the floating, sculpted form. Set `flip` if a layer renders inside-out |
| Seats | `seat_sculpted` | Bolstered cushion and back sections, waisted lumbar, shoulder wing, rounded headrest, separate `insert_material` (quilted, perforated) and stripe |
| Console | `loft_layers` (superellipse stations) | Tub, split armrests, floor panel; details as `rounded_boxes` |
| Steering wheel | `steering_wheel` | Squircle rim, spokes with wood inlay and trim, scroll wheels, lower spoke, drive stalk |
| Door cards | `rounded_boxes` (child of the door pivot) | Top roll, insert, wood strip aligned with the dash band, metal sweep, armrest, grab rail, speaker, pocket |
| Headliner and trims | `shell_offset`, `sweep_tube` | Pillar and roof-rail trims hide the body-in-white |
| Displays | `rounded_boxes` | Dark glass (`mat-display` low emissive), floating proud of the dash |

## 3. Luxury materials and textures
Give every trim family its own material id: seats, inserts, stripe, topper, lower dash, wood, metal accent, carpet, mats, headliner. Assign a texture kind to each:
- `wood_open_pore` (walnut and ash variants)
- `leather_grain` and `leather_perforated`
- `quilt_stitch` (pill pattern; keep `normalStrength` about 0.55)
- `weave` (knit and suede)
- `carpet`, `rubber_grain`
- `brushed`, `knurled` (metal)
- `speaker_perf`, `textured_plastic`

Take colours from the brief's palette table, for both dark and light trims. Textures are baked by `tools/lib/postprocess.mjs` during `build`. Base-colour maps are neutral detail, so palette swaps keep their texture.

## 4. Review against photos
Render `interior-driver`, the cabin cutaway (front-3q and side), and close-ups of the dash wood, seats, door card and console. Compare with the reference photos for proportions, layer order, gaps and materials. Common misses:
- seats too low or too far back;
- dash reading as a wall (eye point too low);
- flat glowing screens (use dark glass);
- textures too strong (reduce `normalStrength`).

## Part-by-part additions (AMG GT 43, 2026-10-09)
- Put `driver_eye_point`/`driver_eye_target` and `rear_eye_point`/`rear_eye_target` in `spec.dimensions` first. Without them, the viewer guesses the camera from seat boxes.
- `seat_sculpted.position` is the **seat base** (floor + pedestal), not the H-point.
- **Photo skins:**
  - What to skin: cluster and centre screens (emissive), the console top, speaker grilles, switch panels, carbon or wood swatches (`image_tile`).
  - Crop from press close-ups into `textures/photo/` and record each crop in a README.
  - Build the parts with `image_panel` (V flip built in).
- Packaging boxes (HVAC, cross-car beam) must sit inside the dash. Ray-probe from the eye point if anything blocks the view.
- Check every interior material against the brief's palette: template materials from earlier vehicles (teal quilt, ivory Merino) get through otherwise.
