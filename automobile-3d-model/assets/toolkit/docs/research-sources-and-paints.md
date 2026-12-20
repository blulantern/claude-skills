# Research: alternative drawing sources and BMW paint names (i7 G70, XM G09)

Researched 2026-10-08. Nothing in this file is a measured value. Every paint hex is an **approximate rendering colour estimated from photos**: no official sRGB values exist, BMW does not publish them, and none of the sites checked list swatch hex values. Treat hexes as starting points to tune against reference photos.

---

## 1. Alternative blueprint / drawing sources

### 1.1 What we already have

| File | Format | What it shows (as far as checked) |
|---|---|---|
| `/home/jfox/Projects/bmw/bmw-i7-dimensions-mm.dwg` | DWG AC1021 (AutoCAD 2007) | No embedded thumbnail and no readable provenance strings. Contents are unverified until the file is parsed. |
| `/home/jfox/Projects/bmw/bmw-xm-dimensions-mm.dwg` | DWG AC1032 (AutoCAD 2018) | Embedded 256x98 PNG thumbnail at byte offset 567. It shows **three views: side (top row), front and rear (bottom row), with dimension lines. There is no plan/top view.** No provenance strings. |

### 1.2 Candidates found

| # | Source / URL | Vehicle | Format | Views | Cost / access | Licence notes | Same drawing as ours? | Downloaded? |
|---|---|---|---|---|---|---|---|---|
| A | **BMW Group PressClub: "The first-ever BMW XM – Specifications"**, Media information 09/2022. https://press.bmwgroup.com/global/article/attachment/T0403971EN/572783 | XM G09 (launch spec, 2023 MY) | PDF, 3 pages. Page 3 is "Exterior and interior dimensions" with an embedded raster drawing (2564x1813 JPEG, about 220 ppi), mm. Pages 1-2 are the spec table. | Front, rear, side (with seat/headroom lines), top/plan | Free, no login | BMW press material. Free for editorial/journalistic use under the PressClub terms. Use as a private modelling reference only and do not redistribute. | **No.** The layout differs (4 views including plan, front and rear on top). It is an **official BMW drawing**, so its dimension values are authoritative. | **Yes:** `references/bmw-xm-g09/drawings/bmw-press-2022-09-xm-specifications-with-dimension-drawing.pdf` (`file`: PDF 1.3, 3 pages; sha256 c9da68be...d718) |
| B | **BMW Group PressClub: "The new BMW 7 Series – Specifications"**, Media information 04/2022 (i7 xDrive60). https://www.press.bmwgroup.com/global/article/attachment/T0380173EN/568614 | i7 xDrive60 G70 (launch spec) | PDF, 9 pages per `pdfinfo` (`file` says 8). The last page is "Exterior and interior dimensions" with an embedded raster drawing (1667x2181, about 330 ppi), mm. | Front, rear, side (with headroom lines), top/plan | Free, no login | Same terms as A | Unknown, because the i7 DWG has no thumbnail. It is an official BMW drawing either way. | **Yes:** `references/bmw-i7-g70/drawings/bmw-press-2022-04-i7-xdrive60-specifications-with-dimension-drawing.pdf` (`file`: PDF 1.3; sha256 0016db4a...4fdb) |
| C | **Dimensions.com: BMW 7 Series / i7 (G70)**. https://www.dimensions.com/element/bmw-7-series-i7-g70-7th-gen. SVG: https://cdn.prod.website-files.com/5b44edefca321a1e2d0c2aa6/67084b105ce2cc14a8b7ce76_Dimensions-Transport-Luxury-Sedans-BMW-7-Series-i7-Dimensions.svg | i7 G70 | **SVG vector**, 1000x650. CAD-derived layers (`2D$AG-OUTLINE`, `2D$AG-DETAILS`, `N-DIMENSIONS`). Dimension text is outlined to paths, not live text. The site also offers DWG/JPG downloads behind its account/Pro flow (not tested). | Side, front, rear, plan | SVG free from the CDN with no login. DWG download needs an account or Pro (not verified). | Free licence for **non-commercial** use only. **Attribution and a backlink are required.** No redistribution, no resale of derivatives, no AI-training use. Commercial use needs written consent. | Probably not the same file: dimensions are rounded to cm (322 cm wheelbase). Could be the same family as ours. Unverified. | **Yes:** `references/bmw-i7-g70/drawings/dimensions-com-bmw-i7-g70-4view-dimensions.svg` (`file`: SVG; no scripts; sha256 8ea06126...e6c8) |
| D | **Dimensions.com: BMW XM (G09)**. https://www.dimensions.com/element/bmw-xm-g09. SVG: https://cdn.prod.website-files.com/5b44edefca321a1e2d0c2aa6/66994e4c39b1120c200d4dfb_Dimensions-Transport-Full-Size-SUVs-BMW-XM-Dimensions.svg | XM G09 | SVG vector, 1000x675, same layer scheme as C | Side, front, rear, plan | Same as C | Same as C | **No.** It has a plan view; ours does not. Rounded cm values (310 cm wheelbase, 511 cm length). | **Yes:** `references/bmw-xm-g09/drawings/dimensions-com-bmw-xm-g09-4view-dimensions.svg` (`file`: SVG; no scripts; sha256 9f8d3e83...d37b) |
| E | **the-blueprints.com: BMW i7 vector drawing** (2022-present). https://the-blueprints.com/vectordrawings/show/24058/bmw_i7 | i7 G70 | AI, EPS, PDF, SVG, **DWG, DXF** (all formats included in one purchase), 1:25, mm, layered (body colour, windows, headlights, wheels) | Front, top, rear, side | **Paid**: $25 / 13 credits; account needed to buy | Site "royalty free illustrations licence" (not reviewed in detail) | Unknown | No (paid) |
| F | **the-blueprints.com: BMW i7 M70** (2023-present). https://the-blueprints.com/vectordrawings/show/25966/bmw_i7_m70 | i7 M70 | Same as E | Front, top, rear, side | Paid: about €22 / 13 credits | Same as E | Unknown | No |
| G | **the-blueprints.com: BMW XM** (2022-present). https://the-blueprints.com/vectordrawings/show/24707/bmw_xm (preview: https://www.the-blueprints.com/modules/vectordrawings/preview/24707-mid.jpg) | XM G09 | Same as E (DWG + DXF included) | Front, top, rear, side | Paid: $25 / 13 credits | Same as E | Probably not, since it has 4 views and ours has 3 | No |
| H | 3dcadbrowser.com: BMW i7 (2024) / i7 M70 3D models. https://3dcadbrowser.com/3d-model/bmw-i7-2024 | i7 | 3D mesh (various, incl. DWG/DXF of the mesh) | 3D, not a 2D drawing | Account; "free with uploads" or paid | Site licence | No | No |
| I | getoutlines.com: BMW index. https://getoutlines.com/car-vector-drawings/bmw | none for i7/XM | Raster/vector | None for these models; custom order only | Paid custom order | n/a | n/a | No |
| J | cadforum.cz, designscad.com, blocks.draftsperson.net, dwgmodels.com | no i7 or XM found | DWG blocks for other BMWs (X7, 7 Series older generations, X5/X6) | n/a | Free, some need registration | Varies | n/a | No. A dwgmodels.com site search for "BMW XM" and "BMW i7" returned no results. |
| K | Spec-only (no drawing): BMW UK technical data page https://www.bmw.co.uk/en/all-models/m-models/xm/2022/bmw-xm-technical-data.html; vehiclesizes.com https://www.vehiclesizes.com/cars/bmw/xm/xm-g09-suv-2023/combined-view; carexpert.com.au i7 dimensions | both | HTML | none | Free | n/a | n/a | No |

Not found: there was no hit for either car on carblueprints.info, outlines.com, smcars or drawingdatabase. No free DXF exists for either car. DXF is available only in the paid the-blueprints.com bundles (E/F/G).

### 1.3 Key official dimensions from the BMW press PDFs (A and B)

These are for cross-checking the DWGs. Values were read from the PDF spec tables and drawings and are official (provenance `public_spec`).

| Value (mm) | i7 xDrive60 (04/2022) | XM (09/2022) |
|---|---|---|
| Length / width / height (unladen) | 5391 / 1950 / 1544 | 5110 / 2005 / 1755 |
| Wheelbase | 3215 | 3105 |
| Front / rear overhang (drawing) | 982 / 1194 | 915 / 1090 |
| Track front / rear: spec table | 1714 / 1735 | 1726 / 1690 |
| Track front / rear: drawing | 1663 / 1683 (**differs from the table**; probably measured at a different reference such as tyre inner faces, or a different wheel spec. Flag before use) | 1726 / 1690 |
| Width incl. mirrors (drawing) | 2192 | 2235 |
| Ground clearance | 136 | 220 |
| Interior headroom (drawing) | 1010 front / 981 rear | 1027 / 986 (approx., read from drawing) |

The i7 xDrive60 is the launch spec. A 04/2026 sheet for the i7 50 xDrive (LCI) reportedly gives 5395 / 1950 / 1550 mm, so the facelift dimensions differ slightly. Use the variant that matches the DWG.

### 1.4 Local DWG converter availability (checked with `which` and dnf/flatpak queries; nothing installed)

| Tool | Installed? | Installable? | Notes |
|---|---|---|---|
| ODA File Converter (`ODAFileConverter`) | No | Not in Fedora repos. Free download (RPM/AppImage) from opendesign.com; may need an ODA account. | Best DWG to DXF / older-DWG converter. Handles AC1032 to AC1021/AC1024/DXF. Command line: `ODAFileConverter in out ACAD2007 DXF 0 1`. ezdxf's `odafc` add-on wraps it. |
| libredwg `dwg2dxf` / `dwgread` | No | **Not packaged** in Fedora 44 repos (no `libredwg` match). Build from source or use the toolkit's libredwg-WASM. | Supports AC1021 well. AC1032 support is partial or experimental. |
| libdxfrw `dwg2dxf` | No | **Yes:** `libdxfrw` 1.1.0-0.11.rc1 (fedora) ships `/usr/bin/dwg2dxf` | Reads DWG R14 through about 2018 (best-effort; AC1032 may be partial). Lightweight first try. |
| LibreCAD | No | **Yes:** dnf `librecad` 2.2.1.2; flathub `org.librecad.librecad` 2.2.1.5 | Opens DWG via libdxfrw (same limits) and saves DXF from the GUI. No DWG CLI (`librecad dxf2pdf` handles DXF only). |
| QCAD | No | Yes: dnf `qcad` 3.32.6 | The community edition has **no DWG import** (that needs the QCAD Pro/Teigha plugin). DXF only. |
| FreeCAD | No | Flathub `org.freecad.FreeCAD` 1.1.4 | DWG import needs ODA File Converter or LibreDWG anyway. |
| Python `ezdxf` | No (module missing) | pip | Reads DXF only. DWG needs the ODA add-on. |
| `dwgrep` (dnf) | n/a | yes | **Not a DWG tool.** It is a DWARF debug-info grep. Ignore it. |
| ImageMagick (`magick`), poppler (`pdftoppm`, `pdfimages`) | **Yes** | n/a | Can rasterise the SVGs and extract the drawing images from the press PDFs. |

**Recommendation:** for the XM AC1032 file, try `dnf install libdxfrw` and `dwg2dxf` first; if output is partial, use ODA File Converter (DWG2018 to DXF or ACAD2007). The press-PDF drawings (A/B) and the Dimensions.com SVGs (C/D) work without any conversion. The SVGs can be turned into DXF via Inkscape or a small SVG-to-polyline script, and need scaling (no explicit units).

---

## 2. BMW exterior paints

### 2.1 Finish mapping to the toolkit's 7 finishes

| BMW finish type | Toolkit finish | Rationale |
|---|---|---|
| Non-metallic / solid ("uni") | `gloss` | No flake; clearcoat gloss |
| Metallic (standard) | `metallic` | Aluminium flake |
| Metallic with mica / tri-coat white / "effect" (Mineral White, Sophisto Grey brilliant effect, Sparkling Copper Grey, Cape York Green effect) | `pearlescent` (whites, effect) or `metallic` (dark greys) | Interference pigment; shown per row |
| BMW Individual metallic | `metallic` (deep reds/blues may use `candy`) | Extra-depth multi-layer metallic |
| BMW Individual **Frozen** (matte metallic) | `satin` | BMW "Frozen" is a matte-metallic clearcoat with a slight sheen. Use `matte` only for flat looks. |
| Two-tone / dual-finish | Two zones, each with its own finish | Upper and lower body separated by a hand-painted coachline. Dual-finish means Frozen (`satin`) on one zone and gloss metallic (`metallic`) on the other in the same or a related hue. |
| `iridescent` | (not used) | No BMW G70/G09 paint is a true colour-shift paint |

Code columns: **PS** = PaintScratch, **AT** = AutomotiveTouchup (several codes = BMW paint code plus Individual/aftermarket variants). Codes are retailer data, not BMW-official. Flags mark disagreements.

### 2.2 BMW i7 (G70), 2023-2026 MY (plus announced 2027 LCI items, flagged)

| Official name | Code(s) | BMW finish type | Toolkit finish | Approx. hex (est. from photos) | Availability / notes | Source(s) |
|---|---|---|---|---|---|---|
| Alpine White (III) | 300 | Non-metallic | gloss | `#F2F3F1` | All MY | AT 2024 i7; PS 2023 i7; carwow UK ("Alpine white, Solid") |
| Black Sapphire metallic | 475 | Metallic | metallic | `#0E0F12` | All MY | AT, PS, carwow |
| Carbon Black metallic | 416 | Metallic (blue-black flake) | metallic | `#11151D` | All MY | AT, PS, carwow |
| Mineral White metallic | A96 | Metallic tri-coat (pearl) | pearlescent | `#E5E6E2` | All MY | AT ("Mineral White Pearl"), PS ("Mineral White Metallic Tricoat"), carwow |
| Brooklyn Grey metallic | C4P | Metallic | metallic | `#9DA2A5` | All MY | AT, PS, carwow |
| Oxide Grey (II) metallic | C4A / X1A | Metallic (BMW Individual on some markets) | metallic | `#5E615E` | Free in UK (carwow); US site says "Oxide Grey II" | AT ("Oxidgrau II", C4A/X1A), PS (X1A), carwow, bmwusa two-tone page |
| Sophisto Grey brilliant effect metallic | A90 (PS) | Metallic (effect) | metallic | `#3D4146` | UK 7 Series no-cost palette. **Flag:** AT labels A90 "Dark Graphite" (code collision with an older colour). | PS 2023 i7; bmwblog UK 7 Series palette |
| Sparkling Copper Grey metallic | C55 | Metallic (effect) | pearlescent | `#6C6058` | UK no-cost palette | AT ("Sparkling Copper Gray Pearl"), PS ("Sparkling Copper Effect") |
| Space Silver metallic | C67 (PS, AT) | Metallic | metallic | `#A8ABAE` | Seen on 2025 US inventory. **Flag:** AT lists C67/C6B as "Spacesilber"; PS calls it "Space Silver Effect". | AT, PS, dealer listings |
| Vancouver Green metallic | ? | Metallic (likely BMW Individual) | metallic | `#2D3C34` (**uncertain**) | carwow UK lists it as a free single colour and in two-tone. **Unverified** on BMW sites; no code found. | carwow UK; bmwblog 2026 two-tone list |
| BMW Individual Tanzanite Blue (II) metallic | C3Z / C4S / X10 | BMW Individual metallic | metallic | `#1D2240` | US $1,950 at launch; UK £1,100-2,100 | AT ("Tanzanite Blue II", C3Z/C4S/X10), PS (X10), bmwblog, carwow |
| BMW Individual Dravit Grey metallic | C36 | BMW Individual metallic | metallic | `#5B5951` | US $1,950 at launch | AT ("Dravitgrau"), PS ("Dravite Grey Tricoat" C36), carwow |
| BMW Individual Aventurine Red (III) metallic | X1C / X15 (C57) | BMW Individual metallic | metallic (or `candy` for a deep-red look) | `#4B0F18` | **Flag:** PS says X15, AT lists 490/C57/X15/X1C | AT, PS, bmwblog, carwow |
| BMW Individual Frozen Pure Grey metallic | C5A / X1F | Frozen | satin | `#8C8F91` | Launch (2023) Frozen option, US $5,000 | AT, PS, bmwblog media launch |
| BMW Individual Frozen Deep Grey metallic | P7X / C64 | Frozen | satin | `#4B4E50` | Launch Frozen option | AT, PS, bmwblog, carwow |
| BMW Individual Frozen Tanzanite Blue (III) metallic | X1G / C7Y / P96 | Frozen | satin | `#1F253F` | From 03/2023 (all 7 Series incl. i7) | AT, PS 2025, bmwblog 2023-01-25, carwow |
| BMW Individual Frozen Space Silver metallic | ? | Frozen | satin | `#A2A5A8` | carwow UK lists it now. bmwblog describes it as a **2027 MY LCI** highlight. **Flag** the MY range. | carwow UK; bmwblog 2026-06-10 |
| BMW Individual Frozen Black metallic | ? | Frozen | satin | `#1A1B1E` | Only in the dual-finish with Black Sapphire, **from 11/2026** (US/UK) | bmwusa i7 exterior page (via search); bmw.co.uk two-tone page |
| BMW Individual Liquid Copper metallic | ? | BMW Individual metallic | metallic | `#8B5434` | i7 M70 premiere two-tone (lower) with Sapphire Black upper. Single-colour availability **unverified**. | concorsodeleganzavilladeste.com (BMW press text); collisionrepairmag.com |
| BMW Individual "paint to sample" (500+ colours / 130 Individual) | n/a | varies | varies | n/a | Special order | bmwblog 2026-06-10 |

**Two-tone / dual-finish combinations (i7).** Convention: first colour = upper body, second = lower body, separated by a coachline. That is BMW's usual pattern, but **verify the upper/lower split per combination against photos**. Price: €12,000 DE / $12,000 US / up to £12,300 UK.

| Combination | Type | Toolkit finishes (upper / lower) | Period | Source |
|---|---|---|---|---|
| Black Sapphire / Aventurine Red | Two-tone | metallic / metallic | 2023+ | carwow UK; bmwblog (i7 Alpine Experience) |
| Black Sapphire / Dravit Grey | Two-tone | metallic / metallic | 2023+ | carwow UK |
| Black Sapphire / Oxide Grey | Two-tone | metallic / metallic | 2023+ | carwow UK |
| Black Sapphire / Tanzanite Blue | Two-tone | metallic / metallic | 2023+ | carwow UK |
| Black Sapphire / Vancouver Green | Two-tone | metallic / metallic | (unverified) | carwow UK |
| Oxide Grey / Black Sapphire | Two-tone | metallic / metallic | 2023+ | carwow UK |
| Oxide Grey / Aventurine Red | Two-tone | metallic / metallic | 2023+ | carwow UK (search snippet) |
| Oxide Grey (II) / Dravit Grey | Two-tone | metallic / metallic | current | carwow UK; bmwusa; bmw.co.uk |
| Sapphire Black / Liquid Copper | Two-tone (M70 launch car) | metallic / metallic | 2023+ | BMW press text via concorsodeleganzavilladeste.com |
| Tanzanite Blue dual-finish (Frozen Tanzanite Blue III lower + Tanzanite Blue II gloss upper) | Dual-finish | metallic / satin | current UK (£1,800) | carwow UK; bimmertoday |
| Frozen Space Silver / Frozen Tanzanite Blue III | Two-tone | satin / satin | from 11/2026 | bmwusa; bmw.co.uk; bmwblog |
| Black Sapphire / Frozen Black | Dual-finish | metallic (upper) / satin (lower) | from 11/2026 | bmwusa; bmw.co.uk |
| Space Silver with Black Sapphire, Aventurine Red III, Tanzanite Blue II, or Vancouver Green; Frozen Space Silver dual-finish with Space Silver | Two-tone / dual-finish | metallic / metallic (or satin) | announced fall 2026 (LCI, 2027 MY). **Flag:** BMWBlog's list of 8 conflicts with the US/UK site lists. | bmwblog (2026 two-tone article, via search) |

**i7 count:** 19 single colours (17 named plus Frozen Space Silver and Frozen Black, which are 2026+), plus about 13 named two-tone/dual-finish combinations. For 2023-2026 MY only: about 17 single colours.

### 2.3 BMW XM (G09), incl. XM Label Red and XM Label

| Official name | Code(s) | BMW finish type | Toolkit finish | Approx. hex (est. from photos) | Model / availability | Source(s) |
|---|---|---|---|---|---|---|
| Carbon Black metallic | 416 | Metallic | metallic | `#11151D` | XM launch palette (no cost) | bmwblog (launch 7 colours); AT; PS |
| Mineral White metallic | A96 | Metallic tri-coat | pearlescent | `#E5E6E2` | Launch | bmwblog; AT; PS |
| Marina Bay Blue metallic | C1K | Metallic | metallic | `#1F4C8F` | Launch | bmwblog 2022-10-04; AT; PS |
| Dravit Grey metallic | C36 | Metallic (Individual on other models; no cost on XM) | metallic | `#5B5951` | Launch | bmwblog; AT; PS |
| Toronto Red metallic | C3G | Metallic | metallic (or `candy`) | `#8B1A22` | Launch. Also the accent colour on the XM Label Red. | bmwblog; AT; PS; BMW PressClub (Label Red) |
| Cape York Green metallic | C5Y (AT also C4L) | Metallic (PS: "Grün Effect") | metallic | `#2E3A31` | Launch. **Flag:** AT groups C4L/C5Y with "Sage Green"; PS says C5Y. | bmwblog; AT; PS |
| Black Sapphire metallic | 475 | Metallic | metallic | `#0E0F12` | Launch | bmwblog; AT; PS |
| Brooklyn Grey metallic | C4P | Metallic | metallic | `#9DA2A5` | XM Label Red launch colour (BMW press), later all XM | BMW PressClub "The BMW XM Label Red"; bmwblog 2024-05-28; AT |
| BMW Individual Isle of Man Green metallic | C4G | Metallic | metallic | `#0E5B3F` | Label Red from summer 2024; all XM/Label from 2025 MY | bmwblog 2024-05-28; AT; PS |
| BMW Individual São Paulo Yellow | C4H | **Flag:** BMWBlog calls it "metallic"; on M3/M4 it is non-metallic | gloss (if non-metallic) / metallic | `#F2C200` | Label Red from summer 2024; 2025 MY | bmwblog 2024-05-28; AT; PS |
| BMW Individual Urban Green | P9P / A04 | Non-metallic | gloss | `#4E5B3C` | From 04/2023 | bmwblog 2023-02-20; AT 2024 XM |
| BMW Individual Petrol Mica metallic | P9M / 305 | Metallic (mica) | metallic | `#1E3A45` | From 04/2023 | bmwblog 2023-02-20; AT 2024 XM |
| BMW Individual Anglesey Green metallic | ? | Metallic | metallic | `#28402F` | From 04/2023. No code found. | bmwblog 2023-02-20 |
| BMW Individual Sepia metallic | P9N / 474 | Metallic | metallic | `#4A3427` | From 04/2023 | bmwblog 2023-02-20; AT 2024 XM |
| BMW Individual Frozen Carbon Black metallic | ? | Frozen | satin | `#1B2029` | **XM Label Red Edition** (500 units) body colour, with Toronto Red accents | BMW PressClub "The BMW XM Label Red" (T0413648EN) |
| BMW Individual Frozen Black metallic | ? | Frozen | satin | `#1A1B1E` | US Label Red configurator (secondhand); XM Label 2026 | Yahoo Autos / Autoblog on the Label Red configurator (snippet; page now 404); BMW Malaysia 24 Apr 2026 |
| BMW Individual Frozen Tanzanite Blue metallic | ? | Frozen | satin | `#1F253F` | XM Label 2026 (UK, MY) | BMW Malaysia 2026 release (via search); bmwblog; motor1 |
| BMW Individual Frozen Marina Bay Blue metallic | ? | Frozen | satin | `#24416C` | XM Label 2026. **Only Malaysian sources.** | BMW Malaysia 2026 release (via search) |
| BMW Individual Frozen Brilliant White metallic | ? | Frozen | satin | `#E6E7E3` | XM Label 2026. **Only Malaysian sources.** | same |
| BMW Individual Frozen Tulum Blue metallic | ? | Frozen | satin | `#2F6C86` | **Unverified:** secondhand snippet of the US Label Red configurator | Yahoo Autos (snippet) |
| BMW Individual Melbourne Red metallic | ? | Metallic | metallic (or `candy`) | `#6E1016` | **Unverified**, same source | Yahoo Autos (snippet) |
| BMW Individual Grigio Telesto | ? | Non-metallic | gloss | `#8D9090` | **Unverified**, same source | Yahoo Autos (snippet) |
| BMW Individual Ruby Black metallic | ? | Metallic | metallic | `#2A1016` | **Unverified**, same source | Yahoo Autos (snippet) |

**XM accent and colour notes**
- The XM Label Red has a Toronto Red metallic accent band around the side-window frames (black also available), red badges and wheel inserts, and a gloss-black kidney surround and diffuser. The Label Red *Edition* has a Toronto Red kidney surround and diffuser insert.
- These are trim-zone colours for the model, not body paints.
- No two-tone body paint is offered on the XM.
- The Japan-only "Frozen-Style Edition" (44 units) exists; its exact paint was not confirmed.

**XM count:** 14 confirmed single colours (8 standard/launch-era plus 6 Individual, including Frozen Carbon Black and Frozen Black), 3 more Frozen colours from 2026 sources (2 of them Malaysia-only), and 4 unverified Individual colours from one secondhand configurator snippet. Total 21 listed.

### 2.4 Uncertainties / to verify

1. **No BMW-official hex/sRGB exists.** Every hex above is an estimate from photos. Calibrate against `references/<id>/photos/` under neutral light. For Frozen colours, match the diffuse base, not the highlights.
2. **Paint codes come from touch-up retailers** (PaintScratch, AutomotiveTouchup) and conflict in places: Aventurine Red X15 vs X1C, A90 Sophisto vs "Dark Graphite", Cape York C5Y vs C4L, Space Silver C67. Their 2026 pages also mix in generic Individual paint-to-sample colours (Cinnabar, Miami Blue, Nardo Grey, British Racing Green), which were excluded here.
3. The **BMW configurators** (bmwusa.com, bmw.co.uk) timed out or blocked automated fetches. US/UK two-tone details come from search-result summaries of those pages. Confirm in a browser.
4. **Vancouver Green** (i7) and the **Frozen Tulum Blue / Melbourne Red / Grigio Telesto / Ruby Black** (XM Label Red US configurator) entries each have only one secondary source.
5. **Two-tone upper/lower order** is inferred from BMW's naming convention and the M70 and Alpine Experience photos. Check each combination against photos.
6. **Market and MY drift:** palettes differ between US, UK, DE and MY, and BMW changed lists for the 2025 MY (XM) and the 2027 MY LCI (i7). Frozen Space Silver, Frozen Black dual-finish, and the eight new two-tones are LCI-era.

### 2.5 Source URLs

- carwow UK i7 colours: https://www.carwow.co.uk/bmw/i7/colours
- PaintScratch i7 / XM by MY: https://www.paintscratch.com/touch_up_paint/BMW/2023-BMW-i7.html (also -2024, -2025, -2026; and `...-BMW-XM.html`)
- AutomotiveTouchup: https://www.automotivetouchup.com/touch-up-paint/bmw/2024/i7/ , https://www.automotivetouchup.com/touch-up-paint/bmw/2025/i7/ , https://www.automotivetouchup.com/touch-up-paint/bmw/2024/xm/ , https://www.automotivetouchup.com/touch-up-paint/bmw/2025/xm/
- BMW USA i7 exterior (two-tone): https://www.bmwusa.com/vehicles/7-series/sedan/bmw-i7-sedan/bmw-i7-sedan-exterior.html
- BMW UK i7 two-tone: https://www.bmw.co.uk/en/all-models/7-series/saloon/bmw-i7-saloon/i7-g70-bev-exterior-twotone.html
- BMW PressClub, XM Label Red: https://press.bmwgroup.com/ireland/article/detail/T0413648EN/the-bmw-xm-label-red
- BMW Malaysia, XM Label 2026: https://www.bmw.com.my/en/topics/discover/news/2026-news/The-BMW-XM-Label.html
- bmwblog: XM launch/Individual colours https://www.bmwblog.com/2023/02/20/2023-bmw-xm-urban-green-petrol-mica-sepia-individual-colors ; 2025 XM colours https://www.bmwblog.com/2024/05/28/2025-bmw-xm-gets-new-colors-and-upholsteries/ ; Marina Bay Blue https://www.bmwblog.com/2022/10/04/2023-bmw-xm-marina-bay-blue/ ; 7 Series Frozen Tanzanite Blue https://www.bmwblog.com/2023/01/25/2023-bmw-7-series-individual-frozen-tanzanite-blue/ ; i7 media launch https://www.bmwblog.com/?p=443718 ; 2027 i7 Frozen Space Silver https://www.bmwblog.com/2026/06/10/2027-bmw-i7-matte-silver-paint/ ; i7 M70 Frozen Tanzanite Blue https://www.bmwblog.com/2023/04/19/bmw-i7-m70-frozen-tanzanite-blue-auto-shanghai
- i7 M70 Liquid Copper two-tone: https://www.concorsodeleganzavilladeste.com/cars/the-most-powerful-all-electric-bmw-model-the-bmw-i7-m70-xdrive/ ; https://www.collisionrepairmag.com/news/collision-repair/article/15731217/cold-contrasts-bmw-unveils-twotone-coppersapphire-black-i7-m70-at-auto-shanghai
- XM Label Red configurator (secondhand; page now 404): https://autos.yahoo.com/2024-bmw-xm-label-red-155100933.html
