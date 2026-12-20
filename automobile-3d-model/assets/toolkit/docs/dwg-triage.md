# DWG triage: BMW i7 G70 and BMW XM G09 dimension drawings

Read-only triage of `bmw-i7-dimensions-mm.dwg` and `bmw-xm-dimensions-mm.dwg`. No modelling was started, and nothing in the project was changed except this file and the `references/*/dwg-views/` PNGs.

## Parse method and quality

| | i7 (AC1021 / R2007) | XM (AC1032 / R2018) |
|---|---|---|
| libredwg-web 0.7.x (WASM), via the toolkit | Parsed completely: 1066 entities, no errors | Parsed completely: 1648 entities, no errors |
| Entity mix | 926 ARC, 83 LINE, 24 CIRCLE, 16 MTEXT, 8 DIMENSION, 5 HATCH, 2 LWPOLYLINE, 1 ELLIPSE, 1 SPLINE | 1038 ARC, 566 LINE, 20 CIRCLE, 10 SOLID, 5 ELLIPSE, 3 DIMENSION, 3 MTEXT, 2 LWPOLYLINE, 1 SPLINE |
| Toolkit `extract-dwg.mjs` auto-layout | Partly right. Side and top are fine. The front view has no vertical dimension picked up (v extent 0). | **Fails.** The sheet has only 3 views (no top view), so the 2x2 auto-split gives an empty side view, merges front and rear, and leaves `top` empty. A hand-written `--views` file is required. |
| Entities the extractor ignores | SPLINE, ELLIPSE, HATCH (BMW roundel fills), MTEXT | SPLINE, ELLIPSE, SOLID (hand-drawn arrowheads), MTEXT |

- **Alternatives:** `dwgread`, `dwg2dxf`, the ODA converter, `rsvg-convert` and inkscape are not installed, and `ezdxf` is not installed (it cannot read DWG anyway). None were needed because libredwg-web read both files fully. I dumped the full database with a small Node script (`dump.mjs`) and rendered every entity type, including splines (de Boor), ellipses, hatches and solids, to SVG with my own Python renderer (`render.py`), then converted to PNG with ImageMagick (librsvg). The scripts are in the session scratchpad (`.../scratchpad/dwg-triage/scripts/`) and were not copied into the project.
- **File metadata:** both files were saved by AutoCAD 2022 (S.51.0.0) under author "user". INSUNITS=1 (inches) in both headers, but every label reads "mm" and the values are mm-scale, so the INSUNITS flag is wrong. Treat 1 drawing unit as roughly 1 mm.
- **Dates:**
  - i7: created 2022-12-30, last saved 2023-02-18.
  - XM: created 2023-01-03, last saved 2023-02-16.
- **Source:**
  - XM: has a DIMSTYLE named **`cad-block.com`**, so it comes from that download site.
  - i7: has SolidWorks residue (text styles `SLDTEXTSTYLE0-6`, blocks `SW_NOTE_0*`), so it is a SolidWorks drawing re-saved in AutoCAD.
  - Both share the same author, AutoCAD build, blue ground-line style and timeframe, so the i7 is very likely from the same cad-block.com batch.
- **Title block, notes, trim text:** neither file has a title block, notes, model-year, market, trim or tyre-size text.

## Embedded thumbnails

- **XM:** a 256x98 PNG, saved as `references/bmw-xm-g09/dwg-views/xm-embedded-thumbnail.png`. It is a low-resolution preview of the same 3-view sheet: white lines on the AutoCAD dark background, blue ground lines, the dimension boxes, a side view at the top and front and rear below. It adds no extra information.
- **i7:** a 256x119 BMP, not PNG, converted to `i7-embedded-thumbnail.png`. It shows the same 4-view sheet. It adds no extra information.

---

## BMW i7 G70: `bmw-i7-dimensions-mm.dwg`

### Layout

There are 4 views. All are drawn true-to-life. Blue ground lines sit at y=7471 (upper row) and y=4577 (lower row).

| View | Raw box (x0,y0,x1,y1) | Facing |
|---|---|---|
| Side (upper left) | 2509,7471 to 7784,9011 | Nose to sheet **left**. The visible side is the car's left side. |
| Front (upper right) | 8529,7469 to 10704,8996 | Mirrors included (raw overall width 2175) |
| Top / plan (lower left) | 2479,4600 to 7737,6660 | Nose to sheet **left** |
| Rear (lower right) | 8634,4577 to 10774,6111 | Mirrors included |

### Labelled dimensions and per-view scale

All are AcDbAlignedDimension entities with **overridden text**. The raw measurement and the label disagree, so each view has its own scale.

| Dim | View | Label | Raw measured | Scale (mm per unit) |
|---|---|---|---|---|
| *D21 | side, horizontal | 5391 mm (length) | 5275.0 | u = 1.0220 |
| *D22 | side, vertical | 1544 mm (height) | 1539.5 | v = 1.0029 |
| *D26 | front, horizontal | 1950 mm (width without mirrors) | 1905.4 | w = 1.0234 |
| *D27 | front, vertical | 1544 mm | 1526.7 | v = 1.0113 |
| *D31 | top, horizontal | 5391 mm | 5258.0 | u = 1.0253 |
| *D32 | top, vertical | 1950 mm | 1896.3 | w = 1.0283 |
| *D37 | rear, horizontal | 1950 mm | 1905.9 | w = 1.0231 |
| *D36 | rear, vertical | **1479 mm** | 1532.9 | v = 0.9648 |

- **D36 is wrong.** The rear view is 1533 raw tall, about the same as the other views, but is labelled 1479 instead of 1544. It looks like text left over from a template, possibly an older BMW sedan. Use 1544.
- **Values match the official G70:** length 5391, width 1950, height 1544.
- **Text entities:** the only MTEXT is "B", "M", "W" letter triples around four roundels (two wheel centres, the bonnet, the boot lid) and an "I7" badge (Copperplate Gothic) on the boot lid. The badge sits on the sheet-left side of the lid.

### Derived geometry (side view, per-axis scale)

| Quantity | Drawing | Comparison |
|---|---|---|
| Wheelbase | 3148 raw = **3217 mm** | Official 3215, which validates the side scale |
| Front overhang | about 981 mm | |
| Tyre (CIRCLE r=362.8 raw, both axles) | diameter **728 to 742 mm** | 255/45 R20 or 255/40 R21 is about 737 |
| Rim circle (r=258.1) | diameter about 518 to 527 mm | Rim-to-tyre ratio 0.711 |
| Lowest body point between the wheels | about 189 mm above ground | Sill / rocker line |

Ride height looks like standard air suspension, not lowered.

### Trim cues (from the renders)

- **Wheels:** a plain, generic **5-spoke** star with spokes flaring toward the rim, a 5-bolt pattern and a BMW roundel cap. It does not match any real i7 wheel style (production i7 wheels are multi-spoke, aero or M double-spoke). Treat it as a CAD placeholder, not a trim cue.
- **Wheel size:** the rim-to-tyre ratio of 0.711 is between a 20" bead seat (0.69) and a 21" bead seat (0.72). It would also fit a 19" if the circle is the flange edge. Best guess **20"**, possibly 21". Low confidence.
- **Grille:** a large rounded-octagonal kidney pair joined at the centre, with about 12 **vertical** slats per side. This is the G70 "Iconic Glow" grille, and the outline is the same on every trim.
- **Lamps:** split headlights.
  - A slim upper DRL blade runs out from the grille corners.
  - The main beam is a lower unit sitting inside a large bumper "frame".
  - At the rear, slim full-width-style tail-lamp blades are joined across the boot by a crease line.
- **Front bumper:**
  - Large outer intake frames run diagonally from the lower lamps down to the corners, forming a strong "V".
  - There is a narrow trapezoid lower centre intake with 5 vertical bars.
  - The side view shows a tall vertical corner air curtain.
  - No horizontal chrome bar across the lower intake is drawn, which the base (Design Pure Excellence) bumper has.
  - This **leans M Sport package**. Medium-low confidence, because a line drawing does not show chrome versus black trim.
- **Rear bumper:** a twin trapezoid lower panel with horizontal "tail-pipe" style trim inserts. The i7 is electric and has no exhaust.
- **Mirrors:** large, rounded, on the door.
- **Roof:** a shark-fin antenna. No roof rails, as expected for a sedan.
- **Plan view:** a long flat glass roof area. No separate sunroof outline is drawn.
- **Body kit:** nothing beyond the bumper differences.

### Best guess: i7

The drawing shows a **launch-era BMW i7 xDrive60 (G70, MY2023)**. The drawing was made Dec 2022 to Feb 2023.

- It **likely has the M Sport package** (about 55-60% confidence), based on the V-shaped outer intakes, corner air curtains and no lower chrome bar.
- Wheel size is about 20", possibly 21" (low confidence). The wheel design is generic, so pick the wheel from photos, not from this drawing.
- No market or tyre text is present.

---

## BMW XM G09: `bmw-xm-dimensions-mm.dwg`

### Layout

There are **3 views**: side, front and rear. There is **no top or plan view**. Blue ground lines sit at y=830.6 (side row) and y=-1811 (front/rear row).

| View | Raw extents | Facing |
|---|---|---|
| Side (top row) | x 18513 to 23434, y 830 to 2577 | Nose to sheet **left** (car's left side visible) |
| Front (lower left) | about x 18390 to 20500, y -1811 to -97 | Mirrors included |
| Rear (lower right) | about x 21240 to 23270, y -1809 to 127 | |

### Labelled dimensions and per-view scale

| Item | Type | Label | Raw | Scale |
|---|---|---|---|---|
| *D3 | side, horizontal | 5110 mm (length) | 4920.9 | u = 1.0384 |
| *D4 | side, vertical | 1755 mm (height) | 1732.3 | v = 1.0131 |
| *D14 | front, horizontal | 2005 mm (width) | 2110.4 | w = 0.950 |
| MTEXT + LINE/SOLID arrows | front, vertical | 1755 mm | about 1714 (ground to roof) | v = 1.024 |
| MTEXT + LINE/SOLID arrows | rear, horizontal | 2005 mm | about 1981 (extension lines) | w = 1.012 |
| MTEXT + LINE/SOLID arrows | rear, vertical | 1755 mm | about 1716 | v = 1.023 |

- **D4** is drawn with a diagonal extension line (the orange diagonal in the render), but its measurement is the pure vertical extent.
- **D14** spans the mirror-to-mirror extent of the front view. Either the front view is about 5% too wide, or the 2005 label (official body width without mirrors) was applied to the full width including mirrors. Use the rear view for body width.
- **Values match the official XM:** length 5110, width 2005, height 1755.
- **Text:** the only text entities are the three hand-placed dimension MTEXTs. The "XM" badge with M stripes on the tailgate is drawn as geometry, not text.

### Derived geometry (side view, per-axis scale)

| Quantity | Drawing | Comparison |
|---|---|---|
| Wheelbase | 3178 raw = about **3300 mm** | Official XM is **3105** |
| Tyre (r=397.3 raw) | diameter **805 to 825 mm** | Real XM tyres are about 775 to 780 (275/35 R23, 315/30 R23, 275/40 R22, 315/35 R22) |
| Rim circle (r=314.1) | rim-to-tyre ratio **0.791** | |
| Lowest body point between the wheels | about 255 to 259 mm above ground | Ride height |

- **The side view is distorted.** The wheelbase is about 6% too long and the wheels are drawn about 4-6% oversize. Do not trust the side view for wheel placement without checking against official data.
- **Wheel size:** a ratio of 0.791 matches a **23"** wheel measured to the flange edge (619/777 = 0.80). A 22" flange would be 0.76 and a 22" bead seat 0.72.

### Trim cues (from the renders)

- **Wheels:**
  - **5 split ("Y") spokes**. Each spoke forks around a large faceted, pocketed panel with a recessed oval slot, giving 5 closed pockets alternating with 5 open windows.
  - A 5-lug hub with a roundel.
  - A two-plane, angular design typical of the XM's **23" M light-alloy wheel**.
  - Large wheel-to-tyre ratio, thin sidewall.
  - Size: **23"**, medium-high confidence.
- **Grille:**
  - A very large **octagonal** kidney pair with a double outline frame (the illuminated "Iconic Glow" contour) and 5 horizontal slats per side.
  - The bonnet roundel is drawn as a plain circle with a cross, without the black-and-white XM-specific roundel detail.
- **Front lamps:** split lamps.
  - A slim, angular upper DRL strip with a stepped double-chevron.
  - A lower bank of **two square-rounded projector modules per side** in a dark band.
- **Front bumper:**
  - Large angular side intakes with vertical fins.
  - A central **hexagonal** sensor housing in a horizontal-bar lower grille.
  - An offset front plate holder and a tow-eye cover.
  - A wide chin splitter.
- **Exhaust:** **four tips, stacked vertically in pairs** (2 per side), each a **hexagon**. This is the signature XM exhaust.
- **Rear bumper:**
  - Central diffuser with 4 rectangular cells and a centre fog/reflector strip.
  - Rear reflectors at the bumper corners.
- **Rear lamps:** slim, thin tail-lamp blades with an "XM" badge and M stripes on the tailgate.
- **Roof and pillars:**
  - Roof spoiler with a shark fin.
  - A three-slot graphic on the D-pillar / rear-window area.
  - The XM's laser-etched rear-window roundels and black D-pillar are not drawn as such.
- **Roof rails:** none.
- **Mirrors:** large, sculpted, on the door.
- **Side profile:** a sharp shoulder line and a high rear haunch. No side skirts are visible beyond the standard sills.

### Best guess: XM

The drawing shows a **launch BMW XM (G09, MY2023, standard 480 kW / 653 hp PHEV)** on **23" wheels** (medium-high confidence for the wheel size). The drawing was made Jan to Feb 2023.

- **Label Red (2023-24) and the later "XM Label" (MY2025+)** cannot be ruled out. Their differences are red grille and accent trim and badging, which a monochrome line drawing cannot show.
- The bumper, exhaust and lamp geometry match all XM variants.
- No market or tyre text is present.

---

## Notes for model setup

1. **i7:** the toolkit extractor works if you pass an explicit `--views` file using the raw boxes above. Override the rear-view vertical label 1479 with 1544. The 5-spoke wheel is a placeholder, so source the wheel from photos.
2. **XM:** write a `--views` JSON with no top view. Add the hand-drawn MTEXT/LINE dimensions manually, because the extractor reads only DIMENSION entities, and only 3 exist. Then correct the side-view wheelbase and wheel size to official values (wheelbase 3105, tyre about 777).
3. **Extractor gaps:** it ignores SPLINE, ELLIPSE, HATCH and SOLID entities. These are minor (mostly badges and arrowheads), but one SPLINE in each file is a body outline.
4. **PNGs:** all renders are in `references/bmw-i7-g70/dwg-views/` and `references/bmw-xm-g09/dwg-views/`. Each folder has the full sheet, each view, wheel close-ups, bumper close-ups and the embedded thumbnail. Colour key: red = CIRCLE, green = SPLINE, orange = dimension lines with "label [raw]" text, magenta = MTEXT, blue = ground line.
