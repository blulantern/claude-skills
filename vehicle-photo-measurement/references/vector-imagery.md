# Reading vector and wireframe imagery (line cues for form)

Use this when a source draws the vehicle's surface structure as lines instead of shading it. That covers wireframe or
mesh renders, "vector model" views, edge-loop renders, and line-art vector drawings. The guidance comes from the
Cadillac Escalade IQ build (2026-10-29 to 11-02): a full wireframe set, plus grey/white/wireframe triplets of the hood
from one camera. The order in which a build uses these cues is in the automobile-3d-model skill,
`references/vector-cad-base.md`.

## 1. Why line imagery is a better measuring instrument for form
Shaded photos only show form through secondary cues: silhouettes (outermost points), highlights (orientation, with the
studio unknown) and dark ridges (gaps, at a recall of 0.17–0.34). A wireframe draws the surface parameterisation
itself, so it carries information a photo set can't give:

| Line cue | Spot it | Really is | Use |
|---|---|---|---|
| **Loop spacing shrinking** | loops bunch together | high curvature across the loops (nose roll, arch lip, pillar edge) | roll radius ≈ local loop pitch × the loops per quarter turn. Compare the model's highlight width at the same place. |
| **Doubled or tripled parallel loops** | 2–3 lines a few px apart, then wide spacing | a **hold edge**: a crease, a crisp character line, or a shut line | model a crease or seam. Single isolated loops aren't features. |
| **Evenly spaced loops on a panel** | a regular grid | topology (isoparms) on a smooth surface | **don't model them.** They give the flow direction and curvature axis only. |
| **Loops changing direction or converging** | a fan, or a pinch to a point | where a crease starts, ends, splays or fades | the start and end stations of a sculpt region; spacing at each end |
| **A closed loop inside a panel** | a ring | an opening or an insert outline: lamp, grille, vent, badge, glass, camera | component outline, zone boundary |
| **A loop crossing the car at one station** | a line running from the sill over the shoulder | the **true body section** at that station | lift it on the station plane: shoulder, tumblehome, tuck |
| **Loops ending at a dark gap line** | lines stop at both sides | a panel gap | shut line; confirm in a paint-difference image if one exists |

## 2. What line imagery can't tell you (caveats)
| Caveat | Why | Resolve with |
|---|---|---|
| **Relief sign** | two lines framing a strip look the same whether it's raised or sunk | a **shaded twin from the same camera** (grey or white render), or the photo highlights. The brighter side of a crease faces the key light. A raised panel's lit edge is on the light's side. |
| **Depth** | one view is a 2D projection | a recovered camera, then a ray to a known plane (station X, centreline, lamp face) or to the built skin. Cross-check in a second view. |
| **Lateral position** | lifts across the car carry the camera's yaw error | widths from near-orthographic end views; shapes and heights from the lift. Escalade: ±60 mm lateral versus 20 mm on station planes. |
| **Scale** | third-party assets are often off-scale | rescale to the published dimensions; keep the shapes. The Escalade asset was about 5% narrow. |
| **Variant** | the asset can be another trim or year | compare grille, bumpers, lamps and wheels with photos of the target trim. |
| **Simplified details** | badges, lamp internals and lettering are often blobs | close-up photos; read text at 8× or more. |
| **Mesh artefacts** | triangulation diagonals, poles, n-gons | ignore lines that cross other loops diagonally, or radiate from a pole without matching a highlight. |

## 3. Registration
- **Wireframe views with a shaded twin**, such as the "hood 3 quarter wireframe / grey / white" triplet: check that the
  background differs by less than 3 grey levels and the silhouette by under 1 px. Then the twin's shading can be read
  pixel for pixel against the loops. This is the line-imagery equivalent of multi-colour differencing.
- **Long-lens wireframe views:** the free `calibrateCamera` solve drifts to an orthographic camera (f about 1e11). Use
  seeded PnP with an upright look-at seed (`camera_fit.py`). Expect f of about 5–6 k px and 13–14 px rms.
- **Near-orthographic end and top views:** a px→mm scale from the published width, plus the centre column and the
  ground row (`ingest/px-scales.json`). Register every later photo of the same end onto this view with a two-number
  fit per axis. Check the fit on two features at different heights (hood lip and intake, lamp top and liftgate base).

## 4. Measuring
- Trace the chains per view, then classify them with the table in §1. Store them in `ingest/wireframe-lines.json` with
  the class, the points (px, and spec mm once lifted) and the rms.
- **Crease spacing at both ends.** Measure |w| where a crease starts and where it ends. Splay is common: on the
  Escalade hood, the creases went from 335 mm at the nose to 575 mm at the cowl. A constant spacing is an assumption,
  not a measurement.
- **Roll radii.** Count loops across the roll and measure their pitch on the lifted curve, or fit a circle to the
  lifted points of 3–5 loops.
- **Feed the cue dictionary.** When a model validates against a line cue in an overlay, add the rule in normalised
  form, with its residual, to `cue-dictionary.md` §4b.

## 5. Checking the model against line imagery
Overlay the model's edges (cyan) on each vector view through its camera (`compare_views.py`). Check, in order:
1. The silhouette.
2. Seams.
3. Creases: position, both-end spacing, and the sign (seen in the shaded twin).
4. Outlines.
5. Roll radii: compare highlight widths.

A model that matches the silhouette but not the creases has missed exactly what the vector was supplied for.

## 6. When the wireframe set covers the whole car (added 2026-11-03, DB12 Volante S)
Use it as a reconstruction instrument, not a reference to trace:
- a bundle adjustment of all viewpoints on shared landmarks, in the asset's own frame (the gauge fixed by the
  wheelbase), to rms < 5 px;
- visual-hull sections from every calibrated silhouette;
- lines triangulated across views for the concave detail.

See the automobile-3d-model skill, `references/vector-cad-base.md` § "Full-wireframe track". An overlay is only evidence
after the model render has been aligned to the source's painted-body mask (2D similarity) and its IoU is reported. The
spec frame is left-handed: fit cameras in (X, Y, −Z).

**DB12 lesson (2026-11-03):** never trace a "near-orthographic" side render with one linear scale, even a long-lens one.
The DB12 side camera was 33 m away, but the near-side wheels are 0.9 m nearer than the centreline, so a wheel-anchored
scale misplaced the centreline nose and tail by tens of mm, and shifted every profile station with them. Trace through
the calibrated camera (rays onto Z = 0 for the centreline silhouette), and anchor the plan camera fore-aft with landmarks
at both ends, or it slides along the car.
