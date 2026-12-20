# Theme Token Quick Reference

There are two token schemas — pick the right one for the mode.

## Lightweight POC schema (5+2 templates)

Components receive theme as prop `s`. Single flat object.

| Token | Type | Purpose | Light Example | Dark Example |
|-------|------|---------|---------------|--------------|
| `dk` | boolean | Dark mode flag | `false` | `true` |
| `bg` | color | Page/section background | `#f9fafb` | `#000000` |
| `card` | color | Card/panel background | `#fff` | `rgba(255,255,255,0.04)` |
| `border` | color | Card/input borders | `#f3f4f6` | `rgba(255,255,255,0.06)` |
| `accent` | color | Primary action color | `#16477c` | `#fbf304` |
| `accentTx` | color | Text on accent backgrounds | `#fff` | `#172d45` |
| `head` | color | Heading text | `#172d45` | `#fff` |
| `tx` | color | Body text | `#374151` | `rgba(255,255,255,0.55)` |
| `muted` | color | Secondary/label text | `#9ca3af` | `rgba(255,255,255,0.3)` |
| `faint` | color | Dividers, inactive states | `#e5e7eb` | `rgba(255,255,255,0.06)` |
| `inputBg` | color | Form input backgrounds | `#fff` | `rgba(255,255,255,0.04)` |
| `inputBd` | color | Form input borders | `#e5e7eb` | `rgba(255,255,255,0.08)` |
| `tagBg` | color | Badge/tag backgrounds | `rgba(251,243,4,0.12)` | `rgba(251,243,4,0.08)` |

### Lightweight CSS custom property mapping

```css
:root {
  --bg: #f9fafb;
  --card: #ffffff;
  --border: #f3f4f6;
  --accent: #16477c;
  --accent-text: #ffffff;
  --heading: #172d45;
  --body: #374151;
  --muted: #9ca3af;
  --faint: #e5e7eb;
  --input-bg: #ffffff;
  --input-border: #e5e7eb;
  --tag-bg: rgba(251, 243, 4, 0.12);
}
```

### Lightweight usage

```jsx
function MyComponent({ s }) {
  return (
    <div style={{ background: s.card, border: `1px solid ${s.border}` }}>
      <h2 style={{ color: s.head }}>Title</h2>
      <p style={{ color: s.tx }}>Body text</p>
      <button style={{ background: s.accent, color: s.accentTx }}>Action</button>
    </div>
  );
}
```

---

## Template Explorer schema (richer)

Components receive theme as prop `t`. Token object is structured into named groups for richer per-template configuration.

### Top-level structure

```javascript
TEMPLATES['template-slug'] = {
  // Identity
  name: 'Template Display Name',
  status: 'complete' | 'planned',
  description: 'One-line description for the selector grid',
  swatchPreview: ['#col1', '#col2', '#col3', '#col4', '#col5'],
  fontPreview: { display: 'Cormorant', body: 'Inter' },
  mood: 'Three · Word · Mood string',

  // Theme mode
  themeMode: 'light' | 'dark',

  // Display typography
  displayEmphasis: 'italic' | 'weight',
  displayWeight: 400,
  displayTracking: '-0.02em',
  displayLeading: 1.05,

  // Structural divergence flag (optional)
  structure: 'rose-gold-salon',

  // Fonts
  fonts: {
    display: '"Cormorant", Georgia, serif',
    body: '"Outfit", -apple-system, sans-serif',
    googleFontImport: 'family=Cormorant:ital,wght@0,400&family=Outfit:wght@300;400;500',
  },

  // Color palette (the editable set in the color picker)
  colors: {
    bg: '#faf8f3',           // page background
    bgDeep: '#e8e2d5',       // emphasis sections, footer
    bgSoft: '#fdfaf3',       // brightest tier
    surface: '#ffffff',      // card surfaces

    text: '#2a2620',         // primary text
    textSoft: 'rgba(42, 38, 32, 0.72)',
    textFaint: 'rgba(42, 38, 32, 0.5)',

    accent: '#8a7d65',       // brand accent — buttons, highlights
    accentBright: '#a8997d', // hover/active state for accent
    secondary: '#5c5346',    // secondary text or muted accent

    border: 'rgba(42, 38, 32, 0.12)',
    borderStrong: 'rgba(42, 38, 32, 0.32)',
    goldLine: 'rgba(138, 125, 101, 0.5)',

    brand: '#cdc4b0',        // for SVG illustrations
    metalPrimary: '#e8e2d5',
    metalShade: '#bdb29d',
    metalDeep: '#8a7d65',
    stoneFill: '#fdfaf3',
    stoneShade: '#cdc4b0',
  },

  // Geometry
  radius: '2px',
  btnRadius: '2px',
  buttonStyle: 'soft' | 'sharp' | 'pill',

  // Photo placeholder styling
  photoStyle: {
    background: '#f0ebde',
    border: '1px solid rgba(138, 125, 101, 0.3)',
    borderRadius: '2px',
  },

  // Hero overlay system
  overlay: {
    hero: 'linear-gradient(180deg, rgba(250, 248, 243, 0.0) 35%, rgba(250, 248, 243, 0.92) 100%)',
    heroBottom: 'linear-gradient(180deg, transparent 0%, rgba(250, 248, 243, 0.95) 100%)',
    cardOverlay: 'linear-gradient(180deg, transparent 60%, rgba(42, 38, 32, 0.7) 100%)',
    cardOverlayText: '#faf8f3',
    cardOverlayAccent: '#cdc4b0',
    heroText: '#2a2620',
    heroTextSoft: 'rgba(42, 38, 32, 0.78)',
  },

  // Navigation styling
  nav: {
    logoColor: '#2a2620',
    ampStyle: 'italic' | 'normal',
    ampWeight: 400,
    ampChar: '&',
    blur: true,
    bg: 'rgba(250, 248, 243, 0.92)',
  },

  // Shadow scale
  shadow: '0 4px 24px rgba(138, 125, 101, 0.12)',
};
```

### Color picker — editable subset

Only 8 tokens are exposed in the live color picker. Others are derived or part of the internal palette:

```javascript
const editableTokens = [
  'bg', 'bgDeep', 'bgSoft',
  'text', 'textSoft',
  'accent', 'accentBright', 'secondary'
];
```

Editing one produces a `pendingEdits[templateSlug][tokenName] = newColor` entry. When saved as a variant, the new template gets a fully resolved `colors` object with the edits merged in.

### Template Explorer usage

```jsx
function MyComponent({ t }) {
  return (
    <div style={{
      background: t.colors.bgSoft,
      border: `1px solid ${t.colors.border}`,
      borderRadius: t.radius,
      fontFamily: t.fonts.body,
    }}>
      <h2 style={{
        fontFamily: t.fonts.display,
        color: t.colors.text,
        fontStyle: t.displayEmphasis === 'italic' ? 'italic' : 'normal',
        fontWeight: t.displayWeight,
        letterSpacing: t.displayTracking,
        lineHeight: t.displayLeading,
      }}>Title</h2>
      <button style={{
        background: t.colors.accent,
        color: t.overlay.cardOverlayText,
        borderRadius: t.btnRadius,
      }}>Action</button>
    </div>
  );
}
```

---

## Adaptation for new clients

1. **Start with the brand's accent color** as `accent` (Lightweight) or `colors.accent` (Template Explorer)
2. **Pick light or dark mode** — determines `bg` family and text contrast direction
3. **Build the neutral scale.** Background → bgDeep → bgSoft (or card → border → faint). For Template Explorer, `bgDeep` is the footer background and emphasis sections — pick a meaningfully different value, not just a slight variation
4. **Set typography.** Display font + body font + emphasis style (italic vs weight). Test that emphasis reads at the planned headline sizes
5. **For per-template structural divergence,** add a `structure` flag and create the Header/PageRenderer dispatcher entry. Only for templates that genuinely diverge structurally — not for chromatic-only differences
6. **Test in both light and dark contexts.** Even if the template is light, the footer often uses `bgDeep` which may need inversion-aware text colors. See `template-explorer-chassis.md` for the dark-footer detection pattern

## The non-negotiable rule

Every component must derive every color from the token object it received. **No hardcoded colors in component JSX.** The color picker depends on this. Save-as-variant depends on this. Adapting to a new client's brand depends on this.

Common violations to watch for:
- Inline `style={{ color: '#1a1d22' }}` instead of `style={{ color: t.colors.text }}`
- Border colors hardcoded in component CSS
- Backgrounds using literal `rgba(0, 0, 0, 0.5)` instead of deriving from tokens
- Helper hex codes in shadow declarations

The only acceptable exception: SVG decorative elements where the token would not produce the intended optical effect (e.g., a stone glint highlight that's always pure white, regardless of theme). Document these as intentional exceptions inline.
