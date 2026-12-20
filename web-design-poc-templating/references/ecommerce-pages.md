# E-commerce Variant — Page Set and Patterns

Use this reference when the client's business is e-commerce: products at SKUs, customers buy without consultation, conversion is "add to cart → checkout."

Examples: consumer goods, fashion, beauty, electronics, mass jewelry, home decor.

For hybrids (consultation arm + retail arm — fine jewelers, bespoke tailors), use both this reference AND `boutique-service-pages.md`.

## Page set

```jsx
const PAGES = [
  { slug: 'home', label: 'Home' },
  { slug: 'collection', label: 'Collection' },     // browse by category
  { slug: 'product', label: 'Product' },            // product detail page (PDP)
  { slug: 'cart', label: 'Cart' },
  { slug: 'checkout', label: 'Checkout' },
  { slug: 'about', label: 'About' },
  { slug: 'reviews', label: 'Reviews' },
  { slug: 'faq', label: 'FAQ' },
  { slug: 'contact', label: 'Contact' },
];
```

Optional additions: gallery, shipping/returns policy, account/wishlist (out of scope for POC unless specifically requested).

## Cart context

Threaded through PageRenderer to all pages that touch cart state:

```jsx
const useCart = () => {
  const [items, setItems] = useState([]);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);

  const addItem = (item) => setItems(prev => {
    const existing = prev.find(i => i.id === item.id);
    if (existing) {
      return prev.map(i => i.id === item.id ? { ...i, qty: i.qty + (item.qty || 1) } : i);
    }
    return [...prev, { ...item, qty: item.qty || 1 }];
  });

  const updateQty = (id, qty) => setItems(prev =>
    qty <= 0 ? prev.filter(i => i.id !== id) : prev.map(i => i.id === id ? { ...i, qty } : i)
  );

  const removeItem = (id) => setItems(prev => prev.filter(i => i.id !== id));
  const clearCart = () => setItems([]);

  const cartCount = items.reduce((sum, i) => sum + i.qty, 0);
  const cartSubtotal = items.reduce((sum, i) => sum + (i.price * i.qty), 0);

  return {
    items, cartCount, cartSubtotal,
    addItem, updateQty, removeItem, clearCart,
    cartDrawerOpen, setCartDrawerOpen,
  };
};

// In TemplateExplorer top-level:
const cartCtx = useCart();
// Pass to PageRenderer and Header
```

## Cart drawer

A slide-in panel from the right showing current items. Header opens it via the cart icon's badge button.

Required behaviors:
- **Item rows:** thumbnail, name, variant, price, qty stepper (- / + / direct input), remove button
- **Empty state:** illustrative SVG + "Your cart is empty" + CTA back to Collection
- **Subtotal** at the bottom (no shipping/tax — those are at checkout)
- **"View cart"** button (goes to /cart page) and **"Checkout"** button (goes to /checkout)
- **Close button** top-right, plus swipe-right-to-close on touch devices
- **Backdrop click** closes the drawer
- **Lifted to viewport level** (sibling of preview frame, not child) — see `template-explorer-chassis.md`

## Cart page

Full-page cart, useful when the user wants a deliberate review before checkout. Differs from the drawer:
- Wider product rows with larger thumbnails
- "Estimated shipping" line item (placeholder calculation OK for POC, flag as illustrative)
- "Promo code" input (UI only, no backend validation)
- "Order notes" textarea (optional)
- Same subtotal logic + checkout CTA

## Product page (PDP)

Standard PDP structure:
- **Image gallery** — main image + thumbnail strip; clicking thumbnails swaps main
- **Product title + price** prominent
- **Variant selectors** — color/size/etc. as button groups (use accent bg when active)
- **Quantity stepper**
- **Add to Cart** button — primary CTA
- **Add to Wishlist** secondary (optional)
- **Description tabs** — Details / Care / Shipping (FAQ-accordion style works)
- **Related products grid** — 4 items, "You might also like"

Add-to-cart should call `cartCtx.addItem({...})` and open the cart drawer for confirmation. Don't navigate — let the user keep browsing.

## Collection page

Grid of products with optional filters:
- **Filter sidebar (desktop) or filter drawer (mobile)** — by category, price range, etc.
- **Sort dropdown** — Newest / Price low-high / Price high-low
- **Product grid** — 3-col desktop, 2-col tablet, 1-col mobile
- **Card structure:** image, name, price, color swatches if relevant, optional "New" or "Best Seller" badge
- **Hover state on cards** — slight lift, second image swap (optional)

## Checkout flow (multi-step)

A 4-step flow within a single page using internal step state:

1. **Shipping address** — name, address fields, country, phone
2. **Shipping method** — radio buttons with name + price + delivery estimate
3. **Payment** — UI only for POC (don't actually process). Show card fields, billing address checkbox, "Same as shipping"
4. **Review and place order** — summary of all previous + line items + place order button

Patterns:
- **Step indicator** in its own card container, flexbox-aligned with form body width below (don't float it freely)
- **Numbered circles:** accent bg when active/completed, faint when pending
- **Progress bar segments** between steps
- **Back button** with border styling (not accent bg)
- **Continue / Place Order button** with accent bg
- **Order summary panel** persistent on the right (or below on mobile) — line items, subtotal, shipping, total
- **Trust signals near the place-order button** — "Secure checkout," return policy, customer service phone

## Hero patterns (e-commerce homepage)

E-commerce heroes typically lead with:
- A hero product or collection with strong photography
- Seasonal or campaign-focused messaging
- A clear primary CTA: "Shop the collection" / "See what's new"
- Secondary CTA: "About the brand" or category navigation

Avoid leading with "Book a consultation" or "Schedule a visit" — those signals belong to the boutique-service variant.

For multi-template explorations, vary the hero treatment per template:
- One template: full-bleed product photography hero
- One template: split layout with product on right, copy on left
- One template: editorial-style with large headline and small product
- One template: grid of multiple products as the hero

## Trust signals (e-commerce specific)

- **Free shipping threshold** — ribbon at top or near hero
- **Return policy** — "30-day returns" prominently
- **Reviews aggregate** — star rating + count, ideally near hero or product
- **Payment method icons** — Visa / Mastercard / etc. in footer
- **Security badge** — SSL, "Secure Checkout"
- **Customer service** — chat widget or phone in header

## Header patterns

E-commerce headers typically include:
- Logo (often centered or left)
- Primary nav: Shop / Collections / About / Contact
- **Search icon** (often expands inline)
- **Account icon** (or "Sign in")
- **Wishlist icon** (optional)
- **Cart icon with count badge** — required
- Sometimes a top announcement bar ("Free shipping on orders over $X")

For per-template structural divergence, vary which icons sit where, but cart icon + count is non-negotiable.

## Anti-patterns

- **Don't lead with consultation language** — "Schedule a fitting" doesn't fit e-commerce. Use "Shop the collection."
- **Don't hide the cart count.** It's a trust and engagement signal.
- **Don't break the add-to-cart on the PDP.** The flow `Click ATC → drawer opens → keep browsing OR checkout` is so well-established that breaking it confuses users.
- **Don't make the checkout multi-page when one-page works.** Multi-step within one page is fine and often preferable.
- **Don't put real payment fields in a POC.** UI placeholders only. Document this clearly in the README.

## Documentation notes for handoff

When documenting an e-commerce POC for production handoff:

- The cart context will be replaced by Shopify cart API, WooCommerce cart, or custom backend
- Product data comes from CMS (Shopify products, WooCommerce posts, etc.)
- Checkout typically integrates with a hosted checkout (Shopify Checkout, Stripe Checkout) — flag where the POC's local state needs to hand off
- Variant selectors map to product variant data structures
- Reviews integrate via Yotpo, Stamped, or Trustpilot — the POC's reviews are placeholders
