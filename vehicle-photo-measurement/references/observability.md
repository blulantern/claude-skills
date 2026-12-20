# What each view can measure

Use this before measuring a feature. "Silhouette" means the feature forms the outline in that view. "Surface" means it is visible face-on and can be measured with a ray to a known depth plane. "Hidden" means don't measure it from that view.

| Feature | Side | Front | Rear | Front 3/4 | Rear 3/4 | High / aerial | Notes |
|---|---|---|---|---|---|---|---|
| Length, overhangs, wheelbase | silhouette (accurate) | – | – | surface | surface | surface | two depth planes: tyre sidewall vs centre plane |
| Roof centreline height | silhouette where the roof forms the top edge | silhouette top | silhouette top | – | – | – | roof ≈ centreline only between the A- and C-pillar tops |
| **Windshield base / cowl** | **hidden behind the fender crest** | surface (cowl shut line) | – | surface | – | surface | case study: side read 208 mm late |
| Windshield and roof front profile | partly silhouette (A-pillar, not centreline) | – | – | surface | – | surface | prefer the reference or a 3/4 ray |
| Fender crest height | silhouette | silhouette | – | surface | – | surface | on a 911 the crest, not the lid centre, is the side outline |
| Front-lid centre and lid valley depth | hidden | surface (highlights) | – | surface (highlights) | – | surface | dark paint shows the valley |
| Body half-width per height (section) | – | silhouette (max over all stations) | silhouette (max) | partial | partial | silhouette of plan | single views give the envelope over all u, not one station's section |
| Greenhouse tumblehome | – | silhouette (max) | silhouette (max) | surface | surface | surface | silhouette fits over-widen it; clamp inside the shoulder |
| Plan (top view) | – | – | – | – | – | silhouette | otherwise constructed: label it low confidence |
| Headlamp outline and centre | surface (oblique) | surface | – | surface | – | surface | use rays at the lamp face X; near-ortho height calibration was 37 mm off |
| Lid vents, intakes, grilles | – | surface | – | surface | – | surface | colour diff gives the opening outline |
| Door cut, sill, skirt line | surface (shut lines in the diff ridges) | – | – | surface | surface | – | read the paint end on the diff image |
| Mirror head | surface | silhouette (outer edge) | silhouette | surface | surface | surface | measure at its own X; the fender-plane guess was 92 mm short |
| Wing span, height, chord | silhouette (chord, height) | silhouette | silhouette (span) | surface | surface | surface | span from white−black paint rows; endplate pixels mislead |
| Tail strip, lettering, badges | – | – | surface | – | surface | surface | rays at the tail face X; wrap-around ends hidden |
| Diffuser, outlets, exhaust | – | – | surface | – | surface | – | black-on-black: use the error maps, not the masks |
| Wheel centres, tyre diameters | silhouette | – | – | surface | surface | – | |
| Track width | – | tyre contact | tyre contact | – | – | – | public spec usually beats photos |
| **Windshield plan taper (base vs header width), A-pillar line** | hidden | **surface (glass edges)** | – | surface | – | surface | Escalade: the side view can't show the trapezoid; the front view gave 880 → 704 half-width |
| **Plan corners at the nose and tail (square vs rounded)** | – | silhouette (flat face width) | silhouette (flat face width) | surface | surface | silhouette (rounds the corners) | a top-view trace rounds the last ~300 mm; trust the end views' flat-face width |
| **Hood crease spacing and relief sign** | hidden | surface (spacing at the nose) | – | surface (both ends) | – | surface (both ends) | sign from the shading or the same-camera twin, never from the lines alone |
| **Roof add-on seating (rails, racks)** | silhouette (top only) | – | – | surface | surface | – | the side top edge is the rail top; seat the rail on the skin, not on the outline |
| **Badge text and letterforms** | – | surface (small) | surface (small) | – | surface | – | read at 8× or more, or from a close-up; low zoom loses suffixes and second lines |
| **Wireframe / vector loops (any view)** | per view | per view | per view | per view | per view | per view | loops give curvature, creases and sections in every view they appear in; see `vector-imagery.md` |

Rules of thumb:
- A measurement from a view where the feature is **hidden** is a guess. Label it `estimated` with confidence ≤ 0.4, and plan a view or reference that sees it.
- Silhouettes measure the **outermost** point along the viewing direction, which is rarely the station you think. Convert to a station only when the silhouette point's depth is known.
- Two independent views agreeing within 2% → confidence ≥ 0.7. A single view through a recovered camera → 0.55–0.65. Near-orthographic scaling → ≤ 0.5.
