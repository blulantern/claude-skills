# Worked Example: Mock & Co Jewelry Template Explorer

A full Template Explorer built across multiple sessions for a fine jeweler in Monroeville, Pennsylvania. The result: 8 templates, 11 pages, full e-commerce + boutique-service hybrid, color picker with save-as-variant, viewport switcher, orientation toggle, and collapsible options pane.

This reference exists to show:
1. How a real Template Explorer evolves through iteration
2. Concrete examples of per-template structural divergence
3. The kinds of mistakes that get caught and the way they get fixed

Use it as inspiration and reference, not a template to copy. Each project has its own brand, voice, and constraints.

---

## Project parameters

- **Client:** Mock & Co Jewelry, Monroeville PA
- **Founder:** Anthony Mock
- **Founding year:** 2018 (catch this — early drafts had 1998 and a number of derived claims that didn't survive the year correction)
- **Phone:** (412) 607-7304
- **Address:** 4099 William Penn Highway, Suite 800, Monroeville, PA 15146
- **Domain:** **Hybrid** — buyable products on the retail side, custom/bespoke arm with consultation
- **Voice:** "configured to order," "by appointment," "4–6 week lead time"
- **Conversion model:** Both add-to-cart for in-stock pieces AND "book a visit" for custom work

This is exactly the kind of project where you load BOTH `ecommerce-pages.md` AND `boutique-service-pages.md` and pick patterns page-by-page.

---

## The 8 templates

### 1. Dark Luxury
- **Mood:** Obsidian, plum, champagne. Cormorant + Outfit.
- **Header:** Standard centered logo
- **Hero:** Standard with HeroSVG, dark with cream overlay
- **Use case:** When the brand wants to feel high-end and reserved

### 2. Soft Pastel Luxe
- **Palette:** Cream/peach/rose-gold (`#fdf6f0` / `#c89db4`)
- **Fonts:** Playfair + Manrope
- **Buttons:** Pill-shaped (`btnRadius: 999px`)
- **Header:** Standard
- **Use case:** Romantic, feminine, accessible luxury

### 3. Minimal / Swiss
- **Palette:** White + red, all-Inter, all-bold
- **Radius:** Sharp 0px throughout
- **Type emphasis:** Weight, not italic
- **Header:** Standard
- **Use case:** Industrial-minimal, design-forward audience

### 4. Organic / Natural
- **Palette:** Bone + terracotta
- **Fonts:** Cormorant Infant + Lora
- **Texture:** Paper texture overlay
- **Header:** Standard
- **Use case:** Earthy, handcrafted, environmentally conscious

### 5. Art Deco
- **Palette:** Black + gold (`#0a0a0a` / `#d4af37`)
- **Fonts:** Cinzel + Cormorant Garamond
- **Decoration:** Fan ornaments, geometric flourishes
- **Header:** Standard
- **Use case:** Vintage glamour, Gatsby-era references

### 6. Rose Gold Salon
- **Palette:** Beige + rose-gold (`#f6ebe1` / `#c89d9c` / `#a26764`)
- **Fonts:** Cormorant + Outfit
- **Buttons:** Pill
- **Header:** **VitrineHeader** — left-aligned wordmark + atmospheric SVG strip showing a stylized hand wearing a ring + dust motes + "From the bench — Monroeville" caption. Cart and menu icons cluster at the right.
- **Hero:** **RoseGoldHomePage** — 60/40 split with rotating featured piece + pinned location card with hours and "Book Your Fitting" CTA
- **Use case:** Warm boutique, salon-style consultation feel

### 7. Heirloom Silver (originally "Silver Atelier" — rebuilt mid-project)
- **Palette:** Warm cream `#faf8f3` + antique brass `#8a7d65`
- **Fonts:** Cormorant + Inter (warmer pairing than original Inter-only)
- **Header:** **EngravedHeader** — recessed metal plate with engraved wordmark in italic Cormorant. Hallmark badge left, serial number Nº 7426 right. All text uses layered text-shadow to simulate engraving on warm pewter.
- **Hero:** **SilverAtelierHomePage** (renamed conceptually to Heirloom Silver) — warm cream gradient overlay, "By appointment" card, "A small bench. A long memory." headline, storied bio paragraph, sub-nav with italic Cormorant labels, "From Anthony" pull-quote section
- **Use case:** Storied, antique-silver feel, consultation-warm
- **Iteration note:** First built as cool clinical "Silver Atelier" with Inter-700 industrial headlines. User flagged the vibe as wrong for Mock & Co. Rebuilt as warmer "Heirloom Silver" with Cormorant and storied voice. Same engraved-plate header, but plate tones warm-shifted (cool `#d8dde3` → warm `#e8e2d5`, engraving color `#9aa1ac` → `#a8a08e`).

### 8. Opal & Tanzanite
- **Palette:** Cream + tanzanite + brass (`#f5f0eb` / `#3c2c5e` / `#a78b5e`)
- **Fonts:** Cormorant + Inter
- **Header:** Standard
- **Hero:** **OpalTanzaniteHomePage** — multi-radial-gradient hero with **live gemstone color picker** (Tanzanite / Sapphire / Emerald / Ruby / Opal / Diamond). Selecting a stone re-tints the hero gradient, the headline emphasis word, the CTA, and the featured-piece prices below.
- **Footer:** Detected via `t.structure === 'opal-tanzanite'` and uses inverted text colors (cream + brass on the deep tanzanite background)
- **Use case:** Gemstone-forward, jewel-toned, interactive discovery

---

## Per-template structural divergence — concrete pattern

```jsx
const Header = (props) => {
  const { t } = props;
  if (t.structure === 'rose-gold-salon') return <VitrineHeader {...props} />;
  if (t.structure === 'silver-atelier') return <EngravedHeader {...props} />;
  return <StandardHeader {...props} />;  // 6 templates use this
};

const PageRenderer = ({ t, currentPage, setPage, cartCtx }) => {
  if (currentPage === 'home') {
    if (t.structure === 'rose-gold-salon')   return <RoseGoldHomePage {...} />;
    if (t.structure === 'silver-atelier')    return <SilverAtelierHomePage {...} />;
    if (t.structure === 'opal-tanzanite')    return <OpalTanzaniteHomePage {...} />;
    return <HomePage {...} />;  // 5 templates use the standard home
  }
  // Other pages share standard implementations themed via tokens
  switch (currentPage) {
    case 'collection': return <CollectionPage {...} />;
    case 'product':    return <ProductPage {...} />;
    // ...
  }
};
```

Six templates use StandardHeader; two have unique headers. Five templates use HomePage; three have unique homes. Other pages (Collection, Product, About, etc.) are shared — they get themed via tokens, no per-template overrides.

This is the right balance for an 8-template explorer. If you find yourself wanting per-template overrides on every page, you're either overcustomizing or the templates aren't actually distinct enough at the token level.

---

## The 11 pages

```jsx
const PAGES = [
  { slug: 'home', label: 'Home' },
  { slug: 'collection', label: 'Collection' },
  { slug: 'product', label: 'Product' },
  { slug: 'custom', label: 'Custom' },
  { slug: 'bridal', label: 'Bridal' },
  { slug: 'concierge', label: 'Concierge' },
  { slug: 'about', label: 'About' },
  { slug: 'reviews', label: 'Reviews' },
  { slug: 'gallery', label: 'Gallery' },
  { slug: 'faq', label: 'FAQ' },
  { slug: 'contact', label: 'Contact' },
];
// Plus cart + checkout, dispatched separately when cart UI flows are active
```

11 pages is on the high end. Most projects need 6–9. Mock & Co's hybrid nature (e-commerce arm + 4 distinct service verticals: bridal, custom, concierge, gallery) drove the count.

---

## Cart system (e-commerce arm)

Despite being consultation-driven, Mock & Co has buyable in-stock pieces. The chassis includes:

- **Cart drawer** — slide-in from right, viewport-level
- **Cart page** — full-page review with shipping estimate, promo code field
- **Checkout** — 4-step flow: Shipping → Method → Payment → Review
- **Add-to-cart** integrations on Product page and on Collection cards

See `ecommerce-pages.md` for the full pattern.

---

## Color picker — save as variant

The chassis includes a color picker that:
- Edits 8 core tokens: `bg`, `bgDeep`, `bgSoft`, `text`, `textSoft`, `accent`, `accentBright`, `secondary`
- Applies edits live to the active preview
- Save-as-variant creates a new entry in `customVariants` with a generated slug
- Original templates are never mutated
- Custom variants persist for the session
- Custom variants display with italic name + Sparkles icon + lavender border
- Pending edits show a red dot indicator on the template selector
- Reset button discards pending edits
- Delete button (only on custom variants) removes them

---

## Iteration arc — what got rejected

**Three failed templates were removed mid-project:**

### Editorial Magazine
- Asymmetric grid, drop caps, multi-column body, sidebar metadata, hairline rules
- "Long-form journalism applied to a jeweler"
- **Why rejected:** "Doesn't fit aesthetic." Editorial layouts work for media brands, not for a small bench studio.

### Brutalist Heritage
- Bold geometric blocks, tight uppercase typography, exposed grid, raw concrete-textured backgrounds
- **Why rejected:** "Clashing themes." Brutalism reads architectural/industrial — wrong for a fine jeweler.

### Maison
- Soft cream backgrounds, hairline gold dividers, oversized fashion-magazine display serifs, asymmetric hero
- **Why rejected:** "Clashing themes." Maison-house aesthetics overlap too closely with Pastel Luxe and don't earn distinction.

The lesson: when generating multi-template explorations, push for genuinely distinct **aesthetic territories** but keep them all jeweler-native. A jeweler's templates can range from dark luxury to organic to art deco, but Brutalist or Editorial-magazine readings push outside the category.

**Two failed nav directions were also rejected before settling on Vitrine + Engraved Plate:**

- **Floating pill capsule** — felt gimmicky, startup-y. Real fine jewelers don't have floating navs.
- **Left rail vertical** — felt SaaS-dashboard, not retail-luxury. Vertical rails belong to docs sites and IDEs.

The lesson: when iterating on iconic patterns, stay inside the category's vocabulary. A jeweler's nav can be a vitrine (display-case metaphor), an engraved plate (metalwork metaphor), an atmospheric image strip (studio/bench metaphor) — all jewelry-native. Borrowed patterns from other categories (SaaS sidebars, fintech floating capsules) read wrong.

---

## Iteration arc — what got fixed

**Engraved plate optics** went through three rounds:
1. First attempt: dark logo (`#1a1d22`) on plate, fake-emboss text-shadow → felt embossed, not engraved
2. Second attempt: muted logo color (`#9aa1ac`) on cool plate, layered shadows → engraving readable but cool/clinical
3. Third attempt: warm-shifted everything — plate `#d8dde3` → `#e8e2d5`, logo `#9aa1ac` → `#a8a08e`, all shadow tones cool → warm. Engraving consistent across wordmark, hallmark badge, subtitle, serial number, cart icon

The lesson: engraving optics are *subtractive*. The engraved color should be only ~25% darker than the plate, not 90% darker. The shadow stack must include both an above-left dark shadow (recessed edge catching shadow) AND a below-right highlight (lit edge). And the treatment must be consistent across every element on the plate, not just the logo.

**Opal hero contrast** broke when dark stones (Tanzanite, Sapphire, Emerald, Ruby) were selected. The hero gradient became dark, but the headline text was also dark — dark-on-dark, unreadable. Fixed by:
1. Toning down stone-tint opacity in the gradients (`66/44/55` → `33/1f/28`)
2. Strengthening text colors (eyebrow `#1a0d2e`, h1 `#0d0820` weight 500, paragraph `#2a1f3e` weight 500)
3. Adding a subtle text-shadow safety net for legibility against any stone tint

The lesson: when a hero has user-controllable color theming, the cream/light base must stay dominant. Stone tint should be an *accent*, not a takeover. Test the hero against every state the picker can produce.

**Founding year correction** rippled through the codebase. The user clarified mid-project that the founding year was 2018, not 1998. Six direct refs needed updating, plus several derived claims:
- "Twenty-six years of bench-built..." → "Eight years..."
- "Still in the same family" → "Still on one bench" (a 2018 studio doesn't have generational continuity)
- "Seventeen years working bench at established Pittsburgh houses" → "years working bench at established Pittsburgh houses" (kept the credibility, removed the duration that put start in 2001)
- "28 yrs · Avg. Retention" → "96% · Return for service" (mathematically impossible for an 8-year-old studio to have 28-year retention)

The lesson: when a fundamental fact about the business changes, audit derived claims. Numbers, durations, retention metrics, and copy that implies heritage all need consistency checks.

**Mobile hamburger missing** on the Heirloom Silver / EngravedHeader. The hamburger button was always in the DOM and the universal CSS rule to show it on mobile was correct, but the engraved plate's grid layout (`auto 1fr auto` with 2rem gap and 2rem padding) was overflowing the mobile viewport — pushing the right cluster (containing the hamburger) off-screen. Fix:
- Reduced plate padding from `1.4rem 2rem` → `0.9rem 1rem` on mobile
- Reduced gap from `2rem` → `0.8rem` on mobile
- Shrunk the wordmark from `2.2rem` → `1.5rem`
- Hid the subtitle "· Atelier · Pittsburgh ·" on mobile
- Used clean `data-engraved-hallmark` and `data-engraved-serial` attributes instead of fragile positional CSS selectors

The lesson: when a custom header has many elements competing for horizontal space, mobile breakpoints need explicit shrink-and-hide rules. Don't rely on `1fr` flex behavior to magically make everything fit.

---

## Reusable patterns from this project

These patterns generalized well and are worth preserving:

1. **The Header dispatcher pattern** — `Header` becomes a router by `t.structure`, three sibling component variants (StandardHeader / VitrineHeader / EngravedHeader). Repeatable for any project with structurally divergent headers.

2. **The PageRenderer dispatcher pattern** — same approach for home page (and any page that has structurally divergent versions). Other pages stay shared.

3. **The atmospheric SVG strip** — a wide letterboxed scene with stylized hand silhouette + ring + dust motes + caption + soft fade-right. Communicates studio mood without literal photography. Replaceable with real photography in production via single-line swap.

4. **The engraved plate metaphor** — recessed plate with hallmark badge + wordmark + serial number, all in matching engraved typography. Works for any jewelry / metalwork / artisan brand.

5. **The "By Appointment" card** — small floating card with eyebrow + hours + humanizing detail + optional CTA. Works for any consultation-driven business.

6. **The pull-quote with attribution** — "From [Founder Name]" eyebrow + italic quote + role/year. Builds personal voice on About-style pages.

7. **The interactive gemstone picker** — a row of stone-color buttons that retint multiple page elements live. Generalizable to any product with a "primary color" or "primary material" choice (paint colors, fabric swatches, leather options).

8. **The "On hand / Configure to order" notes** — a small badge on each product card that distinguishes inventory from custom. Honest and useful for hybrid businesses.

9. **The dark-footer detection** — Footer reads `t.structure` and inverts text colors when the structure indicates a dark footer treatment. Applies to any template where `bgDeep` is dark but the rest is light.

10. **Save-as-variant from color picker** — never mutate base templates; always copy + apply pendingEdits to a new entry. Critical for keeping baseline integrity.

---

## Code structure summary

```
TemplateExplorer (top-level)
├── State:
│   ├── template (slug)
│   ├── view ({ type: 'page' | 'component', slug })
│   ├── viewport ('desktop' | 'tablet' | 'mobile')
│   ├── orientation ('landscape' | 'portrait')
│   ├── pickerOpen (bool)
│   ├── customVariants (object: slug → variant)
│   ├── pendingEdits (object: slug → token edits)
│   ├── variantCounter (int)
│   ├── optionsPaneOpen (bool)
│   └── cart context (items, drawer state, etc.)
├── Top toolbar
├── Options pane (collapsible)
├── Status strip
├── Preview frame (container-query scoped)
│   ├── <Header t={t} ... />              ← dispatcher
│   ├── <PageRenderer t={t} ... />        ← dispatcher
│   └── <Footer t={t} ... />              ← detects dark-footer templates
├── <NavDrawer ... />     (sibling of preview, viewport-level)
├── <CartDrawer ... />    (sibling of preview, viewport-level)
└── <ColorPicker ... />   (slide-out panel)
```

Final file size: ~7,100 lines for the full Template Explorer with all 8 templates, all 11 pages, all components, full cart system, color picker, and chassis. Treat that as roughly the upper bound — most projects will land in the 4,000–6,000 line range with 5–6 templates and 6–8 pages.

---

## Pre-launch / production handoff checklist

When the Mock & Co Template Explorer (or any artifact like it) is ready for production:

- Real founder bio + team page content (drafts in the artifact are illustrative)
- Real photography (replaces all SVG placeholders, especially the atmospheric strip and engraved plate which would benefit from real metal photography)
- Real product pricing and inventory (CMS-managed)
- Real testimonials with permissions (placeholders are illustrative)
- Real email + phone (currently `hello@mockandcojewelry.com` is placeholder)
- Real Google Maps embed for location
- Real video files for hero / product 360°
- Confirmed founding year and historical claims
- Cart and checkout integrated with backend (Shopify, custom, etc.)
- Booking form integrated with calendar tool (Calendly, Acuity, custom)
- Legal review of pricing, lead-time, and warranty claims
- Accessibility audit
- Performance audit (artifact has placeholder SVGs, no images yet)
