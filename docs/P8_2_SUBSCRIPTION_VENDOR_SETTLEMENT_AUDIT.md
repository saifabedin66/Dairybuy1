# P8.2 — Subscription vendor settlement ledger audit

**Date:** 2026-12-10  
**Repository:** `saifabedin66/Dairybuy1`  
**Base:** `main` at `4a4f85c38fbc503171f4022aa4706945fd1e9c0c`  
**Working branch:** `feat/subscription-vendor-change-settlement`  
**Scope:** Repository-only audit and implementation planning. No Supabase database was migrated, no production data was read or changed, and no deployment was performed.

## Executive result

P8.1 provides a read-only repricing quote, but its delivery-count assumption is not sufficient for the current scheduler. P8.2 must correct and test the quote/eligibility contract before building settlement writes on top of it. Existing COD cash collection and handover tables are intentionally scoped to delivered one-time COD orders; prepaid subscription package collection is a separate Primary Admin workflow. Neither should be reused for vendor surcharge collections.

## Audited components and findings

### 1. Delivery schedule and eligibility source

- `private.generate_subscription_deliveries(date)` processes subscriptions whose `next_delivery_date` equals the supplied delivery date. The Hostinger cron invokes this daily; it does not pre-create all future `subscription_deliveries` rows.
- P8.1 counts only rows in `subscription_deliveries` with `status='scheduled'` and `delivery_date >= effective_from`. For a 7/30-day subscription this can count only the currently generated day (or zero), not all remaining eligible deliveries.
- New `prepaid_package_cod` subscriptions have one `subscription_day_allocations` row for each package date (7 or 30) created at activation. Those rows are the existing complete package-day ledger; their status is synchronized with skips, cancellations and delivered days.
- Eligibility must be derived from the package-day allocations for prepaid subscriptions, cross-checked against delivery rows so assigned, out-for-delivery, delivered, skipped and cancelled days are excluded. Legacy subscriptions without allocations need a separately defined fail-closed rule; do not silently estimate from calendar dates.
- Existing scheduler assignment/dispatch functions lock the delivery row and transition `scheduled → assigned → out_for_delivery → delivered`. The assigned staff identity remains on the delivery row and is the correct authority for a staff collection action.

**Required correction:** P8.1 quote needs a tested eligible-day resolver that uses the authoritative source for the subscription billing model. Add real fixture-based 7-day/30-day tests, not arithmetic-only assertions.

### 2. Existing vendor-change path

- `subscription_item_vendor_changes` stores subscription/item, old/new vendor, effective date, idempotency key, actor and timestamp. It has unique constraints on (item, effective date) and (item, idempotency key), but no settlement amount, price snapshot, collection, approval or wallet reference.
- `private.change_subscription_item_vendor(...)` currently accepts only an identical per-delivery price. It rejects an effective period containing an already assigned or out-for-delivery delivery, then inserts the vendor-change row and lifecycle event.
- The customer subscription page filters replacement vendors to same-price choices, and `customerSubscriptionAction` calls the legacy RPC directly.
- Keep the legacy same-price behavior safe, but ensure higher/lower-price changes cannot bypass the new settlement request/activation gate. UI options must remain restricted until the new flow is complete.

### 3. Price snapshot and fee semantics

- The subscription quote validates current vendor price rows and stores a per-delivery item price. Vendor pricing has separate base price, delivery fee and customer total fields.
- The prepaid delivery/order triggers calculate a daily subscription subtotal and a single daily delivery-fee component using the maximum item fee. This must be reconciled with the exact persisted `subscription_items` fields and current quote function before settlement arithmetic is finalized.
- Do not multiply a vendor delivery fee by item quantity if the business rule charges one delivery fee per vendor order. The settlement snapshot must distinguish product price, delivery fee, quantity and final per-delivery customer amount.
- Snapshot both old and new prices at request time so later vendor price edits cannot rewrite an already-approved settlement.

### 4. Existing COD collection and handover

- `cod_collections` and `review_cod_cash_collection` are for delivered `one_time` orders paid by COD. Verification captures the order's COD payment; rejection leaves it pending.
- `delivery_cash_handover_items.collection_id` is NOT NULL and references `cod_collections`. The P3.3 handover RPC checks the associated order is delivered, one-time and COD, verifies staff assignment, prevents duplicate handover and binds idempotency keys to the request payload.
- Admin COD financial reporting also filters to delivered one-time COD orders.
- `subscription_package_cash_collections` records one full prepaid package payment once, by Primary Admin at the first actual delivery. It is not a per-delivery surcharge collection.
- Therefore do not insert subscription surcharges into `cod_collections`, mutate frozen package COD payments, or attach them to the existing COD collection item FK. Build a dedicated surcharge collection association and a dedicated or explicitly typed handover/reconciliation path linked to the actual subscription delivery and assigned staff.

### 5. Wallet ledger and approval

- `customer_wallet_transactions` is the append-only ledger; current source types are `subscription_refund` and `order_payment`. Wallet balance is changed by trusted database functions, not direct customer writes.
- `review_subscription_refund` is Primary Admin-only and atomically creates a credit transaction, updates the wallet balance, updates the request and writes an audit log.
- Vendor-change credits must not be mislabelled as subscription refunds. Add a dedicated settlement source type and a settlement-to-wallet-transaction reference; preserve append-only semantics, customer isolation and replay safety.
- Lower-price settlements remain pending until Primary Admin approval. Approval must credit the wallet and activate the vendor change in the same database transaction.

## P8.2 implementation sequence

1. **P8.2-A — Quote and eligibility correction:** reconcile price/fee fields; add authoritative 7/30-day eligible allocation resolver; preserve excluded delivery states; add fixture-based quote tests.
2. **P8.2-B — Settlement ledger schema:** add immutable price/vendor/quantity/date/count snapshots, signed delta, settlement status, idempotency and audit references; add RLS and deny direct writes.
3. **P8.2-C — Request and activation RPCs:** lock subscription/item, validate customer ownership and vendor eligibility, serialize duplicate requests, and schedule the vendor change only through a settlement-aware transition.
4. **P8.2-D — Higher-price collection:** create a separate surcharge receivable linked to the next eligible delivery; staff can record the exact collected amount only when assigned to that delivery. After confirmed collection, activate the vendor change for the next eligible delivery (never retroactively change the delivery used to collect the cash).
5. **P8.2-E — Cash handover/reconciliation:** dedicated child association and staff handover flow/report; do not reuse `cod_collections` or weaken its one-time-COD checks.
6. **P8.2-F — Lower-price wallet approval:** Primary Admin review, append-only wallet credit, idempotent replay and vendor activation atomically.
7. **P8.2-G — Customer/Admin/staff UI and regression coverage:** expose price-different options only after all backend gates exist; test customer isolation, staff assignment, exact collection, approval/rejection, duplicate/concurrent requests, rollback and lifecycle state exclusions.
8. **Final verification:** run the full exact-head CI once all parts are implemented; inspect every failed job/log, fix the root cause, and rerun until green. Do not merge or deploy before green checks and review.

## Explicit safety invariants

- No surcharge is added to the frozen prepaid package order/payment total.
- No wallet withdrawal path is added.
- No settlement can change delivered, skipped, cancelled, assigned or out-for-delivery deliveries.
- Higher-price vendor activation occurs only after confirmed cash collection.
- Lower-price vendor activation occurs only in the same transaction as Primary Admin-approved wallet credit.
- All money is integer paise; all settlement transitions are transactional and idempotent.
- Customer-facing reads are ownership-scoped; only Primary Admin can approve wallet credits; only the assigned delivery staff can record delivery cash.
- No production migration, production write, cron invocation or deployment is included in this branch.


## Additional confirmation from the connected development schema

Read-only inspection of `Dairybuy-dev` (`xdtdryvccuflkrogvtdo`) confirms the repository findings and resolves the price-field ambiguity:

- `subscription_items.price_per_delivery_paise` is explicitly documented as the frozen **product-only** amount per delivery, excluding the order-level delivery fee.
- `subscription_items.delivery_fee_per_delivery_paise` is a frozen fee candidate; the maximum candidate is charged once per delivery.
- `subscriptions.delivery_fee_paise` is the frozen order-level delivery fee for the complete plan.
- `subscription_deliveries` has statuses `scheduled`, `assigned`, `out_for_delivery`, `delivered`, `skipped`, `failed`; it is not a complete future schedule.
- `subscription_day_allocations` is present in the dev schema and contains one row per prepaid package day. This is the right base set for prepaid remaining-day calculations, with delivery rows used to exclude ineligible states.
- The wallet source constraint is exactly `subscription_refund` or `order_payment`; vendor settlement must be added as its own source type.
- The handover item table has a required FK to `cod_collections`, confirming a dedicated settlement association is required.

**Confirmed P8.1 pricing defect:** its quote calculates a replacement amount using the vendor customer total (product price plus delivery fee) and compares that value to `subscription_items.price_per_delivery_paise`, which is product-only. It also multiplies the computed per-item difference by item quantity while the delivery fee is a once-per-order maximum candidate. The replacement quote must instead calculate:
- product delta = (new product-only per-delivery amount − frozen old product-only amount) × item quantity;
- old basket fee = maximum current delivery-fee candidate across subscription items;
- new basket fee = maximum of the replacement vendor's candidate and all unchanged item candidates;
- true per-delivery delta = product delta + (new basket fee − old basket fee).

This avoids charging a delivery fee per pack or per item and preserves the one-fee-per-order rule.

## Development migration parity

The connected development project's migration ledger currently ends at `20261209192811` (`fix_subscription_quote_fee_case_expression`). It does not yet include the three 2026-12-10 quote-fix migrations or the P8.1 migration `20261210130000_p8_1_subscription_vendor_repricing_quote`. The connected production project was not queried. This is repository-vs-development schema parity evidence only; no migration was applied.

**Implementation consequence:** do not use the current dev database as proof that the P8.1 quote function is installed. The feature branch must carry a new additive migration and its tests; any dev migration application remains a separate, explicitly approved step.


## Follow-up audit findings and implementation controls

A second pass identified two bypass/operational gaps and added controls before CI:

- **Primary Admin identity:** the older role helper accepts legacy `owner` and `admin` labels, while the application intentionally has one privileged identity. P8.2 now checks the confirmed `auth.users.email` for `dairybuy@gmail.com` together with the `admin` role in a private, pinned-search-path helper. Wallet approval, disputed-collection closure and cash-handover review use this guard. It reads the confirmed database email rather than trusting a potentially stale JWT email claim.
- **Legacy RPC bypass:** the old `change_subscription_item_vendor` RPC remains present for compatibility. Its historical equality check predates the product-only plus max-once basket-fee contract. A BEFORE INSERT guard now recomputes the P8.2 authoritative quote for every settlement-less vendor-change row and rejects any non-zero or stale delta. A regression fixture deliberately makes the legacy RPC's old comparison pass while the basket settlement is non-zero; the new trigger must reject it.
- **Immutable ledger snapshots:** settlement vendor/price/quantity/count/delta snapshots, surcharge obligation amount/date, and handover expected/received amounts and route dimensions are protected by database triggers. Only lifecycle/review columns can change.
- **Operational screens:** the customer subscription page now requests the settlement RPC and displays the quoted surcharge/wallet-credit flow and request history. The delivered subscription route has a separate surcharge collection form; it does not touch the package COD payment. A Primary Admin workspace reviews wallet approvals, disputed collections and dedicated surcharge handovers.

These controls are covered by the P8.2 behavior and Stage C security regression suites. CI has not yet been run on the completed branch; the PR verification run is the final verification stage.
