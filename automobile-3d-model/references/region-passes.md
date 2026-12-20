# Region passes: the exterior, one region at a time

On every build, users review the exterior one region at a time: "fix the rear glass", "now the hood", "now the front",
"now the rear". On the Escalade IQ build, 11 of 17 user callouts were region requests that this table now covers. Run
each pass **yourself, in this order, before the first hand-off and after any change that touches a region's
neighbours.** For each region, read the sources listed, apply the checks, and log the result in
`reports/visual-review.md`. The order goes from large forms to details, so later passes don't undo earlier ones.

For each region, the steps are:
1. Form map: the region's section from `ingest/reference-brief.md`, written to `references/vector-cad-base.md` when
   vector imagery exists.
2. Measure it in the views that can see it (vehicle-photo-measurement `references/observability.md`).
3. Build it.
4. Look at it: a zoomed camera-matched render next to each source, plus the neighbouring regions.

| # | Region | Read it from | Checks (each was a user callout on some build) |
|---|---|---|---|
| 1 | **Envelope and plan** | Published dims; top view; **both end views** | <ul><li>Length, width and height agree with the published figures. Height is the highest point (the antenna fin).</li><li>Plan corners: a top-view trace rounds the last 300 mm. When the end views show a flat face, square the plan (`plan_half.scale_by_u`). (Escalade tail, sweep 20)</li></ul> |
| 2 | **Side sections and shoulder** | Section loops lifted at shut lines; side highlights | <ul><li>Shoulder height, tumblehome and lower tuck come from lifted sections, not from the side silhouette. ("Reanalyse the side curves using the vectors")</li><li>Fair the plan with C1 splines.</li><li>Keep flares at least 140 mm out from the band edge.</li></ul> |
| 3 | **Nose, hood leading edge, grille brow** | Front-3/4 vector (loop density at the roll); front view | <ul><li>No step or indent between the hood and the grille.</li><li>The roll radius matches the loop spacing.</li><li>The brow reads as one surface with the hood. ("Remove the indentation, rounder around the edge", sweep 14)</li></ul> |
| 4 | **Hood surface: creases and domes** | Top view; hood 3/4 wireframe **plus its shaded twin** | <ul><li>Crease count.</li><li>**Spacing at the nose and at the cowl** (do they splay into a trapezoid?).</li><li>**Sign**: is the centre raised or sunk? Read it from the shading.</li><li>Fade-out points.</li><li>Blend width: on luxury cars, use a 100–150 mm soft roll, never a step.</li><li>Sculpt polygons are mirrored across w = 0, because an edge on the centreline digs a valley.</li></ul> (Sweeps 15–16) |
| 5 | **Windshield, cowl, A-pillars** | **Front view** (glass width at the base and at the header); side; 3/4 | <ul><li>Read the windshield's plan shape in the front view. Most SUVs and saloons taper: base wider than the header (a trapezoid).</li><li>The A-pillars follow the glass edge, as thin pillars outside it.</li><li>The base curve and the lower corner radii come from the vector.</li><li>Find the base station in a view that sees it, not the side view.</li></ul> ("More complex as it approaches the hood"; "wider base, a trapezoid, shift the A-pillar", sweeps 13 and 19) |
| 6 | **Roof, rails, fin** | Side; roof skin | <ul><li>Roof add-ons (rails, fins, racks) **sit on the skin along their whole length**: take path heights from the built skin under the part at 10 or more stations, never from the side-view top edge. (Rails floated 25–51 mm, sweep 15)</li></ul> |
| 7 | **D-pillar, backlight, spoiler** | 6× zoom of the side, looking for the see-through band; rear-3/4 vector | <ul><li>The backlight on an SUV is nearly upright (the Escalade's is about 22° from vertical).</li><li>The side outline over the liftgate is the spoiler.</li><li>The spoiler is a lofted wing seated on the glass header. ("Too flat a slope, wing not assembled", sweep 7)</li></ul> |
| 8 | **Tail face and liftgate** | Rear view (calibrated); studio rear; rear-3/4 vector | <ul><li>Flat-face width.</li><li>Crease steps and pockets as relief regions (crisp or soft, as the photo shows).</li><li>Plate pocket or none, per the Phase 0 decision.</li><li>Camera pod, handle.</li></ul> (Sweep 20) |
| 9 | **Lamps, front and rear** | Lamp close-ups; end views at 8× | <ul><li>The outline comes from the calibrated end view.</li><li>Graphics from the close-up: light pipes, slats (count, pitch), and which segments are brake, turn and reverse; red or amber turn.</li><li>Lens tint.</li><li>The wrap joins the main lamp as one unit after any plan change.</li></ul> (Sweep 18) |
| 10 | **Front bumper, grille, intakes** | Studio front of the **target trim**; vector | <ul><li>Grille outline and slat pitch.</li><li>Intake bars; sensor plate; corner vents.</li><li>Body-colour versus black zones.</li><li>Chrome only on the trim that has it; other trims become part variants.</li><li>Remove template leftovers (variants and recesses the car doesn't have).</li></ul> (Sweep 19) |
| 11 | **Rear bumper, skid plate, reflectors** | Studio rear; rear view | <ul><li>Black-band outline; reflector segments; skid ribs; sensor height.</li><li>No chrome unless the trim has it.</li></ul> (Sweep 20) |
| 12 | **Badges and lettering** | **Close-ups at 8× or more**; calibrated end view for size and position | <ul><li>Read the exact text: IQ or IQL, any suffix digits.</li><li>Letterforms: production wordmarks are custom, so use a polygon face (`bd_font = "block"`) when no font matches.</li><li>**Verify the font actually loaded**: OpenSCAD falls back silently without `use <fonts/...ttf>`.</li><li>Preview the badge in OpenSCAD alone before placing it.</li></ul> (Sweeps 17–18) |
| 13 | **Mirrors, handles, side trim, wheels** | Side; 3/4; target-trim wheel photo | <ul><li>Mirror head measured at its own X.</li><li>Wheel design matches the target trim.</li></ul> |

## Neighbour rule
A change in one region moves its neighbours. After a pass, re-render the regions next to it in the table: the plan
moves the lamps (region 1 → 9); the greenhouse moves the cowl and the pillars (5 → 3, 6); the tail moves the lamps and
the badges (8 → 9, 12). Re-check them before reporting. The Escalade's lamp wrap stood apart from the lamp after the
tail was squared, and was caught only because the rear-3/4 was re-rendered.

## Open items are part of the pass
Anything a pass could not settle gets logged with its cause, and is said again in the hand-off: for example, "CHMSL
sits on the spoiler; photo shows it under the lip", or "windshield taper not re-checked in the side view". Don't drop
it silently.


## Every step refers back to the sources (DB12 Volante, 2026-11-03)
User: "go through the whole process checking against the vector image sources and the matching imagery throughout each
step"; "refer to the vector for the curvature, images to add additional context for the vectors and to define the
different boundaries for each separate part".
- **Roles of the sources:**
  - **Vector / wireframe views** give *curvature*: section loops, loop spacing (roll radii), crease pairs, triangulated named curves.
  - **Shaded twins, renders and close-ups** give *context and boundaries*: relief sign, colour and finish, and where each separate part starts and ends (shut lines, material changes, trim edges). Each part's boundary in the spec cites the image and line it came from.
- **A region check before and after every change.** Project the region's 3D box through every calibrated view that faces it, and put four panels side by side:
  - the wireframe;
  - the shaded twin;
  - the model through the same camera;
  - the model's silhouette and edges over the wireframe.
  (DB12: `gen/region_check.py <region> <match-dir> <tag>` -> `reports/region/`.) Write the numbers read from the panels, with the view and pixel source, in the region notes before editing a generator.
- **Verify a dense measurement against an independent one before using it, and test it where the truth is pinned.** Example: the DB12 patch-matched cloud agreed with the triangulated shut lines on the doors (3-15 mm), but read 12-16 mm low on the bonnet centreline the side view pins. Fused over the whole body at 39 % coverage, it made the nose and tail worse. Prefer triangulated named curves (shut lines, creases, section loops) for curvature, and keep the silhouette contacts (widest, highest, end-view envelope) held at the hull.
