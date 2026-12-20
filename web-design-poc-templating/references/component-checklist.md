# Component Build Checklist

Use this checklist when building each of the 6 interactive components to ensure
consistency, completeness, and proper theming.

---

## All Components

- [ ] Receives theme object as prop `s`
- [ ] ALL colors derived from theme tokens (zero hardcoded colors)
- [ ] Works in both light and dark themes
- [ ] Renders correctly at mobile (<640px), tablet, and desktop widths
- [ ] Touch targets minimum 44px on interactive elements
- [ ] Font family inherited from Inter system stack
- [ ] No localStorage or sessionStorage in the artifact version (claude.ai artifacts do not support them). In a standalone build, saved settings (for example the notice bar text) may use localStorage inside try/catch, with a working default when storage is unavailable

---

## 1. Location / Store Finder

- [ ] Search input with magnifying glass icon
- [ ] Filter buttons with active state styling (accent bg + accentTx)
- [ ] Inactive filters use faint bg + muted text
- [ ] Location cards show: name, address, phone, hours
- [ ] Distance badge with tagBg background
- [ ] "Directions" button per card with accent styling
- [ ] Grid: 1 col mobile, 2 col desktop
- [ ] Empty state message when no results match
- [ ] Map placeholder with Photo component
- [ ] Search filters by name AND address (case-insensitive)

## 2. Calculator / Estimator

- [ ] Range slider with accentColor set to theme accent
- [ ] Term/option buttons with accent bg when active
- [ ] Inactive buttons use faint bg + muted text
- [ ] Results panel with structured rows (label + value)
- [ ] Top row (primary result) uses larger font size
- [ ] Row dividers use border color from theme
- [ ] Results panel background uses faint or card+border
- [ ] Disclaimer text in muted color, smallest font size
- [ ] Real-time recalculation on slider/button change
- [ ] "Live estimate" badge in header

## 3. Multi-Step Application Form

- [ ] Step indicator in its OWN card container
- [ ] Step indicator card is flexbox-aligned with form body width
- [ ] Numbered circles: accent bg when active/completed, faint when pending
- [ ] Step labels visible on sm+ screens, hidden on mobile
- [ ] Progress bar segments between steps (accent when passed, faint when pending)
- [ ] Form body in separate card below step indicator
- [ ] TLabel components for field labels (muted, uppercase, tracked)
- [ ] TInput / TSelect components using theme inputBg + inputBd
- [ ] Grid layout for side-by-side fields on desktop
- [ ] Back button with border styling (not accent bg)
- [ ] Continue/Submit button with accent bg
- [ ] Legal disclaimer panel on final step with faint bg
- [ ] 3 steps minimum with distinct field groups

## 4. Contact Form

- [ ] Single card container with card bg + border
- [ ] Fields: name, email, phone, subject dropdown, message textarea
- [ ] Subject dropdown with relevant business categories
- [ ] TTextarea with resize-none
- [ ] Response time text in muted color
- [ ] Submit button with accent styling
- [ ] Grid layout for side-by-side fields on desktop

## 5. Live Chat Widget

- [ ] Header bar with accent bg (full width)
- [ ] Agent avatar circle with semi-transparent white bg
- [ ] Agent name in accentTx color
- [ ] Green status dot + "Online now" text
- [ ] Message area with bg background, fixed height (~320px), overflow scroll
- [ ] User messages: accent bg, accentTx text, right-aligned
- [ ] Agent messages: card bg + border, tx text, left-aligned
- [ ] Timestamps in muted color below each message
- [ ] Input bar at bottom with card bg + border-top
- [ ] Send button with accent styling
- [ ] Enter key triggers send
- [ ] Auto-scroll to bottom on new messages (useRef + useEffect)
- [ ] Simulated agent reply after ~1.2s delay
- [ ] Empty message input blocked from sending

## 6. FAQ Accordion

- [ ] Items as rounded cards with border
- [ ] Active item gets card bg, inactive stays transparent
- [ ] Question text in head color, font-weight 600
- [ ] Chevron icon: accent color when open, muted when closed
- [ ] Chevron rotates 180° on toggle (CSS transition)
- [ ] Answer text in tx color with 1.7 line-height
- [ ] Single-open behavior (state tracks open index, -1 for all closed)
- [ ] 6+ items with real, substantive Q&A content
- [ ] Items spaced with gap/margin between
