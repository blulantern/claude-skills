# Boutique Service Variant — Page Set and Patterns

Use this reference when the client's business is consultation-driven: appointment-based, "configure to order," lead-time disclosed, conversion is "book a visit" or "schedule consultation" — not "add to cart."

Examples: law firms, financial advisors, dental practices, custom builders, fine jewelers (consultation arm), wellness clinics, architects, photographers, bespoke tailors.

For hybrids (consultation arm + retail arm — fine jewelers with both bespoke and ready-to-wear), use both this reference AND `ecommerce-pages.md`.

## The fundamental difference from e-commerce

E-commerce optimizes for conversion velocity: see product → add to cart → checkout. Speed and ease.

Boutique service optimizes for **trust velocity**: build credibility → demonstrate expertise → invite into a conversation. The client is hiring you for judgment, not buying a SKU. Page architecture, copy voice, and CTA hierarchy all reflect this.

## Page set

```jsx
const PAGES = [
  { slug: 'home', label: 'Home' },
  { slug: 'collection', label: 'Collection' },     // browse work / portfolio
  { slug: 'product', label: 'Detail' },             // case study / project page
  { slug: 'bridal', label: 'Bridal' },              // service vertical (rename per industry)
  { slug: 'custom', label: 'Custom' },              // bespoke / commission process
  { slug: 'concierge', label: 'Concierge' },        // ongoing service tier
  { slug: 'about', label: 'About' },
  { slug: 'reviews', label: 'Reviews' },
  { slug: 'gallery', label: 'Gallery' },
  { slug: 'faq', label: 'FAQ' },
  { slug: 'contact', label: 'Visit / Book' },       // appointment booking
];
```

Optional additions if the business has a product side: cart, product, checkout (load `ecommerce-pages.md` for those).

Rename pages to match the industry vocabulary:
- Law firm: Practice Areas / Attorneys / Insights / Contact
- Architect: Studio / Projects / Process / Inquire
- Wealth advisor: Approach / Team / Insights / Schedule a Conversation
- Fine jeweler: Collection / Bridal / Custom / Heirloom Redesign / Visit

## Hero patterns (consultation-led)

Boutique heroes lead with the **relationship**, not the transaction.

**Primary CTA examples (good):**
- "Book a visit"
- "Schedule a consultation"
- "Begin a conversation"
- "Inquire about your project"
- "Reserve a fitting"

**Primary CTA examples (avoid):**
- "Shop now" — implies buyable inventory
- "Add to cart" — pure e-commerce signal
- "Get started" — too SaaS-y
- "BUY NOW LIMITED TIME" — high-pressure, breaks trust

Headlines should be specific and storied, not aspirational and abstract:
- Good: "A small bench. A long memory."
- Good: "Custom rings, made warm in Pittsburgh."
- Bad: "Discover Your Story"
- Bad: "Where Dreams Meet Craft"

## "By appointment" patterns

A consultation business often wants to surface its hours and visit-only nature without losing visual elegance.

**By Appointment card** — small floating card in the hero corner with:
- Eyebrow ("By Appointment")
- Hours ("Tuesday — Saturday, 10 a.m. to 6 p.m.")
- Humanizing detail ("Most consultations run an hour. Coffee and tea are kept on.")
- Optional CTA ("Reserve a Time")

This pattern says "we're available but on our terms, and we welcome you" — it does the work of disclosing hours without feeling like a hours-listing page.

**Studio status line** — a thin masthead-style line above the wordmark that reads "Pittsburgh · Tuesday · Open until 6" or "Pittsburgh · By Appointment Today." Updates contextually with day-of-week. (Documented in the Mock & Co worked example as the "dateline-masthead" idea.)

## Process / "How it works" sections

Consultation businesses sell the process as much as the output. Standard structure:

1. **Step 1: First conversation** — what to expect ("a 60-minute conversation, no commitment")
2. **Step 2: Design / scope** — proposal, pricing, timeline
3. **Step 3: Build / execute** — the actual work, lead time disclosed
4. **Step 4: Delivery / handoff** — what the final delivery looks like
5. **Step 5: Aftercare** — service, warranty, ongoing relationship

Each step should be honest about timelines. "4-6 weeks" beats "fast turnaround."

## Custom / Bespoke page

For businesses that produce custom work (the most "bespoke service" of all bespoke services):

- **Process explanation** — see above
- **Recent work gallery** — completed projects with brief context
- **What we work with** — materials, scope, methodology
- **Starting price / range** — be honest. "Bridal pieces typically begin at $X" rather than "Contact for pricing"
- **Lead time** — disclosed prominently
- **Inquiry form or "begin a conversation" CTA**

## Service tier / Concierge page

Many boutique businesses have multiple tiers:
- One-time engagement
- Ongoing relationship (annual review, lifetime service, etc.)
- Premium tier (priority access, dedicated contact)

A Concierge page distinguishes them and makes the highest tier feel earned, not pushy.

## About page (boutique-specific)

The About page does heavy lifting — it's where credibility is built. Include:
- **Founder / principal bio** — real person, real story, real photo (or contextual placeholder)
- **Team** if applicable, with names and roles
- **Studio / location photos** — the physical space matters in trust-sensitive industries
- **Founding year + meaningful history** — be honest about timeline. A 2018 studio shouldn't claim "decades of heritage."
- **Values / approach** — short, specific, not platitudes
- **Press mentions / awards** — if any, prominently

Avoid the generic "Founded by passionate people who love what they do" copy. It sounds like every consultancy ever.

## Reviews / Testimonials page

Boutique businesses often have fewer reviews than e-commerce, but the reviews carry more weight. Pattern:

- **5.0-star aggregate** with review count
- **Featured testimonial** — full quote, full context, real name, real location, real date
- **3-4 supporting testimonials** with photos if available
- **Trust signals** — "96% return for service," "98% refer friends" (use real numbers; fabricate only if flagged as illustrative in copy)

Avoid "X yrs average client retention" claims that exceed the studio's age. A 2018 business can't have 28-year retention.

## Contact / Booking page

The conversion page. Should include:
- **Book a visit** form — name, email, phone, preferred date/time, message
- **Studio address with map**
- **Studio hours** explicit
- **Phone** prominent (boutique clients often want to call before they book)
- **Email** (a real one, monitored)
- **Driving directions / parking notes** if studio is destination-based

For multi-location businesses, include a location picker first.

## Header patterns

Boutique service headers typically include:
- Logo (often centered, often with a tagline or established date)
- Primary nav: Collection / About / Visit / etc.
- **Phone number** prominent (boutique clients want to call) — often in the header itself
- **Optional cart icon** (only if the business has a buyable side; otherwise omit)
- **Book / Visit CTA** as a button-style nav item

For multi-template explorations, vary the structural expression of the header:
- One template: traditional centered logo with flanking nav
- One template: left-aligned wordmark with status line ("Open today · Tuesday")
- One template: vertical wordmark / stamped seal expression
- One template: atmospheric image strip alongside the wordmark
- One template: engraved metal plate metaphor

See the Mock & Co worked example for the Vitrine and Engraved Plate header treatments specifically.

## Trust signals (boutique-specific)

- **Founding year** — "Since 2018" rather than vague "established"
- **Local presence** — city / neighborhood mentioned in copy
- **Personal voice** — "I'm Anthony. This is my bench." beats "Our team of skilled artisans."
- **Process transparency** — pricing range, lead times, what to expect
- **Specific testimonials** with names, dates, locations
- **Press / awards** if real
- **Hours of operation** stated
- **"By appointment"** as a feature, not a barrier

## Anti-patterns

- **Don't lead the homepage with a cart or "Shop" CTA** unless there's a clear retail arm. Even hybrids should lead with consultation.
- **Don't claim heritage you don't have.** A 2018 business with copy implying multi-generational continuity reads false.
- **Don't hide pricing if you can disclose ranges.** "Contact for pricing" is a trust killer; "Bridal pieces typically begin at $X" works.
- **Don't use lorem ipsum in About.** Real bios, even if drafted from limited info, beat placeholder copy. Flag what's invented.
- **Don't omit lead times.** Boutique clients respect honesty about timeline more than they respect "fast turnaround" claims.
- **Don't overuse stock-photo-feeling SVG illustrations.** Boutique businesses photograph themselves. Production handoff should call out where real photography is required.
- **Don't make the booking form 15 fields long.** Short forms convert better. Name, email, phone, preferred date, brief message.

## Hybrid considerations

If the business is genuinely both (jeweler with retail + custom):

- Cart system stays in the codebase, threaded through the chassis
- Homepage hero leads with consultation language; cart icon stays in header
- Buyable products live on Collection / Product pages and use the e-commerce add-to-cart flow
- Custom / Bridal / Concierge pages use boutique patterns (no add-to-cart, "begin a conversation" CTA)
- Footer mentions both: "Visit the Studio" + "Shop the Collection"

The Mock & Co worked example is exactly this hybrid pattern. Reference it for concrete guidance.

## Documentation notes for handoff

When documenting a boutique-service POC for production handoff:

- Booking forms typically integrate with Calendly, Acuity, or a custom CRM
- The "By Appointment" card and studio hours should be CMS-editable
- Real photography is a deliverable required before launch
- The founder bio and team page need real content, photos, and credentials before launch
- Lead-time and pricing claims need legal/marketing review for accuracy
- Hybrid sites need product CMS integration (see ecommerce-pages.md handoff notes)
