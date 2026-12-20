# Lighting (Phase 5): lamps as functional assemblies

## Lamp construction (`surface_feature` layers, projected from the front or rear view)
Layers from back to front. Each layer is its own mesh and material:
1. `housing`: `mat-lamp-housing` (black)
2. `reflector`: `mat-lamp-reflector` (metallised). Use cups (`outlines` of circles) behind projectors.
3. **Emitters per function:** `mat-lamp-drl | low | turn | fog | tail | brake | reverse`. Each material carries:
   `lamp: { function, off_base_color, on_emissive, on_intensity }` and `materials.json.lamp_functions` display names.
4. `bezel`: a ring layer (`hole_size`) in `mat-lamp-bezel` or satin metal.
5. `lens`: a thin cover (`depth` d, `sink: -(d - 2.5)`) in `mat-lamp-lens-clear|red|smoked`. Use **opacity, not transmission**; a transmissive slab hides the internals.

Segment lamps the way the real ones are segmented. For example, the rear corner has tail / brake / turn / reverse strips; the front outer lamp has a DRL strip with an amber turn line beneath. Add **wrap** segments on the fender or bed-side (side view) where the real light bar wraps.

## Light sources (viewer)
- **Derived, not hand-placed.** The viewer derives sources from each lamp unit's emitter geometry: centroid and area-weighted outward normal. Sources are **parented to the lamp node**, so the tailgate strip moves with the tailgate.
- **Spec overrides only.** `spec.lamp_sources` may override intensity, colour, angle and distance per function and side; its positions are ignored.
- **Beams:** low beam is a spot about 7° down with a 24° cone; fog is wide and low; reverse is wide and about 15° down.
- **Glows** (DRL, tail, brake, turn) are wide spots of about 2.2 m. Point lights leak through the body.
- **Budget:** at most about 24 sources, no shadows.

## Behaviour model (as on real vehicles)
| State | Effect |
|---|---|
| Lights on | DRL drops to position level (about 35%); low beams on; tail strip and corners on |
| Brake | Brake segments and CHMSL about 2.75× tail |
| Turn / hazard | 1.5 Hz, fast on and slow off (about 60/40). DRL on the signalling side dims to about 20%. Hazard blinks both sides in phase |
| Reverse | White corner segments plus wide rear spots |
| Welcome | Front bar and rear strip sweep on from the centre outward (about 800 ms), then settle |
| Night scene | Environment at about 10%; bloom on automatically |

**Colour:** keep red and amber emissive intensity at about 2.2 or less, so the hue survives ACES tone mapping.

## Checks
- Every lamp-function material is used by at least one emitter of that function. No interior part may use `mat-lamp-*` unless it really is a light.
- The CHMSL and other emitters face outward along their real direction (vertical faces, not roof tops).
- Render: `--lights on --scene night` in front-3q and rear-3q; `--brake --signal left`; `--reverse`. Confirm the light visibly comes from the right lamps.

## Part-by-part additions (AMG GT 43, 2026-10-09)
- Don't add a deep housing "bucket" layer with `sink`: it projects outside the outline at the corners.
- Raise `max_depth` so the lamp reaches round the corner wrap (headlamps about 450, tail lamps 260–320).
- Build light-guide graphics as ribbons along drawing chains, with segment rows as rects.
- Lamps that sit on closures (inner tail lamps, CHMSL) are children of the closure.
