# Component Library (the second tab)

The Template Explorer ships with **two top-level experiences** that share one theming context:

1. **Site Preview** — the page-level explorer (Template × Page), unchanged.
2. **Component Library** — a browsable catalog of reusable, themed components, each offering 2–4 variants the client can compare and pin.

This file documents the Component Library tab: its architecture, its data model, the full 50-component catalog with variants, and the build rules. Read it during Phase 6 (chassis) whenever the POC should include a component glossary/library, or when the user asks for a "component library," "component glossary," "block library," or a way to browse and choose reusable sections.

## Table of contents
1. What the Component Library is
2. Tabbed architecture (the non-negotiables)
3. Control chrome vs themed viewport
4. The scrollable component list
5. Variant switcher + pin-to-Selections
6. Data model (`COMPONENTS` registry)
7. The 50-component catalog
8. Build rules
9. Build order

---

## 1. What the Component Library is

A client-facing catalog where every entry renders **live, in the currently selected template/direction**, and exposes multiple design **variants** for the same job (e.g., a contact form as Simple vs Split-with-info). The client browses the list, flips variants, previews at device sizes, and pins the variants they want — assembling a shortlist of components for their site on the fly.

It is the same idea as the old flat "Component" axis, promoted into a first-class, browsable experience with per-component variants.

## 2. Tabbed architecture (the non-negotiables)

- **One mode switch at the top of the chassis:** `[ Site Preview ] [ Component Library ]`. It sits in the toolbar above the selector pane. Site Preview is the existing explorer, untouched.
- **One shared theming context at the app root.** The active template/direction, any live color-picker edits (`pendingEdits`), the viewport device, and the orientation all live in root state and are consumed by both tabs. Switching tabs never resets theme. Editing colors in Site Preview is already applied when you flip to the Library, because it is the same `t` object, not a copy.
- **Both tabs reuse the same global chrome:** template selector, viewport switcher, orientation toggle, color picker, collapsible options pane, status strip.
- **The Page selector is Site-Preview-only;** the Library replaces it with the component list. Show the Page selector only when `mode === 'site'`.

## 3. Control chrome vs themed viewport

This is the rule that keeps the experience coherent: **the controls belong to the app shell, the content belongs to the theme.**

- The component **list**, its **search**, the **category group headers**, the **variant switcher chips**, and the **pin button** are all rendered in the chassis (dark control) palette — the same `UI` tokens the toolbar uses. They are NOT styled with template tokens.
- The only thing the controls borrow from the active theme is the **accent color** for active/selected states, exactly as the toolbar already does (active tab, selected page).
- The **device frame holds ONLY the themed component.** Nothing template-styled bleeds into the controls; nothing chassis-styled bleeds into the preview.

Rationale: a client tweaking the Obsidian theme should see the component change inside the frame, while the list and switches stay a stable, neutral control surface. If the list were theme-styled, it would restyle itself every time the client changed direction, which reads as a bug.

## 4. The scrollable component list

- The list is a **left pane in the chassis**, grouped by category, with collapsible/visible group headers and a search-to-filter box pinned at the top and a "N components · M variants" count pinned at the bottom.
- **It must scroll independently.** Bound the library row to the viewport (`height: calc(100vh - <header height>)`, `overflow: hidden`) so the inner list (`flex: 1; min-height: 0; overflow-y: auto`) scrolls within itself instead of growing the page. Without the bounded parent height, `overflow-y: auto` never triggers and the whole page grows.
- Clicking an item sets `activeComponent` and resets the variant to that component's first.
- The preview area scrolls independently of the list.

## 5. Variant switcher + pin-to-Selections

- A **variant chip row** sits in a chassis bar above the device frame (chip group styled like the device switcher; active chip uses the theme accent). Components with internal states (empty/filled/success) can add a small secondary state toggle.
- **Pin-to-Selections** demonstrates "assemble the site on the fly." A `Use this variant` button stores `{ [componentSlug]: variantId }`. A toolbar **Selections** badge shows the count; a popover lists the chosen component + variant and can jump back to any. This turns the catalog into a lightweight selection spec.
  - This is **on by default** but isolated: it is a single piece of state plus one button and one popover. Remove it cleanly if the client only wants a catalog, not a builder. Later it can export a real selection manifest (component → variant → page-zone).
- The device switcher applies to the **component** preview, so each component can be previewed at desktop / tablet / mobile.

## 6. Data model (`COMPONENTS` registry)

Mirror the `TEMPLATES` and `PAGES` constants. One array of category groups; each component has a slug, name, one-line desc, and 2–4 variants. Each variant is a **function component that receives `t`** (the resolved theme) and renders token-driven only.

```jsx
const LIBRARY = [
  { cat: "Lead Capture", items: [
    { slug: "contact", name: "Contact form", desc: "Inbound message capture.",
      variants: [
        { id: "simple", label: "Simple",       C: CF_Simple },
        { id: "split",  label: "Split + info",  C: CF_Split  },
      ] },
    // ...
  ]},
  // ... other categories
];
const FLAT = LIBRARY.flatMap(g => g.items);
```

Root state for the Library:

```jsx
const [mode, setMode] = useState("site");          // 'site' | 'library'
const [active, setActive] = useState("contact");   // component slug
const [variant, setVariant] = useState("simple");  // variant id
const [selections, setSelections] = useState({});  // { slug: variantId }

const comp = FLAT.find(c => c.slug === active) || FLAT[0];
const v = comp.variants.find(x => x.id === variant) || comp.variants[0];
const Cmp = v.C;
const pinned = selections[comp.slug] === v.id;
```

Render: `<Cmp t={t} />` inside the themed device frame; `ComponentSidebar` and `VariantBar` in chassis palette.

Variant `id`s must be unique **within a component** (the switcher finds by id); slugs must be unique across the library.

## 7. The 50-component catalog

A clean default set spanning six families. Counts: 50 components, ~110 variants, every component 2–4 variants. Adapt names/content to the client; keep the families.

### Lead Capture (8)
| Component | Variants |
|---|---|
| Contact form | Simple · Split + info |
| Client intake | Single screen · Step wizard |
| Appointment scheduler | Service + time · Calendar grid |
| Quote / estimate | Short form · Builder |
| Callback request | Inline · Card |
| Newsletter capture | Inline bar · Card |
| Feedback / rating | Stars · NPS scale · Emoji |
| Waitlist / early access | Inline · Card |

### Commerce (8)
| Component | Variants |
|---|---|
| Product grid | Uniform · Editorial |
| Product configurator | Chips · Accordion · Live preview |
| Cart & checkout | Bag summary · Express |
| Digital download | License card · Unlock after pay |
| Donation widget | Tiered amounts · Goal progress |
| Wishlist / favorites | Grid · Drawer list |
| Gift card | Amount · Design picker |
| Bundle / kit builder | Pick any 3 · Kit tiers |

### Conversion (7)
| Component | Variants |
|---|---|
| Membership pricing | Tiers · Monthly / annual |
| Order tracking | Stepper · Status card |
| Reservation / deposit | Party + day · Deposit hold |
| Countdown timer | Banner · Inline ticker · RSVP |
| Comparison table | Matrix · Two column · Highlight |
| Promo / announcement | Top bar · Code strip · Ribbon |
| Referral / invite | Share link · Email invite |

### Media (7)
| Component | Variants |
|---|---|
| Audio player | Mini · Full + waveform |
| Video player | Hero · Modal · Inline tabs |
| Podcast library | Episode list · Featured + grid |
| Image gallery | Grid · Carousel |
| Portfolio / work | Grid · Filterable · Featured |
| Lookbook / shoppable | Hotspots · Editorial · Grid |
| Social feed | Grid · Masonry |

### Trust (8)
| Component | Variants |
|---|---|
| Testimonials | Slider · Wall |
| Team directory | Grid · Detail |
| Stats band | Counters · Icon stats |
| Press / logo wall | Row · Marquee |
| Before / after | Drag slider · Toggle |
| Certifications / badges | Row · Grid |
| Awards / recognition | List · Wall |
| Guarantee / promise | Cards · Single |

### Utility (12)
| Component | Variants |
|---|---|
| Store locator / map | Single · Multi-location |
| Cost calculator | Simple · Detailed |
| FAQ | Accordion · Categorized |
| Search & filter | Sidebar facets · Top bar · Chips |
| Live chat | Bubble · Docked |
| Hours & availability | Week grid · Today status |
| Process / steps | Vertical · Horizontal |
| Cookie consent | Bar · Modal |
| Product finder quiz | Multi-step · Single question · Result |
| Size / fit guide | Table · Selector |
| Account dashboard | Overview · Bookings |
| Language / currency | Dropdown · Toggle |

Domain note: not every client needs all 50. For boutique-service businesses, lead Lead Capture / Conversion / Trust and trim commerce-heavy entries (cart, configurator, gift card). For e-commerce, the reverse. The families stay; prune within them.

## 8. Build rules

1. **Every variant is token-driven.** No hardcoded colors in any component. Derive every color from `t.colors.*` (and `onColor()` / luminance helpers for contrast on accent and `bgDeep`). This is the same non-negotiable rule as the templates: the color picker and direction switching depend on it.
2. **Controls use chassis `UI` tokens, not template tokens.** Only the accent is borrowed for active states. See §3.
3. **The list scrolls inside a viewport-bounded row.** See §4. Do not rely on `overflow-y: auto` without a bounded parent height.
4. **Variants are real and interactive,** not screenshots. A countdown ticks (interval + cleanup), a before/after drags, a quiz steps, calculators compute, chat panels and accordions toggle. Interactive prototypes generate better client feedback than static mockups.
5. **Real, client-native copy.** No lorem ipsum. No em dashes in sample copy (commas, colons, periods, parentheses). Flag invented numbers (e.g., award names, press logos, referral codes) as illustrative.
6. **Photo placeholders, not stock images.** Contextual labelled placeholders communicate photography needs and avoid licensing issues.
7. **A handful of shared primitives keep components terse:** themed `H`, `P`, `Eyebrow`, `Btn`, `Card`, `Input`, `Textarea`, `Field`, `Chip`, `Photo`. Build these once against `t`, reuse everywhere.
8. **`present` validation:** every component must render in every direction (light + dark) and at every device width. Audit for `bgDeep`-on-dark text inversion (use `onColor(bgDeep)`), and for components that use `surface` (translucent on dark themes).

## 9. Build order

1. Lift theming + viewport state to the app root (if not already), add the top-level mode tabs.
2. Build the Library shell: chassis component sidebar (search + grouped scrollable list), chassis variant bar, themed device frame, shared chrome wired in.
3. Seed one component per family with 2–3 variants to validate the pattern end to end (theming, device switch, pin).
4. Fill out the remaining components in batches by family.
5. Verify with §8 (token-driven, every theme, every device, list scroll, pin).

---

## Worked example

`references/component-library-example.jsx` is a complete, validated single-file implementation (the Lumen & Larch sample): three directions, a Site Preview tab, and a Component Library tab with all 50 components / ~110 variants, the chassis component sidebar, variant bar, pin-to-Selections, shared color picker, and viewport switcher. Crib the chassis wiring, the `ComponentSidebar` / `VariantBar` control-chrome components, the shared primitives (`H`, `P`, `Btn`, `Card`, `Chip`, `Photo`, etc.), and the registry shape directly from it; swap in the client's directions, content, and catalog subset.
