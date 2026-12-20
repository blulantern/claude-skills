# WordPress Implementation Map

Mapping every POC element to its WordPress production equivalent.

---

## Theme Foundation

| POC | WordPress | Notes |
|-----|-----------|-------|
| Theme tokens (colors, spacing) | CSS custom properties in `style.css` | Define in `:root`, override in Customizer |
| Inter font | `@import` or `wp_enqueue_style` Google Fonts | Include weights 400, 500, 600, 700, 800 |
| Responsive breakpoints | Standard media queries in theme CSS | 640px, 768px, 1024px |
| Dark/light mode | Body class toggle + CSS variable overrides | Optional: Customizer setting or user toggle |

## Page Templates

| POC | WordPress | Notes |
|-----|-----------|-------|
| Homepage concepts | `front-page.php` or ACF Flexible Content | Flexible Content allows section reordering |
| Section blocks | ACF Flexible Content layouts OR Gutenberg blocks | FC preferred for controlled designs |
| Hero section | FC layout with fields: headline, subhead, CTA text/URL, badge text | Image field for background |
| Stats bar | ACF Repeater: number, label, sublabel | 4 items |
| Comparison table | ACF Repeater: feature, industry value, DLC value, highlight flag | Or manual HTML block |
| How It Works | ACF Repeater: step number, icon/image, title, description | 3 items |
| Reviews | ACF Repeater OR Trustpilot API embed | Fields: quote, name, location, date |
| Community section | ACF Repeater: title, description, icon | 3 items |
| Resources grid | WP_Query for posts in "Resources" category | Or ACF Repeater for manual curation |
| Location CTA | FC layout: headline, description, CTA, background image | Split-panel layout |

## Interactive Components

### Location Finder
| Element | WordPress | Plugin/Method |
|---------|-----------|---------------|
| Location data | Custom Post Type: `dlc_location` | Register via `register_post_type()` |
| Fields per location | ACF field group: address, city, state, zip, phone, hours, lat, lng | Attach to `dlc_location` CPT |
| Map display | Google Maps JavaScript API | API key in Customizer or options |
| Search/filter | AJAX endpoint + JS frontend | `wp_ajax_` hooks |
| Geolocation | Browser Geolocation API | "Near me" button |

### Loan Calculator
| Element | WordPress | Plugin/Method |
|---------|-----------|---------------|
| Calculator widget | Shortcode `[loan_calculator]` | Custom JS + PHP shortcode |
| Rate tables | ACF Options page or WP options | Per-state rate configuration |
| Calculation logic | Client-side JS (display) + server validation (submission) | Never trust client-side only |

### Application Form
| Element | WordPress | Plugin/Method |
|---------|-----------|---------------|
| Multi-step form | Gravity Forms multi-page | Or WPForms with page breaks |
| Field mapping | GF fields → CRM/processing API | Webhooks or GF add-ons |
| File uploads | GF file upload field | For pay stubs, ID photos |
| Consent/TCPA | GF consent field | Legal review required |
| Confirmation | GF confirmation page or redirect | Redirect to thank-you page |

### Contact Form
| Element | WordPress | Plugin/Method |
|---------|-----------|---------------|
| Form | Gravity Forms or Contact Form 7 | GF preferred for routing |
| Subject routing | GF conditional notifications | Different email per subject |
| Spam protection | GF + reCAPTCHA or Akismet | Required for public forms |

### Live Chat
| Element | WordPress | Plugin/Method |
|---------|-----------|---------------|
| Chat widget | Third-party embed | Intercom, Drift, Tidio, or LiveChat |
| Styling | Provider CSS overrides | Match theme accent colors |
| Placement | Fixed bottom-right, minimizable | Provider default or custom |
| Hours | Provider business hours settings | Show/hide based on staffing |

### FAQ Accordion
| Element | WordPress | Plugin/Method |
|---------|-----------|---------------|
| FAQ data | ACF Repeater on FAQ page template | Fields: question, answer |
| Accordion behavior | Custom JS or Gutenberg block | Toggle with aria-expanded |
| Schema markup | JSON-LD in page head | FAQPage schema for SEO |
| Categories | ACF Select field per FAQ item | Optional grouping |

## Navigation

| Element | WordPress | Notes |
|---------|-----------|-------|
| Desktop nav | `wp_nav_menu()` with custom walker | Walker for specific markup |
| Mobile hamburger | JS toggle + CSS transition | Accessible: aria-expanded, focus trap |
| Sticky behavior | CSS `position: sticky; top: 0` | With backdrop-filter blur |
| CTA button | Menu item with CSS class `menu-cta` | Styled differently via class |

## Footer

| Element | WordPress | Notes |
|---------|-----------|-------|
| Link columns | 3 widget areas OR ACF Options repeaters | Flexbox layout, NOT grid |
| Legal links | `wp_nav_menu()` secondary menu | Privacy, Terms, Licenses, Compliance |
| Copyright | Dynamic: `© <?php echo date('Y'); ?> Company Name` | Auto-updating year |

---

## Development Phases

### Phase 1: Foundation (Week 1-2)
- Theme scaffolding, CSS custom properties, font loading
- Navigation component (desktop + mobile)
- Footer component (flexbox columns)
- ACF field group registration
- Page template structure

### Phase 2: Homepage (Week 2-4)
- ACF Flexible Content layouts for each section type
- Hero, stats, comparison, steps, reviews, community, resources, CTA
- Responsive testing across all sections

### Phase 3: Components (Week 4-6)
- Loan calculator (shortcode + JS)
- Location finder (CPT + Maps API + AJAX)
- Forms (Gravity Forms configuration + styling)
- FAQ accordion (ACF + JS)
- Chat widget integration

### Phase 4: Subpages (Week 6-8)
- How It Works, Locations directory, Individual location pages
- FAQ full page, About/Story, Resources/Blog
- Apply page, Contact page

### Phase 5: Launch Prep (Week 8-10)
- Performance audit (Core Web Vitals)
- SEO (schema, meta, sitemap, redirects)
- Accessibility (WCAG 2.1 AA)
- Analytics (GA4, conversion tracking)
- Staging review + client UAT
