# Case study: 2026 Porsche 911 GT3 (992.2): photos vs a reverse-engineered reference

**Inputs**
- 24 configurator renders: 7 views × 3 colours (White, GT Silver Metallic, Jet Black Metallic) from identical cameras, plus 3 interior shots.
- Official 992.2 technical data.
- A game-ready reference GLB of the GT3: 235k triangles, Sketchfab "Kit0/lodA" naming, scaled 1/1.106. It was aligned with wheelbase, length, height and tyre diameters, which all agreed within 0.5%.

**Validation of the reference:** rendered through the five recovered photo cameras, its body outline lies within 1–2 px of the photo edges everywhere. Measured against it, the photo pipeline's results were as follows (spec mm; error = photo − reference).

| feature | photo | reference | error | photo method | cause / note |
|---|---|---|---|---|---|
| overall length | 4570 | 4572.2 | -2.2 | public spec; photo side trace 4573 | calibration anchor |
| overall height | 1279 | 1286.0 | -7.0 | public spec; photo roof 1300 x 0.9845 | centre-plane perspective scale (+1.6 % raw) |
| body width excl. mirrors | 1852 | 1851.8 | 0.2 | public spec | calibration anchor |
| front overhang | 1035 | 1045.6 | -10.6 | photo side, two-plane camera | nose tip at centre plane |
| rear overhang | 1075 | 1069.6 | 5.4 | photo side, two-plane camera |  |
| windshield base (u, centreline) | 1600 | 1391.8 | 208.2 | side silhouette: greenhouse start where the belt trace leaves the crest | the windshield base is hidden behind the fender crest in a side view; the silhouette only shows the A-pillar foot. Needs a 3/4 or top view (or the cowl shut line in the front view). |
| windshield base height (centreline) | 860 | 888.0 | -28.0 | set equal to the fender crest | same cause |
| roof centreline height at u 1800 | 991.4 | 1102.7 | -111.3 | side silhouette spline (z = 0 plane) | silhouette top = centreline roof; accurate where the roof is the silhouette |
| roof centreline height at u 2000 | 1111.4 | 1193.9 | -82.5 | side silhouette spline (z = 0 plane) | silhouette top = centreline roof; accurate where the roof is the silhouette |
| roof centreline height at u 2400 | 1276.0 | 1283.5 | -7.5 | side silhouette spline (z = 0 plane) | silhouette top = centreline roof; accurate where the roof is the silhouette |
| roof centreline height at u 3000 | 1231.4 | 1244.6 | -13.2 | side silhouette spline (z = 0 plane) | silhouette top = centreline roof; accurate where the roof is the silhouette |
| roof centreline height at u 3600 | 1068.0 | 1101.2 | -33.2 | side silhouette spline (z = 0 plane) | silhouette top = centreline roof; accurate where the roof is the silhouette |
| roof centreline height at u 4100 | 938.2 | 928.2 | 10.0 | side silhouette spline (z = 0 plane) | silhouette top = centreline roof; accurate where the roof is the silhouette |
| headlamp centre height | 715 | 677.9 | 37.1 | front ortho (1.667 mm/px) | front calibration: ground row fitted to side-view heights |
| headlamp centre |w| | 711 | 744.3 | -33.3 | front ortho (1.632 mm/px) |  |
| headlamp opening height | 247 | 244.7 | 2.3 | front-view paint hole |  |
| headlamp opening width | 268 | 346.6 | -78.6 | front-view paint hole |  |
| headlamp front-most X | - | 654.0 | - | - |  |
| tail strip band top (centre) | 797 | 789.8 | 7.2 | rear ortho (1.6 mm/px) |  |
| tail strip band bottom (centre) | 712 | 755.5 | -43.5 | rear ortho |  |
| tail lamp outer |w| | 845 | 657.8 | 187.2 | rear ortho (1.612 mm/px) |  |
| mirror outer |z| | 1004 | 1014.0 | -10.0 | camera ray through front photo (pix2plane X=-990) | first estimate 912 from a fender-plane perspective guess was 92 mm short |
| mirror top height | 992 | 981.5 | 10.5 | camera ray (front) |  |
| mirror head rear face X | -1005 | -1012.7 | 7.7 | camera ray (side) |  |
| mirror head front X | -765 | -750.3 | -14.7 | camera ray (side) |  |
| wing span (outer) | 1440 | 1442.2 | -2.2 | white-minus-black paint rows in the rear photo + rear camera | first estimate 1890 from endplate pixels (perspective); research said 1395 |
| wing top height | 1110 | 1118.9 | -8.9 | side photo two-plane + rear camera |  |
| wing leading edge X | -3020 | -2949.5 | -70.5 | side photo (two-plane) |  |
| wing trailing edge X | -3360 | -3329.8 | -30.2 | side photo + chord |  |
| crest centre height | 590 | 590.6 | -0.6 | front photo (crest pixel) |  |
| crest width | 56 | 51.7 | 4.3 | front photo |  |
| crest height (along the lid surface) | 68 | 69.0 | -1.0 | front photo (projected size / lid slope) | front view foreshortens the crest on the sloping lid |
| rear badge rows (v) | - | - | - | rear photo | reference badge heights present at v 690..760 |
| PORSCHE lettering centre v | 739 | 749.5 | -10.5 | rear photo |  |
| PORSCHE lettering half-span | 290 | 266.7 | 23.3 | rear photo |  |
| GT3 script centre v | 685 | 702.1 | -17.1 | rear photo |  |
| GT3 script half-span | 73 | 69.8 | 3.2 | rear photo |  |
| front wheel centre height | 337 | 346.2 | -9.2 | side photo tyre circle (near plane) | reference: wheel node bounds |
| rear wheel centre height | 353 | 365.0 | -12.0 | side photo tyre circle |  |
| front track | 1601 | 1579.4 | 21.6 | public spec | reference wheel node centres (tyre face) |
| rear track | 1553 | 1544.0 | 9.0 | public spec |  |
| half-width at u 1000, y 750 | - | 895.3 | - | loft: plan x one front-view profile (photo) | a single shared section profile cannot express station-specific tumblehome / shoulder roll |
| half-width at u 2500, y 800 | - | 814.6 | - | loft: plan x one front-view profile (photo) | a single shared section profile cannot express station-specific tumblehome / shoulder roll |
| half-width at u 3700, y 900 | - | 670.3 | - | loft: plan x one front-view profile (photo) | a single shared section profile cannot express station-specific tumblehome / shoulder roll |
| half-width at u 4300, y 800 | - | 568.5 | - | loft: plan x one front-view profile (photo) | a single shared section profile cannot express station-specific tumblehome / shoulder roll |
| half-width at u 1350, y 820 | - | 795.3 | - | loft: plan x one front-view profile (photo) | a single shared section profile cannot express station-specific tumblehome / shoulder roll |

## What this says about photo methods
- **Global dimensions anchored on public specs:** within about 10 mm. Two-plane side-camera calibration (tyre sidewall plane against centre plane) works.
- **Rays through a recovered camera at the feature's own depth** (mirror, wing span and height, crest, lettering): within about 10–20 mm.
- **Near-orthographic scaling of front and rear views with borrowed ground rows:** 30–45 mm height errors (headlamp, tail band).
- **Features hidden in the view that was used:** large errors. The windshield base was 208 mm off, and the roof near it 80–110 mm.
- **Section shape** (shoulder roll, tumblehome, tail rounding) can't be recovered from five horizontal silhouettes. Shared-profile lofts missed by 50–250 mm at some stations. A reference model, or a top or aerial camera, is required.
- **Variant check:** the reference is named "2022" (992.1). Body sections and lamps matched the 992.2 photos, but bumpers, diffuser and lights must be checked against the target-year photos before use.

## Sweep history (part-score method)
| Sweep | Parts < 0.6 | Notes |
|---|---|---|
| s1 (edge-proximity metric) | 71 / 76 | metric rejected: thin boundaries and reflections dominate |
| s2 (material agreement) | 24 / 76 | |
| s4 | 15 / 73 | rear window, grille, diffuser, outlets moved via pix2plane |
| s6 | 15 / 74 | hood smoothing: zebra showed table kinks |
| s9+ | outline loft from the reference | see reports/visual-review.md in the project |
