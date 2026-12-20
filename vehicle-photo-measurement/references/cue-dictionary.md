# Cue dictionary: what an image cue really is in 3D

This is the core of photo-only measurement. A pixel feature (an outline edge, a dark line, a highlight band, a black patch) is a **cue**. Every cue has a 3D origin that is usually *not* where a naive reading puts it. This dictionary records, for each cue:
- **Spot it:** how to recognise it in the photos;
- **Really is:** where it comes from in 3D;
- **Correct:** the rule that turns the reading into a measurement;
- **Residual:** the error left after the correction.

**How it was built.** The entries were calibrated, not guessed. A validated reverse-engineered model of the photographed car was rendered through the recovered photo cameras (`cue_calibration.py`). That gives the true 3D point, normal and depth behind every pixel, so each cue could be traced back to the geometry that produced it.

**What it is for.** The reference model is a **calibration standard**, not an input. With this dictionary, the next car is measured from photos alone.

**Normalisations** (so the rules carry over to other cars): L = overall length; WB = wheelbase; OF / OR = front / rear overhang; B = body half-width (without mirrors); H = overall height; r = tyre radius. `u` = distance behind the nose. The 911 GT3 values used for calibration were L 4573, WB 2460, OF 1035, OR 1075, B 926, H 1279, r ≈ 340, studio camera height ≈ 870 mm.

---

## 0. The one principle behind every outline cue
**An outline pixel is a contour-generator point:** the place where the surface turns away from the camera, i.e. where the surface normal is perpendicular to the viewing ray. It is *never* "the edge of the car at the plane I'm thinking of".
- Its depth is wherever the surface is outermost **along that ray**. In end views that is the widest station; in side views it is the shoulder facing the camera.
- Because the camera has a height and a finite distance, the tangent point slides toward the camera, and up or down with the ray's elevation.
- **Rule:** before you turn an outline pixel into a number, ask "which station, and which point across the section, is tangent to this ray?" If you have a candidate surface, intersect the ray with it (`pix2skin.py`). If you don't, use the origins in §1.

## 1. Silhouette cues

### 1a. Side view, top edge
| Region (u / L) | Spot it | Really is | Correct | Residual |
|---|---|---|---|---|
| Over the cabin and rear glass (0.52–0.83) | the smooth roof arc | the camera-side shoulder of the roof, **\|z\| ≈ 0.5 × local greenhouse half-width** (≈ 0.29 B; 911: 270–280 mm), not the centreline | centreline Y = edge Y + crown(\|z\|). Take the crown from an end-view roof outline, or assume 1.5–3 % of the roof half-width | uncorrected readings were 7–33 mm low (u 2400–3600); the crown correction's own residual was not measured separately |
| Over the windshield and A-pillar (0.31–0.48) | steep edge rising to the roof | the A-pillar or windshield edge at **\|z\| ≈ 0.15–0.20 B** | **reads 80–111 mm below the centreline** (u 1800–2000): the windshield falls away fast off-centre. Don't use it for the roof's centreline or the windshield base (§1d); use an end view or a 3/4 ray | 80–111 mm if used as centreline |
| Over the front lid (0.09–0.22) | low edge between nose and windshield | the **fender crest** at \|z\| ≈ 0.65–0.78 B, not the lid centre | use it only for the crest table. The lid centre needs a front or 3/4 view | lid centre can be 40–80 mm lower than this edge |
| Nose top (0.04–0.09) | short rise at the nose | the bumper top near the centreline (\|z\| ≈ 0.1 B) | usable as centreline | ≈ 5 mm |
| Haunches and engine lid (0.83–0.97) | broad rise behind the rear glass | haunch crest or deck edge, \|z\| ≈ 0.47–0.57 B | haunch table only; deck centre from the rear view | – |

### 1b. End views (front or rear), left and right outline
| Height (/H) | Really is (front view) | Really is (rear view) |
|---|---|---|
| 0.08–0.55 | bumper corners and fender fronts: origin **0.62–0.80 OF behind the nose**, i.e. just ahead of the front wheel | **the haunch over the rear wheel**: origin about RA + 0.22–0.30 OR, **≈ 700 mm ahead of the tail on the 911**, not the bumper |
| 0.55–0.62 | fender crest over the front wheel (origin ≈ front axle) | haunch top |
| 0.62–0.78 | mirror heads (half-width ≈ 1.03 B) and the door shoulder (FA + 0.3 WB) | mirrors and haunch |
| > 0.78 | the greenhouse at FA + 0.38–0.54 WB, half-width 0.72 → 0.51 B going up | the C-pillar and roof. A wing, if fitted, makes its own outline |

**Rules:**
- An end-view outline is the **envelope of all stations**, not a section. Cut the mirrors before using it as a width.
- Below the belt it is the widest station (over the wheels). Above the belt it is usable as a greenhouse section.
- **Anything you see near the edge of an end-view outline lies on the corner wrap, not on the end face.**
  - Case study: the rear outlet slots, read at |z| 790–865, sit at u 4050–4140, which is RA + 0.5 OR. A rule that assumed they were on the tail face (u ≥ 4250) found no surface. Locate such features with a ray-to-skin intersection, not with a ray to the end plane.

### 1c. 3/4 views
The outline origin jumps between front and rear stations within one image (calibrated origin SD 900–1900 mm per height band). **Never assign one depth to a 3/4 silhouette.** Use 3/4 views for *surface* features (shut lines, lamps, cowl) through rays to the skin, and for confirming shapes by overlay.

### 1d. Features the outline hides
| Cue | Really is | Rule |
|---|---|---|
| Side view near the windshield base | the A-pillar foot and fender crest. The base itself is hidden behind the crest. | Take the base from the cowl shut line in a front or 3/4 view, or from the proportion prior in §5. **Reading it from the side cost 208 mm in the case study.** |
| Side view under the sills | tyres and their shadow | the sill line comes from the paint-mask bottom edge, not the dark-region edge |

## 2. Scale and calibration cues
| Cue | Bias found | Rule (general form) |
|---|---|---|
| End view scaled as orthographic (ground row and one scale from other views) | Heights overstated by up to **+22 mm at 0.6–0.75 H**, 0 near 0.35 H, −11 near the ground (front view). Rear view ±3 mm in mid heights, ±40 mm at the extremes. | The error grows with the feature's depth offset from the calibration plane: ΔY ≈ (Y − Y_cal) · ΔX / D, where D is the camera distance. **Never scale a perspective photo; recover the camera and intersect rays with the feature's own depth plane.** |
| Two-plane side calibration (tyre-sidewall plane for wheels, centre plane for the body) | length ±3 mm, overhangs ±11 mm, wheel centres −9 to −12 mm | Good. Wheel circles read low because the bulged sidewall, not the rim, defines the circle; add ≈ 0.03 r. |
| Ray to the feature's own depth plane | ±10–20 mm | the default for components (mirror, wing, crest, lamps, lettering) |
| Side-view part nearer the camera than the calibration plane (wing endplate, mirror, wheel-arch lip) | wing leading edge read 70 mm too far back; mirror front edge −15 mm | Perspective magnifies near parts away from the image centre. Re-project with the part's own \|z\| (`pix2plane` Z=…) instead of the centre-plane scale. |
| Ray with an assumed depth for an outboard part | mirror 92 mm short; wing span 1890 against a true 1442 | outboard parts (mirrors, endplates) stand far from the body plane. Find their X first (side view), then cast the end-view ray. |

## 3. Highlight and shading cues (shape from reflections)
**Spot it:** bands of bright and dark that move across a panel and differ between paints. A highlight that is bright in *all three* paints at the same pixel is a **reflection of the studio** (a light or window), not geometry: mask it out.

| Paint | How much its luminance tells about surface orientation (leave-one-view-out R² of a learned studio map) | Use it for |
|---|---|---|
| **Mid-gloss metallic (GT Silver)** | **0.40–0.67** | the best orientation cue. A weak quantitative constraint: luminance → reflected-ray latitude → panel tilt |
| White (near-diffuse) | 0.12–0.40 | ranking panels by how much they face up (luminance rises monotonically with the up-component of the normal: about 177 → 221 grey levels for n_y 0.25 → 0.85 in this studio) |
| Black (mirror-like) | −0.21 to 0.41 | **verification only**. Near-field studio lights break the distant-environment model. Read crease sharpness and band continuity by eye. |

- **Rule for photo-only work:** render your candidate model in the same paint through the recovered camera and compare band *positions and bending*. A band that bends where the photo's band is straight means a curvature that isn't there (the "grooves and hills" failure). A band that is straight where the photo's bends means a missing crease.
- **Relative cue (any paint):** where two adjacent panels of the same paint differ in brightness, the brighter faces closer to the dominant light (usually up). Use it as an ordering, not an angle.
- Studios differ: re-learn absolute values per photo set. The *ranking* of paints (metallic > white > black for quantitative use) is what carries over.

## 4. Line cues
| Cue | Spot it | Really is | Precision / recall | Rule |
|---|---|---|---|---|
| Thin dark ridge inside the paint, the same in all paints (black-top-hat of \|white − black\|) | 1–3 px dark line | a **panel gap** or an opening edge (lamp, vent, door, lid) | precision 0.46–0.78, recall 0.17–0.34 | trust it when found; don't conclude "no gap" when it's missing. End views have the best precision (rear 0.78). |
| Soft change in shading with no dark line | visible in silver and black, nearly invisible in white | a **character line or crease** (surface shape, not a gap) | – (ridges miss these) | model it as surface shape; locate it from highlight bands (§3) |
| Paint-mask edge | where \|white − black\| drops to ≈ 0 | exact outline of the painted panel versus a non-painted insert | high (by construction) | the most reliable 2D outline there is |
| Dark in all paints, wider than about 4 px | black area | trim, glass, an opening, a tyre, a **shadow**, or the studio background | – | constrain to the dilated paint (≈ 60 px band). Fill rows for end views. A contact shadow under the car is not body. |
| Dark in all paints, but its shape changes between paints | – | a reflection of dark studio surroundings, not an opening | – | ignore as geometry |

## 4b. Line-imagery cues (wireframe / vector views)
See `references/vector-imagery.md` for the full table. In short:
- bunched loops mean high curvature;
- doubled loops are a crease, hold edge or seam;
- evenly spaced loops are topology, not features;
- a loop across the car at one station is the true section;
- closed loops are exact outlines.

The **sign** of a relief is not in the lines: read it from the same-camera shaded twin or the highlights.

Provisional rules from the Escalade IQ (one car, confidence ≤ 0.6):
- SUV hood creases splay toward the cowl (spacing ×1.7 nose → cowl).
- SUV windshields taper (header ≈ 0.80 × base width).
- Luxury hood reliefs are soft rolls (blend ≈ 150 mm, about 8 mm proud), not steps.

## 5. Proportion priors (use as starting values, confidence ≤ 0.4, until a cue confirms them)
Measured on the validated 911 GT3 reference and normalised. Check each against the photos of a new car before relying on it.

| Feature | 911 value | General rule |
|---|---|---|
| Windshield base on the centreline | u 1392, Y 888 | over the rear edge of the front tyre: FA + ≈ 1.0 r |
| Roof peak | u ≈ 2540 | FA + ≈ 0.61 WB |
| Greenhouse half-width at the roof edge (roof − 50 mm) | ≈ 540 | ≈ 0.58 B |
| Belt half-width through the doors | ≈ 745 | ≈ 0.80 B (sports car with strong tumblehome; saloons ≈ 0.88–0.92 B) |
| Headlamp lens centre | Y 678 | ≈ 0.53 H; the lens wraps past the visible front outline (lens \|z\| to 924, visible to ≈ 850) |
| Tail light glass | Y 755–790 | ≈ 0.59–0.62 H |
| Rear corner outlet / wrap features | u 4050–4140 | RA + ≈ 0.5 OR, on the corner wrap |
| Badge on a sloped panel | crest 68 mm along the lid | true length = projected length / cos(panel slope to the view); this recovered the crest within 1 mm |

## 6. Worked translations from the case study
1. **"The roof in the side photo is at 991 mm at u 1800."** That edge is the windshield's camera-side flank (§1a). The true centreline was 1103 mm, 111 mm higher. Behind the windshield the same reading was only 7–33 mm low. Take the front roof from an end view or a 3/4 ray instead.
2. **"The headlamp centre is 715 mm high (front photo, scaled)."** The true height was 678. About 20 mm of the error is the orthographic-scale bias at that height (§2). The rest was not attributed, but the visible opening (268 mm wide) is narrower than the lens (347 mm), which wraps past the outline (§5). Cast a ray at the lamp face and measure the lens bounds, not the opening.
3. **"The windshield starts at u 1600 (side outline)."** That point is hidden (§1d); the true base was u 1392. Even without a 3/4 view, the prior "FA + 1.0 r" gives 1035 + 340 ≈ 1375, within 17 mm.
4. **"The rear outlet is at the tail, |z| 790–865."** A feature near the end-view outline is on the corner wrap (§1b). A ray to the skin (`pix2skin`) put it at u 4050–4140, |z| 810–845.
5. **"The wing span is 1890 mm (endplate pixels)."** The endplates are outboard and nearer the camera than any body plane. The painted rows of the main plane, cast with the rear camera at the wing's X, gave 1440 (true 1442).
6. **"The PORSCHE lettering spans ±290 mm."** Lettering on the tail strip follows the curved tail. The flat read overstated the half-span by 23 mm and the height was 10 mm low. Read it with rays to the skin, and size the letters along the surface.

## 7. Extending the dictionary
When another car comes with a validated reference, run `cue_calibration.py` on it and add its numbers next to these. Write the rule in normalised form, and note when a rule changes with body style (coupé versus SUV, mid-engine, etc.). A rule seen on one car keeps a confidence ≤ 0.6; it rises once two cars agree.
