# UV-C Bottle Store Product Requirements

**Pre-development specification · 26 November 2026 · India-first**

## Product and customer

Build an India-first direct-to-consumer store for an insulated stainless-steel bottle with a closed-cap UV-C cycle. The initial customer is an adult commuter, desk worker or gym user who already carries a reusable bottle and refills it from a known potable source. The store should make it easy to compare variants, understand care, buy when payments are enabled, track delivery and obtain support or compatible replacement parts.

Start with one 500 mL bottle configuration and design the catalog to support later capacities, colors and service parts. The [hardware PRD](product-requirements.md) owns cap safety and physical-product verification. Product copy keeps the intended potable-water use and ordinary washing guidance beside the cycle explanation. Publish microbial-reduction and odor claims only after approval of separate evidence for the finished product.

## Competitor research

Manufacturer listing observations from 26 November 2026. Listed prices are local, and discounts and stock can change by variant. Cycle times and feature descriptions are manufacturer specifications.

| Product | Observed price and market | Configuration and UV-C UX | Storefront pattern |
| --- | --- | --- | --- |
| Ecoop Fles Schoon | ₹2,799, India. 500 mL Peachy Blush shown in stock. | Insulated 500 mL, with 750 mL also shown. One-press 60-second cycle and USB-C. | Color and capacity next to price, tax and shipping details near checkout. [Ecoop](https://www.ecoop.in/products/fles-schoon-uv-c-smart-self-cleaning-water-bottle) |
| Aqua Vault PureX | ₹6,399 promotional price, ₹7,999 list, India. Conflicting stock indicators on the product page. | Insulated 750 mL. Manual three-minute cycle, USB-C, temperature display and hydration reminders. | Box contents, delivery and warranty near the buy action, with a quick-start route. [Aqua Vault](https://www.aquavault.co/products/purex-self-cleaning-smart-water-bottle) |
| LARQ PureVis Insulated | US$99, U.S. 17 oz Monaco Blue displayed with Add to Cart. | 17 and 25 oz options. Manual modes, automatic cycle every two hours, and micro-USB. | Clear gallery, size choice, warranty and product manual. [LARQ](https://www.livelarq.com/purification/larq-bottle-purevis-monaco-blue?size=17oz) |
| UVBrite Go | US$39.99, U.S. 550 mL listing shown in stock. | Manual three- and five-minute modes, USB-C and no physical filter. | Inline specifications, mode explanation, care FAQ and returns information. [UVBrite](https://uv-brite.com/catalogue/go-bottle_18/) |

Ecoop is the closest local price and size reference. Aqua Vault provides a higher-priced local comparison with additional electronics. Put variant availability, cycle and charging instructions, expected delivery, and care and warranty terms near the buy button. Manufacturer efficacy statements describe competitor positioning. The brand's own evidence controls its published claims.

## Scope and implementation decisions

| Area | Decision |
| --- | --- |
| Application | One repository with `frontend/` for Next.js App Router and TypeScript and `backend/` for Node.js, Express REST, MongoDB and Mongoose. Express owns commerce state. |
| Authentication | Email and password with email OTP for customer verification/sign-in, plus password reset. Separate staff sign-in and JWT grant. Use bcrypt for password hashing and separate access and refresh credentials. |
| Payments | Leave the provider open. The v1 scaffold exposes quote and order status contracts and a payment interface. Public checkout clearly shows online payment as unavailable until a provider is connected. Staff can advance explicitly labelled development fixtures through fulfillment states. |
| Shipping | Manual shipment records and tracking IDs in v1. Store carrier and provider references so a later carrier can be integrated. Use configured PIN-code service rules for initial quotes. |
| Admin roles | Super admin manages permissions, sensitive commerce changes and publishing. Restricted staff can process orders and shipments, handle support and moderate reviews within their permissions. |
| Media and hosting | Cloudinary is the initial image-storage target. Use Vercel Services for Next.js and Express with a MongoDB Atlas replica set. Local development can use MongoDB and a separate API process. |

## Customer experience

| Area | Requirement and acceptance criteria |
| --- | --- |
| Home | Hero, featured products, trust information, testimonials and a newsletter form. Show public endorsement and trust claims only when approved. Hide an empty testimonials section in production and identify development fixtures. |
| Catalog | Filter by capacity, color and price and sort by featured, price and newest. Store filters in the URL. Match active variants, respect pagination and handle an empty result. |
| Product detail | Gallery with alt text, selected variant and its price and availability, buy action, capacity, materials, insulation, charging and cycle specs, approved claim and care content, published ratings and related products. Disable buying unavailable variants. Serve indexable HTML using ISR with on-demand invalidation. |
| Cart | Keep guest cart entries in localStorage. Persist signed-in carts in MongoDB, merge on sign-in by variant and surface invalid or excess quantities. Show server-computed totals when the cart is quoted. |
| Checkout | Address, PIN-code serviceability and shipping method, optional coupon, payment state and final order summary. Reprice the cart and validate stock, discount and delivery server-side. Until gateway activation, allow quote review and present online payment as unavailable. |
| Authentication | Signup, email OTP challenge, login with email/password and OTP, sign-out and password reset. Use expiry, attempt limits and generic responses to account-recovery requests. |
| Account | Orders, timeline and tracking link, saved addresses and wishlist. Allow an email-verified, expiring link for guest tracking. Only return the order owner's records to a signed-in customer. |
| Reviews | Accept one rating and review per customer and product after a qualifying line is delivered. Hold it for moderation and calculate ratings from published reviews. |
| Lifecycle emails | Order confirmation, shipment and delivery messages. Process one notification for each corresponding event. Separate opt-in newsletter from transactional content. Abandoned-cart email requires recorded consent and skips purchased or unsubscribed contacts. |

## Staff admin panel

| Area | Requirement and acceptance criteria |
| --- | --- |
| Sign-in and permissions | Dedicated admin login and staff session, with no automatic staff privileges at customer signup. Super admin provisions staff. Express checks permissions for every protected action. Record actor, timestamp, action and target for sensitive mutations. |
| Dashboard | Date-range sales and captured revenue, order-state breakdown and low-stock alerts. Separate refunds from gross collected revenue. Show counts and rate denominators. |
| Catalog and media | Create, edit, publish and archive products and variants, edit prices and adjust inventory by SKU. Bulk upload images through signed uploads within allowed type/size limits and return per-file errors. |
| Orders and invoices | Search and filter by status or order reference. View item, price and address snapshots. Staff can move a valid order from processing to shipped to delivered. Generate an invoice from a qualifying order snapshot. Only authorized staff can initiate provider refunds after integration. |
| Inventory and batch quality | Track on-hand, reserved and held quantities, adjustments and spares. A batch hold blocks new allocations and shipment from held lots and identifies affected shipped orders. Authorized quality actions and the release reason are auditable. |
| Customers and support | View the customer list and order history within permission scope. Authorized staff can block and unblock customers. Blocking revokes sessions and prevents sign-in. Record return, warranty and replacement cases against orders. |
| Promotions and reviews | Create, edit and expire coupons with validity, applicability and redemption limits. Approve, reject or remove reviews with an audit record. |
| Homepage CMS | Edit banners and featured collections in draft, preview and publish to the storefront. Approved copy remains published until a new version is approved and published. |
| Shipping | Record the carrier, tracking ID, tracking URL and status timeline. Require the tracking ID before recording dispatch. |
| Analytics | Top sellers, revenue by date range and a permissioned CSV export. Default to aggregate data and escape values that spreadsheet applications interpret as formulas. |

## Data model

Use timestamps, stable public slugs/references and unique indexes where specified. Store money as integer minor units with currency. Use soft archiving where a catalog or account record is linked to order history. Retain order snapshots independent of edits to the product or saved address.

| Model | Fields and integrity rules |
| --- | --- |
| User | Normalized unique email, bcrypt password digest, verified and blocked timestamps, account type, permissions for staff, display name. Saved address subdocuments have stable IDs. Staff and customer session grants are isolated. |
| Product | Unique slug, title, descriptions, status, marketing and approved claims, specs, gallery asset references, SEO metadata, published rating summary, related product references. |
| Variant | Unique SKU, product ID, capacity in mL, color and code, price and currency, variant media and sale status. Unique product/capacity/color combination. |
| Cart | Unique customer ID, variant IDs, quantities, timestamps and optional entered coupon. The guest representation holds variant IDs and quantities locally without address or payment data. |
| Order | Unique public reference, customer or guest contact, address snapshot, line snapshots, totals, coupon, currency, payment and fulfillment states, inventory reservations, timestamps and idempotency key. |
| Coupon | Unique normalized code, type, amount or percentage, product/variant scope, validity dates, order minimum, usage cap and redemption records. Enforce validity and usage atomically. |
| Review | User, product, qualifying order line, rating 1–5, text, moderation status, timestamps. Unique user/product. |
| Inventory | One record per variant and lot, on-hand and reserved units, hold state, low-stock threshold and movement records. Service spares have independent quantities. |
| Shipment | Order, carrier, tracking ID and URL, state, shipped and delivered timestamps, tracking events and order-line/lot references. The schema supports multiple shipments later. |
| Supporting records | RefreshSession, AuthChallenge, Wishlist, Reservation, PaymentAttempt, ProviderEvent, Refund, SupportCase, MediaAsset, HomepageContent, NewsletterSubscriber, NotificationJob and AuditEvent. Set expiry for credentials and transient challenges, and unique event or job keys for deduplication. |

Payment, fulfillment and refund states advance independently. Server transactions reserve the last available unit at most once. Expired unpaid reservations release stock. A later successful provider event reconciles to a valid reservation or a refund workflow. Provider signatures, amount, currency and order reference must all match before marking an order paid. Duplicate events, checkout requests and refunds must be idempotent. Hold paid orders assigned to quarantined stock until a valid reassignment or refund. [Mongoose transactions](https://mongoosejs.com/docs/transactions.html)

## REST API route map

Routes are relative to `/api`. Public reads expose published data. Validation uses shared conventions for pagination, ID syntax, dates, money and field errors. Errors include a stable code and request ID. Owner checks apply in addition to customer or staff authentication.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | Liveness without dependency or secret details |
| GET | `/products` | Public | Search, filter, sort and paginate published products |
| GET | `/products/:slug` | Public | Product, variants, availability, gallery, related products and SEO |
| GET | `/products/:slug/reviews` | Public | Paginated published reviews |
| GET | `/content/home` | Public | Published hero, features and approved testimonials |
| POST | `/auth/signup`, `/auth/login` | Public | Start password and email verification flows |
| POST | `/auth/verify-otp`, `/auth/resend-otp` | Challenge | Verify or resend a short-lived challenge |
| POST | `/auth/refresh`, `/auth/logout` | Refresh session | Rotate or revoke customer session |
| POST | `/auth/forgot-password`, `/auth/reset-password` | Public or reset token | Request and complete reset, with session revocation |
| GET, PATCH | `/account` | Customer | Read and edit own profile |
| GET, POST | `/account/addresses` | Customer | List and save addresses |
| PATCH, DELETE | `/account/addresses/:id` | Customer | Edit or remove own address |
| GET, POST | `/account/wishlist` | Customer | List or add wishlist entries |
| DELETE | `/account/wishlist/:variantId` | Customer | Remove wishlist entry |
| GET, PUT | `/cart` | Customer | Read or replace account cart |
| POST | `/cart/merge` | Customer | Merge guest entries with account cart |
| POST | `/checkout/quote` | Public | Validate cart, coupon and shipping and compute final prices |
| POST | `/checkout/session` | Public | Reserved contract for idempotent payment-enabled order creation |
| GET | `/orders`, `/orders/:id` | Customer | Own order history and tracking |
| POST | `/orders/track/request` | Public | Send expiring tracking link after verification |
| POST | `/orders/track` | Tracking token sent in the JSON body from the link fragment | Minimal order status and shipment timeline |
| POST | `/products/:slug/reviews` | Customer | Create eligible post-delivery review |
| POST | `/newsletter/subscribe`, `/newsletter/unsubscribe` | Explicit opt-in for signup, signed token or matching account session for removal | Record subscriber consent or withdrawal |
| POST | `/webhooks/payments/:provider` | Provider signature | Future provider events for payment/refund reconciliation |
| POST | `/admin/auth/login`, `/admin/auth/refresh`, `/admin/auth/logout` | Staff credentials or refresh session | Dedicated staff sign-in and session lifecycle |
| GET | `/admin/dashboard`, `/admin/analytics`, `/admin/analytics/export` | Staff by permission | KPIs, date-range analytics and CSV |
| GET, POST | `/admin/products` | Staff by permission | Product list and create |
| GET, PATCH, DELETE | `/admin/products/:id` | Staff by permission | Read, update or archive a product |
| GET, POST | `/admin/products/:id/variants` | Staff by permission | List and create variants |
| PATCH, DELETE | `/admin/variants/:id` | Staff by permission | Edit or archive variant |
| POST | `/admin/media/sign` | Staff by permission | Authorize controlled bulk upload |
| GET | `/admin/inventory` | Staff by permission | Inspect stock by lot |
| PATCH | `/admin/inventory/:id` | Staff by permission | Adjust stock for a lot |
| POST | `/admin/inventory/:id/hold`, `/admin/inventory/:id/release` | Super admin or quality permission | Apply or release an auditable hold |
| GET | `/admin/orders`, `/admin/orders/:id`, `/admin/orders/:id/invoice` | Staff by permission | Filter orders, inspect details and retrieve invoice |
| PATCH | `/admin/orders/:id/status` | Staff by permission | Advance a valid order state |
| POST | `/admin/orders/:id/refunds` | Refund permission | Reserved contract for idempotent provider refund |
| POST | `/admin/orders/:id/shipments` | Staff by permission | Create a manual shipment |
| PATCH | `/admin/shipments/:id` | Staff by permission | Update manual tracking or shipment status |
| GET | `/admin/customers`, `/admin/customers/:id/orders` | Staff by permission | Customer directory and permitted order history |
| PATCH | `/admin/customers/:id/status` | Super admin | Block or unblock and revoke sessions when blocked |
| GET, POST | `/admin/coupons` | Staff by permission | List or create coupons |
| PATCH | `/admin/coupons/:id` | Staff by permission | Edit or expire coupons |
| GET | `/admin/reviews` | Staff by permission | List reviews for moderation |
| PATCH, DELETE | `/admin/reviews/:id` | Staff by permission | Moderate or remove a review |
| GET, PUT | `/admin/content/home` | Staff by permission | Read and edit draft homepage content |
| POST | `/admin/content/home/publish` | Super admin or publishing permission | Publish an approved version and invalidate cache |
| GET, POST | `/admin/support` | Staff by permission | List or create return, warranty and replacement cases |
| PATCH | `/admin/support/:id` | Staff by permission | Update or resolve a case |
| GET, POST | `/admin/staff` | Super admin | List and invite staff |
| PATCH | `/admin/staff/:id` | Super admin | Update staff status and permissions |

Collection routes accept list or create methods and item routes accept read or mutation methods as appropriate. Provider and unfinished operations return explicit unavailable responses in the scaffold.

## Quality requirements and release checks

- **SEO and performance.** Server-render public catalog and product content, with ISR for published product details, canonical URLs, product metadata and structured data, sitemap and robots guidance. Invalidate product pages after catalog changes. Checkout and availability quotes always use live server data. Target mobile LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1 at the 75th percentile after launch. [Next.js ISR guidance](https://nextjs.org/docs/app/guides/incremental-static-regeneration)
- **Security.** Enforce strict validation, secure token expiry and rotation with hashed refresh storage, rate-limited auth and OTP, checked origins/CSRF controls for cookie actions, bcrypt and staff permissions and audit. Keep backend secrets outside the client bundle. Use a same-site custom-domain setup or a same-origin proxy for cookies in production. Mask sensitive data in logs and enforce ownership over account endpoints.
- **Scalability and operations.** Paginate catalog, customer and order lists. Index slugs, SKUs, order/customer/status, active variants and stock lots. Keep the API stateless apart from the database. Use asynchronous, retryable, deduplicated notifications and structured health logs. Use Atlas replica-set transactions for changes spanning inventory and orders. Test restoration before storing live customer data.
- **Accessibility.** Aim for WCAG 2.2 AA, with keyboard access, focus visibility, labels, appropriate live regions and feedback beyond color for key states.
- **Scaffold acceptance.** Build and boot both apps, exercise health and the public storefront, verify staff routes reject unauthenticated requests, and verify payment-disabled checkout communicates its state clearly. Document setup and distinguish enabled routes from placeholders.
- **Before paid release.** Test last-unit contention, stock-hold enforcement, coupon expiry, guest-to-account cart merge, order ownership, role restrictions, moderation, email opt-outs, quote mismatch and payment/refund retry. A configured provider and end-to-end test transactions are required before accepting payment. Verify manual tracking from dispatch through delivery. Use approved claim copy and verified product assets.
