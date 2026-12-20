# Exterior surfacing (Phase 3): master skin, then split

## 1. Loft
`body_shell` builds a section loft from the side, top and front envelopes:
- **Rings:** each lower ring runs bottom → well → arch → side → shoulder → top → cavity wall → cavity floor. Each greenhouse ring runs belt → edge → roof.
- **Tables:** `bottom`, `top_center` and `greenhouse.*` are traced in side-view `(u, v)`.
- **Spacing:** use dense stations (`station_step_u` 16, `greenhouse_step_u` 8).

## 2. Classify drawing lines first
Use `tools/ingest/chain-curves.mjs` (`arch <cu> <cv>` / `box u0 u1 v0 v1`) to chain drawing polylines into curves, then decide for each:

| Line type | Becomes | Spec |
|---|---|---|
| Panel gap (door cut, hood shut line, tailgate, gear-tunnel door) | Seam ribbon | `seams.keep_near.{side,top,rear}` reference curves |
| Arch double line | Flare shape | `sculpt.arches[{opening, flare_edge, outer, amount, lip_proud}]` |
| Long body line | Crease plus tuck | `sculpt.regions[{below_line, offset, ramp, blend}]` |
| Lamp, handle or badge outline | Component | `surface_feature` layers |
| Anything else | Nothing (guide only) | Dropped from seams |

**Only real gaps may be drawn.** Projected drawing lines make the model look like a sketch.

## 3. Sculpt
- The plan envelope already includes the flares, so pull the surrounding surface **in** (`amount`) rather than pushing flares out; otherwise the width gate fails.
- Tucks under a crease use `ramp` (progressive) rather than a stepped recess.

## 4. Nose and tail relief (`body_shell.front_relief`)
- `profile: [[v, dx], ...]` gives the vertical relief: grille recess about −45 mm, a concave fascia, and a bumper at 0 with eased walls (no vertical steps).
- `plan_bulge` curves the face back toward its edges. It is faded out above the light bar by `bulge_fade_v`, so the hood stays flat.
- `wrap_u` carries the **same** offset function round the corners into the rings. The cap and rings must share one function, or you get grille-corner steps and reflection seams.
- `cap_breaks` / `max_edge` control cap subdivision.

## 5. Panels and joints
- **Zone boundaries:** zones are first-match rules by surface, segments, u/v ranges and side-view polygons. Snap their boundaries to station and row breaks (`extra_stations_u`, `side_breaks_v`); diagonal boundaries stair-step. Prefer vertical or horizontal joints with a short angled top.
- **Shut lines:** add a thin `surface_feature` (about 4 mm wide, `mat-body-underlay`) where a black or plastic piece meets paint.
- **Shading:** `shell_zone` `smooth_with: [zones...]` shares normals across neighbouring panels, so reflections flow across joints.
- **Glass:** the full daylight opening is glass. Frames are thin gloss-black surrounds in `exterior_trim`.
- **Seams:** seam ribbons that jump in depth must break (`max_gap`).

## 6. Review (every skin change)
- `npm run review <id> -- --quick`, plus inspector close-ups of the nose, tail and arches.
- **Clearance:** hidden structure (bumper beam, rails, nodes) must not poke through. Move it inboard after any relief change.
- **Winding:** per-zone winding is 100% outward (the lessons file has the check snippet).
- Compare with the reference front and rear 3/4 photos.

## 7. Fairing and surface quality (added 2026-10-09, BMW i7/XM surface pass)
- Turn on `body_shell.fairing` for any deliverable skin: C1-smoothed envelope tables (`table_smooth_mm`), denser `rows`, faired/windowed relief profiles, `shell_normals: true` (one angle-weighted normal field across all panels), `arch_extra_mm`. Piecewise-linear tables and per-panel normals were the main cause of stepped reflections and panel-split shading seams.
- Character lines: `sculpt.regions[]` with `profile` `[[dv, d]]` sections and `pin: true` (a ring row rides the line). Arch flares: `sculpt.arches[].profile` `[[dr, d]]` (proud band, lip at dr = 0, set-back beyond). Keep transitions >= ~3 grid spacings wide, or diagonal features alias into a sawtooth.
- Ease every sculpt in and out along u (`u_ramp`); hard starts step the surface by the full offset.
- Review with `tools/inspect/surface.mjs <glb> <prefix> front-3q,rear-3q,side-graze,hood,rear-quarter,nose-low,tail-low --mode zebra,paint` and compare with photos at matched angles. Zebra lines must flow; kinks only at intended creases.
- Recessed masks, lamp pockets and inlets: `body_shell.relief_regions` (front/rear view polygons, depth, blend, dir `view`), refined conformingly round the outlines. Keep projected features (lamp surrounds) on the pocket floor, not on its wall: make the pocket outline 4-6 mm larger than the surround.

## 8. Part-by-part additions (AMG GT 43, 2026-10-09)
- **Highlight-line pass.**
  - Trace the reflection bands in two or three side photos (matte paints show the shape best).
  - The bends in the bands give the shoulder feature, the lower scoop and the arch muscles. Convert them into `sculpt.regions[].profile` and `arches[].profile` values.
  - Users notice a "flat" side straight away.
- **Fit character lines** (least squares, degree 2) instead of using raw drawing chains as `below_line`. See `smooth_line` in the GT 43 `gen/body.py`.
- **Hood ridges:** `sculpt.top_regions[] = {line_top: [[u, |w|]...], profile: [[dist_mm, offset_mm]...], u: [u0, u1], u_ramp}`. Measure the ridge spacing at the nose and at the cowl from photos.
- **Manufactured panels:** `params.solid` on every panel zone (see `references/part-by-part-builds.md` §4).
- **Shut lines also split the DLO trim and glass** (window surround per door, rear-door vent glass at the door edge).
- **Centreline panels are single parts** (no `mirror: pair`), otherwise both halves' return walls meet at w = 0 as a visible "stick".
- **Zone polygons must be simple.** The validate gate checks this. Cut chains that span both sides at w = 0.
