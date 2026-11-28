# UV-C Bottle Store

An India-first commerce scaffold for an insulated stainless-steel bottle with a closed-cap UV-C cycle. `Purecap` is the demo storefront name. The [storefront PRD](storefront-prd.md) covers competitor evidence, customer and staff flows, model definitions, the REST contract and acceptance criteria. See the [hardware PRD](product-requirements.md) for product verification.

## Project layout

| Folder | Responsibility |
| --- | --- |
| `frontend/` | Next.js App Router and TypeScript storefront, account screens and separate staff console |
| `backend/` | Express REST API, Mongoose models, authentication and authorization, validation and commerce route scaffolds |

## Start locally

Use Node.js 22 or newer and npm. The demo storefront and API health check can run without an Atlas account. For persisted data and authentication, configure MongoDB in the backend and follow the database setup below.

From the repository root, start the API in the first terminal.

```powershell
Set-Location backend
Copy-Item .env.example .env
npm install
npm run dev
```

From the repository root, start the storefront in a second terminal.

```powershell
Set-Location frontend
Copy-Item .env.example .env.local
npm install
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

## v1 integration boundaries

- **Payments** — checkout can present a quote and an explicit payment-unavailable state. The payment session, provider webhook and refunds have defined integration points. A gateway can be selected later.
- **Shipping** — set `SERVICEABLE_PIN_PREFIXES=560` and `SHIPPING_FEE_PAISE=6000` in the API environment to try a ₹60 quote for PIN `560001`. In the staff console, the seeded unpaid order demonstrates manual carrier and tracking entry, dispatch, and delivery. With the in-memory demo catalog, `DEMO10` gives a 10% quote discount.
- **Media** — the demo uses local imagery. Cloudinary is the chosen storage target for later signed uploads, with secrets scoped to the API.
- **Permissions** — customer and staff authentication routes are separate. The staff model distinguishes super admins and restricted staff. Use the REST contract and authorization checks to extend the administrative screens.
- **Demo data** — the store name, product photo, sample variants and pricing are illustrative. Use approved assets, test evidence and real inventory for a public launch.

The development API includes catalog reads, shipping quotes, separate customer and staff sessions, account carts, saved addresses, wishlists, eligible review submission, order views, fixture tracking, dashboard metrics and revenue CSV. Billing, carrier APIs, public email delivery, bulk media, and the remaining staff management actions have planned routes or placeholder screens. The API returns an explicit unavailable response when a workflow is still a placeholder.

## Checks

```powershell
npm --prefix backend test
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

Run backend tests without a production database. The PRD lists the additional order, payment, inventory, staff and communications scenarios required before accepting paid orders.

## Deployment targets

Use `frontend/` as the Vercel project root and `backend/` as the Render service root. On Render, install the backend dependencies and start the service with `npm start`. Configure the deployed API and site URLs on Vercel, the allowed storefront origin on Render and the database URI on Render. Set `NEXT_PUBLIC_DEMO_CATALOG=false` for a live storefront. Use a common production domain or same-origin proxy for browser cookie flows and test authentication and refresh there. Connect payment, mail and approved product media before public commerce.

[Vercel Next.js setup](https://vercel.com/docs/frameworks/full-stack/nextjs) · [Render Express setup](https://render.com/docs/deploy-node-express-app)

## Demo product image

The built-in ImageGen tool created [the concept image](frontend/public/images/purecap-hero.webp) using the prompt below.

> Product mockup for a storefront hero. Photorealistic studio product photograph of a single original 500 mL vacuum-insulated matte dark forest green stainless-steel water bottle, closed matching screw cap with a small flush button and a subtle indicator, against warm neutral stone with diffused daylight. Frame the full bottle slightly right of center in a 4:3 landscape composition with ample padding. No text, branding, watermarks, or visible UV beam.

The built-in ImageGen tool used the hero image as a reference for the [cap close-up](frontend/public/images/purecap-cap.webp).

> Create a photorealistic 4:3 landscape macro product photograph for the PureCap storefront. The reference shows the exact bottle model to preserve. Frame only the top half of the same forest-green stainless steel bottle from a slightly elevated three-quarter angle, with the rounded shoulder, fully seated cylindrical screw cap, circular flush button and tiny white indicator in sharp focus. Use the same warm limestone backdrop, tactile matte finish, and soft side daylight. The bottle should be centered with comfortable margins. No logos, text, people, exposed UV light, or new cap components.
