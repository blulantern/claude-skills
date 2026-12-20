# Divi export: Theme Builder and page layouts as JSON

The default WordPress hand-off for a Template Explorer. Every direction can be exported
as Divi JSON from an **Export to Divi** panel in the explorer, and as a full set of files
from a batch script. When access levels are on (see `access-levels.md`), the panel is
**admin-only**.

Use this whenever the client's site runs Divi, the user mentions Divi, Theme Builder,
"import into WordPress", or asks for JSON layouts. For a non-Divi WordPress build, use
`wordpress-export.md` instead (or as well).

## Contents
- Two file kinds, and why both exist
- Regions: categorize every section as header, body or footer
- Navigation, the WordPress way
- The export panel (options, "In this file", import steps)
- JSON shapes (page layout, Theme Builder pack)
- Writing the shortcodes (one module per file, `kit(t)` helpers)
- Divi 5 conversion pitfalls (read before writing any row)
- Images, file names, downloads, batch script
- Verify before delivering

## Two file kinds, and why both exist

| Kind | `context` | Imported from | Use it for |
|---|---|---|---|
| **Page layout** | `et_builder` | a page, in the Divi Builder: Portability icon (up/down arrows) > Import | one page, either **standalone** (header + body + footer, on the Blank Page template) or **body only** (inside Theme Builder's header and footer) |
| **Theme Builder pack** | `et_theme_builder` | Divi > Theme Builder: Portability icon > Import | a template with a header layout, a footer layout and a body layout, each switchable on or off |

Divi rejects each kind on the other's import screen (a red X, with no explanation). When a
user says "the import does not work", check first which screen they used for which file.
Name files so the kind is obvious (`..._page-...json`, `..._theme-builder-...json`) and say
in the panel which screen to use.

Always build **Divi 4 shortcodes** (`_builder_version` such as `4.27.4`). Divi 4 imports
them directly, and Divi 5 converts them to native blocks on import through its backward
compatibility layer. Divi 5's own block JSON is undocumented and brittle; do not hand-write it.

## Regions: categorize every section first

Before writing any Divi code, give every section in the site a region. One table drives
the explorer, the export panel and the export itself, so they can never disagree.

```js
// data.js
export const REGIONS = { header: "Header", body: "Body", footer: "Footer" };
export const SECTIONS = {
  notice:   { region: "header", label: "Notice bar" },
  nav:      { region: "header", label: "Navigation" },
  hero:     { region: "body",   label: "Hero",                 anchor: "hero" },
  pagehead: { region: "body",   label: "Page heading",         anchor: "page-heading" },
  services: { region: "body",   label: "Services",             anchor: "services" },
  faq:      { region: "body",   label: "Questions",            anchor: "faq" },
  contact:  { region: "body",   label: "Book a consultation",  anchor: "contact" },
  footer:   { region: "footer", label: "Footer" },
};
// Every page of both site layouts, with its WordPress slug and body sections in order.
export const SITE_PAGES = {
  landing:  { label: "Landing page", slug: "",         body: ["hero", "services", "faq", "contact"] },
  home:     { label: "Home",         slug: "",         body: ["hero", "services", "contact"] },
  services: { label: "Services",     slug: "services", body: ["pagehead", "services", "contact"] },
  faq:      { label: "FAQ",          slug: "faq",      body: ["faq", "contact"] },
};
export const MULTI_PAGES = ["home", "services", "faq"];
// In the multi-page site, the page that holds each section (for links)
export const SECTION_PAGE = { hero: "home", services: "services", faq: "faq", contact: "home" };
```

The export assembles a page as `{ header, body, footer }` strings and **throws if a section
is used in the wrong region**, so a mistake fails loudly instead of shipping a footer inside
a body layout:

```js
export function diviRegions(t, src, { page = "landing", scope = "page", ...opts } = {}) {
  const x = context(t, src, { page, scope, ...opts });
  const keys = { header: ["notice", "nav"], body: SITE_PAGES[page].body, footer: ["footer"] };
  for (const [region, list] of Object.entries(keys))
    for (const key of list) if (SECTIONS[key].region !== region) throw new Error(`${key} is not a ${region} section`);
  return Object.fromEntries(Object.entries(keys).map(([r, list]) => [r, floor(t, list.map((k) => BUILDERS[k](x)).join(""))]));
}
```

`BUILDERS` is `{ ...HEADER, ...BODY, ...FOOTER }`: one builder function per section key,
grouped by region in the source so the categorization is visible in the code.

## Navigation, the WordPress way

Define navigation once and read it in both the explorer's header/footer and the export.

```js
// A target is a section key, "page:<key>" or a full URL (https:, mailto:)
export const NAV = {
  header: {
    one:   [["Services", "services"], ["FAQ", "faq"], ["Contact", "contact"]],   // one-page: sections
    multi: [["Services", "page:services"], ["FAQ", "page:faq"]],                // multi-page: pages
  },
  footer: [
    ["Firm",    [["Services", "services"], ["FAQ", "faq"]]],
    ["Contact", [["Book a consultation", "contact"], ["Email us", "mailto:office@example.com"]]],
  ],
};
```

Rules, matching how WordPress sites are normally built:

- **Header menu = the Primary Menu.** Use a Divi **Menu module with no `menu_id`**. Divi
  then renders the theme location `primary-menu`, so the client edits the menu in
  Appearance > Menus, gets current-page highlighting and the mobile hamburger for free.
  Do not hard-code header links as text.
- **Site title links home** (`/`).
- **Footer = fixed link columns** (Text modules) plus outside links and the copyright line.
  Use flexbox-style columns, never a grid that wraps unevenly.
- **Link resolution depends on site layout and scope:**

```js
export function navHref(target, { site = "one", scope = "page" } = {}) {
  if (/^(https?:|mailto:)/.test(target)) return target;
  const pageUrl = (p) => (SITE_PAGES[p].slug ? `/${SITE_PAGES[p].slug}/` : "/");
  if (target.startsWith("page:")) return pageUrl(target.slice(5));
  const anchor = SECTIONS[target].anchor;
  // one-page site: a standalone page links in-page (#a); a Theme Builder header/footer is on
  // every page, so it links to the front page (/#a)
  if (site === "one") return `${scope === "site" ? "/" : ""}#${anchor}`;
  // multi-page site: the section's page, plus #anchor unless the section opens that page
  const host = SECTION_PAGE[target];
  const top = SITE_PAGES[host].body.filter((k) => k !== "pagehead")[0] === target;
  return pageUrl(host) + (top ? "" : `#${anchor}`);
}
```

Every body section gets `module_id` = its anchor, so these links land. External links get
`target="_blank" rel="noopener"`; `mailto:` and `#` links do not.

## The export panel

A dialog opened from **Export to Divi** in the toolbar. It exports the direction currently
on screen, with the current color edits, notice bar text and section switches (for example
endorsements off).

| Control | Options | Notes |
|---|---|---|
| Export | Page layout / Theme Builder | the two file kinds |
| Site | One-page landing / Multi-page site | starts on the layout being previewed |
| Page (page layout, multi-page) | each page, with its slug | |
| Page content (page layout) | **Standalone page** / **Body only** | standalone = header + body + footer for the Blank Page template; body only = sits inside the Theme Builder header and footer |
| Template parts (Theme Builder) | Header on/off, Footer on/off | |
| Body (Theme Builder) | **Landing design** (one-page only) / **Each page's own content** / **Off** | "own content" is a Post Content module, so every page shows its body-only import |

Also in the panel, in this order:

1. **In this file**: one line per region (Header, Body, Footer) listing the section labels
   the file carries, or "off (theme's own)" / "from Theme Builder". Built from `SECTIONS`.
2. **Download (.json)** with images embedded, disabled with a message when every part is
   off. **Copy JSON (without images)** as a quick alternative.
3. **Import into Divi**: numbered steps that change with the options (see below).
4. **Primary Menu items**: the menu labels and URLs to create (from `NAV.header` and
   `navHref(..., { scope: "site" })`), shown whenever the file carries a header.
5. A note: "Built in the classic Divi layout format, which Divi 5 converts on import."

Import steps to generate:

- **Standalone page:** create the page (with its slug) on the **Blank Page** template; open
  it in the Divi Builder > Portability > Import the file; create the Primary Menu; check fonts.
- **Body only:** import the Theme Builder file with header + footer and Body "Each page's own
  content" first; create the page with the **Default Template** (homepage: Settings > Reading);
  Portability > Import its body file; repeat per page.
- **Theme Builder, landing body:** Divi > Theme Builder > Portability > Import with *Override
  Existing Default Website Template* **off**; the template arrives unassigned, so assign it to
  the homepage.
- **Theme Builder, own content or off:** import with Override **on** to use it site-wide.
- Always: "If the menu shows as a bulleted list, clear Divi's static CSS (Divi > Theme
  Options > Builder > Advanced > Static CSS File Generation > Clear)."

Recommended multi-page setup to put in the README: Theme Builder file (header + own
content + footer, Override on), then each page's body-only file. One-page setup: Theme
Builder file with the landing body assigned to the homepage, and a Primary Menu of Custom
Links to `/#anchor`.

## JSON shapes

```js
// Page layout. images: { [url]: base64 }; embed only the images the content uses.
function pageLayout(content, images) {
  const imgs = {};
  if (images) for (const [url, b64] of Object.entries(images))
    if (b64 && content.includes(url)) imgs[url] = { encoded: b64, url };
  return { context: "et_builder", data: { 1: content }, presets: [], global_colors: [], images: imgs, thumbnails: [] };
}

// Theme Builder pack. parts: { header?, body?, footer? }, each a page layout.
// A missing header/footer is switched off (override: true, id 0); a missing body leaves the page's own.
export function diviTemplate(parts, title, { isDefault = false } = {}) {
  const TYPES = { header: "et_header_layout", body: "et_body_layout", footer: "et_footer_layout" };
  const layouts = {}, slots = {}; let id = 0;
  for (const region of ["header", "body", "footer"]) {
    const part = parts[region];
    if (!part) { slots[region] = { id: 0, enabled: region === "body", override: region !== "body", global: false }; continue; }
    id += 1;
    slots[region] = { id, enabled: true, override: true, global: false };
    layouts[id] = {
      context: "et_builder", data: { [id]: Object.values(part.data)[0] }, images: part.images, thumbnails: [],
      post_title: `${title}: ${region[0].toUpperCase() + region.slice(1)}`, post_type: TYPES[region], post_status: "publish",
      post_meta: [{ key: "_et_pb_use_builder", value: "on" }], theme_builder: { is_global: false },
    };
  }
  return {
    context: "et_theme_builder",
    templates: [{ id: 0, default: isDefault, enabled: true, title, autogenerated_title: false, layouts: slots, use_on: [], exclude_from: [] }],
    layouts, presets: [], global_colors: [], global_variables: [],
    has_default_template: isDefault, has_global_layouts: false,
  };
}

// "Each page's own content" body
const POST_CONTENT = sc("et_pb_section", { fb_built: "1", fullwidth: "on", admin_label: "Page content", custom_padding: "0px||0px||true|false" },
  sc("et_pb_fullwidth_post_content", { admin_label: "Post Content" }));
```

`isDefault` is true when the body is Post Content or off (a site-wide template), false for a
landing body (an assignable template). Theme Builder header/footer use `scope: "site"` for
links; a standalone page uses `scope: "page"`.

## Writing the shortcodes

Keep the whole export in one **pure JS module** (`src/divi.js`, no JSX, no DOM) so the
explorer's panel and the Node batch script share it. Shape:

```js
const V = "4.27.4";
// Divi's own escaping for attribute values; plain HTML escaping for text content
const ea = (s) => String(s).replace(/\\/g, "%92").replace(/"/g, "%22").replace(/\[/g, "%91").replace(/\]/g, "%93");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\[/g, "&#91;").replace(/\]/g, "&#93;");
const attrs = (o) => Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => `${k}="${ea(v)}"`).join(" ");
const sc = (tag, o, inner = "") => `[${tag} ${attrs({ _builder_version: V, ...o })}]${inner}[/${tag}]`;
// Divi font string: family|weight|italic|uppercase|underline|smallcaps|strike|linecolor|linestyle
const font = (fam, w, upper) => `${fam}|${w}||${upper ? "on" : ""}|||||`;
```

A `kit(t)` per direction returns the helpers every builder uses, all reading the direction's
tokens: `sec(bg, anchor, attrs, rows)`, `row(structure, cols, attrs)`, `col`, `text`, `card`,
`btn(color, align)`, `eyebrow`, `h1`, `h2`, `body(color, size)`, and section tone helpers so a
section's background follows the same tone map as the explorer.

Map explorer parts to native modules: buttons to `et_pb_button`, testimonials to
`et_pb_testimonial`, FAQ to `et_pb_toggle`, forms to `et_pb_contact_form` with
`et_pb_contact_field`s (email set to the client's office address), header menu to `et_pb_menu`,
images to `et_pb_image`. Give each module an `admin_label` (for example "Header: navigation",
"Footer links: Firm") so the client can find it in the Divi layers view.

Carry the explorer's rules into the export:

- **Accessibility floor:** post-process every builder's output so no `font-size:` or
  `*_size="Npx"` is under the direction's `minText` (16px). Colors go through the same
  `ensure()`/`inkOn()` contrast helpers as the explorer.
- **Responsive sizes:** set `_tablet` / `_phone` variants (with `_last_edited: "on|phone"`)
  for padding and type.
- **Big display titles:** Divi breaks long words to fit. Size the hero title per display font
  with CSS `min()` (for example `min(88px, 11.5vw)`), computed from the measured width of the
  longest word in that font, so it never splits. Divi 5 keeps `min()` through conversion.
  Fonts Divi does not list (check Divi's font list) fall back to a wider face; measure against
  the fallback too or name the font to upload.
- **Phone header:** keep title + menu button on one row (`display:flex;flex-wrap:nowrap`),
  hide the header CTA on tablet/phone (`disabled_on: "on|on|off"`), and give the menu module
  and its column `position:static` so the phone dropdown spans the header row.
- **Form fields on white cards** need a tinted background
  (`form_field_background_color`), or they are invisible.

## Divi 5 conversion pitfalls (read before writing any row)

Divi 5 converts shortcodes with `Conversion::maybeConvertContent`. A module or row with an
attribute it does not know stays a `divi/shortcode-module` (shown as an unconverted Divi 4
block, often rendered wrong). Known causes:

| Breaks conversion | Use instead |
|---|---|
| `row_alignment` on a row | `custom_css_main_element: "display:flex;flex-wrap:wrap;align-items:center;"` |
| `equalize_column_heights` on a row | `custom_css_main_element: "display:flex;flex-wrap:wrap;align-items:stretch;"` |
| invented attributes (for example `column_structure_vertical_alignment`) | only attributes Divi itself writes |
| `max_width` plus `module_alignment` on a row (pushes content flush left) | put `max_width` on the text module |

Other Divi facts that cost time:

- **Images dedupe by file name and content.** Every file must embed its own copies of the
  images it uses; do not rely on a previous import.
- **Dynamic assets cache:** if a page renders before its Theme Builder template is linked,
  Divi caches a module list without the menu, and the menu shows unstyled until the
  `_divi_dynamic_assets_*` post meta and the `et-cache/<id>` folder are cleared (or static CSS
  is cleared from Theme Options).
- **Uploads that fail with "Unable to write to filesystem"** on a self-hosted staging site
  usually mean Divi cannot reach `WP_Filesystem`; `define('FS_METHOD','direct')` in
  `wp-config.php` on staging fixes it.
- A browser driven by automation (Playwright) can swallow native file pickers, which looks
  like "clicking Import does nothing". Test imports in a normal browser window.

## Images, file names, downloads, batch script

- **Image URLs:** the layout references placeholder URLs on an example domain
  (`https://<client>.example/wp-content/uploads/<project>/<file>`); Divi uploads the embedded
  copies to the Media Library and rewrites the URLs on import.
- **Raster images only.** Embed JPEG/PNG/WebP. SVG photo placeholders from the explorer
  are not exported as images (WordPress refuses SVG uploads by default): leave an
  `et_pb_image` with an empty `src` and an `admin_label` naming the photo needed, or a
  tinted block with the same label.
- **Embed smaller copies** of large images (for example 640px wide for a cover shown at 320px)
  so files stay small; keep the copies beside the originals (and under `admin/` when the
  originals are admin-only).
- **File names:** `<project>-divi_<group>_<direction>_<what>.json`, where `<what>` is
  `page-<page>-standalone`, `page-<page>-body` or
  `theme-builder-<header>-<landing|page-content>-<footer>[-multipage]`.
- **Saving the file:** in a claude.ai artifact, files must go through the viewer's
  `downloads` capability (load `artifact-capabilities` and declare `downloads`); elsewhere a
  normal `<a download>` from a Blob URL. Report "saved", "cancelled", or a clear reason.

```js
const saveFile = async (filename, json) => {
  if (window.claude?.use) {
    const downloads = await window.claude.use("downloads").catch(() => null);
    if (!downloads) return "Downloads are not available in this view.";
    try { await downloads.save({ filename, data: json }); return "saved"; }
    catch (e) { return e?.code === "declined" ? "Download cancelled." : "The file could not be saved here."; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return "saved";
};
```

- **Batch script:** `node scripts/divi-batch.mjs [group ...]` imports the same `divi.js` and
  writes, per direction, into `dist/divi/<group>/<direction>/`: the two Theme Builder files
  (one-page: header + landing + footer; multi-page: header + page content + footer) and, in
  `pages/`, every page standalone and body only. Zip that folder as the ready-made hand-off.
  It reads the admin-side data (every direction), so it runs on a developer machine, not in
  the client bundle.

## Verify before delivering

1. **Structure:** every shortcode opens and closes, attributes parse, the JSON has the right
   `context`, and the in-app export equals the batch file for the same options.
2. **Regions:** a body-only file contains no header or footer sections; a Theme Builder pack
   has exactly the parts that were switched on; "Download" is disabled when all parts are off.
3. **Links:** every `navHref` result resolves (pages exist with those slugs; anchors exist as
   `module_id`s), in both site layouts and both scopes.
4. **Accessibility:** no size under `minText`; text and buttons reach 4.5:1 (3:1 for large
   headings) against their real backgrounds.
5. **Real import (when a Divi site is available):** import on staging, not production. Check
   that every section converts (no `divi/shortcode-module` blocks left), the Primary Menu
   renders with the current item highlighted, footer links resolve, no raw shortcodes show,
   and desktop and phone screenshots look right. Remove test pages, menus and templates after.
   If no Divi site was available, say the files were checked for structure only.
