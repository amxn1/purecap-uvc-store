# PureCap · Video Pitch Deck & Recording Guide
**Project:** PureCap — India-First D2C Insulated UV-C Water Bottle & Commerce Platform  
**Presenter:** Aman S · **Target Length:** 2:45–3:00 Minutes (with a 60-second short cut included)  
**Repository:** [github.com/amxn1/purecap-uvc-store](https://github.com/amxn1/purecap-uvc-store)

---

## 1. Visual Slide Deck Outline (8 Slides)

### Slide 1 · Title & Hook (0:00 – 0:15)
* **Visual:** Full-screen 3D interactive `PureCap One` bottle on `http://localhost:3000` (cap open, glowing UV-C ring).
* **On-Slide Text:**
  * **PureCap** — *Everyday Clean Hydration. Fresh at Every Refill.*
  * 500 mL Vacuum-Insulated Stainless Steel + Closed-Cap UV-C Cycle | **₹2,999**

### Slide 2 · The Problem (0:15 – 0:40)
* **On-Slide Text:**
  * Urban commuters and desk workers refill from trusted RO/office water—yet reusable bottles still develop **stale odor** and **biofilm** inside narrow caps and seals.
  * Existing options fail in two ways:
    1. **Plain flasks (Borosil ~₹752):** Zero active hygiene.
    2. **Smart UV-C bottles (Ecoop ₹2,799 / Aqua Vault ₹6,399 / LARQ ₹17,900):** Either overpriced imports, gimmicky screens, or **unserviceable caps** (replacement lids cost up to 62% of the bottle).

### Slide 3 · The PureCap One Solution (0:40 – 1:10)
* **Visual:** Live click on `/products/purecap-one` rotating the 3D bottle, switching sizes (`350 mL` / `500 mL` / `750 mL`) and colorways (`Forest`, `Slate`, `Yellow`, `Rose`).
* **On-Slide Text:**
  * **One-Touch Closed-Cap UV-C:** Manual 265–275 nm cycle with optical interlock lockout (only fires when fully sealed).
  * **Built to Wash & Repair:** Hand-removable food-grade silicone gasket + affordable modular spare caps (~₹899) & gaskets (₹199).
  * **USB-C Rechargeable:** 25+ cycles per charge, 12+ hours cold retention (<12°C), and honest potable-water positioning.

### Slide 4 · Market Opportunity & Positioning (1:10 – 1:30)
* **On-Slide Text:**
  * **India Drinkware Market:** $1.4B+ by 2029 (8.2% CAGR)
  * **TAM:** ₹3,800 Cr (Urban insulated steel & thermal bottles)
  * **SAM:** ₹650 Cr (Mid-to-premium & smart hydration across Tier-1/Metro)
  * **3-Year SOM Target:** ₹18–25 Cr (60,000–80,000 units)
  * **Sweet-Spot Pricing:** **₹2,999**—7% above Ecoop for serviceable design & safety compliance, ~6× cheaper than imported LARQ.

### Slide 5 · Live Product Demo: Storefront & Direct PWA App (1:30 – 2:05)
* **Visual:** Screen recording of:
  1. `http://localhost:3000/shop` (filtering by capacity/color/price)
  2. Cart & `/checkout` PIN-code serviceability + server-priced quote (`DEMO10`)
  3. Clicking **Install App** → showing the **Android / Windows / Mac / iPhone** install modal
* **On-Slide Text:**
  * **Custom Headless Storefront:** Next.js 16, React 19, Three.js, GSAP
  * **Installable Web App (PWA):** Direct URL install on Android, Windows, Mac & iPhone—no app store gatekeeper, standalone UI, automatic background updates.

### Slide 6 · Operations & Backend Engineering (2:05 – 2:25)
* **Visual:** Screen recording or screenshot of `/admin` console (Inventory lots, Hold batch, Products/Variants, Analytics, Audit log).
* **On-Slide Text:**
  * **Express 5 + MongoDB Commerce API:**
    * Multi-variant catalog with order-safe **soft-archiving**
    * Lot-level inventory separating **sellable stock** vs. **service spares** (`reserved + held <= onHand`)
    * **Quality Batch Holds** tracking affected orders/shipments
    * Dual-session JWT + OTP auth, RBAC staff permissions, immutable `AuditEvent` log, deduplicated notifications, and formula-safe CSV analytics export.

### Slide 7 · Unit Economics (2:25 – 2:45)
* **On-Slide Text:**
  * **MRP:** ₹2,999 → **Net Revenue (ex-GST):** ₹2,500
  * Landed COGS: ₹1,100 (44%) · Fulfillment: ₹225 (9%) · Gateway: ₹75 (3%) · Warranty/Spares Pool: ₹200 (8%) · Target CAC: ₹500 (20%)
  * **Contribution Margin:** **₹400 / unit (16%)** | **Break-even CAC:** ₹900
  * Recurring high-margin spares flywheel: Gaskets (₹199) & Spare Caps (₹899).

### Slide 8 · Validation Gates & Next 60 Days (2:45 – 3:00)
* **On-Slide Text:**
  * **Done:** Full-stack storefront, PWA, admin ops console, unit tests, hardware & storefront PRDs.
  * **Next Gates:**
    1. Customer discovery (12–15 commuter interviews) & no-payment price test (₹2,499 / ₹2,999 / ₹3,499)
    2. Supplier quotes & **BIS (IS 17526 / IS 16046)** + **IEC 62471-6** optical lockout lab sign-off
    3. 20-person household trial → 50-unit paid pilot with Razorpay/UPI live.

---

## 2. Full 3-Minute Spoken Video Script (Teleprompter Ready)

> **0:00 – 0:15 | Hook & Title (Show Slide 1 / Live 3D Bottle Hero on `localhost:3000`)**  
> "Welcome to **PureCap**—an India-first D2C hydration brand built around a simple daily frustration. Look at the reusable bottle on your desk right now: even when you only fill it with clean RO water, within days the cap and rubber seal trap odor and slimy biofilm."

> **0:15 – 0:40 | Problem & Market Gap (Show Slide 2)**  
> "Today, urban Indian commuters have three bad options. A standard ₹750 Borosil flask gives zero active hygiene. Imported smart bottles like LARQ cost ₹14,000 to ₹18,000. And local ₹2,800 UV-C bottles pack in distracting temperature screens—while making the electronic cap impossible to service or replace. When a seal wears out or a cap fails, the whole bottle becomes e-waste."

> **0:40 – 1:10 | The Solution (Show Slide 3 / Live `/products/purecap-one` 3D Demo)**  
> "PureCap One solves this by focusing ruthlessly on everyday care at a **₹2,999** sweet spot. It's a 500 mL double-wall vacuum-insulated stainless-steel bottle that keeps water cold for 12+ hours, paired with a single-button, USB-C rechargeable UV-C cap. Press once when the cap is sealed tight, and an optical interlock triggers a safe, closed-cap UV-C cycle. Even better: the food-grade gasket pops out for easy hand-washing, and both gaskets and replacement caps are sold separately as affordable spares."

> **1:10 – 1:30 | Market Opportunity (Show Slide 4)**  
> "India's reusable drinkware market is a ₹3,800 crore opportunity, with a ₹650 crore urban mid-to-premium serviceable segment. Capturing just 60,000 to 80,000 units over three years represents an ₹18 to ₹25 crore D2C business—backed by strong unit economics."

> **1:30 – 2:05 | Live Tech & PWA Demo (Show Slide 5 / Screen-record Storefront + Install Modal)**  
> "Instead of just pitching slides, we built the full-stack platform to run it. On the storefront—built with Next.js 16, React 19, and interactive Three.js 3D models—customers can inspect bottles in 360°, filter by capacity and color, check PIN-code delivery quotes, and test coupon pricing.  
> We also built full **Progressive Web App** support right into the website URL. Tapping **Install App** lets users on **Android, Windows, Mac, or iPhone** install PureCap directly to their home screen or Dock—no Play Store required—with an app-like interface and automatic background updates."

> **2:05 – 2:25 | Operations & Backend (Show Slide 6 / `/admin` Console)**  
> "Behind the scenes, our Express and MongoDB backend powers an operations console with RBAC permissions, multi-variant management, separate tracking for sellable stock versus service spares, one-click quality batch holds that trace affected shipments, audit logging, and revenue analytics."

> **2:25 – 2:45 | Unit Economics (Show Slide 7)**  
> "At ₹2,999 retail—₹2,500 net of GST—our landed cost is ₹1,100, fulfillment and gateway fees are ₹300, and after reserving ₹200 for warranty spares and ₹500 for acquisition, we clear a **₹400 net contribution margin per bottle, or 16%**, with recurring margin from spare caps and gaskets."

> **2:45 – 3:00 | Roadmap & Close (Show Slide 8)**  
> "With the storefront, PWA, and operations engine built and verified, our next 60 days focus on three gated milestones: 15 user discovery interviews and a no-payment price test, BIS and IEC 62471-6 optical safety lab sign-off with supplier samples, and a 50-unit paid pilot once payments go live. Thank you!"

---

## 3. 60-Second Short Cut (If Time Limit Is 1 Minute)

> **0:00 – 0:15 (3D Hero):** "Most reusable bottles smell stale within days because bacteria and biofilm build up in the cap and seal. Plain flasks don't sanitize, imported UV-C bottles cost ₹18,000, and budget smart bottles aren't repairable."  
> **0:15 – 0:30 (Product Page 3D Cap Toggle):** "Meet **PureCap One** at **₹2,999**: a 500 mL vacuum-insulated steel bottle with a one-touch, USB-C closed-cap UV-C cycle, an optical safety lockout, a removable washable gasket, and affordable spare caps—delivering a 16% contribution margin per unit."  
> **0:30 – 0:50 (PWA Install + Admin):** "We've already engineered the full-stack Next.js and Express platform—complete with an interactive 3D storefront, direct **PWA installation** across Android, Windows, Mac, and iPhone, and an operations console tracking inventory lots, spares, batch quality holds, and analytics."  
> **0:50 – 1:00 (Roadmap):** "Next up: customer price validation, BIS and IEC safety lab certification, and our 50-unit paid pilot. Thanks!"

---

## 4. Quick Screen-Recording Checklist (Loom / OBS / Clipchamp)
1. Start the local preview (`frontend` on `http://localhost:3000`, `backend` on `http://localhost:5000` if showing live API).
2. Open **4 browser tabs in advance** for zero-lag switching while recording:
   * **Tab 1:** `http://localhost:3000` — drag the 3D bottle, click the cap toggle, and switch bottle tabs (`PureCap One` → `PureCap Pro`).
   * **Tab 2:** `http://localhost:3000/products/purecap-one` — switch capacity (`350 mL` / `500 mL` / `750 mL`) and color swatches, then click **Add to cart**.
   * **Tab 3:** `http://localhost:3000/shop` — click **Install App** in the header and show the **Android / Windows / Mac / iPhone** modal.
   * **Tab 4:** `http://localhost:3000/checkout` — enter PIN `560001` and coupon `DEMO10` to show live quote breakdown (with payment gateway cleanly marked as preview-disabled).
3. Record in **1080p (16:9)**, keep mic clear, and pair screen recording with the 8-slide deck or picture-in-picture webcam.
