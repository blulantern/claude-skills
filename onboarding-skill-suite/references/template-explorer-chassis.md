# Template Explorer Chassis

The chassis is everything *around* the template previews — the artifact's own UI shell. This file documents the patterns that distinguish the Template Explorer from a simple template-switcher.

## Three-axis navigation

The Explorer navigates **Template × Page × Component** simultaneously. The user can ask "what does Template 3 look like on the Product page?" or "what does the Cart Drawer component look like in Template 5?"

```jsx
const PAGES = [
  { slug: 'home', label: 'Home' },
  { slug: 'collection', label: 'Collection' },
  { slug: 'product', label: 'Product' },
  // ... see ecommerce-pages.md or boutique-service-pages.md
];

const COMPONENTS = [
  { slug: 'cart-drawer', label: 'Cart Drawer' },
  { slug: 'color-picker', label: 'Color Picker' },
  // ... see component-checklist.md
];

const [template, setTemplate] = useState('dark-luxury');
const [view, setView] = useState({ type: 'page', slug: 'home' });

const t = TEMPLATES[template] || customVariants[template];
```

The selector pane has three zones (Template / Page / Component) and the active selection is derived from `template + view`.

## Viewport device switcher

The Explorer simulates desktop / tablet / mobile preview sizes via a constrained-width container, NOT by resizing the browser. This is critical: the user can preview "what does this look like on mobile" without having to resize their actual window.

```jsx
const [viewport, setViewport] = useState('desktop');
const [orientation, setOrientation] = useState('portrait');

const previewWidth = viewport === 'desktop' ? '100%'
  : viewport === 'tablet' && orientation === 'landscape' ? 1024
  : viewport === 'tablet' ? 768
  : viewport === 'mobile' && orientation === 'landscape' ? 667
  : 375;
```

**Container queries are essential here.** Standard media queries respond to the browser viewport, but the preview frame is *not* the browser viewport. Container queries respond to the parent container's size:

```css
.mockco-template-frame {
  container-type: inline-size;
  container-name: viewport;
}

@container viewport (max-width: 900px) {
  /* applied when the preview frame is ≤900px wide,
     regardless of browser size */
}
@container viewport (max-width: 600px) { /* ... */ }
@container viewport (max-width: 380px) { /* ... */ }
```

**Orientation toggle** flips the dimensions and is only enabled for tablet/mobile. Desktop never has an orientation. Add a `supportsOrientation` flag if you want some viewports to skip it.

## Color picker

Lets the client edit the palette live and save the result as a new template variant. The original templates are never mutated.

```jsx
const [pickerOpen, setPickerOpen] = useState(false);
const [pendingEdits, setPendingEdits] = useState({});  // { templateSlug: { tokenName: newColor } }
const [customVariants, setCustomVariants] = useState({});

const editableTokens = ['bg', 'bgDeep', 'bgSoft', 'text', 'textSoft', 'accent', 'accentBright', 'secondary'];

// Live preview: applied via a getter that overlays pendingEdits onto the active template
const t = useMemo(() => {
  const base = TEMPLATES[template] || customVariants[template];
  const edits = pendingEdits[template] || {};
  return Object.keys(edits).length === 0 ? base : {
    ...base,
    colors: { ...base.colors, ...edits },
  };
}, [template, pendingEdits, customVariants]);

// Save-as-variant: copies the active template + applies edits, gives it a new slug
const saveAsVariant = () => {
  const newSlug = `${template}-variant-${variantCounter}`;
  const variant = {
    ...TEMPLATES[template],
    name: `${TEMPLATES[template].name} (custom)`,
    isCustom: true,
    colors: { ...TEMPLATES[template].colors, ...pendingEdits[template] },
  };
  setCustomVariants(prev => ({ ...prev, [newSlug]: variant }));
  setVariantCounter(v => v + 1);
  setPendingEdits(prev => ({ ...prev, [template]: {} }));
  setTemplate(newSlug);
};
```

UI affordances:
- **Red dot indicator** on the template selector when there are pending edits not yet saved
- **Italic name + sparkles icon** on custom variants in the selector grid (visual difference from baseline templates)
- **Reset button** to discard pending edits
- **Delete button** (only on custom variants) to remove from the variants map

The picker is a slide-out panel — usually right side. Anchor it as a sibling of the preview frame at the viewport level, not inside the scroll area.

## Collapsible options pane

The selector pane (Template/Page/Component) takes vertical space. Once a client knows what they're comparing, they want to maximize preview real estate. Provide a chevron toggle to collapse the pane while keeping a thin "Viewing: <Template> / <Page>" status strip always visible.

```jsx
const [optionsPaneOpen, setOptionsPaneOpen] = useState(true);

// In the toolbar:
<button onClick={() => setOptionsPaneOpen(o => !o)}>
  {optionsPaneOpen ? <ChevronUp /> : <ChevronDown />}
  {optionsPaneOpen ? 'Hide' : 'Show'} Options
</button>

// The pane wrapper:
<div style={{
  overflow: 'hidden',
  maxHeight: optionsPaneOpen ? '800px' : '0px',
  opacity: optionsPaneOpen ? 1 : 0,
  transition: 'max-height 0.4s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.3s ease',
}}>
  {/* selectors */}
</div>

// Always-visible status strip — separate, not collapsed:
<div>Viewing: {t.name} / {pageLabel}</div>
```

The animated max-height collapse is preferable to `display: none` because it preserves the chevron's animation context.

## Drawers — viewport-level rendering

The NavDrawer (mobile menu) and CartDrawer must render against the **viewport**, not inside the preview frame. If you nest them inside the scrollable preview, they inherit the preview's scroll context and don't span full height.

**Wrong:**
```jsx
<PreviewFrame>
  <Header />
  <Page />
  <NavDrawer />  {/* ❌ trapped inside preview's scroll */}
</PreviewFrame>
```

**Right:**
```jsx
<>
  <PreviewFrame>
    <Header onOpenDrawer={() => setDrawerOpen(true)} />
    <Page />
  </PreviewFrame>
  <NavDrawer drawerOpen={drawerOpen} setDrawerOpen={setDrawerOpen} />  {/* ✅ sibling, viewport-level */}
  <CartDrawer cartCtx={cartCtx} />
</>
```

Drawer styles use `position: fixed; top: 0; bottom: 0` (NOT `height: 100%`). `height: 100%` requires the parent to have a defined height, which the viewport doesn't have predictably. `top:0; bottom:0` always spans the full viewport.

## Swipe-to-close gesture (mobile)

Drawers should support swipe-to-close on touch devices. The trick is to ignore swipes that start on interactive children (buttons, links, inputs) — otherwise tapping the close button registers as the start of a swipe.

```jsx
const useSwipeToClose = (onClose, { direction = 'right' } = {}) => {
  const startX = useRef(null);
  const startY = useRef(null);

  return {
    onTouchStart: (e) => {
      // CRITICAL: ignore touches that start on interactive children
      if (e.target.closest('button, a, input, textarea, select')) return;
      startX.current = e.touches[0].clientX;
      startY.current = e.touches[0].clientY;
    },
    onTouchEnd: (e) => {
      if (startX.current === null) return;
      const dx = e.changedTouches[0].clientX - startX.current;
      const dy = e.changedTouches[0].clientY - startY.current;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 60) {
        if (direction === 'right' && dx > 0) onClose();
        if (direction === 'left' && dx < 0) onClose();
      }
      startX.current = null;
      startY.current = null;
    },
  };
};
```

## Cart system (e-commerce variant)

When the domain is e-commerce or hybrid, the chassis includes a cart context that's threaded through the page renderer. See `references/ecommerce-pages.md` for the full cart context shape and the cart drawer / cart page / checkout flow.

## Template-aware footer

A footer used across all templates needs to handle both light-theme templates with light footers AND dark-theme templates / templates with dark `bgDeep` color tokens. Detect the structure flag and swap text colors:

```jsx
const Footer = ({ t, setPage }) => {
  const isDarkFooter = t.structure === 'opal-tanzanite' || t.themeMode === 'dark';
  const footerColors = isDarkFooter ? {
    text: '#fbf6f1',  // cream
    textSoft: 'rgba(251, 246, 241, 0.78)',
    accent: '#d8c89c',  // bright accent on dark
    border: 'rgba(251, 246, 241, 0.15)',
  } : {
    text: t.colors.text,
    textSoft: t.colors.textSoft,
    accent: t.colors.accent,
    border: t.colors.border,
  };
  // ... use footerColors throughout
};
```

This is essential when a light-theme template uses a dark `bgDeep` for the footer (like Opal & Tanzanite, where the footer background is deep tanzanite but the rest of the page is cream — without inverting text colors, the footer becomes dark-on-dark and unreadable).

## Per-template structural divergence

For templates that need genuine structural differences (not just chromatic), use a `structure` flag on the template token + dispatch in Header and PageRenderer:

```jsx
// In TEMPLATES:
'rose-gold-salon': {
  structure: 'rose-gold-salon',
  // ... rest of tokens
},
'silver-atelier': {
  structure: 'silver-atelier',
  // ... rest of tokens
},

// In Header dispatcher:
const Header = (props) => {
  if (props.t.structure === 'rose-gold-salon') return <VitrineHeader {...props} />;
  if (props.t.structure === 'silver-atelier') return <EngravedHeader {...props} />;
  return <StandardHeader {...props} />;
};

// In PageRenderer:
if (currentPage === 'home') {
  if (t.structure === 'rose-gold-salon') return <RoseGoldHomePage {...props} />;
  if (t.structure === 'silver-atelier') return <SilverAtelierHomePage {...props} />;
  return <HomePage {...props} />;
}
// Other pages share standard implementations themed via tokens
```

This is the pattern that allowed Mock & Co's Rose Gold Salon to have an atmospheric image strip while Silver Atelier had an engraved metal plate header — same chassis, structurally distinct expressions.

When NOT to dispatch:
- Templates that only differ chromatically — let tokens handle them via the standard components
- Templates that share a structural pattern (e.g., 4 templates all using StandardHeader) — only dispatch the ones that diverge

## Critical anti-patterns

- **Don't put drawers inside the preview frame.** They lose viewport-level positioning.
- **Don't use viewport media queries for the preview.** The preview frame size is independent of the browser. Use container queries.
- **Don't mutate baseline templates from the color picker.** Save edits as variants, leave originals untouched.
- **Don't render the options pane with `display: none` for collapse.** Use animated max-height for smooth feel.
- **Don't fork the entire artifact for e-commerce vs boutique.** The chassis is universal; only the page set / hero language / cart presence varies.
- **Don't bake color tokens directly into component JSX.** Always derive from `t.colors.X`. The color picker depends on this.

## Toolbar layout

```
┌─────────────────────────────────────────────────────┐
│  Project label        [Desktop][Tablet][Mobile]     │
│                       [Landscape/Portrait]           │
│                       [Colors][Hide Options]         │
└─────────────────────────────────────────────────────┘
│  Template selector grid                              │ ← collapsible
│  Page selector                                       │
│  Component selector                                  │
└─────────────────────────────────────────────────────┘
│  Viewing: <Template name> / <Page name>              │ ← always visible
└─────────────────────────────────────────────────────┘
│                                                       │
│  Preview frame (container-query scoped)              │
│                                                       │
│                                                       │
└─────────────────────────────────────────────────────┘
```
