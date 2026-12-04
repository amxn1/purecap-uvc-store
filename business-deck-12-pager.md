# PureCap · 12-Page Business Pitch Deck
**India-First D2C Brand for Insulated UV-C Self-Cleaning Water Bottles**  
*Project Lead: Aman S · November 2026*  
*Repository:* [github.com/amxn1/purecap-uvc-store](https://github.com/amxn1/purecap-uvc-store)  
*Live Storefront:* [purecap-uvc-store.vercel.app](https://purecap-uvc-store.vercel.app) *(or local preview: http://localhost:3000)*

---

## Slide 1: Executive Title & Brand Vision
- **Brand Name:** **PureCap** (Product: *PureCap One*)
- **Tagline:** Everyday Clean Hydration. Fresh at Every Refill.
- **Category:** Premium Direct-to-Consumer (D2C) Smart Hydration / Insulated Stainless Steel Flasks
- **Value Proposition:** An everyday 500 mL double-wall vacuum flask combining surgical-grade thermal retention with a one-touch, closed-cap UV-C sanitization cycle, an easily washable food-grade gasket, and modular replacement parts.
- **Mission:** Eliminate odor, bacterial biofilm, and difficult bottle hygiene for modern Indian professionals and commuters without complex apps or unaffordable imported pricing.

---

## Slide 2: Executive Summary & Opportunity
- **The Core Problem:** Over 85% of urban reusable bottle users refill from trusted office/home RO sources but struggle with persistent cap odor, slimy microbial biofilm, and hard-to-clean narrow crevices.
- **The Market Void:**
  - Standard flasks (e.g. Borosil @ ₹750) offer zero active sanitization.
  - Imported UV-C bottles (e.g. LARQ @ ₹17,900) are prohibitively expensive for everyday Indian consumers.
  - Existing local smart bottles (e.g. Ecoop @ ₹2,799) suffer from cluttered gimmicks (unreliable temperature displays) and unserviceable, non-replaceable caps.
- **The PureCap Solution:** Focus obsessively on everyday care—one deliberate UV-C button, removable seal, USB-C rechargeability, verified BIS/IEC safety interlock, and accessible spare caps at a sweet-spot price of **₹2,999**.
- **Current Traction / Status:**
  - ~50% MVP developed (Next.js 16 Storefront, Express REST API, Mongoose models, and Staff Operations Console).
  - Comprehensive hardware PRD, storefront PRD, and Indian regulatory roadmap completed.
  - Repository live on GitHub and deployed on Vercel.

---

## Slide 3: Customer Persona & Pain Points
- **Target Audience:**
  1. **Primary (70%):** Urban desk workers & corporate commuters (22–38 yrs) carrying a reusable bottle to office hubs (Bengaluru, NCR, Mumbai, Hyderabad, Pune).
  2. **Secondary (20%):** Active gym-goers, fitness enthusiasts, and domestic travelers.
  3. **Tertiary (10%):** Eco-conscious early adopters seeking sustainable, toxin-free lifestyle products.
- **Validated User Frustrations:**
  - *"The bottle smells stale by afternoon even when I fill filtered water."*
  - *"Cleaning inside the rubber seal and cap threads is nearly impossible."*
  - *"If the electronic cap fails or the gasket wears out, the entire ₹3,000 bottle becomes useless."*
  - *"I don't need a Bluetooth app or temperature screen—I just want fresh, odor-free water."*

---

## Slide 4: The PureCap One Solution & Product Architecture
- **Bottle Specifications:**
  - **Capacity:** 500 mL nominal (ergonomic commuter fit for bag side pockets and car cup holders).
  - **Body Material:** Double-wall food-grade 304/316 vacuum-insulated stainless steel.
  - **Thermal Performance:** Keeps water cold (<12°C) for 12+ hours from a 5°C start.
- **The Cap & Sanitization Mechanism:**
  - **Sanitization Engine:** 265–275 nm UV-C deep ultraviolet LED embedded in the inner cap face.
  - **Activation Ritual:** Single deliberate tactile button press with clear multi-state feedback (Ready / Active / Completed / Fault / Low Battery).
  - **Charging & Battery:** IPX7-rated water-resistant cap with standard USB-C port; 25+ sanitization cycles per single charge.
  - **Serviceability First:** Patent-pending removable food-grade silicone gasket and modular replacement caps available separately at fair prices (~₹899).

---

## Slide 5: Market Size & Industry Dynamics (India Focus)
- **Indian Bottle & Drinkware Market:** Projected to reach **$1.4B+ by 2029**, expanding at an 8.2% CAGR driven by plastic substitution and fitness adoption.
- **Total Addressable Market (TAM):** ₹3,800 Cr — Indian urban reusable stainless steel and thermal drinkware market.
- **Serviceable Addressable Market (SAM):** ₹650 Cr — Mid-to-premium lifestyle and tech-enabled water bottles across Tier-1 and Metro cities.
- **Serviceable Obtainable Market (SOM):** ₹18–25 Cr — Target 60,000 to 80,000 active units over a 3-year phased D2C expansion.
- **Key Tailwinds:** Increased health and waterborne pathogen awareness, hybrid workplace return, shift toward aesthetic minimalist desktop accessories, and rapid adoption of UPI-first D2C shopping.

---

## Slide 6: Competitive Landscape & PureCap Moat
| Feature / Metric | Conventional Flasks (Borosil / Milton) | Cheap Smart Bottles (Ecoop / Generic) | Imported Flagships (LARQ PureVis) | **PureCap One (Our Model)** |
| :--- | :--- | :--- | :--- | :--- |
| **Price Point** | ₹700 – ₹1,000 | ₹2,700 – ₹2,900 | ₹14,000 – ₹18,000 | **₹2,999** (Optimal D2C sweet-spot) |
| **Active Sanitization** | None | UV-C (unverified efficacy) | Proprietary UV-C | **Validated UV-C + Optical Interlock** |
| **Cap Serviceability** | Basic replacement | None / Discard bottle | Costly import spares | **Modular Spare Cap & Gasket Stock** |
| **Feature Complexity** | Passive flask | Distracting temp display | Complex app / filter swaps | **Clean, One-Touch Tactile Ritual** |
| **Safety Standard** | IS 17526 vacuum flask | Variable compliance | FDA / CE | **BIS (IS 17526) + IEC 62471-6 UV Lockout** |
| **Local Support & Warranty** | Offline dealer dependent | Slow email support | No Indian warranty service | **Direct D2C 1-Year Warranty & Spares** |

---

## Slide 7: Engineering, Safety Interlocks & Compliance
- **Safety Interlock Design (Photobiological Protection):**
  - Direct optical interlock prevents UV-C emission unless the cap is fully threaded and sealed tight.
  - Dual magnetic/sensor lockout ensures immediate microsecond cutoff if unscrewed mid-cycle, eliminating risk to human eyes or skin.
- **Indian Statutory & Regulatory Roadmap:**
  - **IS 17526:2021:** Compulsory BIS certification for stainless steel vacuum bottles.
  - **IEC 62471-6 / IEC 60335-2-109:** Photobiological and electrical appliance safety testing.
  - **IS 16046 (Part 2):** BIS registration for lithium-ion polymer rechargeable cells.
  - **Legal Metrology & EPR:** Packaged commodity declarations and battery waste management (CPCB EPR compliance).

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
| Warranty, Replacement & Spares Reserve (5% pool) | ₹200 | 8.0% |
| Target Customer Acquisition Cost (Blended Paid + Organic) | ₹500 | 20.0% |
| **Net Contribution Margin** | **₹400** | **16.0%** |

- **Break-Even CAC:** Up to **₹900** allowable CAC before fixed overheads.
- **High-Margin Spares Flywheel:** Replacement gaskets (₹199, 70% margin) and backup caps (₹899, 45% margin) provide high-LTV recurring revenue.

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
- **Current Milestone Achieved:** Gate 1 architecture & 50% core platform completed.
- **Next 60-Day Target:** Complete supplier sample procurement, lab safety verification, and gateway onboarding.

---

## Slide 12: Team Allocation & Workstream Roadmap
Now onboarding project teammates to scale the remaining 50% across 4 core tracks:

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

