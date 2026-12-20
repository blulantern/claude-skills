# WordPress Export: installable theme + companion plugin

How to turn a finished Template Explorer into real, zipped, installable WordPress
files. Use this in Phase 8 when the user asks to "download as a WordPress
template," "export to WordPress," or "manage the design in WordPress."

This is different from `wordpress-implementation-map.md`. That file maps the POC
to a theme a developer builds by hand over several weeks. This file produces a
working starter theme plus a companion plugin right now, as downloadable zips.

## Design goal

The explorer is one layout driven by many token sets. Reproduce that exactly:

- **One layout, many directions.** Write the layout once in `style.css` using CSS
  custom properties. Put every direction's token values in `assets/directions.css`,
  scoped to a body class (`.imw-dir-{slug}`). A Customizer control picks the active
  direction and the body class swaps the whole look. No duplicated templates.
- **Components map to editable content.** The companion plugin registers custom
  post types and ACF field groups so Work, Services, and Testimonials are managed
  in wp-admin, with demo-content fallbacks so a fresh install is never empty.

## File tree

```
{project}-wordpress/
├─ README.md                      install order + what-this-is/isn't
├─ {theme}/                       the theme (installable on its own)
│  ├─ style.css                   WP header + token-driven layout
│  ├─ theme.json                  editor palette + font families + layout sizes
│  ├─ functions.php               enqueues, menus, direction body class, customizer
│  ├─ header.php  footer.php      brand mark + scoped mobile drawer; inverted footer
│  ├─ front-page.php              composes the homepage sections
│  ├─ index.php  page.php
│  ├─ single-{cpt}.php  archive-{cpt}.php
│  ├─ template-parts/section-*.php   hero, services, work, process, stats, testimonials, faq, cta
│  ├─ patterns/*.php              Gutenberg block patterns for static sections
│  ├─ inc/
│  │  ├─ directions.css           generated token sets (see below)  [or assets/]
│  │  ├─ customizer.php           direction picker + hero copy controls
│  │  ├─ default-direction.php    overridable default slug (see standalone download)
│  │  └─ demo-content.php         content accessors with demo fallbacks
│  └─ assets/bulb.svg + screenshot.png
└─ {theme}-core/                  the companion plugin (installable on its own)
   ├─ {theme}-core.php            CPTs, post meta, ACF field groups, block-pattern category
   └─ readme.txt
```

Zip the theme folder and the plugin folder **separately** (WordPress installs one
zip per item), and optionally a combined bundle for convenience.

## Generate directions.css from the tokens

Do not hand-write the token sets. Emit them from the same values the explorer's
`TEMPLATES` object uses, so the WordPress build and the React build never drift.
A small Python generator is the reliable path:

```python
# for each slug -> tokens, emit a scoped variable block
for slug, tk in TEMPLATES.items():
    c = tk["colors"]
    print(f".imw-dir-{slug} {{")
    print(f"  --imw-bg:{c['bg']}; --imw-bg-soft:{c['bgSoft']}; --imw-bg-deep:{c['bgDeep']};")
    print(f"  --imw-text:{c['text']}; --imw-text-soft:{c['textSoft']}; --imw-border:{c['border']};")
    print(f"  --imw-accent:{c['accent']}; --imw-on-accent:{c['onAccent']}; --imw-secondary:{c['secondary']};")
    print(f"  --imw-radius:{tk['radius']}; --imw-btn-radius:{btn_radius(tk)};")
    print(f"  --imw-font-display:{tk['display']}; --imw-font-body:{tk['body']}; --imw-font-mono:{tk['mono']};")
    print(f"  --imw-display-weight:{tk['dw']}; --imw-display-tracking:{tk['dt']};")
    print("}")
```

`style.css` then references only the variables (`var(--imw-accent)` etc.), so the
layout is written once and every direction reskins it.

## functions.php essentials

```php
// Active direction: Customizer value, falling back to an overridable default.
function imw_active_direction() {
    $default = function_exists('imw_default_direction') ? imw_default_direction() : '{first-slug}';
    $dir = get_theme_mod('imw_direction', $default);
    if (!array_key_exists($dir, imw_directions())) { $dir = '{first-slug}'; }
    return apply_filters('imw_active_direction', $dir);
}
// Apply the token set by adding the body class.
add_filter('body_class', function ($c) { $c[] = 'imw-dir-' . imw_active_direction(); return $c; });
```

Enqueue order matters: fonts, then `directions.css`, then `style.css` (depends on
the variables). Register the brand mark as an inline SVG helper and set it as the
favicon via `assets/bulb.svg`.

The Customizer control is a simple `select` of the direction slugs plus optional
hero-copy text fields. Keep `default-direction.php` a one-function file returning a
slug; the standalone download button rewrites it to bake in the viewed direction
(see `standalone-and-access.md`).

## Companion plugin: map components to content

Register one CPT per repeating component, expose extra fields to REST so they work
without ACF, and add ACF field groups guarded by `function_exists` for a friendly
editing UI:

```php
register_post_type('imw_project', [ 'public'=>true, 'has_archive'=>'work',
  'supports'=>['title','editor','thumbnail','excerpt','page-attributes'], 'show_in_rest'=>true ]);
// also imw_service, imw_testimonial; taxonomy imw_discipline for projects

register_post_meta('imw_project','imw_tag',['type'=>'string','single'=>true,'show_in_rest'=>true, ...]);

add_action('acf/init', function () {
  if (!function_exists('acf_add_local_field_group')) return; // ACF optional
  acf_add_local_field_group([ 'key'=>'group_imw_project', 'title'=>'Project details',
    'location'=>[[['param'=>'post_type','operator'=>'==','value'=>'imw_project']]],
    'fields'=>[ ['key'=>'f_tag','label'=>'Tag','name'=>'imw_tag','type'=>'text'], /* year, blurb */ ] ]);
});
register_activation_hook(__FILE__, function () { /* register CPTs */ flush_rewrite_rules(); });
```

Recommend the free Advanced Custom Fields plugin, and show an admin notice when it
is absent (fields still work via REST/block editor). Flush rewrite rules on
activation so CPT archives resolve.

## Demo-content fallback

Each section reads from its CPT and falls back to bundled demo arrays when no posts
exist, so the theme looks complete immediately:

```php
function imw_work() {
  $posts = get_posts(['post_type'=>'imw_project','numberposts'=>6]);
  if ($posts) return array_map(/* map to view model */, $posts);
  return [ /* demo items: client, tag, year, blurb, img */ ];
}
```

Static sections (hero, CTA, FAQ) also ship as Gutenberg **block patterns** so they
are editable in the editor.

## Footer, drawer, copy

- Footer inverts on `--imw-bg-deep` with light text; use flexbox for link columns,
  never grid.
- The mobile nav drawer is absolute inside the device/viewport wrapper, not fixed
  over the whole window.
- All theme strings follow the no-em-dash copy rule.

## Validate, then zip

- Lint PHP (`php -l`) when available; otherwise do a brace/paren balance pass.
- Generate a `screenshot.png` (1200×900) in the chosen direction so the theme looks
  finished in the theme picker.
- Zip theme and plugin separately for direct install; add a combined bundle.

## Install order (put this in the README)

1. Install and activate the **plugin** first (Plugins → Add New → Upload).
2. Install and activate the **theme** (Appearance → Themes → Add New → Upload).
3. Optional: install free ACF for the friendly field UI.
4. Settings → Reading → static homepage; Settings → Permalinks → Save once.
5. Pick a direction in Appearance → Customize.

## Known limitations (state them)

- This is a faithful **starter** theme, not a 1:1 transpile of every React
  micro-interaction. Per-direction hero showpieces (scrub reel, terminal, letterbox)
  collapse into one strong shared hero; add direction-specific hero parts later if
  wanted.
- Photography and testimonials are illustrative placeholders to replace before
  launch.
