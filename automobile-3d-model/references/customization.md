# Customization (Phase 7)

All customization is data. The viewer reads it generically.

## Paint (`paints.json`)
- **Finishes** map to MeshPhysicalMaterial settings: matte, satin, gloss, metallic, pearlescent, candy, iridescent.
- **Presets** are named colour and finish pairs, using generic colour names.
- **Zones:** `PAINT_BODY`, `PAINT_ACCENT`, `PAINT_CALIPER`. Paint is never baked into the GLB.

## Material slots (`spec.options.material_slots`)
```json
"front_bumper": { "label": "Front bumper", "group": "exterior", "default": "mat-plastic-textured-black",
                  "choices": ["mat-plastic-textured-black","mat-plastic-gloss-black","PAINT_ACCENT","PAINT_BODY"],
                  "parts": ["front-bumper"] }
```
- **Ownership:** a slot owns the meshes whose *original* `materialId` equals `default`, within its `group` (interior or exterior), further limited by `parts` / `exclude_parts`. **Always give a `parts` allow-list** for per-piece slots. Otherwise one slot recolours every part that shares the material: liners, the dash lip, the steering wheel.
- **Paint choices:** `PAINT_*` choices follow the live paint picker.
- **Textures survive swaps:** library choices load their texture files (`texture.files` written by `postprocess.mjs`).
- **Typical slots:**
  - Exterior: front/rear bumper, rockers, front/rear fenders, wheels, grille, brightwork.
  - Interior: seats, seat inserts, wood, metal accents.

## Part variants (`spec.options.part_variants`)
```json
"front_protection": { "label": "Front protection", "group": "exterior", "default": "standard",
  "choices": { "standard": { "label": "Standard skid strip", "parts": ["front-skid-plate"] },
               "offroad":  { "label": "Off-road skid guard", "parts": ["front-skid-guard-offroad"] } } }
```
- Variant parts get `category: 'accessory'`:
  - validation leaves them out of stock dimensions;
  - the inspector hides them unless `--accessories` is passed;
  - the viewer hides non-current choices.
- Build accessories with real builders, e.g. `bent_plate` for skid plates and guards (ribs, bolts, slots, hooks, plan wrap). Never use placeholder slabs.

## Making a piece individually swappable
1. Give it its own zone (skin panel) or part (component).
2. Give it its own material id, or a `parts` allow-list in a slot.
3. Add the slot or variant to the spec.
4. Build, then render with `--materials slot:choice` or `--variants slot:choice` and look.

## Checks
- Run `--paint-matrix`: all 7 finishes must look distinct, and glass, trim and lamps must stay unchanged.
- Each slot swap changes only its intended parts and keeps its textures.
- Each variant choice shows exactly its parts.
