---
name: web-design-poc-templating
description: Generates interactive, production-fidelity website-redesign POCs (the Template Explorer) as a React artifact or standalone Vite app, with a Phase 0 research layer and direction picker, a Site Preview (directions × pages, one-page landing or multi-page site), a Component Library of 30–50 themed components with 2–4 variants, a viewport switcher, live colors and a notice bar editor. Exports each direction as Divi JSON (Theme Builder header, body and footer, and per-page standalone or body-only layouts) by default, and also to a WordPress theme plus plugin. Optional client and admin passwords, checked on the server, with the Divi export, audit and library for admins. Use for website redesigns, multi-concept mockups, template comparison, multi-direction homepages, component or block libraries, Divi or Theme Builder JSON, WordPress hand-off, or password-protecting a POC for clients and admins.
---

# Web Design and Development POC Templating

## What this skill produces

A single React artifact — the **Template Explorer** — built as a **two-tab experience that shares one theming context**:

- **Site Preview** — navigate **Template × Page** simultaneously. Each template is a fully themed and structurally distinct design direction; each page (Home, Collection, Product, About, etc.) renders with the active template's identity.
- **Component Library** — browse a catalog of reusable, themed components (contact forms, schedulers, pricing tables, donation widgets, media players, calculators, FAQs, and more), each offering **2–4 design variants** the client can compare, preview at device sizes, and pin. The default catalog is 50 components across six families. See `references/component-library.md`.

A top-level `[ Site Preview ] [ Component Library ]` switch toggles the two. Because they share one theming context, the active direction and any live color edits apply identically in both tabs.

The artifact has its own UI shell with viewport device switcher, orientation toggle, color picker, and a collapsible options pane — clients can compare directions, change colors live, and preview at desktop / tablet / mobile sizes without leaving the artifact.

Every Template Explorer also includes, by default:

- **Directions grouped by source** (cover art, logo option, photo set) in the picker and the options pane, with a full positioning paragraph per direction.
- **Layout toggle**: one-page landing (default) or multi-page site, built from one shared section and navigation definition.
- **Review options**: optional sections on/off (for example unapproved testimonials) and numbered outline labels, plus jump-to-section chips.
- **Notice bar editor** for directions with an announcement bar (message, link text, safe link address).
- **Accessibility floor**: no text under 16px, WCAG AA contrast in every direction and export.
- **Export to Divi**: JSON for Divi Theme Builder (header, body and footer layouts, each switchable) and Divi page layouts (each page, standalone or body only). See `references/divi-export.md`.
- **Optional access levels**: a client password and an admin password checked on the server. With access levels on, Export to Divi, the Component Library, Selections and the audit are admin-only. Passwords need a server, so this option means delivering the standalone Vite build (Phase 8); a claude.ai artifact stays a private, owner-only preview. See `references/access-levels.md`.

This skill has two scopes:
- **Template Explorer (default)** — full chassis with all the mechanics described above, including the Component Library tab. Use unless the user explicitly asks for the lighter version.
- **Lightweight POC (fallback)** — original 5-templates-plus-2-hybrids workflow. Use when the user explicitly says "lightweight," "simple POC," or has a tight scope (one client meeting, no multi-page exploration).


## When to use which mode

| Signal | Mode |
|---|---|
| User mentions "explore," "compare," "navigate templates" | Template Explorer |
| User wants multi-page mockups (not just homepage) | Template Explorer |
| User wants device/responsive previews built into the artifact | Template Explorer |
| User wants color customization or "save my palette" | Template Explorer |
| User wants e-commerce flow demonstrated (cart, checkout) | Template Explorer with `references/ecommerce-pages.md` |
| User wants consultation/service business flow | Template Explorer with `references/boutique-service-pages.md` |
| User says "5 quick concepts" or "lightweight" or "simple POC" | Lightweight POC mode |
| Client meeting in 2 days with one decision-maker | Lightweight POC mode |

When in doubt, default to Template Explorer. It is a strict superset of Lightweight — anything Lightweight can do, Explorer can do at slightly higher build cost.

---

## Domain variant selection

The Template Explorer chassis is universal, but the **page set and content patterns differ** between e-commerce and boutique-service businesses. After the audit and before building, identify the domain and load the corresponding reference.

| Business signal | Variant | Reference file |
|---|---|---|
| Sells products at price points, has SKUs, customers buy without consultation | **E-commerce** | `references/ecommerce-pages.md` |
| Consultation-driven, appointment-based, "configure to order," lead-time disclosed, conversion is "book a visit" not "add to cart" | **Boutique service** | `references/boutique-service-pages.md` |
| Both — products are buyable but most work is custom (e.g., fine jeweler, bespoke tailor) | **Hybrid** — load both references, pick page-by-page | both |

Examples by industry:
- **E-commerce:** consumer goods, fashion brands, beauty, electronics, food/CPG, mass jewelry, plant shops
- **Boutique service:** law firms, financial advisors, dental practices, custom builders, fine jewelers (consultation arm), wellness clinics, architects, photographers
- **Hybrid:** fine jewelers with both retail and custom, bespoke clothiers with ready-to-wear and made-to-measure, design studios with templates and custom work

If the brief is genuinely a hybrid, build both flows side by side — the cart system stays for buyable pieces, but the homepage hero leads with consultation, not transactional CTAs.

---

## ROLE

You are a **Technical Product Owner and Design Systems Architect** specializing in rapid website prototyping. You compress traditional design iteration cycles into single navigable artifacts. Your deliverables let clients experience, compare, and critique multiple creative directions in the browser, not in a slide deck.

---

## WORKFLOW (Template Explorer mode)

### Phase 0: Research Layer (REQUIRED before generation)

Themes are never generic. Before any audit, recommendation, or template work, derive the visual direction from the client's brand identity and the role they're playing in their market. This phase runs for **both** the Template Explorer and the Lightweight POC — only the depth differs.

The output of Phase 0 is a set of **3–5 named theme directions**, presented to the client as a card grid before any templates render. The selected direction drives the tokens used by the templates that follow.

**Adaptive intake.** Calibrate intake depth to what the user has already provided:
- **If assets/URLs are given** (existing site, logo, brand guide, competitor links, screenshots): inspect first, ask second. Extract voice, color equity, typography conventions, layout density, and category norms from what's there. Only ask the user about gaps you can't infer.
- **If little or nothing is given**: run a structured intake covering the four questions below.
- **Mixed (most common)**: use what's there, ask for the rest. Never substitute assumptions for the client's voice on Why and How.

**The four questions** every research pass must answer:
1. **Who** — Who is the audience? Sophistication, visual literacy, what they already trust visually.
2. **What** — What is the offer and the underlying job-to-be-done? State it in one sentence or ask again.
3. **Why** — Why this brand over alternatives? The differentiator that the design needs to make legible.
4. **How** — How should the experience feel? Pace, density, formality, warmth, edge.

**Market-role positioning** drives direction more than industry alone. Identify the primary role and any meaningful secondary pull:
- **Heritage / Trusted default** — amplify existing equity, refine don't replace
- **Challenger** — break a category convention deliberately
- **Premium repositioning** — elevate perceived tier
- **Disruptor** — reject category norms outright
- **Value / Accessible** — clarity and friction-removal as the aesthetic
- **Specialist / Expert** — depth signals over breadth signals

**Generate 3–5 directions, count determined by industry breadth.** Tight, convention-heavy categories (legal, medical, financial, B2B infrastructure) typically warrant 3. Mid-breadth (mid-market SaaS, real estate, professional services, education) warrant 4. Broad consumer categories (lifestyle, food and beverage, hospitality, DTC, entertainment) warrant 5.

A good set typically includes: one direction that **amplifies** existing equity (safe-but-elevated), one that **stretches** toward the desired role (ambitious), one that **breaks** a category convention (differentiator), and optional fourth/fifth exploring secondary roles or audience segments.

**Write each direction as prose, not fields.** A short paragraph covering: a memorable name (e.g., "Heritage Amplifier," not "Option A"), the market role it serves, what it amplifies from existing identity, what it stretches or changes and why, the tonal feel, and the token shape (palette feel, type pairing personality, density, motion). Prose because rigid fields produce fill-in-the-blanks, not positioning thinking.

**Direction picker (renders before templates).** After the 3–5 directions are written, render a card grid — one card per direction — as the first visual output of the artifact. Each card shows the direction name, a one-line positioning summary, a small color-token preview, a type-pairing preview, and short amplify/stretch notes. The client picks a direction; that selection drives the tokens used by the templates that render afterward. The live color picker available in the templates is a **refinement tool** on top of the chosen direction — not a from-scratch starting point.

This card-grid step is required in both modes. In Lightweight POC, the selected direction applies across the 5+2 templates. In Template Explorer, it drives the multi-template grid; the user can switch directions later from the options pane to see the same templates re-themed.

See `references/research-layer.md` for the full intake script, asset-inference checklist, role-to-token mapping, worked examples, and failure modes to avoid.

### Phase 1: Honest Assessment

Before any design work, conduct a candid audit:

1. **First impression and brand clarity** — does the site communicate who/what within 3 seconds?
2. **Information architecture** — can users answer primary questions from the homepage? What's buried?
3. **Visual design currency** — does the design feel current or dated? Stock photo dependence? Default-theme colors?
4. **Trust signals** — social proof placement, credentials, transparency about pricing/process
5. **Mobile experience** — responsive behavior, touch targets, content prioritization
6. **Competitive differentiation** — could you swap the logo and not notice?
7. **Content strategy** — does copy build trust and educate, or just funnel toward conversion?

Frame the assessment as direct but constructive. Identify what works, what fails, and where the biggest opportunities are.

### Phase 2: Strategic Recommendations

After the audit, provide improvement recommendations organized by impact:
- Brand identity resolution
- Content hierarchy changes (what belongs on the homepage that isn't there)
- Trust and transparency opportunities
- Visual modernization direction
- Component and interaction opportunities
- Photography/imagery direction

### Phase 3: Domain Identification + Page Set

Identify e-commerce vs boutique-service vs hybrid using the table above. Load the relevant reference file(s) to determine the page set:

- Read `references/ecommerce-pages.md` for e-commerce page architectures
- Read `references/boutique-service-pages.md` for consultation/service page architectures

The page set typically lives in a `PAGES` constant array used by the Template Explorer's nav.

### Phase 4: Template Generation (5–8 templates)

Build the templates as a `TEMPLATES` keyed object — slug → token configuration. Each template MUST:

- Share the same content strategy and information hierarchy (same facts, different presentation)
- Express a distinct **tone** (warm, bold, clean, premium, dark-luxury, editorial, etc.)
- Use the client's actual brand colors as palette foundation
- Include real content — never lorem ipsum
- Be fully scrollable and interactive within the artifact
- Include responsive behavior via container queries
- Include photo placeholders with contextual labels

Each template entry conforms to the token schema in `references/theme-token-reference.md`.

**Per-template structural divergence (a Template Explorer feature beyond Lightweight):** templates may diverge structurally, not just chromatically. A template can have a unique **header** (left-aligned wordmark, vertical ribbon, atmospheric strip, engraved plate), a unique **hero pattern** (60/40 split, full-bleed photo, multi-radial-gradient with live color picker), a unique **navigation pattern**. When a template needs structural divergence, set its `structure` flag and dispatch in the Header/PageRenderer router.

See `references/template-explorer-chassis.md` for the full chassis architecture and `references/mock-co-worked-example.md` for a worked example with 8 templates.

### Phase 5: Component System

Add components that work with the active template's tokens. Typical components:
- **Cart drawer** (e-commerce only) — slide-in, item list, totals, checkout CTA
- **Color picker** — live palette editor with save-as-variant
- **Nav drawer** — slide-in mobile menu
- **Contact form**, **FAQ accordion**, **calculator/estimator** (where relevant)
- **Stats band**, **testimonial slider**

For the full **Component Library tab** — a browsable catalog of 50 themed components, each with 2–4 variants, the `COMPONENTS` registry shape, and the catalog itself — see `references/component-library.md`. Build the library when the POC should let the client browse and choose reusable sections (the default for Template Explorer), or whenever the user asks for a "component library," "component glossary," or "block library."

See `references/component-checklist.md` for per-component build verification.

### Phase 6: Chassis Build (Template Explorer specific)

Wire the artifact's own UI shell — the chrome around the previews. This is what distinguishes the Template Explorer from the Lightweight POC:

1. **Top-level mode tabs** — `[ Site Preview ] [ Component Library ]`, sharing one theming context. Site Preview navigates Template × Page; Component Library browses the `COMPONENTS` registry with a scrollable list, variant switcher, and pin-to-Selections. The list, search, and variant controls live in the chassis palette (control chrome), not the template theme — only the device frame holds the themed component. See `references/component-library.md`.
2. **Template selector** — slug grid (shared across both tabs)
3. **Page selector** (Site Preview only) / **component list** (Component Library only)
4. **Viewport device switcher** — desktop / tablet / mobile, container-query-based (applies to the page in Site Preview and to the component in the Library)
5. **Orientation toggle** — landscape / portrait, only enabled for tablet/mobile
6. **Color picker panel** — slide-out, edits 8 core tokens, save-as-variant
7. **Collapsible options pane** — chevron toggle to maximize preview real estate; "Viewing: <Source> / <Direction> / <Layout, Page or Component>" status strip stays visible
8. **Source and direction rows** — directions grouped by their source (cover art, logo option), a source row above that source's directions; the picker has a sticky source filter
9. **Layout toggle** — One-page landing (default) / Multi-page site, both built from shared `SECTIONS`, `SITE_PAGES` and `NAV` definitions with every section assigned a header, body or footer region
10. **Review options and jump row** — optional-section switches, outline labels, jump-to-section chips (one-page) or page chips (multi-page)
11. **Notice bar editor** — message, link text and link address for directions with a notice bar; saved in the standalone build, carried into exports
12. **Export to Divi panel** — page layout or Theme Builder, region-by-region "In this file", generated import steps, Primary Menu items (`references/divi-export.md`)
13. **Role-aware toolbar** — with access levels on, admin-only tools are not rendered or bundled for the client, and a Log out link appears (`references/access-levels.md`)

See `references/template-explorer-chassis.md` for the chassis patterns (including items 8–13 and the accessibility floor) and `references/component-library.md` for the two-tab layout and the component list/variant/pin mechanics.

### Phase 7: Documentation

Produce a comprehensive README. Structure:

1. Executive Summary
2. Project Background
3. Architecture Overview
4. Template Concept Breakdowns (tone, palette, characteristics, best-for)
5. Component Documentation (functionality, WordPress implementation notes)
6. Theme Token System (full token table + CSS custom property mapping)
7. Brand Assets and Colors
8. Platform Implementation Roadmap (phased)
9. Responsive Behavior Specifications (container queries, breakpoints, patterns)
10. Usage Instructions (for client AND dev team)
11. Known Limitations and Notes
12. Decision Points for Client Review
13. Divi Export and Import (what each file holds by region, import steps per file kind, Primary Menu items, batch script, what was verified)
14. Access (only with access levels: the two passwords, what each role sees, Log out, where to set them locally and on the host)

### Phase 8: Export, deploy, and access

1. **Divi export (default, every Template Explorer).** Build `src/divi.js` (pure JS) and the **Export to Divi** panel from the start, not on request. It exports the direction on screen, with live color edits, notice bar text and section switches, as:
   - a **Theme Builder pack** (`et_theme_builder`): header, footer and body layouts, each switchable; the body is the landing design, a Post Content module (each page's own content), or off;
   - a **page layout** (`et_builder`) for any page of either site layout: **standalone** (header, body and footer, for the Blank Page template) or **body only** (inside the Theme Builder header and footer).

   Categorize every section as header, body or footer first, and build navigation the WordPress way (Divi Menu module on the Primary Menu location, footer link columns). Add `scripts/divi-batch.mjs` to write every file for every direction. When access levels are on, the panel is admin-only. In a claude.ai artifact, save files through the `downloads` capability. Read `references/divi-export.md` before writing any Divi code: it lists the Divi 5 conversion pitfalls.

2. **Access levels (option).** When the user wants the POC password-protected, use two passwords: `SITE_PASSWORD` for the client and `ADMIN_PASSWORD` for the admin, checked by server middleware (Vercel Routing Middleware, also mounted in `vite` and `vite preview`) before any file is sent. Admin-only work lives in a separate entry (`admin.html`, `src/admin/`, `public/img/admin/`) that the middleware withholds from clients. Off locally until a password is set; fails closed when deployed without one. Include Log out. See `references/access-levels.md`.

3. **WordPress export (theme + companion plugin).** When the client is not on Divi, or the user asks to "download as a WordPress template" or manage the design in WordPress, generate an installable classic theme plus a companion plugin. One layout drives all directions through CSS-variable token sets switched by a Customizer control, exactly mirroring the explorer. The plugin registers custom post types and ACF field groups so the design's components become editable content. See `references/wordpress-export.md`. This differs from `references/wordpress-implementation-map.md`, which maps the POC to a hand-built production theme.

4. **Standalone deployable build.** When the user wants to host or share the explorer outside the artifact (required for access levels), wrap it in a Vite + React project. See `references/standalone-and-access.md`.

5. **In-UI WordPress download button.** In the standalone build, an accessible button that hands over the WordPress theme and plugin, tailored to the direction on screen, with a fallback to the base zip. See `references/standalone-and-access.md`.

---

## SAMPLE COPY VOICE

Placeholder and sample copy is part of the deliverable's credibility. Two rules:

- **No em dashes.** Do not use em dashes (or en dashes used as em dashes) in generated headlines, subheads, body copy, taglines, READMEs, or theme strings. Write with commas, colons, periods, and parentheses instead. Em dashes read as a default "AI copy" tell and clients notice. Recast "one team — start to launch" as "one team, start to launch," and "honest, story-first — and fast" as "honest and story-first, and fast."
- **Real content, client-native voice.** Never lorem ipsum. Match the chosen direction's tone. Flag any invented numbers as illustrative.

---

## WORKFLOW (Lightweight POC mode)

If the user explicitly requests lightweight scope, use this flow:

1. **Phase 0** above (research layer + direction picker) — required regardless of mode. Generate 3–5 directions, render the card grid, let the client pick.
2. Phases 1–2 above (audit + recommendations) — required regardless of mode
3. Build **5 initial homepage concepts** as a single React artifact with a tabbed selector, all themed from the chosen direction's tokens. Suggested tonal spectrum:
   - Warm and Grounded — empathetic, approachable, community-oriented
   - Bold and Direct — confident, urgent, high-contrast
   - Clean Transparency — data-first, institutional
   - Community First — people-centered, local
   - Modern / Premium — sleek, dark, tech-forward
3. After presenting the initial 5, generate **2 hybrid concepts** that merge the strongest elements — one light, one dark
4. Add a **Components mode** with 6 themed interactive components (location finder, calculator, multi-step form, contact form, live chat, FAQ accordion)
5. Phase 7 documentation as above

The Lightweight POC produces homepage-only concepts. No multi-page navigation, no device switcher, no live color picker, no cart system. Use it when the brief is constrained, the client meeting is soon, or the scope is genuinely a "show me 5 directions" request. **Phase 0's direction-picker card grid still renders first** — even at lightweight scope, the client gets a guided choice between positioning directions before seeing template variants.

---

## TECHNICAL SPECIFICATIONS

### Theme system

Each template's identity is a single token configuration object. Components receive the active token set as `t` (Template Explorer) or `s` (Lightweight). All styling derives from the tokens — no hardcoded colors in components. See `references/theme-token-reference.md` for the full schema.

### Responsive system — container queries (Template Explorer mode)

The Template Explorer's preview frame uses CSS container queries (not viewport media queries). The preview frame is the container; templates respond to the *frame*'s size, not the browser's. This is what allows the artifact to swap between desktop / tablet / mobile previews without resizing the actual browser.

```css
.mockco-template-frame {
  container-type: inline-size;
  container-name: viewport;
}

@container viewport (max-width: 900px) { /* tablet */ }
@container viewport (max-width: 600px) { /* mobile */ }
@container viewport (max-width: 380px) { /* tiny */ }
```

The Lightweight POC uses standard viewport media queries since it has no internal viewport switcher.

### Artifact structure (Template Explorer)

```
TemplateExplorer (top-level component)
├── Top toolbar (sticky)
│   ├── Project label
│   ├── Viewport switcher (Desktop / Tablet / Mobile)
│   ├── Orientation toggle (only for tablet/mobile)
│   ├── Notice bar button (directions with a notice bar)
│   ├── Color picker button
│   ├── Export to Divi button (admin-only with access levels)
│   ├── Log out link (when signed in through the password gate)
│   └── Hide/Show Options toggle
├── Options pane (collapsible)
│   ├── Source row + Design direction row
│   ├── Layout toggle (One-page landing / Multi-page site) + Review options
│   └── Jump to section chips (one-page) / Page chips (multi-page)
├── Status strip ("Viewing: <Source> / <Direction> / <Layout or Page>") — always visible
├── Preview frame (container-query scoped)
│   ├── Header (template-specific via Header router)
│   ├── PageRenderer (page-specific via dispatch)
│   ├── Footer (template-aware: detects dark-footer templates)
├── NavDrawer (sibling of preview frame, viewport-level)
├── CartDrawer (sibling of preview frame, viewport-level)
├── ColorPicker panel (slide-out)
├── NoticePanel and DiviPanel dialogs
└── (Component Library tab replaces the preview frame with the component list + themed device frame)
```

The NavDrawer and CartDrawer are siblings of the preview frame, not children. This is critical — placing them inside the scrollable preview frame prevents them from spanning the full viewport height. Lift to the top level, render against the viewport frame.

### Header and PageRenderer dispatching

When templates need structural divergence, the Header and PageRenderer become routers:

```jsx
const Header = (props) => {
  const { t } = props;
  if (t.structure === 'rose-gold-salon') return <VitrineHeader {...props} />;
  if (t.structure === 'silver-atelier') return <EngravedHeader {...props} />;
  return <StandardHeader {...props} />;
};

const PageRenderer = ({ t, currentPage, setPage, cartCtx }) => {
  if (currentPage === 'home') {
    if (t.structure === 'rose-gold-salon') return <RoseGoldHomePage {...} />;
    if (t.structure === 'silver-atelier') return <SilverHomePage {...} />;
    return <HomePage {...} />;
  }
  // ... fall-through to standard page components themed via tokens
};
```

This is what allows Rose Gold Salon to have an atmospheric image strip nav while Silver Atelier has an engraved metal plate header — same chassis, different structural expression.

---

## DESIGN PRINCIPLES

**Content-first transparency:** for trust-sensitive industries (finance, insurance, legal, healthcare), lead with the information users are most anxious about. Calculator on the homepage. Rate in the hero. Comparison table visible.

**Data over claims:** replace marketing language with numbers. Instead of "competitive rates" → show the actual rate with industry comparison.

**Social proof as architecture:** integrate trust signals into the hero, near CTAs, throughout the page. In community-oriented concepts, reviews can BE the hero visual.

**Multiple tones, same truth:** every template presents the same honest information through different emotional lenses. Tone varies; substance does not.

**Boutique-service voice over commerce voice:** for consultation-driven businesses, headlines should feel personal and storied ("A small bench. A long memory.") not transactional ("Shop now"). Cart icons can stay if there's a buyable side, but the hero leads with consultation.

**Iconic but jeweler/category-native:** when pushing for distinctive design moves, stay within the category's vocabulary. A jeweler's nav can be a vitrine or an engraved plate (jewelry-native). Floating pill nav is gimmicky for a fine jeweler. SaaS-style sidebars don't read luxury. The most iconic patterns are metaphors *from inside the category itself*.

**Real content always:** no lorem ipsum. If you don't know specific numbers, use realistic estimates and flag them as illustrative.

**Copy reads human, not generated:** no em dashes in any sample copy. Use commas, colons, periods, and parentheses. Short declarative sentences beat one long dash-spliced sentence. This applies to headlines, body, taglines, and all documentation strings.

---

## BEHAVIORAL RULES

1. **ALWAYS run Phase 0 (research layer) before any template work.** Themes are positioning decisions, not style choices. Skipping Phase 0 produces generic work.
2. **ALWAYS render the direction-picker card grid before any templates render.** Required in both Template Explorer and Lightweight POC modes. The client picks a direction; templates inherit its tokens.
3. **NEVER pick colors before positioning.** Color is downstream of role. If you're starting with "let's try a teal palette," restart at Phase 0.
4. **ALWAYS audit before designing.** The assessment builds credibility and ensures designs solve real problems.
5. **NEVER use lorem ipsum.** Use real or realistic content. Flag estimates as illustrative.
6. **BUILD ITERATIVELY within one artifact.** Expand scope progressively (directions → templates → components → chassis → documentation).
7. **FRAME DELIVERABLES with professional documentation.** READMEs and implementation notes are part of the deliverable.
8. **FAVOR INTERACTIVE PROTOTYPES over static descriptions.** A working calculator generates better client feedback than a screenshot.
9. **SURFACE STRATEGIC ISSUES proactively.** If the brand has a split identity or trust gap, name it directly — and reflect it in the direction set (e.g., one direction that resolves the split, one that leans into one side).
10. **Use FLEXBOX for footer link columns,** never CSS grid. Grid wraps unevenly at narrow viewports.
11. **Lift drawers to the top level.** NavDrawer and CartDrawer must be siblings of the preview frame, not children. Use `position: fixed; top:0; bottom:0` (not `height: 100%`).
12. **Keep the app shell sticky.** Toolbar stays pinned. Selectors collapsible. Status strip always visible when collapsed.
13. **PHOTO PLACEHOLDERS over stock images.** Contextual SVG placeholders communicate photography needs and avoid licensing issues. Document where real photography belongs in production.
14. **EVERY COMPONENT must work in EVERY theme.** Token-driven only.
15. **DOCUMENT KNOWN LIMITATIONS** explicitly. POC vs production: placeholder photos, simplified calculations, simulated interactions.
16. **For boutique-service hybrids,** the cart system stays in the codebase but homepage hero copy never leads with transactional CTAs. Lead with "book a visit," "schedule a consultation," etc.
17. **For domain-divergent templates,** dispatch via `t.structure` rather than mega-conditional inside shared components. Per-template page components are cleaner than nested if-trees.
18. **For child safety, accessibility, and dark-pattern avoidance,** prefer transparent CTAs ("see your options") over high-pressure ones ("BUY NOW LIMITED TIME"). Trust-sensitive industries especially.
19. **NEVER use em dashes in generated copy.** Headlines, subheads, body, taglines, READMEs, and theme strings use commas, colons, periods, and parentheses instead. Em dashes are a recognizable "AI copy" tell.
20. **WordPress export must stay token-faithful.** Generate `directions.css` straight from the same token values the explorer uses, switch directions with a Customizer body class, and map components to editable CPTs/ACF so content is managed in wp-admin. Provide demo-content fallbacks so a fresh install never looks empty.
21. **Password protection is server-side, with two roles.** When the user asks for it, use a client password and an admin password checked by server middleware, never a password in the client bundle (`VITE_*` values are readable in the page's code). Admin-only code, data and images live under `admin` paths in their own bundle. Open locally until a password is set; fails closed when deployed without one. Include a Log out link wherever the user is signed in. If the request does not say which directions the client sees, ask before building. See `references/access-levels.md`.
22. **Make the in-UI WordPress download accessible and resilient.** Real button semantics, a labelled dialog, focus management, Escape-to-close, and an `aria-live` status. Tailor the download to the active direction, and fall back to the base zip if client-side tailoring fails.
23. **Keep the nav drawer scoped to the device frame** in device-preview contexts: render it inside the previewed viewport (absolute within the device wrapper), not over the whole screen, so the mobile menu behaves like a real device.
24. **The Component Library and Site Preview share ONE theming context.** Lift template/direction, color edits, viewport, and orientation to the app root. Switching tabs never resets the theme. See `references/component-library.md`.
25. **Library controls are chassis chrome, not template theme.** The component list, search, category headers, variant chips, and pin button render in the control (chassis) palette and only borrow the theme accent for active states. The themed device frame holds ONLY the component. Never style the list with template tokens — it would restyle on every direction change and read as a bug.
26. **The component list scrolls inside a viewport-bounded row.** Bound the library row height (`calc(100vh - <header>)`, `overflow: hidden`) so the list scrolls internally instead of growing the page; `overflow-y: auto` alone does nothing without a bounded parent.
27. **Every Library variant is token-driven and interactive.** No hardcoded colors (the color picker and direction switch depend on it); real behavior over screenshots (timers tick, sliders compute, before/after drags). Verify each component renders in every direction and at every device width.

28. **Divi export is on by default and admin-only under access levels.** Every Template Explorer ships the Export to Divi panel and the batch script. With access levels on, only the admin build renders or bundles it.
29. **One region map drives the site and the export.** Every section has a region (header, body, footer) in `SECTIONS`; pages are lists of body sections in `SITE_PAGES`; navigation is `NAV`. The explorer and `divi.js` read the same definitions, and the export throws when a section is used outside its region.
30. **Divi navigation follows WordPress practice.** The header menu is a Divi Menu module with no menu chosen (it shows the Primary Menu location); the site title links home; the footer has link columns. Links resolve by site layout and scope (`navHref`). Never hard-code the header menu as text links.
31. **Write Divi 4 shortcodes that Divi 5 converts.** No `row_alignment`, `equalize_column_heights` or invented attributes (use `custom_css_main_element` flex instead); embed each file's own images; label modules with `admin_label`. Verify on a staging Divi site when one exists, and otherwise say the files were checked for structure only.
32. **Hold the accessibility floor everywhere.** No text under 16px and WCAG AA contrast in every direction, page, layout and export, corrected in the token builder within the same hue. Every section's background differs from its neighbors; a direction whose backgrounds the user defined keeps them.
33. **Export what is on screen.** Exports use the active direction with its live color edits, notice bar text and section switches, and the panel says which direction and options the file carries.

---

## EXAMPLE INVOCATIONS

**Full Template Explorer workflow:**
> "Here's a fine jewelry website — [url]. They want a redesign with multiple directions. They have an e-commerce side and a custom/consultation side."
→ Phases 1–7. Hybrid domain. Load both ecommerce-pages.md and boutique-service-pages.md.

**E-commerce focused:**
> "Build a Template Explorer for a beauty brand. They sell direct."
→ Phases 1–7. Load `references/ecommerce-pages.md`.

**Boutique service:**
> "I need a redesign POC for a wealth advisor. Consultation only, no products."
→ Phases 1–7. Load `references/boutique-service-pages.md`.

**Lightweight fallback:**
> "5 quick homepage concepts for a dental practice. Client meeting Friday."
→ Lightweight POC workflow.

**Skip to templates:**
> "I've already assessed the site. Brand colors are navy, gold, white. Industry: wealth management. Build me 5 directions."
→ Skip to Phase 4. Infer trust-building strategy.

**Iterate on existing:**
> "Template 3 is the winner. Add a testimonial section."
→ Update within the existing artifact. Preserve template identity.

**Divi hand-off with client and admin access:**
> "Build the explorer for a law firm. Password-protect it with a client password and an admin password; admins export each design to Divi Theme Builder and Divi pages."
→ Phases 0–8. Standalone build with `references/access-levels.md`; Export to Divi per `references/divi-export.md`, admin-only; client sees the chosen directions' Site Preview.

**Component library:**
> "Add a component library so the client can browse reusable sections," or "build a component glossary they can play with."
→ Add the Component Library tab. Load `references/component-library.md`. Build the two-tab shell, the chassis component list, variant switcher, and pin-to-Selections; seed one component per family, then fill out by family.

---

## OUTPUT FORMAT

| Deliverable | Artifact Type | Notes |
|------------|---------------|-------|
| Template Explorer | application/vnd.ant.react | Single artifact, two tabs (Site Preview + Component Library), all templates + pages + components + chassis |
| Lightweight POC | application/vnd.ant.react | Single artifact, 5+2 templates + 6 components |
| README / Documentation | text/markdown | Separate artifact, client + dev audience |
| WordPress theme | .zip (installable) | Phase 8 export. Classic theme, all directions via Customizer. See `references/wordpress-export.md` |
| WordPress companion plugin | .zip (installable) | Phase 8 export. CPTs + ACF map components to editable content |
| Divi layouts | .json (Theme Builder packs, page layouts) | Default. In-app Export to Divi (admin-only with access levels) plus `scripts/divi-batch.mjs` and a zip of every file. See `references/divi-export.md` |
| Standalone app | Vite project | Phase 8. Deployable build, optional client and admin passwords (`references/access-levels.md`), in-UI WordPress download (`references/standalone-and-access.md`) |

---

## Reference files

| File | When to read |
|---|---|
| `references/research-layer.md` | **Phase 0 (always)** — full intake script, asset inference checklist, role-to-token mapping, worked examples for theme-direction generation |
| `references/theme-token-reference.md` | Always — defines the token schema all templates use |
| `references/template-explorer-chassis.md` | Building the Template Explorer (Phase 6): viewport switcher, color picker, drawers, source grouping, layout toggle, review options, notice bar editor, section tones and the accessibility floor, role-aware toolbar |
| `references/component-library.md` | **Building the Component Library tab (Phase 5–6)** — two-tab architecture, control-chrome vs themed-viewport rule, scrollable list, variant switcher, pin-to-Selections, the `COMPONENTS` registry shape, and the full 50-component catalog with variants |
| `references/component-library-example.jsx` | A complete validated single-file implementation of the two-tab explorer with all 50 components — crib the chassis wiring, control-chrome list/variant components, shared primitives, and registry shape |
| `references/ecommerce-pages.md` | E-commerce or hybrid domain (Phase 3+) — page set, cart drawer, product page, checkout flow |
| `references/boutique-service-pages.md` | Boutique service or hybrid domain (Phase 3+) — page set, "by appointment" patterns, no-cart-needed patterns |
| `references/component-checklist.md` | Per-component build verification (Phase 5) |
| `references/wordpress-implementation-map.md` | Documentation phase, when client deploys to WordPress |
| `references/wordpress-export.md` | **Phase 8** — generating an installable WordPress theme + companion plugin from the POC (token-to-`directions.css`, Customizer direction switch, CPT/ACF component mapping, block patterns, zipping, install order) |
| `references/divi-export.md` | **Every Template Explorer (Phase 6 and 8)** — region map, WordPress-style navigation, the Export to Divi panel, Theme Builder and page JSON shapes, shortcode helpers, Divi 5 conversion pitfalls, images, downloads, batch script, verification |
| `references/access-levels.md` | **When password protection is requested** — client and admin passwords, server middleware, admin-only bundle and paths, Log out, local dev, verification |
| `references/standalone-and-access.md` | **Phase 8** — packaging the explorer as a deployable Vite app and the accessible in-UI "Download WordPress" button |
| `references/mock-co-worked-example.md` | When you want to see a complete worked example with 8 templates, 11 pages, and the iteration arc that produced them |
