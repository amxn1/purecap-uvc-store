# PureCap security review · 22 December 2026

This is a defensive implementation review of the storefront and API. The starting revision was `1ef1002`. The review covered application code, dependencies, deployment files, test configuration and normal storefront behavior. Tests used temporary accounts, a disposable MongoDB replica set and simulated provider responses. No real payment, customer message or recovery email was requested.

## Changes and verification

| Area | Change | Verification |
| --- | --- | --- |
| Razorpay | Require a test identifier at the provider client, checkout and webhook configuration boundaries. Check INR, amount, order and confirmation identity in the browser. | API configuration checks, local provider simulation, capture checks, duplicate events, refunds and stock isolation. |
| Authentication | Share per-identity limits across API instances. Keep a separate counter for each purpose and expire counters. Enforce the same password byte limit for staff creation and sign-in. | Concurrent counter checks, expiration, password validation and dashboard login tests. |
| Access control | Commit staff access changes and session revocation together. Require a fresh login after a role or permissions change. | Staff sessions lose both access and refresh privileges. Vendor isolation and customer, staff and super-admin views run against temporary users. |
| Recovery | Keep new recovery codes in the browser fragment until the form reads them. Clear the address bar and accept previously issued links until expiry. Change passwords and invalidate sessions and pending challenges in one transaction. | Simulated email, one-time reset and revocation tests, browser checks for both link formats and reload behavior. |
| Browser policy | Generate a fresh script nonce for each HTML request. Keep analytics in its separate document, prevent framing of store pages and request HTTPS for subsequent visits. Suppress referrers and storage on private routes. | Production-build response checks, script nonce matching, interactive dashboards, consent, mobile and offline tests. |
| Data handling | Log route templates, keep form data out of default GET submissions, protect spreadsheet exports, restrict mail delivery redirects and timeouts. | Log redaction and export tests, browser forms and simulated delivery. |
| Recovery and dependencies | Exclude temporary authentication counters from backup. Review package locks and tracked configuration files. | Encrypted restore into a clean test database and npm audits of both projects including development packages. |

## Boundaries and follow-up

- Hosted checkout remains isolated and test-only. Any transition to live payments needs separate approval and a fresh review of credentials, webhooks, refunds, inventory and fulfillment.
- Staff sign-in uses passwords. Before handling real orders, add a second factor for privileged roles and review current role assignments. Keep deployment and database account MFA enabled. Remove bootstrap credentials from hosting once provisioning is complete.
- Confirm edge-level traffic limits and alerting with the hosting account owner. The general API limiter runs per process. Shared sign-in limits operate alongside it.
- Continue encrypted manual backups on the free database plan. Keep the backup key separately and repeat a restore drill periodically. No production database was restored or copied during this review.
- An independent penetration test, provider account permissions, production log retention and physical device testing remain outside this review. Actual email delivery was intentionally skipped. The tests do not establish that every possible attack is prevented.

## Repeating the checks

Run the backend and frontend test commands in the [project guide](README.md), including the smoke and dashboard suites sequentially. Run `npm --prefix backend audit` and `npm --prefix frontend audit` after dependency changes. Check the deployed homepage and readiness monitor after each release. Confirm the storefront offers **Test payment** without entering banking information.
