# Web Design & Development POC Templating — Skill Pack

## What this is

A Claude skill for generating interactive, production-fidelity website redesign proof-of-concept artifacts. Two modes share one skill:

- **Template Explorer (default)** — full chassis with multi-template × multi-page × multi-component navigation, viewport device switcher, orientation toggle, live color picker with save-as-variant, and collapsible options pane. Single React artifact.

- **Lightweight POC (fallback)** — original 5-templates-plus-2-hybrids workflow. For tighter scopes when the user explicitly asks for "lightweight" or has a tight client meeting timeline.

**Both modes run a Phase 0 research layer** that derives 3–5 client-specific theme directions from brand identity and market positioning before any templates render. The client selects a direction from a card grid, and that selection drives the tokens used by the rest of the artifact. Themes are never generic — they're positioning decisions rendered visually.

The skill auto-detects which mode to use based on phrasing and scope cues. It also detects domain — e-commerce vs boutique-service vs hybrid — and loads the relevant page-set reference.

## What's included

```
skills/web-design-poc-templating/
├── SKILL.md                                  ← Core skill
├── README.md                                 ← This file
└── references/
    ├── research-layer.md                     ← Phase 0: intake, role-to-token mapping, theme directions
    ├── theme-token-reference.md              ← Token schemas (lightweight + Template Explorer)
    ├── component-checklist.md                ← Per-component build verification
    ├── template-explorer-chassis.md          ← Viewport switcher, color picker, drawers, etc.
    ├── ecommerce-pages.md                    ← E-commerce variant: cart, checkout, PDP
    ├── boutique-service-pages.md             ← Boutique-service variant: by-appointment, custom, concierge
    ├── wordpress-implementation-map.md       ← POC → WordPress translation guide
    ├── wordpress-export.md                    ← Phase 8: generate an installable WP theme + plugin
    ├── standalone-and-access.md              ← Phase 8: standalone Vite build, in-UI WP download
    ├── divi-export.md                        ← Default: Divi Theme Builder + page JSON export, region map, nav, Divi 5 pitfalls
    ├── access-levels.md                      ← Option: client and admin passwords, server middleware, admin-only bundle
    └── mock-co-worked-example.md             ← Full reference: 8 templates, 11 pages, hybrid jeweler
```

## Trigger phrases

The skill activates on requests like:
- "Redesign this website"
- "Create homepage concepts for [client]"
- "Build a design system for [brand]"
- "Mockups for a client presentation"
- "Create a POC for [website]"
- "Show me multiple template directions"
- "Download this design as a WordPress theme / plugin"
- "Add a WordPress download button to the prototype"
- "Ship the explorer as a standalone app"
- "Password-protect the preview" / "client password and admin password"
- "Export this design to Divi" / "Divi Theme Builder JSON" / "Divi page layouts"
- "Build a template explorer / template comparison tool"
- "I need an e-commerce site redesign"
- "I need a [boutique/consultation/service] business website redesign"

## Workflow (Template Explorer mode)

0. **Research layer** — adaptive intake (assets + four questions), market-role positioning, generate 3–5 named theme directions, render direction-picker card grid; client selects one
1. **Audit** — honest assessment of existing site
2. **Recommend** — strategic improvements by impact
3. **Domain ID + page set** — load `ecommerce-pages.md` or `boutique-service-pages.md` (or both for hybrids)
4. **Templates** — 5–8 directions with shared content, varied tone, optional structural divergence, themed from selected research direction
5. **Components** — themed interactive elements
6. **Chassis** — viewport switcher, color picker, drawers, options pane
7. **Documentation** — comprehensive README for client + dev team
8. **Export and access** — Divi Theme Builder and page JSON (default; admin-only when access levels are on), optional client and admin passwords, WordPress theme + plugin, standalone build

## Workflow (Lightweight POC mode)

Triggered by "5 quick concepts," "lightweight," "simple POC," or short timeline:

0. **Research layer + direction picker** — same as Template Explorer; required even at lightweight scope
1. Audit + recommend
2. 5 initial templates as tabbed selector (themed from selected research direction)
3. 2 hybrid concepts (light + dark)
4. 6 themed components
5. Documentation

## Origin

Originally developed for a multi-location financial services redesign. Evolved through subsequent client work into the Template Explorer chassis — most extensively shaped by an 8-template, 11-page hybrid e-commerce + boutique-service build for a fine jeweler in Monroeville, Pennsylvania (Mock & Co), documented as the worked example in `references/mock-co-worked-example.md`.

The Template Explorer chassis is a strict superset of the Lightweight POC. Anything Lightweight produces, Explorer can produce — at slightly higher build cost. The Lightweight mode is preserved as a fallback for legitimately constrained scopes.

## Installation

1. Open your Claude Project
2. Go to Project Knowledge
3. Upload all `.md` files from this pack
4. The skill activates automatically when relevant requests are detected

**Minimum required:** Upload `SKILL.md` alone for core functionality. The reference files add depth — load them as needed during the build.
