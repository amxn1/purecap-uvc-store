# UV-C Bottle Store

An India-first commerce application for an insulated stainless-steel bottle with a closed-cap UV-C cycle. `Purecap` is the demo storefront name. The [storefront PRD](docs/storefront-prd.md) covers competitor evidence, customer and staff flows, model definitions, the REST contract and acceptance criteria. See the [hardware PRD](docs/product-requirements.md) for product verification.

## Project layout

| Folder | Responsibility |
| --- | --- |
| `frontend/` | Next.js App Router and TypeScript storefront, account screens and separate staff console |
| `backend/` | Express REST API, Mongoose models, authentication and authorization, validation and transactional commerce routes |

## Start locally

Use Node.js 24.19.0 (pinned in `.node-version`) and npm. The demo storefront and API health check can run without an Atlas account. For persisted data and authentication, configure MongoDB in the backend and follow the database setup below.

From the repository root, start the API in the first terminal.

```powershell
Set-Location backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npm run dev
```

From the repository root, start the storefront in a second terminal.

```powershell
Set-Location frontend
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
npm ci
npm run dev
```

Open the [storefront](http://localhost:3000), [catalog](http://localhost:3000/shop), [staff sign-in](http://localhost:3000/admin/login), or [API health check](http://localhost:5000/api/health).

### Database and authentication

1. Set `MONGODB_URI` in `backend/.env` to a local database or an Atlas URI. Use a replica set for transaction-backed commerce operations.
2. Generate three distinct secrets of at least 32 characters and set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `AUTH_CHALLENGE_SECRET`. This command prints a fresh value each time.

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. To test local email challenges, set `AUTH_DELIVERY=console` in `backend/.env` and use a test address. The development API prints the OTP or reset challenge in its terminal. Configure a real email transport before enabling public auth or lifecycle mail.
4. Point the API at an isolated development database. Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` if you want an initial super admin, then run `npm run seed` from `backend/`. This creates the demo catalog and an unpaid fixture order, `DEMO-0001`. Use a replica set for manual shipment transactions.
5. Keep backend secrets in the backend environment. The frontend variables prefixed with `NEXT_PUBLIC_` are visible in browsers.

## Commerce and integrations

The storefront supports catalog filters, customer and guest carts, address management, wishlists, verified reviews, order tracking and an installable web app. The staff console includes catalog management, batches and holds, manual shipments, support tickets, refunds, role permissions, audit history and revenue exports.

- **Delivery.** Set `SERVICEABLE_PIN_PREFIXES=560` and `SHIPPING_FEE_PAISE=6000` to try a ₹60 quote for PIN `560001`. No prefix means no delivery area. The demo catalog supports `DEMO10` for a 10% discount and cannot take payments.
- **Email.** Set `AUTH_DELIVERY=resend`, `EMAIL_FROM` and `EMAIL_SERVICE_API_KEY` for real delivery. Use console delivery only with local test accounts. Staff can send product updates and trigger abandoned cart reminders.
- **Media.** Local concept images are included. For signed image uploads, configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` on the API.
- **Catalog.** The public HTML and Markdown views share the API base configuration. Product claims and sample prices require review before publication. The [hardware targets](docs/product-requirements.md) still require finished-product testing. Existing database descriptions are preserved by seeding. Review older seeded items, particularly the Pro and Mini, in the staff console.

### Payment controls

Run `npm --prefix backend run check:payments` for an offline configuration check. Add `-- --verify` to verify the configured test credentials with a read-only Razorpay order lookup using a random receipt. Neither command prints keys or creates an order. The credential check can run with checkout disabled. A failed check exits nonzero. A 401 means Razorpay rejected the credentials. Check the active test key ID and matching secret in the server environment before retrying. This check does not test database connectivity, webhook delivery or payment capture.

**Hosted checkout is test-only.** The browser and server reject new checkout sessions with live keys. Use separate values for the test API secret and three application secrets, a test key ID, a MongoDB URI, a delivery prefix and HTTPS storefront origins. At [purecap.cv](https://purecap.cv), add a bottle, enter PIN `560001` and choose **Test payment**. Use Razorpay’s mock bank. Never enter real banking details.

Hosted test sessions use synthetic contact details. They expire after 30 minutes and do not create sales, redeem coupons, send order emails, allocate inventory or enter shipping. The server verifies the signed checkout response and looks up the payment with Razorpay. It reports success only for a matching captured payment. If the window closes before verification, no purchase is recorded. These isolated sessions do not require a webhook. If configured, signed captures confirm the matching unexpired test session only.

The separate local order and fulfillment flow requires a distinct webhook secret. The backend still accepts signed events for existing orders when new sales are disabled. It verifies the [original webhook body](https://razorpay.com/docs/webhooks/validate-test/) and stores a digest instead of the full event. Staff retries reuse the [provider refund key](https://razorpay.com/docs/api/refunds/normal-refunds-idempotent/).

The API combines per-process IP limits with shared MongoDB counters for authentication. Each normalized email has separate 15-minute windows for customer and staff login (10 requests each), signup, recovery and OTP resend (5 each). These counts include successful requests. A 429 response includes `Retry-After`. The `authwindows` collection expires automatically and is excluded from manual snapshots. Set `TRUST_PROXY_HOPS` for the actual proxy chain. Keep general traffic limits at the hosting edge as well. Browser cookie operations require the configured origin in production.

See the [security review](SECURITY-REVIEW.md) for coverage, tests and outstanding operational checks.

### Restart the configured local Razorpay test store

From the repository root, run `npm --prefix backend run dev:payments`. Wait for the test API to report ready. In another terminal, run `npm --prefix frontend run dev -- -H 127.0.0.1` and open [the local store](http://localhost:3000). The backend command starts the authenticated, single-member MongoDB replica on loopback and the API on port 5000. It uses the development dependencies. The first start may download the MongoDB binary.

Use guest checkout with synthetic contact details, delivery PIN `560001` and a test bottle. Check for **Razorpay test mode** before proceeding. Select Netbanking and use the [Razorpay mock bank](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/) to simulate success or failure. No real bank or card details are needed. The test runner disables admin bootstrap and outgoing email. For a local sign-in demo, run `npm --prefix backend run dev:payments -- --demo-login`. This prints one-time codes in the local terminal. Keep the terminal private. Its test colours, stock and orders stay in `.purecap-test/` between runs. Keep that directory and both environment files private and out of deployments.

The local setup uses `RAZORPAY_TEST_ONLY=true`, which rejects live credentials, and `NEXT_PUBLIC_DEMO_CATALOG=false` in the frontend. For a new local workspace use a dedicated `MONGODB_URI` of the form `mongodb://purecap:<64-random-lowercase-hex-characters>@127.0.0.1:27189/purecap_razorpay_test?replicaSet=purecapTest`. Set `SERVICEABLE_PIN_PREFIXES=560` for simulated delivery. Keep the generated database password and independent secrets stable across restarts. The test launcher seeds the four models and extra test finishes. The checkout callback verifies the signed result and checks capture directly with Razorpay. External webhook delivery requires a separate reachable HTTPS endpoint and the matching secret in the test dashboard.

### Razorpay test setup

1. Use a dedicated replica set, a serviceable delivery PIN and a database product with sellable inventory. Set `NEXT_PUBLIC_DEMO_CATALOG=false`. Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and a separate `RAZORPAY_WEBHOOK_SECRET` on the backend. Leave the keys empty to disable payments.
2. Configure automatic capture and point the [Razorpay webhook](https://razorpay.com/docs/webhooks/) to `/api/webhooks/payments/razorpay` on the reachable API. Subscribe to `payment.captured`, `order.paid`, `payment.failed`, `refund.processed` and `refund.failed`. Use the matching webhook secret.
3. Checkout verifies the payable total and reserves stock. An authorization returns HTTP 202 while capture is pending. Only captured orders with a remaining balance and no pending refund may advance to processing or shipment. The explicitly marked development fixture is exempt outside production.
4. `RESERVATION_TTL_MINUTES` defaults to 15. Catalog availability reads and checkout release expired holds, and the persistent Node server also checks every minute. A failed attempt leaves stock and coupon reservations in place until expiry so the customer can retry. A late capture attempts to allocate stock again and records the paid discount once, even if a different order has since taken the last coupon slot. Staff should review or refund orders on hold.
5. A full refund before shipment cancels fulfillment and releases reserved stock. Refunds after dispatch leave physical stock unchanged. If the provider response is lost, check the payment and retry the same request with the original idempotency key. A pending refund blocks further refunds and dispatch until reconciled. Staff with `refunds:write` can check its status with `POST /api/admin/refunds/:id/reconcile`. Supply an empty JSON object for a known provider ID. For a lost provider response, supply `{"providerRefundId":"rfnd_…"}`. The refund must then carry the matching local ID in its Razorpay notes. Reconciliation reads the provider record without initiating another refund.

## Checks

Run from the repository root after installing both packages. GitHub Actions runs the backend and frontend tests, lint, typecheck, build, smoke tests and both npm audits on each push and pull request. Run the dashboard browser checks locally. Use `npm --prefix frontend run format` to apply Prettier.

```powershell
npm --prefix backend test
npm --prefix frontend test
npm --prefix frontend run lint
npm --prefix frontend run typecheck
npm --prefix frontend run test:smoke
npm --prefix frontend run test:dashboards
npm --prefix frontend run build
```

The dashboard suite launches installed Chrome against a local production build and a temporary MongoDB replica set. It checks customer, vendor, restricted staff and super admin access, including refresh, sign-out, feedback, stock reporting and CSV export. It also checks the homepage, consent with a stub Google tag, mobile install instructions, cache exclusions and offline fallback. Set `BROWSER_CHANNEL=msedge` for installed Microsoft Edge. Run the build-based suites sequentially because they share the Next.js output directory.

For iPhone emulation with WebKit, run `node frontend/node_modules/playwright-core/cli.js install webkit` once, then set `TEST_WEBKIT=1` for the dashboard suite. Otherwise both device profiles use the selected Chromium browser. On physical devices, open the shop in Safari on iPhone and Chrome on Android. Choose analytics preferences, open the install guide, install the app, launch from the home screen and check that the install banner disappears. Verify that private screens are unavailable offline, then reconnect before checking the cart.

Run `npm --prefix frontend run test:speed` to measure the deployed homepage or pass a local URL after `--`. Each width gets three fresh browser contexts without a service worker. Compare median transfer sizes and paint times on the same machine. These short lab runs do not measure field percentiles.

Backend tests use an isolated MongoDB replica set and a simulated Razorpay client. The first run may download a MongoDB binary. The smoke suite builds and starts Next.js with a temporary local demo API, checks storefront and Markdown responses, and stops both services. Run the regular build with your intended API available before starting or deploying the frontend.

## Store analytics and feedback

Open `/admin/analytics` with `analytics:read`. Choose the UTC date range and click **Apply dates** before exporting. The default is the last 30 days including today. Both CSV downloads require `analytics:export`. The daily report includes days without activity and supports up to 366 days.

- Registrations use the first customer email verification time. Conversion is the share of those customers who paid at least once between verification and the end of the range. A later refund does not erase an earlier conversion. Guest orders contribute to sales separately. Development fixture orders are excluded. Keep test payments in a separate database.
- Storefront visits and browser errors require opt-in. Customers can change their choice at `/privacy`. A visit starts on a tracked page in a new tab or after 30 minutes of inactivity. Visits are estimates. A browser can block or repeat an event. Only aggregate counts by UTC date and page group are saved for 400 days. One page view can report at most one uncaught error. API 5xx counts are best effort while MongoDB is available.
- Signed-in customers can submit a rating and comment at `/account/feedback`. Staff with `feedback:read` can see the 50 most recent submissions at `/admin/feedback`. The feedback collection stores no customer identifier. Its TTL index expires entries after 180 days. Ensure MongoDB has created the indexes on DailyMetric, StoreFeedback and User.

### Optional Google setup

Set the public GA4 web stream ID in `NEXT_PUBLIC_GA_MEASUREMENT_ID` and the Search Console HTML tag's content value in `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` before building the frontend. Leave them empty to keep both integrations off. Never put private keys or service account credentials in public environment variables.

After deployment, verify the URL-prefix property for `https://purecap.cv/` using the [HTML tag method](https://support.google.com/webmasters/answer/9008080) and submit `https://purecap.cv/sitemap.xml`. In GA4, disable automatic page history measurement and check Realtime after opting in. The site sends grouped page views and [recommended events](https://developers.google.com/analytics/devguides/collection/ga4/reference/events) for first verification, checkout opening and verified payment. Test-mode Razorpay sessions skip both commerce events. Browser-only purchase events can miss webhook-only completions. Use the database report to reconcile payments.

### Availability checks

The GitHub Actions workflow **PureCap availability** checks the homepage and `/api/health/ready` twice an hour when enabled on the default branch. It also supports manual runs. Three failed attempts fail the job. Review the run history for downtime and enable GitHub Actions failure notifications for the account responsible for the store. No third-party alert recipient is configured.

## Database backup and recovery

Use the commands below on a trusted operator machine with the backend dependencies installed. The store has no public backup endpoint. These commands do not automatically schedule backups or read the web application's environment file.

1. Use a secret manager to supply `BACKUP_KEY_BASE64` (32 random bytes encoded as Base64). Keep a recovery copy separately from the archives. For backups, also supply `BACKUP_MONGODB_URI` with read access and an explicit source database on a snapshot-capable MongoDB replica set.
2. Run the backup daily from a private scheduler, using a unique absolute filename on protected storage outside the repository. Alert on a nonzero exit or a missing daily file. Copy verified archives to separate storage with restricted access and a retention policy. The command refuses to overwrite files.
3. Verify with the same key. Verification can run without any database connection. Schedule periodic restore drills.
4. For recovery, supply `RESTORE_MONGODB_URI` with write access only to a new empty database named `purecap_restore_<suffix>` on an isolated server. Use a fresh name after a failed restore. Never point a drill at the running store.

```sh
npm --prefix backend run db:backup -- /private/backups/store-2026-12-22.pcbackup
npm --prefix backend run db:verify -- /private/backups/store-2026-12-22.pcbackup
npm --prefix backend run db:restore -- /private/backups/store-2026-12-22.pcbackup
```

The encrypted archive covers registered PureCap collections and indexes, excluding sessions and authentication challenges. It excludes media files, hosting settings, database users and external payment history. Pause schema migrations during export. The uncompressed archive is limited to 64 MiB. Use managed database backups for larger stores or point-in-time recovery.

After restore, keep checkout, mail and background jobs offline while comparing totals, users, stock, reservations and pending notifications. Reconcile payments and refunds with Razorpay, including events after the snapshot. Review access changes since the backup and rotate session secrets before a separately authorized cutover. Retain the original database for rollback.

## Deployment

Super admins can check payment, delivery and email settings in **Admin → Overview → Store configuration**. The indicators check configuration only. A missing webhook secret disables webhook processing. Enabling real sales requires a separate release and an end-to-end review of checkout, webhooks, capture, notifications and fulfillment.

- Use Vercel Services for both applications. The root `vercel.json` also describes a combined deployment. Leave the public API URL unset for same-origin `/api` requests. The server prefers `BACKEND_API_URL` when supplied. Set `NEXT_PUBLIC_DEMO_CATALOG=false` for production.
- `/api/health` provides process liveness. `/api/health/ready` returns HTTP 503 without a working database unless the development demo is active.
- Before accepting real orders, reconcile historical captures, outstanding refunds and stale reservations against provider records. Previously stored events and orders are not rewritten. Verify test-mode transactions, mail, cookie refresh, delivery settings, approved product copy and inventory on the deployed stack.

## Demo product image

The built-in ImageGen tool created [the concept image](frontend/public/images/purecap-hero.webp) using the prompt below.

> Product mockup for a storefront hero. Photorealistic studio product photograph of a single original 500 mL vacuum-insulated matte dark forest green stainless-steel water bottle, closed matching screw cap with a small flush button and a subtle indicator, against warm neutral stone with diffused daylight. Frame the full bottle slightly right of center in a 4:3 landscape composition with ample padding. No text, branding, watermarks, or visible UV beam.


> Create a photorealistic 4:3 landscape macro product photograph for the PureCap storefront. The reference shows the exact bottle model to preserve. Frame only the top half of the same forest-green stainless steel bottle from a slightly elevated three-quarter angle, with the rounded shoulder, fully seated cylindrical screw cap, circular flush button and tiny white indicator in sharp focus. Use the same warm limestone backdrop, tactile matte finish, and soft side daylight. The bottle should be centered with comfortable margins. No logos, text, people, exposed UV light, or new cap components.
