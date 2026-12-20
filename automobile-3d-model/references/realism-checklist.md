# Realism and completeness checklist (run without being asked)

Users notice the same defects on every vehicle. Each item here was a **user callout** on an earlier build (AMG GT 43 X290, Rivian R1T, BMW i7/XM, Porsche 911 GT3, Cadillac Escalade IQ). Run the checks at the phase shown, before reporting. A user should never have to ask for any of these.

## Phase 0: own base (user directive)
- [ ] Scaffold with `cli new <id> --body <style>`, never `--from` another model; no copied spec, generators or parts from earlier builds (they are process examples only).
- [ ] **No placeholder part in any build, render or hand-off** (DB12 Volante, 2026-11-03: "why is there trunk fillers, pillar and frames of an SUV coming through the exterior? ... even the tires are off"). Before the first render, `grep -c template_placeholder spec.json` must be 0; every wheel, tyre, lamp, seat and structure member is generated from this car's sources (tyre sizes and wheel design from the specs research and the wheel close-ups, not a template). A part not built yet is absent and listed, never stood in for.
- [ ] If a wireframe / mesh render of the vehicle is supplied, it is the CAD base: plan its camera recovery and line lift in Phase 1b.
- [ ] Vector, wireframe or edge-loop imagery present → run **Phase 1c** (`vector-cad-base.md`): form map per region before the skin generator. Check for same-camera shaded twins; they give the relief sign.
- [ ] **Full wireframe set (several viewpoints)?** Then take the full-wireframe track (`vector-cad-base.md`): calibrate every view by bundle adjustment (< 5 px), work in the asset's frame, carve hull sections, triangulate lines, and gate on aligned paint-mask IoU > 0.95 per view, **before** writing a loft. Keep `reports/shape-queue.md` from the first overlay.
- [ ] The process, not the model: anything an earlier build did well comes in as method (generator pattern, toolkit capability, gate). See `process-improvement.md`.

## Phase 0: decisions to ask in one round (AskUserQuestion)
| Ask | Why |
|---|---|
| Body and variant/trim (show the evidence: e.g. "catalog lists rear doors → 4-door") | Sources often describe a sibling variant |
| **Detail ceiling**: web-friendly (budgets enforced) or maximum realism (budgets as ceilings only) | One user said "don't worry about the triangle budget", after budget-driven simplification |
| **Brand marks**: neutral badge plates, or modelled emblems/stars/wordmarks | One user explicitly asked for the logo, and for it to be placed correctly |
| Interior trim colourway; photo skins on screens and consoles acceptable | Drives materials and texture sources |
| Which closures must open (default: all doors, hood, liftgate/trunk, fuel flap) | Closures were reviewed only when the user asked |
| Access route for bot-protected sources: Chrome extension in their browser, saved pages, or a licensed export | Never work around Cloudflare or CAPTCHAs; ask at intake, not after a long failed run |
| **Close-ups**: badges and wordmarks, tail and head lamps, grille, wheels (photos from the user, or press images you may use) | Escalade: the user had to send the wordmark and tail-lamp close-ups mid-build to get the letterforms and lamp graphics right |
| **Target trim** (e.g. Luxury vs Sport), with the evidence; the other trim becomes a part variant | Escalade: Sport chrome on a Luxury car; the vector asset and the photos showed different trims |
| **Licence plates**: none (default), blank plates, or a plate recess only | Escalade: "obviously you can skip the license plates" |

Probe each external source in Phase 0 (one request with curl or Playwright). Record what is blocked in `ingest/ingest-report.md`.

## Phase 1: feature inventory (before geometry)
For each component, read **two or more photos** and write the numbers into `ingest/reference-brief.md`:
- **Grille:** outline, bar count and pitch, bar section, lattice or mesh behind it, emblem size and position, surround width.
- **Hood:** number of power-dome creases, their spacing at the nose and at the cowl (from front and top-3/4 views), crown height.
- **Side:** traced highlight bands (where the reflections bend) in two or three side photos; shoulder line, lower scoop, arch flare widths. These become sculpt profiles; the shading is shape information.
- **Front and rear aprons, diffuser, tailpipes, vents, wheels:** list every difference between the drawing's variant and the target trim. Fix them with photo-measured data, not the drawing.
- **Lamps:** light-guide paths, module count, bezels, amber/red segment layout.
- **Emblems:** every badge position (grille, hood, liftgate/trunk), measured on the **body** (not on the spoiler).
- **Vector form map** (if vector imagery exists): per region, the loops and their class, crease spacing at both ends, the relief sign, and the roll radii (`vector-cad-base.md` step 4).
- **Badge texts, read at 8× or more**: exact strings, including suffixes (ESCALADE /IQL, 1000E4), line alignment and slant.
- **Closure children:** for each door, the hood and the liftgate, the parts that move with it: glass (including fixed vent/quarter lights inside the door frame), frame/DLO trim, handles, mirror, cards, speaker and switch panels, lamps, emblems, spoiler.

## Phase 3: skin
- [ ] Panels are **manufactured parts**: `construction.params.solid` with thickness, hem or shut-face wall and an inner frame on closures.
- [ ] Shut lines also split the **DLO trim and glass** (window surround per door, vent glass on the rear door).
- [ ] Character lines are **fitted smooth curves** (least-squares), not raw traced chains. Sculpt profiles come from the highlight pass.
- [ ] Every zone polygon is simple. The validate gate checks this; a chain that spans both sides must be cut at the centreline.
- [ ] No left/right seam walls on centreline panels (tail panel, hood, roof, bumpers are single parts, not mirrored pairs).
- [ ] Sculpt `poly_top` / zone polygons that cross the centreline are mirrored (both halves). An edge on w = 0 digs a valley.
- [ ] Greenhouse checked in the **front view**: glass width at the base and at the header (trapezoid taper); A-pillars follow the glass.
- [ ] Plan corners checked against **both end views** (a top-view trace rounds a square tail).
- [ ] Hood creases: count, spacing at both ends, sign (raised or sunk) from shading, and a soft blend on luxury cars. Cross-sections sampled to prove there's no valley.

## Phase 4: structure
- [ ] Body-in-white members are clamped inside the skin by **centreline + half-section** (`inside(path, margin + section/2)`), and kept clear of the wheel wells.
- [ ] Gate "hidden structure and interior inside the skin" passes; `tools/inspect/clearance.mjs` gives positions.

## Phase 5: components (molded parts, not projections)
- [ ] Grille, emblems, mirrors and vents are **molded OpenSCAD parts** (`tools/scad/emblems.scad`: `panamericana_grille`, `mb_star`, `mirror_head`, `turbine_vent`), plan-bent with `post_bend` where the face curves.
- [ ] Every badge, emblem and add-on lamp is placed with **`transform.snap`** (ray-cast onto the built skin). Gate "attached to the body" passes.
- [ ] **Every lettered badge** the target trim's photos show is modelled when brand marks are on: maker/performance wordmark, model designation, fender badges (e.g. TURBO / 4MATIC+), small grille plates. Use `badges.scad` with `snap.align_axis`, one part per side (never mirrored). Measure them from gridded photo crops scaled by a known object at the same depth (star, plate, vent).
- [ ] Rear and front aprons re-measured from **target-trim** photos: reflector and plate heights, recess ledges, diffuser band height, tailpipe spacing and finish, corner vents, parking-sensor caps. Line art of a sibling variant was off by 100+ mm on the GT 43's rear.
- [ ] Wheel design matches the **target trim's** standard wheel (spoke count, paired or single, finish) from a photo of that trim.
- [ ] Lamps: no housing "bucket" outside the outline; projection depth reaches round the corner wrap; lens tint matches photos.
- [ ] Long add-ons (roof rails, side steps, spoilers, trim strips) sit on the skin **along their whole length**: path heights probed from the built skin.
- [ ] Badge fonts verified as loaded (OpenSCAD log, OpenSCAD preview); custom wordmarks drawn as a polygon face when no font matches.
- [ ] Template leftovers removed: no part variants naming parts the model lacks; no plate recess unless chosen.
- [ ] The region passes (`region-passes.md`) run in order, with the neighbour rule, **before the first hand-off**.

## Phase 6: interior
- [ ] `driver_eye_point` / `driver_eye_target` (and rear) are in `spec.dimensions`; driver and rear renders are reviewed.
- [ ] Seat `position` is the **seat base** (floor + pedestal), not the H-point; headrests stay under the headliner.
- [ ] Screens, consoles, speaker grilles and switch panels use **photo skins** (`image_panel` + `texture.type: image`, emissive for displays). Remember the glTF V flip (built into `image_panel`).
- [ ] No template materials left: check every interior material against the brief's palette (no teal quilts or ivory leathers from another car).
- [ ] Nothing hides the cockpit view (HVAC and other packaging boxes sit inside the dash).

## Phase 7: closures and assembly
- [ ] Render every closure **open** (`tools/render.mjs <id> --open door-front-left-skin,...,hood-skin,liftgate-skin`) and look: the whole panel moves with its glass, frames, lamps and badges; nothing stays standing in the opening.
- [ ] Gate "closures carry the parts inside their envelope" passes (mark genuinely fixed parts `fixed_to_body: true`).
- [ ] The assembly sequence lists parents before children, and every part appears.

## Every phase
- [ ] `node tools/cli.mjs validate <id>`: all gates.
- [ ] `node tools/review-compare.mjs <id>`: open every reference|model panel and log findings in `reports/visual-review.md`.
- [ ] `node tools/cli.mjs export <id>` before viewer renders (render.mjs falls back to the full GLB if `.min` is stale).
- [ ] Run heavy steps one at a time (OpenSCAD at high `$fn`, builds, Chrome renders). Close Playwright browsers when done.
- [ ] Mid-tone close-ups of the front and rear corners (`inspect.mjs <glb> <out> front-3q --zoom 3.5 --target ...`, the
  same at rear-3q and straight behind): no teeth along zone edges, no hooks or spikes from projected features, no
  sawtooth bands on steep faces, no hidden structure (beams, crash cans) showing through recesses. Black and white
  renders hide all of these (DB12 sweeps 37-48).
- [ ] Convertibles: the raised-roof renders against the roof-up sources - the roof's rear edge lands on the deck shut and
  covers the tonneau (no tonneau humps showing behind a square-ended top).
- [ ] After a loft or tube replaces a projected feature, delete the old layer; after editing a generator, byte-compile it
  before the sweep.

## Phase 8: ship and retrospect
- [ ] Commit in the user's global format (subject, blank line, body; no AI trailers). Write the message with a heredoc.
- [ ] Bump the version in the PR (minor for a new model or feature, patch for fixes), add a `CHANGELOG.md` section, and tag `vX.Y.Z` on the merge commit. Set up versioning first if the project lacks it.
- [ ] End-of-session retrospective, unprompted: callout ledger → preemptions added to the skill (`process-improvement.md` §4).

- **(Hull loft, DB12 sweep 13) Gate a silhouette-built skin in both directions and attribute every misfit to a view** before
  fixing it (vector-cad-base.md step 3c), then look at a gloss render: a hull can match every outline and still be faceted
  between them.
