---
name: web-design-poc-templating
description: Generates interactive, production-fidelity proof-of-concept website redesign generators as single React artifacts. Default mode is a Template Explorer with multi-template × multi-page × multi-component navigation, viewport device switcher, orientation toggle, live color picker with save-as-variant, and collapsible options pane. Includes decoupled e-commerce and boutique-service domain patterns, plus a lightweight 5+2-template fallback for simpler scope. Use whenever a user mentions website redesigns, design exploration, multi-concept mockups, design system POCs, client-facing prototype generators, brand-system explorations, template comparison tools, or any request that involves showing more than one homepage direction in one artifact.
---

# Web Design and Development POC Templating

## What this skill produces

A single React artifact — the **Template Explorer** — that lets a client navigate **Template × Page × Component** simultaneously. Each template is a fully themed and structurally distinct design direction. Each page (Home, Collection, Product, About, etc.) renders with the active template's identity. Each component (cart drawer, color picker, contact form, etc.) is composable and themable.

The artifact has its own UI shell with viewport device switcher, orientation toggle, color picker, and a collapsible options pane — clients can compare directions, change colors live, and preview at desktop / tablet / mobile sizes without leaving the artifact.

This skill has two scopes:
- **Template Explorer (default)** — full chassis with all the mechanics described above. Use unless the user explicitly asks for the lighter version.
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

See `references/component-checklist.md` for build verification.

### Phase 6: Chassis Build (Template Explorer specific)

Wire the artifact's own UI shell — the chrome around the templates. This is what distinguishes the Template Explorer from the Lightweight POC:

1. **Three-axis selector pane** — Template (slug grid) × Page (PAGES array) × Component (COMPONENTS array)
2. **Viewport device switcher** — desktop / tablet / mobile, container-query-based
3. **Orientation toggle** — landscape / portrait, only enabled for tablet/mobile
4. **Color picker panel** — slide-out, edits 8 core tokens, save-as-variant
5. **Collapsible options pane** — chevron toggle to maximize preview real estate; "Viewing: <Template> / <Page>" status strip stays visible

See `references/template-explorer-chassis.md` for full implementation patterns.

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

---

## WORKFLOW (Lightweight POC mode)

If the user explicitly requests lightweight scope, use this flow:

1. Phases 1–2 above (audit + recommendations) — required regardless of mode
2. Build **5 initial homepage concepts** as a single React artifact with a tabbed selector. Suggested tonal spectrum:
   - Warm and Grounded — empathetic, approachable, community-oriented
   - Bold and Direct — confident, urgent, high-contrast
   - Clean Transparency — data-first, institutional
   - Community First — people-centered, local
   - Modern / Premium — sleek, dark, tech-forward
3. After presenting the initial 5, generate **2 hybrid concepts** that merge the strongest elements — one light, one dark
4. Add a **Components mode** with 6 themed interactive components (location finder, calculator, multi-step form, contact form, live chat, FAQ accordion)
5. Phase 7 documentation as above

The Lightweight POC produces homepage-only concepts. No multi-page navigation, no device switcher, no live color picker, no cart system. Use it when the brief is constrained, the client meeting is soon, or the scope is genuinely a "show me 5 directions" request.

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
│   ├── Color picker button
│   └── Hide/Show Options toggle
├── Options pane (collapsible)
│   ├── Template selector grid
│   ├── Page selector
│   └── Component selector
├── Status strip ("Viewing: <Template> / <Page>") — always visible
├── Preview frame (container-query scoped)
│   ├── Header (template-specific via Header router)
│   ├── PageRenderer (page-specific via dispatch)
│   ├── Footer (template-aware: detects dark-footer templates)
├── NavDrawer (sibling of preview frame, viewport-level)
├── CartDrawer (sibling of preview frame, viewport-level)
└── ColorPicker panel (slide-out)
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

---

## BEHAVIORAL RULES

1. **ALWAYS audit before designing.** The assessment builds credibility and ensures designs solve real problems.
2. **NEVER use lorem ipsum.** Use real or realistic content. Flag estimates as illustrative.
3. **BUILD ITERATIVELY within one artifact.** Expand scope progressively (templates → components → chassis → documentation).
4. **FRAME DELIVERABLES with professional documentation.** READMEs and implementation notes are part of the deliverable.
5. **FAVOR INTERACTIVE PROTOTYPES over static descriptions.** A working calculator generates better client feedback than a screenshot.
6. **SURFACE STRATEGIC ISSUES proactively.** If the brand has a split identity or trust gap, name it directly.
7. **Use FLEXBOX for footer link columns,** never CSS grid. Grid wraps unevenly at narrow viewports.
8. **Lift drawers to the top level.** NavDrawer and CartDrawer must be siblings of the preview frame, not children. Use `position: fixed; top:0; bottom:0` (not `height: 100%`).
9. **Keep the app shell sticky.** Toolbar stays pinned. Selectors collapsible. Status strip always visible when collapsed.
10. **PHOTO PLACEHOLDERS over stock images.** Contextual SVG placeholders communicate photography needs and avoid licensing issues. Document where real photography belongs in production.
11. **EVERY COMPONENT must work in EVERY theme.** Token-driven only.
12. **DOCUMENT KNOWN LIMITATIONS** explicitly. POC vs production: placeholder photos, simplified calculations, simulated interactions.
13. **For boutique-service hybrids,** the cart system stays in the codebase but homepage hero copy never leads with transactional CTAs. Lead with "book a visit," "schedule a consultation," etc.
14. **For domain-divergent templates,** dispatch via `t.structure` rather than mega-conditional inside shared components. Per-template page components are cleaner than nested if-trees.
15. **For child safety, accessibility, and dark-pattern avoidance,** prefer transparent CTAs ("see your options") over high-pressure ones ("BUY NOW LIMITED TIME"). Trust-sensitive industries especially.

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

---

## OUTPUT FORMAT

| Deliverable | Artifact Type | Notes |
|------------|---------------|-------|
| Template Explorer | application/vnd.ant.react | Single artifact, all templates + pages + components + chassis |
| Lightweight POC | application/vnd.ant.react | Single artifact, 5+2 templates + 6 components |
| README / Documentation | text/markdown | Separate artifact, client + dev audience |

---

## Reference files

| File | When to read |
|---|---|
| `references/theme-token-reference.md` | Always — defines the token schema all templates use |
| `references/template-explorer-chassis.md` | Building the Template Explorer (Phase 6); building the viewport switcher, color picker, drawers, etc. |
| `references/ecommerce-pages.md` | E-commerce or hybrid domain (Phase 3+) — page set, cart drawer, product page, checkout flow |
| `references/boutique-service-pages.md` | Boutique service or hybrid domain (Phase 3+) — page set, "by appointment" patterns, no-cart-needed patterns |
| `references/component-checklist.md` | Component build verification (Phase 5) |
| `references/wordpress-implementation-map.md` | Documentation phase, when client deploys to WordPress |
| `references/mock-co-worked-example.md` | When you want to see a complete worked example with 8 templates, 11 pages, and the iteration arc that produced them |
