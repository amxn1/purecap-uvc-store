# PureCap · 12-Page Business Pitch Deck
**India-First D2C Brand for Insulated UV-C Water Bottles**

*Project Lead: Aman S · November 2026*  
*Repository:* [github.com/amxn1/purecap-uvc-store](https://github.com/amxn1/purecap-uvc-store)  
*Live Storefront:* [purecap-uvc-store.vercel.app](https://purecap-uvc-store.vercel.app) *(or local preview: http://localhost:3000)*

---

## Slide 1: PureCap One
- **Brand Name:** **PureCap** (Product: *PureCap One*)
- **Product concept** A 500 mL vacuum-insulated steel bottle with a removable gasket, a replaceable cap and a manual closed-cap UV-C cycle.
- **Intended use** Carry already potable plain water. Regular washing remains essential.
- **Pilot price to test** ₹2,999 per bottle.
- **Development stage** Hardware safety, hygiene performance and durability require independent testing. Market size, pricing and cost figures are planning estimates.

---

## Slide 2: Executive Summary & Opportunity
- **Customer hypothesis** Commuters who refill from trusted sources may struggle to clean cap threads and seals.
- **Current alternatives** A conventional insulated flask starts around ₹750 in the research sample. Ecoop lists a local UV-C option around ₹2,799, while imported models can reach ₹17,900.
- **Proposed difference** Let customers remove the gasket for washing and replace the cap separately. Test willingness to pay ₹2,999 for this design.
- **Software progress** The storefront, checkout, inventory and staff console run locally. The Razorpay integration has automated tests with a simulated provider.
- **Work before launch** Test demand, obtain supplier samples and verify the finished hardware against the product requirements.

---

## Slide 3: Customer Persona & Pain Points
- **Proposed interview mix:**
  1. **Primary (70%):** Urban desk workers & corporate commuters (22–38 yrs) carrying a reusable bottle to office hubs (Bengaluru, NCR, Mumbai, Hyderabad, Pune).
  2. **Secondary (20%):** Active gym-goers, fitness enthusiasts, and domestic travelers.
  3. **Tertiary (10%):** Eco-conscious early adopters seeking sustainable, toxin-free lifestyle products.
- **Illustrative interview prompts:**
  - *"The bottle smells stale by afternoon even when I fill filtered water."*
  - *"Cleaning inside the rubber seal and cap threads is nearly impossible."*
  - *"If the electronic cap fails or the gasket wears out, the entire ₹3,000 bottle becomes useless."*
  - *"I don't need a Bluetooth app or temperature screen—I just want fresh, odor-free water."*

---

## Slide 4: The PureCap One Solution & Product Architecture
- **Bottle** A 500 mL double-wall stainless steel body. Confirm usable capacity, material grades and supplier documentation.
- **Insulation target** Start with water at 5 ± 1°C. After 12 hours at 23 ± 2°C ambient, the water should remain at or below 12°C with the cap closed.
- **Cap design** A single button starts a manual cycle with the cap fully seated. Closure detection and interruption behavior require independent verification.
- **Battery target** Test at least 25 completed cycles per charge. Verify moisture resistance and USB-C charging on the assembled cap.
- **Service parts** Test gasket removal and reseating. Explore a ₹899 replacement cap and ₹199 gasket.
- **Evidence required** Test the production-intent bottle and cap together. Evaluate microbial performance and odor separately before publishing any benefit.

---

## Slide 5: Market Size & Industry Dynamics (India Focus)
- **Indian Bottle & Drinkware Market:** Projected to reach **$1.4B+ by 2029**, expanding at an 8.2% CAGR driven by plastic substitution and fitness adoption.
- **Total Addressable Market (TAM):** ₹3,800 Cr — Indian urban reusable stainless steel and thermal drinkware market.
- **Serviceable Addressable Market (SAM):** ₹650 Cr — Mid-to-premium lifestyle and tech-enabled water bottles across Tier-1 and Metro cities.
- **Serviceable Obtainable Market (SOM):** ₹18–25 Cr — Target 60,000 to 80,000 active units over a 3-year phased D2C expansion.
- **Key Tailwinds:** Increased health and waterborne pathogen awareness, hybrid workplace return, shift toward aesthetic minimalist desktop accessories, and rapid adoption of UPI-first D2C shopping.

---

## Slide 6: Competitive Landscape & PureCap Moat
| Feature / Metric | Conventional Flasks (Borosil / Milton) | Local Smart Bottles (Ecoop / Generic) | Imported Flagships (LARQ PureVis) | **PureCap One (Our Model)** |
| :--- | :--- | :--- | :--- | :--- |
| **Price Point** | ₹700 – ₹1,000 | ₹2,700 – ₹2,900 | ₹14,000 – ₹18,000 | **₹2,999** (Optimal D2C sweet-spot) |
| **Active Sanitization** | None | UV-C (unverified efficacy) | Proprietary UV-C | **Proposed closed-cap cycle, testing pending** |
| **Cap Serviceability** | Basic replacement | None / Discard bottle | Costly import spares | **Planned cap and gasket spares** |
| **Feature Complexity** | Passive flask | Distracting temp display | Complex app / filter swaps | **Clean, One-Touch Tactile Ritual** |
| **Safety Standard** | IS 17526 vacuum flask | Variable compliance | FDA / CE | **Standards review and testing pending** |
| **Local Support & Warranty** | Offline dealer dependent | Slow email support | No Indian warranty service | **Proposed direct support and spares** |

---

## Slide 7: Engineering, Safety Interlocks & Compliance
- **Intended use** Limit the product to already potable plain water. Keep care and washing guidance beside the cycle instructions.
- **Closure and interruption** Require a qualified lab to verify the finished cap under normal use, foreseeable misuse and fault conditions before a powered participant trial.
- **Product checks** Test insulation, leak resistance, charging, battery endurance and wet-use durability against documented acceptance criteria.
- **Evidence review** Check the applicability and current scope of IS 17526, IEC 62471-6, IEC 60335-2-109 and IS 16046 with qualified reviewers. Confirm labeling and battery waste obligations.
- **Release decision** Keep performance claims unpublished until the team has approved test reports, model identifiers and exact wording.

---

## Slide 8: Unit Economics & Contribution Margin
*Modeled on target retail price of ₹2,999 per unit (Initial costing scenario):*

| Line Item | Per Unit (₹) | % of Net Revenue |
| :--- | :--- | :--- |
| **Retail Selling Price (M.R.P.)** | **₹2,999** | - |
| Net Realized Revenue (Excl. 18% GST & Intro Coupons) | **₹2,500** | 100.0% |
| Landed Manufacturing Cost (COGS - Bottle, Cap, Box) | ₹1,100 | 44.0% |
| Fulfillment, Eco-Packaging & Surface Courier | ₹225 | 9.0% |
| Payment Gateway Fees (Razorpay / Cashfree ~2.5%) | ₹75 | 3.0% |
| Warranty, Replacement & Spares Reserve | ₹200 | 8.0% |
| Target Customer Acquisition Cost (Blended Paid + Organic) | ₹500 | 20.0% |
| **Net Contribution Margin** | **₹400** | **16.0%** |

- **Break-Even CAC:** Up to **₹900** allowable CAC before fixed overheads.
- **Spare parts scenario:** Replacement gaskets (₹199, 70% margin) and backup caps (₹899, 45% margin) are illustrative assumptions for repeat purchases.

---

## Slide 9: D2C Tech Stack & Staff Operations Platform
A custom, high-performance, full-stack headless architecture built specifically for lean D2C execution:
- **Customer Storefront (`frontend/`):**
  - **Framework:** Next.js 16 (App Router, Turbopack, React 19).
  - **Capabilities:** Fast mobile loading, PIN-code serviceability check, live shipping quote calculation, cart sync, and responsive checkout UX.
- **Backend Core & Commerce Engine (`backend/`):**
  - **Stack:** Node.js (v24 ESM), Express 5 REST API, Mongoose 8.
  - **Security & Performance:** Helmet, CORS, rate-limiting, strict Zod validation, JWT dual-token sessions.
- **Operations Console (`/admin`):**
  - Live analytics (daily gross revenue in paise, orders breakdown, low-stock threshold alerts).
  - Order fulfillment, carrier dispatch logging, and tracking link generation.
  - Batch lot management and one-click quality quarantine holds for safety governance.

---

## Slide 10: Go-To-Market (GTM) & Growth Playbook
- **Phase 1: Demand & Waitlist Validation (Months 1–2)**
  - Zero-payment interactive landing page testing ₹2,499 vs ₹2,999 vs ₹3,499 price sensitivity.
  - Target: 1,500 qualified leads with >8% signup intent.
- **Phase 2: Closed Beta & Household Usability (Months 2–3)**
  - 20-participant 14-day monitored trial measuring gasket reassembly speed, daily cycle adherence, and odor sensory scores.
- **Phase 3: D2C Paid Pilot Launch (Months 3–4)**
  - Initial 50-unit batch release through purecap.store.
  - Micro-influencer gifting (commuters, tech founders, biohackers, and fitness creators).
  - Dedicated onboarding insert with simple care instructions.
- **Phase 4: Scale & Expansion (Months 5+)**
  - Expansion to Amazon India (Brand Registry) and curated quick-commerce / premium offline gifting.
  - Launching additional colorways (Slate Black, Stone Sand) and 750 mL capacity.

---

## Slide 11: Validation Gates & Execution Roadmap
```
┌─────────────────┐       ┌─────────────────┐       ┌─────────────────┐       ┌─────────────────┐
│     GATE 1      │ ───>  │     GATE 2      │ ───>  │     GATE 3      │ ───>  │     GATE 4      │
│  Demand Signal  │       │   Lab Safety    │       │ Household Trial │       │   Paid Pilot    │
│  & Sourcing     │       │ & UV-C Lockout  │       │  (14 Days, 20p) │       │   (50 Units)    │
└─────────────────┘       └─────────────────┘       └─────────────────┘       └─────────────────┘
  • 12-15 user interviews   • IEC 62471-6 signoff   • 90% first-use ease    • 95% on-time dispatch
  • 2 supplier quotes       • Optical interlock test • 80% gasket reseat    • <5% 30-day returns
  • Price testing pilot     • Battery drop test      • Blind odor study      • Positive contribution
```
- **Current milestone** The storefront and staff console are ready for local demonstrations.
- **Next 60-Day Target:** Complete supplier sample procurement, lab safety verification, and gateway onboarding.

---

## Slide 12: Team Allocation & Workstream Roadmap
Four workstreams support the proposed pilot.

```
                               ┌─────────────────────────────┐
                               │     Project Lead: Aman S    │
                               │ Architecture & Orchestration│
                               └──────────────┬──────────────┘
                                              │
         ┌──────────────────┬─────────────────┴────────────────┬──────────────────┐
         ▼                  ▼                                  ▼                  ▼
┌──────────────────┐ ┌──────────────────┐             ┌──────────────────┐ ┌──────────────────┐
│ Track 1: Web &   │ │ Track 2: Backend │             │ Track 3: Supply  │ │ Track 4: Growth  │
│ UI Experience    │ │ & Integrations   │             │ & Compliance     │ │ & Marketing      │
├──────────────────┤ ├──────────────────┤             ├──────────────────┤ ├──────────────────┤
│ • Checkout UI &  │ │ • Razorpay/UPI   │             │ • Supplier specs │ │ • GTM campaign   │
│   Payment Form   │   payment session  │             │   & tooling sample│ • Lead waitlist   │
│ • Admin catalog  │ │ • Webhook & order│             │ • BIS & lab test │ • Influencer kit   │
│   management     │   state machine    │             │   coordination   │ • Ad creative &    │
│ • Responsive polish│ • Email/SMS alerts│             │ • Spares packaging│   content copy   │
└──────────────────┘ └──────────────────┘             └──────────────────┘ └──────────────────┘
```

- **Project Repository:** [https://github.com/amxn1/purecap-uvc-store](https://github.com/amxn1/purecap-uvc-store)
- **Storefront Demo:** Next.js Storefront deployed & functional
- **Contact:** Aman S · D2C Brand Project Lead

