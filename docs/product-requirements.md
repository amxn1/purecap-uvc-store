# UV-C Water Bottle Product Requirements

**Draft v0.3 · 26 November 2026 · India D2C discovery and feasibility**

Advance a 500 mL vacuum-insulated stainless-steel bottle with a manual UV-C cycle to customer discovery and supplier feasibility. The opportunity is to make an everyday bottle easier to care for and keep in use. Commit to production only after the team establishes that customers value the improvement, the finished product meets safety and performance requirements, and an affordable price supports positive unit contribution. [Market research and evidence](market-research.md)

## Customer problem and product hypothesis

The first customer is a commuter or desk worker who carries a reusable bottle, refills it from a known drinking-water source and occasionally notices stale smell or finds the cap difficult to wash. The problem to verify is whether these issues are frequent and frustrating enough to change their next purchase. Include gym users in discovery and compare where, when and how often the problem occurs.

The product should work as a good everyday bottle at every refill. A removable gasket makes physical cleaning easier, the insulated body keeps water cold, and a one-button cycle gives the user visible feedback. The prototype should establish whether customers value the cycle in addition to a cap they can wash and replace. First use is limited to cool or room-temperature plain water from a source already safe to drink. Ordinary washing still applies.

## MVP scope and trade-offs

| Decision | Rationale |
| --- | --- |
| One nominal 500 mL bottle and one color | A recognizable commuter size enables comparison with local alternatives. One configuration concentrates supplier, lab and spare-part work. Confirm usable volume at the marked operating fill line. |
| One manual closed-bottle cycle | The user chooses when it runs and can see whether it completed. Defer automatic cycles until repeat use shows a need and the team has scoped additional safety and battery verification. |
| Replaceable USB-C cap and removable gasket | Service a failed cap or worn seal without replacing the steel body. Lock the compatibility specification and budget for spares before selling the pilot. |
| One India D2C storefront and staff admin panel | A single channel gives the team direct feedback on purchase, delivery and after-sales support. The admin panel serves the single-SKU pilot and its cap and gasket service stock. Defer marketplaces, additional colors and sizes, Bluetooth, app, and temperature or hydration displays. |
| Plain drinking-water use | The first release focuses on everyday refills and supplemental hygiene. Filtration and treatment of unknown sources would require a different product proposition and validation program. |

## Bottle and cap requirements

The numerical criteria below are proposed engineering targets. Agree test methods, sample sizes and limits with the appropriate lab or quality lead before qualification. Measurement and documentation must cover the production-intent bottle and cap combination.

| ID | Launch requirement | Acceptance criteria |
| --- | --- | --- |
| H1 | Capacity, materials and insulation | Mark the operating fill line and verify usable volume and wetted materials against the released specification. At the fill line, water starting at 5 ± 1°C stays at or below 12°C after 12 hours at 23 ± 2°C ambient with the cap closed. |
| H2 | Leak resistance and durability | Show no visible leaks after 30 minutes inverted at the fill line and after the documented shake test. After the documented 1 m handling drop, recheck leakage, hazardous damage and safety lockout. Repeat applicable checks after the agreed cap-closure and seal-aging sequences. |
| H3 | Safe activation and lockout | Require an intentional press and a correctly seated compatible cap. Cap loosening, invalid interlock state, charging, reset or low power disables emission. A qualified lab verifies accessible UV-C exposure and lockout under normal use and foreseeable fault or misuse before any powered participant trial. |
| H4 | Feedback and interruption recovery | Distinguish ready, running, complete, interrupted and low-charge states with a cue beyond color alone. Only a full valid cycle shows completion. After interruption, the user has to start a new cycle deliberately. Drinking and storage remain possible with an uncharged cap. |
| H5 | Charging and wet-use durability | Provide USB-C charging and instruct users to dry the charging port before connecting the cable. Demonstrate at least 25 completed cycles per charge under the agreed conditions. Test water ingress, charging and battery safety for the assembled cap using the applicable verification plan. |
| H6 | Cleaning and service parts | A customer can remove, wash and reseat the gasket by hand using the quick-start guide. Maintain a verified compatibility list and stock cap and gasket spares before the paid pilot. Retain documentation on supplier lots and finished batches. |
| H7 | Finished-product efficacy | Agree the minimum acceptable microbial result, labeled use conditions and test plan with the independent lab before testing. Check the intended fill range and minimum supported charge. Verify water and any claimed surface separately and publish cycle duration after validation. Test the brief’s odor benefit in a separate blinded comparison with a prespecified threshold. |

## D2C customer journey

| Stage | Launch requirement and acceptance criteria |
| --- | --- |
| Understand the offer | On mobile and desktop, show usable capacity, price, box contents, supported water sources, approved cycle description, washing, warranty, returns and support. Put each material use limitation next to the related claim. |
| Join the concept waitlist | Test price interest with opt-in signup and no payment. Present the same offer in each price group and record unique visits, price group and verified signups. Confirm enrollment and explain that the offer is a concept test. |
| Place an order | Offer guest checkout, UPI and cards. Show the full total and delivery estimate for the PIN code before payment. Test failed and duplicated payment events, inventory contention for the last unit, unsupported PIN codes and refunds. One successful payment produces exactly one order. |
| Track fulfillment | Send confirmation and tracking. Make order, shipment and refund status visible to support. Associate each dispatched order with the finished-product batch and verify the team can identify affected customers during a mock batch hold. |
| Use the bottle and get help | Supply a printed and online quick-start with potable-water use, washing, cap and charge states, and stop-use conditions. Confirm cap and gasket replacement, return handling and escalation for suspected safety incidents. Start costing with a proposed 12-month limited warranty for manufacturing defects. |

## Staff admin panel

Use the storefront platform’s native admin functions where they meet the requirements below. One store and one stock location are sufficient for the pilot. Assign named staff accounts to owner, operations, support and quality permissions. Multiple permissions can be assigned to the same staff member when needed.

| ID | Pilot feature | Acceptance criteria |
| --- | --- | --- |
| A1 | Staff access and activity history | The owner manages staff permissions. Operations can fulfill orders and adjust stock. Support can view the order details needed for service and open cases. Quality can quarantine and clear batches and approve claim copy. Authorize refund initiation separately. Verify that permissions apply to the underlying actions as well as the interface. Record who changed a permission, stock quantity, batch status, refund, price or published content, with the timestamp, affected record, change and reason when required. Give authorized staff read-only access to that history. |
| A2 | Orders, payments, refunds and delivery | Search by order reference and filter by payment, fulfillment or refund status. View the amount and provider reference. For paid orders, record the selected batch, carrier and tracking number, then send tracking to the customer. Confirm that a repeated refund request submits one provider refund, the total refunded stays within the captured amount, and a pending or failed provider refund remains visible until reconciled. |
| A3 | Product, stock and batch holds | Manage the single active SKU, selling price, pilot stock, and cap and gasket service quantities. Link each order line or replacement to its shipped batch. Put a suspect batch on hold with a reason so its stock is unavailable to checkout and any assigned unshipped orders cannot dispatch from it. Confirm the panel can identify affected shipped orders and that quality clearance is required to release units. |
| A4 | Returns, warranty and spares | Link a case to the original order and record the reason, status, batch and resolution. Track refund, replacement and return-to-stock decisions separately. Issuing a cap or gasket replacement reduces service stock and records the replacement lot. A returned item remains outside sellable stock until inspection clears it. Escalate suspected UV exposure, battery swelling or loss of lockout to quality for a shipment hold. |
| A5 | Product content and claim approval | An authorized publisher can update price and approved product copy. Keep the approved version, intended-use wording, and supporting evidence reference together for regulated or performance claims. Confirm that staging or editing a revised claim leaves the existing approved content live until quality approves the new version and an authorized user publishes it. |
| A6 | Pilot dashboard | Show paid orders, orders awaiting dispatch, on-time dispatch rate, delivered units, 30-day defect-related returns and replacements, refunds, available stock and held batches. Show the date range and denominators for rates and reconcile the totals against sample orders and cases. Capture the order and refund totals the team needs to calculate contribution separately using actual cost inputs. |

## Claim and packaging approval

| Proposed communication | Evidence needed before publication |
| --- | --- |
| A closed-bottle UV-C cycle for everyday use with potable plain water | Verify the unit’s intended use, cycle behavior and safety. Keep ordinary washing instructions in the same customer materials. |
| A measured reduction in specified microorganisms | Independent testing on the production-intent assembly. Specify the organism, measured result, tested location, cycle and relevant conditions alongside the claim. A result in water supports a claim in water. Test the inside wall or other surfaces separately. |
| Less perceived bottle odor | A blinded comparison against otherwise equivalent bottles with the UV-C cycle disabled and the same use and wash conditions. Use the pre-agreed meaningful difference and its measured outcome to determine whether any wording is supported. |
| Capacity, insulation and battery endurance | Product measurements under documented conditions. Record the corresponding test, version, approved wording and where each claim appears. |

Before packaging approval, confirm the finished bottle and spare cap classification, applicable battery obligations, and consumer and ecommerce disclosures. [India launch checks](market-research.md#india-launch-checks)

## Validation and release gates

| Gate and owner | Required evidence | Decision |
| --- | --- | --- |
| 1. Demand and sourcing · Product and operations | Interview 12–15 target users. Compare a plain insulated flask with two UV-C products. Test ₹2,499, ₹2,999 and ₹3,499 with the same offer and traffic mix. Aim for at least 150 eligible unique visitors and 8% verified signups per price group. Collect two comparable supplier quotes and initial lab scope. | Advance when a price clears the directional signup threshold, interview and alternative-choice results support the proposition, and quotes and cost assumptions point to positive contribution. |
| 2. Powered-use approval · Engineering and quality | Use inert mockups for early ergonomics and cleaning tasks. Resolve applicable classification. Have the qualified lab verify assembly-level optical containment, lockout and battery-related safety before household use. Agree the efficacy and odor thresholds and qualification plan before testing. | Release powered trial units only after safety sign-off on the tested configuration. Re-qualify affected requirements after a material cap, electronics, seal or assembly change. |
| 3. Household trial · Product and quality | Following safety sign-off, run a two-week trial with 15–20 participants using already potable plain water. Observe first use and gasket reassembly, collect week-two usage diaries and ask what they would choose versus a plain insulated bottle. Finish mechanical, materials and claim testing before paid release. | Continue when usability targets are met, safety-critical misunderstandings are resolved, and evidence supports the offer. If either microbial reduction or odor benefit falls short, revise the design or retest demand for narrower, substantiated wording before selling. |
| 4. Paid pilot · Operations, ecommerce, support and quality | Ship up to 50 units after quality, applicable compliance, claims, checkout, spares and fulfillment are signed off. Before accepting orders, use test data to walk through checkout, payment and staff permissions, dispatch and tracking, refund and replacement, a batch hold with affected-order lookup, an approved content change, and reconciliation of dashboard totals. Review operations and contribution after the last pilot order completes its 30-day defect observation window. | Scale only after the service and economics targets have been met, any safety issue has been resolved, and the team has reviewed whether users continue to run the cycle. |

Suspected UV exposure, battery swelling or loss of safety lockout triggers a shipment hold, quarantine of affected stock and a quality investigation. Quality documents corrective action and approves release before shipments resume.

## Pilot measures

| Measure | Definition and proposed target |
| --- | --- |
| Demand signal | Verified signups divided by eligible unique visitors in each price group. Target at least 8% with at least 150 eligible unique visitors per price. Report sample size, traffic source and common purchase objections. Signup is a directional interest signal. Paid conversion is measured during the pilot. |
| First-use comprehension | At least 90% of household trial participants start the cycle and correctly interpret completion or interruption without coaching. Interview each participant about suitable refill sources and washing. |
| Gasket reassembly | At least 80% of household trial participants remove and correctly reseat the gasket unaided. Check the seal after reassembly. |
| Continued use | Record the share of trial participants who run the cycle on three or more distinct days in week two. Review reasons for use or non-use alongside participation and missing diary entries. |
| Dispatch and defects | At least 95% of paid orders dispatch within the promised window. At most 5% of delivered pilot units generate a defect-related return or replacement request within 30 days. Report rate and count. |
| Commercial readiness | Positive contribution per placed order after variable cost and expected returns, warranty and acquisition. Keep paid acquisition and organic cohorts visible. Review the downside case before a reorder. |

## Unit economics

Use the ₹2,999 price point as the initial costing case. The inputs below illustrate how to make the decision. Replace them with supplier quotes, validated taxes and discounts, and pilot channel and service costs.

| Per-order input | Illustrative amount |
| --- | ---: |
| Net revenue after tax and discounts | ₹2,500 |
| Landed product cost | ₹1,100 |
| Packaging, fulfillment and delivery | ₹225 |
| Payment fees | ₹75 |
| Return and warranty reserve | ₹200 |
| Customer acquisition cost | ₹500 |
| **Contribution** | **₹400 (16% of net revenue)** |

The illustrative break-even customer acquisition cost is ₹900 before fixed expenses. Adding ₹150 to landed cost, ₹200 to acquisition and ₹100 to the return and warranty reserve shifts contribution to a ₹50 loss. Test those inputs first. Budget tooling, independent testing and storefront setup as fixed launch costs. Model minimum order quantities separately as an inventory cash commitment.

## Next decisions

1. Confirm the launch geography, pilot budget and sourcing approach with the project sponsor.
2. Recruit 12–15 interview participants, compare available alternatives and confirm the size of the everyday-care problem.
3. Scope supplier samples, spares and lab requirements before fixing the cycle duration or ordering tooling.
4. Build a no-payment concept test. Set a pilot price and launch date only after demand, costs, safety and claim evidence are ready.
