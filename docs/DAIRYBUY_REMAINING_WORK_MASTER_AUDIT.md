# Dairybuy — Remaining Work Master Audit

**Audit date:** 2026-12-10
**Baseline:** `origin/main` at `4a4f85c` (`P8.1: Add trusted subscription vendor repricing quote (#48)`).
**Working branch:** `feat/rw-customer-correctness` (created from `origin/main@4a4f85c`).
**Scope:** Remaining-work audit and implementation for Dairybuy (Next.js + TypeScript + Supabase), excluding the separately developed P8.2 subscription vendor-settlement work (PR #49).

This document is the single source of truth for remaining work. It is updated after every completed batch.

---

## 1. Repository state at audit time

### 1.1 Baseline recovery

The prior local checkout was unusable as an audit baseline:

- Branch `feat/p7-3-orders-sales-report` was mid-merge with 8 unresolved conflicts (`UU`/`AA`), 52 commits behind `origin/main`, and contained conflict markers in `src/lib/supabase/types.ts`, `src/app/admin/reports/page.tsx`, `supabase/tests/database/stage_c_security_hardening.test.sql`, `supabase/tests/database/p7_1_admin_reporting_order_summary_behaviour.test.sql`, `.github/workflows/auth-pr-checks.yml`, and three docs.
- `MERGE_HEAD` was `e8e8405` (an old P7.2 commit), i.e. a stale merge. Its content was already represented on `origin/main` through squash merges (#4, #5, and the P7.3 completion).
- Recovery performed: `git merge --abort` (branch ref preserved), `git switch -c feat/rw-customer-correctness origin/main`.

All audit conclusions in this document are therefore based on `origin/main@4a4f85c`, not the stale checkout.

### 1.2 Open PRs (do not disturb)

| PR | Head | State | CI | Handling |
|---|---|---|---|---|
| #49 | `feat/subscription-vendor-change-settlement` | **MERGED** (`4852857`) | all GitHub checks green | P8.2 landed on `main`; #50 rebased on top for Batch 9 |
| #42 | `fix/cod-order-update-where-clause` | OPEN | all pass | Appears superseded by merged #43 (`fix/preview-cod-checkout-update-guard`). Do not touch; owner should close if redundant. |
| #17 | `feat/admin-control-plane-audit` | DRAFT | n/a (docs) | Do not touch. |

### 1.3 CI on `origin/main`

- Latest `main` run for `4a4f85c`: **Auth PR checks** run `48415343906` → success (`verify`, `database-rbac`, `auth-e2e`, `load-smoke`); **Production health verification** run `48415343947` → success.
- One historical `main` failure exists (run `48383495828`, `fix(account): make customer profile save responsive`) but subsequent commits are green; not a current blocker.

### 1.4 Local baseline verification (this branch, pre-change)

| Check | Command | Result |
|---|---|---|
| Dependencies | `npm ci --engine-strict=false` | 406 packages, 0 vulnerabilities |
| Lint | `node ./node_modules/eslint/bin/eslint.js .` | **0 errors**, 9 pre-existing warnings |
| Typecheck | `next typegen` + `tsc --noEmit` | pass |
| Unit tests | `vitest run` | **56 files / 397 tests passed** |
| Migration tests | `node --test scripts/verify-migration-manifest.test.mjs` | **22/22 passed** |
| Build | `NODE_ENV=production next build --webpack` | pass |

Environment notes: local Node is v24 while the repo declares `engines.node: 22.x` (`engine-strict=true`), so local installs use `--engine-strict=false`. Local Docker is unavailable, so Supabase pgTAP/RBAC tests and Playwright E2E run in GitHub Actions only (CI uses Node 22). Local shebang execution of `node_modules/.bin/*` fails on Termux (`/usr/bin/env` missing); CLIs are invoked through `node <cli.js>` locally. None of these affect CI.

---

## 2. Locked decisions (owner-approved 2026-12-10)

1. **Baseline:** abort the stale merge, preserve the old branch ref, branch from `origin/main`.
2. **Delivery windows:** the database/tests are authoritative — Morning `08:00–11:00` (cutoff `07:00`), Evening `17:00–21:00` (cutoff `16:00`). The request text (`09:00–12:00` / `16:00–19:00`) is treated as an outdated spec and is **not** migrated. Evidence: `supabase/migrations/20261128090000_correct_customer_delivery_order_cutoffs.sql`, `20261126134053_finalize_customer_delivery_cancellation_policy.sql`.
3. **Subscription refund policy:** pause **extends** the plan and is **not** refundable; failed deliveries **auto-reschedule** and are **refundable** if undelivered; past failed/missed days become refundable on cancellation.
4. **Settings:** P7.6 settings writes remain **read-only** (current merged design, commit `5aaaf0d`).
5. **Scope:** repository P0–P8 only. No online payment gateway, no notifications, no general promotions, no complaints module, no multi-role admin (single Primary Admin invariant).

---

## 3. Phase status matrix

Verified against `origin/main` code, not documentation claims.

| Phase | Status | Evidence |
|---|---|---|
| P0 Security & DB readiness | **COMPLETE** | `src/lib/services/admin-authorization.ts`; `supabase/migrations/20261203100000_single_super_admin_security_and_audit_foundation.sql`; security test suite in CI |
| P1 Admin foundation | **COMPLETE** | `src/app/admin/layout.tsx`, `AdminNavigation.tsx`, `requireAdmin()` on every admin page |
| P2 Catalogue/vendors/pricing | **COMPLETE** | `src/app/admin/catalogue`, `vendors`, `pricing` + actions |
| P3 Orders & delivery ops | **COMPLETE** | `src/app/admin/orders`, `subscription-deliveries` + guarded actions |
| P4 Inventory | **COMPLETE** | `src/app/admin/inventory` + audited stock RPCs/reconciliation |
| P5 Subscription admin | **COMPLETE** | subscription delivery queue/detail, package collection, lifecycle RPCs |
| P6 Payments/refunds (COD-only) | **COMPLETE** | `/admin/cod`, `/admin/subscription-refunds`, wallet/COD closeout migrations `202612061*` |
| P7 Reports & settings | **COMPLETE** | Reports/CSV/settings inventory present (P7.1–P7.6); dashboard P7.2 KPIs added in Batch 6; settings stay read-only by owner decision |
| P8 Release readiness | **CODE COMPLETE — owner gates open** | P8.1 merged; P8.2 merged via PR #49 (`4852857`); correctness/DB batches done and rebased onto that main; runbook refreshed (§6); production release remains owner-gated |

Authorization audit: **no missing admin boundary found** — every admin page calls `requireAdmin()`, every admin action/reporting service calls `getAdminContext()`, and `/api/admin/reports/export` fails closed with 401/403.

---

## 4. Findings inventory

Status legend: `PENDING` = not implemented, `IN PROGRESS`, `BLOCKED` = dependency on PR #49 or owner action, `COMPLETE`.

### 4.1 Customer journey (Section A of the request)

| ID | Finding | Severity | Status | Evidence |
|---|---|---|---|---|
| C0 | Reported "add-to-cart redirects signed-in customer to `/account`" | P0 reported | **COMPLETE (already fixed on main)** | `src/lib/auth-redirect.ts`; `src/app/auth/actions.ts:34,49,69,94` preserve `?next=`; `src/app/login/page.tsx:8-10` passes it through. The stale checkout lacked this fix. **COMPLETE:** Batch 1 added E2E asserting login-from-`/checkout` returns to `/checkout`. |
| C1 | Footer legal links 404: `/refund-cancellation-policy`, `/shipping-delivery-policy` | P1 | **COMPLETE (Batch 1)** | `src/components/layout/SiteFooter.tsx:87-88` vs real routes `src/app/refund-cancellation/page.tsx`, `src/app/shipping-delivery/page.tsx` |
| C2 | Product pages are client-only with static metadata and soft-404 (HTTP 200) | P1 | **COMPLETE (Batch 2)** | `src/app/products/[slug]/page.tsx`; `src/components/catalogue/ProductDetail.tsx`; `src/app/sitemap.ts` |
| C3 | FAQ states subscriptions are unavailable while they are live | P1 | **COMPLETE (Batch 1)** | `src/app/faq/page.tsx:9` vs `src/app/account/subscriptions/*` |
| C4 | Order history shows `total_paise` only (wallet-paid orders read "₹0.00") and hides valid cancellation | P1 | **COMPLETE (Batch 1)** | `src/app/account/orders/page.tsx`; detail page at `src/app/orders/[id]/page.tsx` |
| C5 | Cancelled-order detail still says "Thanks, your order is placed!"/"awaiting confirmation" | P2 | **COMPLETE (Batch 1)** | `src/app/orders/[id]/page.tsx` |
| C6 | No PWA manifest/icons; sitemap/robots hardcode origin; reset/forgot-password indexable | P2 | **COMPLETE (Batch 2)** | `src/app/layout.tsx`; `src/app/sitemap.ts`; `src/app/robots.ts`; `src/app/manifest.ts`; `src/app/icon.svg` |
| C7 | Storefront cache tags never invalidated by admin mutations (15s staleness) | P2 | **COMPLETE (Batch 3)** | `src/lib/services/storefront-server.ts` tags `storefront-catalogue`/`storefront-milk`; no `revalidateTag` anywhere; admin actions use `revalidatePath` only. Checkout still revalidates authoritative prices, so this is a freshness defect, not a pricing-authority defect. |

### 4.2 Subscription (Section B) — policy per locked decision #3

| ID | Finding | Severity | Status | Evidence |
|---|---|---|---|---|
| S1 | Paused day is marked `skipped` (refundable) **and** resume extends `end_date` → double benefit; paused plan can under-deliver | P1 | **COMPLETE (Batch 5)** | `supabase/migrations/20261115131354_phase5_5_pause_reservation_release.sql:49,84-86`; refund eligibility `20261206150000...:443-449`; completion `20261115131351...:496-503` |
| S2 | Failed delivery is neither delivered, counted, nor refundable; plan can stall with `next_delivery_date = NULL` | P1 | **COMPLETE (Batch 5)** | `20261115131351...:496-559`; `20261206150000...:255-267,443-449` |
| S3 | Cron only generates for "today"; missed package collection/first delivery never caught up | P1 | **COMPLETE (Batch 5)** | `src/app/api/cron/subscription-deliveries/route.ts:28-35`; generator `20261121103107...:236,255-266` |
| S4 | Cancellation refunds only future/today-before-cutoff allocations; past failed/missed days never refundable | P1 | **COMPLETE (Batch 5)** | `20261206150000...:307-322` |
| S5 | Package COD collection marks **all** matching subscription orders `captured`, including cancelled/closed ones | P1 | **COMPLETE (Batch 5)** | `20261206150000...:386-388` |
| S6 | No concurrency test for parallel refund approvals/requests | P2 | **COMPLETE (Batch 8)** | `supabase/tests/concurrency/subscription-refund-approval-concurrency.sh` races two customer requests (one wins, one is rejected as over-eligible) and two Primary Admin approvals (one applies, one replays) with exactly-once wallet/refund assertions |

**P8.2 dependency:** vendor assignment/change and settlement are owned by PR #49. Files excluded from all batches: `src/app/account/subscriptions/*`, `src/app/admin/subscription-deliveries/*`, `src/app/admin/subscription-vendor-settlements/*`, `supabase/migrations/2026121014*`–`2026121019*`, plus PR #49's test files.

### 4.3 Wallet, refunds, COD (Section C)

Verified correct: append-only *grants* on `customer_wallet_transactions`; wallet checkout capped and reversible; COD collection idempotent from locked order total; closeout excludes fully wallet-settled orders; refund approval transactional, idempotent, exactly one wallet credit; refund wallet is non-withdrawable (no withdrawal source type).

| ID | Finding | Severity | Status | Evidence |
|---|---|---|---|---|
| W1 | "Append-only" ledger enforced only by privileges: no DB trigger blocks `UPDATE/DELETE`, no balance↔ledger consistency guarantee | P1 | **COMPLETE (Batch 4)** | `supabase/migrations/20261206140000_p6_4_prepaid_subscription_wallet_schema.sql:62-95,200-215` |
| W2 | Order-scoped payment `(gateway, method)` pair unconstrained (`cod`+`upi` accepted) | P2 | **COMPLETE (Batch 4)** | `20261115131358_phase5_6_subscription_per_delivery_cod.sql:30-35` |
| W3 | Refund concurrency untested (deadlock/ordering risk) | P2 | **COMPLETE (Batch 8)** | `supabase/tests/concurrency/subscription-refund-approval-concurrency.sh` serializes approval on the request row and proves exactly one wallet credit/refund state transition |

### 4.4 Database & security (Section F)

| ID | Finding | Severity | Status | Evidence |
|---|---|---|---|---|
| D1 | Five tables lack explicit `ENABLE ROW LEVEL SECURITY` (rely on REVOKE + `ensure_rls` event trigger) | P1 | **COMPLETE (Batch 4)** | `20261115131309...:49`, `20261115131320...:5,20,46,347`; trigger `20261105152416_phase4_schema.sql:105-155` |
| D2 | Discount CHECK allows legacy 30-day `₹8000` while generation uses `₹6000` | P1 | **COMPLETE (Batch 4, deferred trigger)** | `20261206160000_p6_4_align_prepaid_discount_constraint.sql:18-33` vs `20261115131351...:220` |
| D3 | First-order 250ml selection checks *any* order (incl. cancelled) while redemption ignores cancelled/failed → cancelled-first-order customer can never re-select | P2 | **COMPLETE (Batch 4)** | `20261122170000...:111` vs `20261122173000...:67-70,210-237` |
| D4 | Admin bootstrap hardcodes `dairybuy@gmail.com` and silently returns when no admin exists (fresh-DB lockout risk) | P1 | **COMPLETE (Batch 4, fail-loud on invocation)** | `20261203100000...:9-67` |
| D5 | Duplicate/double-timestamp migration filenames | P3 | **COMPLETE (Batch 8, documented only)** | `20261120100431` ≡ `20261120100803`; `20261122121809_20261122160000...`. Preserved as-is: Supabase keys applied history by version+name, so renaming/deleting would break deployed ledger parity; `docs/PRODUCTION_MIGRATION_MANIFEST.md` records the exact remote version/name pair |
| D6 | Stale `GRANT UPDATE ON public.orders` with no policy; `GRANT USAGE ON SCHEMA private` to `anon` | P2 | **COMPLETE (Batch 8)** | `20261215100000_d6_revoke_stale_orders_update_grant.sql` revokes authenticated UPDATE while retaining SELECT; `batch4_d6_orders_update_grant_revoked.test.sql` locks it in. The `private` schema anon grant was already revoked by `20261120095147_stage_c_security_invoker_wrappers.sql:7` |

Positive controls confirmed: 197 `SECURITY DEFINER` sites all pair `SET search_path`; no `DISABLE ROW LEVEL SECURITY`; 32 FK-index assertions; audit insert path closed; single-admin unique partial index; refund approve/reject transactional and idempotent.

### 4.5 Admin & P7 (Section D/E)

| ID | Finding | Severity | Status | Evidence |
|---|---|---|---|---|
| A1 | Dashboard shows only 3 counts, no P7.2 KPI expansion | P2 | **COMPLETE (Batch 6)** | `src/app/admin/page.tsx` now adds today-in-review KPIs from P7.1/P7.3 RPCs |
| A2 | Settings writes (P7.6) intentionally not implemented; P7 exit criterion wording conflicts | P2 | **COMPLETE by decision (Batch 6)** — stays read-only; page states edits are unavailable and stored values are reference-only | commit `5aaaf0d`; `src/app/admin/settings/page.tsx` |
| A3 | Audit-log viewer absent | P3 | Deferred (optional) | plan marks it optional |
| A4 | Admin→customer cache invalidation (same as C7) | P2 | **COMPLETE (Batch 3)** | see C7 |

Reports (orders, subscriptions, products, deliveries, inventory, refunds-wallet, COD) and CSV exports **present and linked** from `/admin/reports`; settings inventory **present and read-only**. No missing report routes.

### 4.6 SEO/PWA (Section I) — see C2/C6; also sitemap `lastModified` always `new Date()` (P3).

---

## 5. Cross-cutting constraint: PR #49 conflict surface

PR #49 touches `.github/workflows/auth-pr-checks.yml`, `supabase/tests/database/stage_c_security_hardening.test.sql`, and `supabase/tests/database/unindexed_foreign_key_indexes.test.sql`, and adds migrations `20261210140000`–`20261210190000`.

Batch 4 therefore:
- uses migration versions **≥ `20261211090000`** (after P8.2's highest);
- does **not** edit the three shared files — new DB tests are wired through a dedicated workflow;
- documents the dependency and rebases after #49 merges if needed.

If #49 merges first, its object-count assertions in `stage_c_security_hardening.test.sql` may need reconciliation with Batch 4 additions; that reconciliation happens on the later branch.

---

## 6. Owner-gated release blockers (not code; do not execute)

From `docs/P8_RELEASE_RUNBOOK.md:14-18`:

1. **Hostinger Git source mismatch** — auto-deploy is connected to `aryankhanstudent19-a11y/Dairybuy1`, while canonical code is `saifabedin66/Dairybuy1`. Owner must reconcile deliberately.
2. **Deployed-artifact dependency findings** — `cross-spawn`, `js-yaml`, `flatted`, `minimatch` reported by Hostinger's scanner on the deployed build.
3. **Runtime observations** — Next.js redirect-response fetch failures and `sweet-firni-1pc` stock rejections in production logs.
4. **Production migration parity** — unverified; requires a separate read-only audit after approval.
5. **Deployment, environment replacement, DNS** — separate explicit owner approval required.

No production migration, deployment, DNS, or Hostinger change is part of any batch in this audit.

---

## 7. Execution batches

| Batch | Branch / PR | Scope | Status |
|---|---|---|---|
| 0 | `feat/rw-customer-correctness` (this branch) | Workspace recovery, this audit, baseline verification | **COMPLETE** |
| 1 | `feat/rw-customer-correctness` → PR **#50** | C1 footer, C3 FAQ, C4 order history, C5 cancelled copy, C0 auth-return E2E | **COMPLETE — CI green** |
| 2 | `feat/rw-customer-correctness` → PR **#50** | C2 product SSR metadata + sitemap, C6 PWA/robots | **COMPLETE — CI green** |
| 3 | `feat/rw-customer-correctness` → PR **#50** | C7/A4 admin→customer cache invalidation (`updateTag`) | **COMPLETE — CI green** |
| 4 | `feat/rw-customer-correctness` → PR **#50** | D1–D4, W1, W2 (D5/D6 deferred) | **COMPLETE — CI green** |
| 5 | `feat/rw-customer-correctness` → PR **#50** | S1–S5, W3 (policy per decision #3); S6 concurrency script deferred | **COMPLETE — CI green (S6 deferred)** |
| 6 | `feat/rw-customer-correctness` → PR **#50** | A1 dashboard KPIs, A2 wording closeout | **COMPLETE — CI green** |
| 7 | `feat/rw-customer-correctness` → PR **#50** | Release-readiness verification, runbook + audit closeout | **COMPLETE — CI green** |
| 8 | `feat/rw-customer-correctness` → PR **#50** | D5 documentation, D6 stale `orders` UPDATE grant revoke, S6/W3 refund concurrency harness | **COMPLETE — CI green** |
| 9 | `feat/rw-customer-correctness` → PR **#50** | Integration: merge PR #49 to `main`, rebase #50, reconcile shared tests and migration manifest | **COMPLETE — CI green** |

Each batch: separate commits → PR → `verify`, `database-rbac`, `auth-e2e`, `load-smoke` green on the exact head → record SHA/run IDs below.

---

## 8. Batch completion log

| Date | Batch | Commit(s) | PR | CI | Notes |
|---|---|---|---|---|---|
| 2026-12-10 | 0 | `a1afd6e` | — | — | Recovery + audit + baseline green (lint 0 errors, tsc pass, 397 unit tests, 22 migration tests, build pass) |
| 2026-12-10 | 1 | `3956258` `7d9f334` `0ca87a7` `742bdfc` `ee49634` `4968295` | #50 | Auth PR checks `48438995009` **success**; Storefront performance `48438994958` **success** | Footer/FAQ/order-history/auth-return E2E. Two CI iterations: first run failed on a duplicated cancelled-order string (strict mode), second on the changed cancelled-order total label; both root-caused and fixed without weakening assertions. |
| 2026-12-10 | 2 | `1f09545` `6b69637` | #50 | Auth PR checks `48444202856` **success**; Storefront performance `48444202772` **success** | Product SSR/metadata/404, dynamic product sitemap, robots hardening, env-driven origin, manifest/icon, SEO E2E. First run failed because Batch 2 source edits were omitted from `1f09545`; root-caused from CI logs and fixed by committing the verified source diff in `6b69637`. |
| 2026-12-10 | 3 | `0bc3c99` | #50 | Auth PR checks `48446518332` **success**; Storefront performance `48446518481` **success** | Admin catalogue/pricing/inventory mutations now expire `storefront-catalogue`/`storefront-milk` tags immediately via Next 16 `updateTag` (Server Actions; single-arg `revalidateTag` is deprecated). Shared constants/helpers in `src/lib/services/storefront-cache.ts` with unit tests (400 tests pass). |
| 2026-12-10 | 4 | `876a669` `3812794` `22f3616` `24fa0fe` `12f7d0a` `350f9b6` | #50 | Batch 4 workflow `48450396870` **success**; Auth PR checks `48450396843` **success** (all required checks green; Vercel preview fail is an external deployment rate-limit) | Explicit RLS on 5 cash tables; wallet ledger immutability trigger; deferred discount final-state trigger (statement CHECK must stay permissive for the checkout→activation flip); payment gateway/method mismatch CHECK; first-order selection excludes cancelled/failed; bootstrap provisioner raises on missing primary user (not invoked at migration replay). Dedicated workflow avoids PR #49 shared-file conflicts. Three fix iterations: bigint cast, `SET CONSTRAINTS ALL` syntax, activation-mode + serviceable-pincode fixtures. D5 (duplicate migration names) and D6 (stale grants) deferred as not in approved Batch 4 scope. |
| 2026-12-10 | 5 | `10b9bfc` `a3ca7d3` `56b7ba9` `b01e9fa` `54e9ea4` `6a85852` `1627604` `a25872f` | #50 | DB hardening `48453756691` **success**; Auth PR checks `48453756669` **success** (incl. existing P5/P6 suites; one auth-e2e infra flake in Chromium apt install, green on job re-run) | Paused allocations no longer refundable (sync-trigger guard on pause note); failed allocations refundable; cancellation sweep covers past undelivered allocations; terminal-delivery completion trigger counts delivered+skipped+failed; package collection excludes cancelled/failed orders; generator catch-up (`next_delivery_date<=p_delivery_date`, same-day payment guard unchanged). Dedicated Batch 5 pgTAP tests added. S6/W3 refund-concurrency script deferred as follow-up (existing single-threaded idempotency coverage retained). |
| 2026-12-10 | 6 | `93e9cf3` | #50 | Auth PR checks `48456031005` **success**; DB hardening `48456030926` **success**; Storefront performance `48456030695` **success**; Vercel preview **success** | Dashboard "Today at a glance" adds one-time placed/delivered counts+gross, subscription delivery outcomes, package COD collected and refund wallet credits for the Kolkata business date, reusing P7.1/P7.3 Primary-Admin RPCs with fail-soft dashes. Settings page wording confirms read-only reference-only stored values. Lint/tsc/400 unit tests/build pass locally. |
| 2026-12-10 | 7 | `6b9cbd3` | #50 | Auth PR checks `48458109991` **success** (final head `bcd5024`; one auth-e2e apt/Chromium install infra flake, green on job re-run); DB hardening `48458109898` **success**; Storefront performance `48458109881` **success**; Vercel preview **success** | Migration manifest validator confirms **127** unique ordered migrations, latest `20261215090000`. Runbook refreshed: PR #50, migration count/latest, Batch 1–6 contents, DB-hardening workflow, and subscription/pause/refund + dashboard-KPI smoke checks. Production blockers in §6 remain owner-gated and no production action was taken. |
| 2026-12-10 | 8 | `3e78a57` `2841e03` `9aaffc6` | #50 | Auth PR checks `48482674618` **success**; DB hardening `48482674635` **success**; Storefront performance `48482674629` **success** | Closes the deferred D5/D6/S6/W3 items. D6 revokes the stale authenticated `UPDATE` grant on `public.orders` (SELECT retained) with pgTAP proof and no remaining UPDATE policy. S6/W3 adds a real two-connection concurrency harness: a parallel refund-request race reserves eligibility exactly once (loser gets `23514`), and a parallel approval race credits the wallet/refunds the day exactly once (one applies, one replays). D5 is documented-only because applied migration version+name pairs are immutable in the Supabase ledger. Manifest validator confirms **128** unique ordered migrations, latest `20261215100000`. Two harness iterations: silence lock probes with `\gset`, then match the text-cast boolean replay flags (`false`/`true`). |
| 2026-12-10 | 9 | `4852857` (main, #49) → `d3ee5c5` (#50 rebase) | #50 | Auth PR checks `48486173725` **success**; DB hardening `48486173795` **success**; Storefront performance `48486173775` **success** | PR #49 squashed to `main` as `4852857`; `feat/rw-customer-correctness` rebased with no conflicts. Manifest validator confirms **134** unique ordered migrations, latest `20261215100000`. The combined tree keeps all P8.2 settlement/collection/handover/wallet suites and the Batch 1–8 regressions green with no shared-test count/index reconciliation required. |
