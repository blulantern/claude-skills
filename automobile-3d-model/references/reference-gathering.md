# Reference gathering (Phase 1)

Photos are the main realism input. On the first build they arrived only after the user complained. Collect them **before** modelling.

## Shot list (25–30 images)
**Exterior (11+):**
- official side and front line art, if published (ideal for calibration);
- side profile;
- front 3/4 and rear 3/4;
- straight front and straight rear;
- close-ups:
  - front fascia, grille and bumper;
  - headlamp;
  - tail lamp, rear strip and corner;
  - front and rear wheel arches;
  - door lower surface and character line;
  - hood;
  - tailgate or trunk;
  - mirror.

**Interior (14+):**
- dash from the rear seat, in **dark** and **light** trims;
- driver view;
- steering wheel close-up;
- centre console;
- front seats in side view;
- rear bench;
- door card (front and rear);
- headliner and roof from inside;
- dash end and A-pillar junction;
- wood and metal trim details.

Prefer official press and media galleries, then reviews, then Wikimedia Commons. Note the model year and generation of every image: interiors often change between generations.

## Handling the files
- Save to `models/<id>/sources/photos/{exterior,interior}/` with descriptive names.
- Verify each file with `file`, and delete files under 30 KB.
- **Never run downloaded content.**
- Record each image in `sources/photos/SOURCES.md`: file, page URL, image URL, rights note (private reference only; never texture-map photos into the model).
- **Open every image** before writing the brief.

## Calibration
- **Exterior:** scale line art or side photos using the wheelbase and tyre diameter (mm/px horizontally and vertically, expect about ±5%).
- **Interior:** scale from known objects (expect about ±10–15%):
  - steering wheel about 360–380 mm;
  - screen diagonal from the spec sheet;
  - seat width about 520–560 mm;
  - door handle about 150–190 mm.
- Convert everything into **spec coordinates**, using the cabin envelope (floor, belt, roof, cab-back X) from the body shell.

## `ingest/reference-brief.md` template
```
# <Vehicle> reference brief
Sources/calibration notes (scales, error bars, generation caveats)

## INTERIOR
1. Dashboard form (layers top->bottom with Y ranges, depth, end treatment, vents, door junction)
2. Instrument cluster   3. Centre screen   4. Steering wheel   5. Console
6. Front seats (H-point, bolsters, headrest, quilting)   7. Rear bench
8. Door cards (top roll, wood strip, armrest/handle, speaker, pocket)   9. Headliner/roof/pillars
10. Floor   11. Material palette table (hex per material, per trim)

## EXTERIOR
Wheel arches/flares (shape, lip width, proud mm) | character lines/tucks (Y, depth) | shoulder/belt |
hood (crown, shut lines) | front fascia (light bar Y/wrap, lamps, grille recess depth, bumper/skid set-back) |
rear (tail strip Y/wrap, corner lamp segments, tailgate, bumper)
Each item: numbers + which DWG line it corresponds to.

## TOP 10 CHANGES FOR REALISM (prioritized, with numbers)
```
Delegate this to a background agent (the general-purpose type works) while you ingest. Give it the spec-frame anchors so its numbers are directly usable.
