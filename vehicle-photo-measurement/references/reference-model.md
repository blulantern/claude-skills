# Reverse-engineering a reference 3D model (GLB/glTF, or FBX/OBJ converted to GLB)

**Purpose: a calibration standard for reading photos.** A validated reference of the photographed car gives the true 3D point behind every pixel. That shows what each photo cue really corresponds to: the 911 GT3 study found the side roof edge 0.29 B off the centreline, end-view outlines coming from the haunch rather than the bumper, and a 208 mm windshield error from a hidden cue. Those findings go into the cue dictionary in normalised form, so **future cars are measured from photos alone** (`cue-dictionary.md` §7).

A secondary, car-specific use is feeding this car's sections straight into the loft (steps 6–7). That makes this one build match the reference, but adds nothing to the photo method. Do it only when the user asks for it, and label those numbers `reference_measured`, not `photo_measured`.

## Steps
1. **Report** (`glb-report.mjs <file> --json nodes.json`). Record the node tree, mesh and triangle counts per material, the material list (PBR factors, alpha modes), texture slots and sizes, the bounding box and the up axis.
   - Expect game or Sketchfab assets to be split by material ("Paint", "Coloured", "Carbon", "Window", "LightA", "RED_GLASS", "Badge", tyre rings, "Wheel", "Calliper", "Interior").
   - Note what the textures carry: badge atlases, light-pattern maps, tread, carbon weave. Those are the details to rebuild as geometry or as our own textures.
2. **Scale and origin.**
   - Wheel centres: cluster the wheel or tyre node bounds into four quadrants.
   - Scale = published wheelbase ÷ model wheelbase; check it against length, height and tyre outside diameters, which should all agree within 0.5%.
   - Origin: put the front-axle centre on the ground. `glb-align.mjs <in> <out> --scale s --origin x,y,z` writes an aligned copy in the pipeline's glTF frame (x = vehicle-left, y up, z forward).
   - Confirm the front faces +z and the left side is +x (a mirrored asset shows the steering wheel on the wrong side).
3. **Validate against the photos.**
   - Render the aligned reference through every recovered camera (`match.mjs`) and compare silhouettes (`compare_views.py`) and IoU against the photo masks.
   - The body outline should agree within 1–2 px. Disagreement over masks at wheels and glass is a mask problem, not the reference's.
   - If the outline disagrees, it's another variant (model year, body kit) or a wrong scale. Use it only where it provably matches.
   - Check the generation too (names like "2022" may be the previous facelift). List the variant differences and override those features from photos.
4. **Extract the skin** (`ref_slice.py`).
   - Walk the node tree with the full matrix chain and keep exterior materials only. Drop wheels, calipers, interior, plates and tyre rings ("Material.00x" rings with |Z| ≈ track/2 at wheel height).
   - Convert to spec mm (X fwd = z, Y = y, Z left = x) and save `ingest/ref-skin.npz` (triangles + material ids).
5. **Slice cross-sections** every 20 mm of u.
   - Fold to the left half.
   - Cut the mirrors (|Z| > shoulder and between the A-pillar and door Xs) and the wing (above the deck line behind the C-pillar).
   - Take the outer envelope in 1° angular bins around a centre at about 0.42 × the section height.
6. **Clean and derive tables** (`ref_tables.py`):
   - Clean: spike removal (median, 12 mm), light smoothing, 200-point arc-length resample, and an outline ending on the centreline.
   - Derive the crest, roof centreline, roof and belt half-widths, side sections per height, and `outline_sections` for the outline loft.
   - Look for structural facts the photos hid. In the case study, the windshield base was at u 1360, directly over the rear of the front tyre.
7. **Outline loft.** Feed `outline_sections` to `body_shell` (outline mode):
   - Lower rings follow the outline to the belt inside the greenhouse range, and to the centreline outside it.
   - Greenhouse rings follow the outline from the belt crossing to the centreline.
   - Turn off the photo-era sculpts (lid valley, nose drop, arch profiles) and the corner wrap of the end reliefs, since the sections already contain them.
8. **Measure components** (`photo_vs_ref.py`): lamp lens bounds (lens or emitter material per side), tail glass, mirror heads, wing (outer |Z| beyond the pylons), badges (cluster by height), wheels. Use reference values where the photo method was weak, and keep photo values where the reference is a different variant.
9. **Calibrate the cues** (the primary purpose): `cue_calibration.py` and `photo_vs_ref.py`. Update `cue-dictionary.md` with normalised rules, residuals and worked translations.
10. **Score** with section overlays (`plot_sections.py`: red = reference, blue = model), photo IoU and part scores, then iterate.

## Pitfalls
- **Sparse slices:** large triangles (glass, flat panels) give only two points per triangle per slice. Sample every cut segment densely (4 mm), or the angular envelope falls through to the interior.
- **End faces and holes:** constant-u slices of the nose and tail faces are unstable, so use a depth map for those. Don't skip flat inserts such as number plates: the hole they leave becomes a pit in every slice.
- **Lumped materials:** "LightA" covers all lamps and their surrounds; "RED_GLASS" includes the CHMSL. Select by region (X, |Z|, Y) after selecting by material.
- **Lens versus visible opening:** the lens can extend behind the fender (|Z| 924 against a visible 850 for the 911). Use the front-visible outline for the skin opening.
- **Foreshortening:** badge sizes on sloped panels need lengths along the surface, not projected extents.
- **Memory:** an outline loft at full row density was about 9.6 M skin triangles. Check free memory before a full build, and run heavy steps one at a time.
