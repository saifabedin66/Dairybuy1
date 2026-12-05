# Dairybuy P4 Inventory — Design and Audit

**Status:** P4 explicitly authorized by the owner on 2026-12-04.  
**Repository:** `editorsasaQs/Dairybuy1`  
**Branch:** `feat/admin-p0-p8` (reuse; no new branch)  
**Runtime:** Next.js, Node.js 22.x, Supabase/PostgreSQL  
**Admin model:** one Primary/Super Admin login; Recovery Admin is a recovery contact only.

## Intent

Complete the existing physical-inventory workflow without rebuilding working components. P4 must give the Primary Admin a trustworthy view of non-milk physical stock, order reservations and reconciliation findings while keeping every mutation transactional, authorized, idempotent and auditable.

## Current-state audit

- `/admin/inventory` already exists and uses `requireAdmin()`.
- Vendor receipts and stock adjustments already have server actions, UI forms, SECURITY DEFINER database implementations, actor-scoped idempotency, row locks, RLS-protected receipt/adjustment tables and an immutable `inventory_movements` ledger.
- `public.audit_inventory_stock()` already compares on-hand and reserved counters to movement-ledger totals and detects negative free stock. `public.audit_inventory_reservations()` already reports per-order reservation anomalies for one-time COD orders.
- The Admin page currently shows aggregate available/reserved stock and recent receipts/adjustments, but it does not surface active reservations by order or either audit RPC's findings.
- The current `phase4_6_1_inventory_receiving_adjustments.test.sql` is primarily structural (11 assertions); it does not prove successful receipt/adjustment transactions, payload-aware replay, reserved-stock protection or audit findings with fixtures.
- The UI action validates non-milk SKU eligibility, but the database receipt and adjustment RPCs do not independently enforce active/orderable `grocery_dairy` SKUs. A direct authenticated RPC call could bypass the UI restriction.
- One-time COD stock reservation was corrected in `20261122173000_cod_first_order_offer_and_milk_stock_policy.sql`: centrally supplied milk is excluded; only non-milk products reserve physical stock.
- Subscription checkout only accepts milk products (`build_subscription_quote`), but `generate_subscription_deliveries(date)` still reserves milk packs in `inventory`. This conflicts with the centrally supplied milk rule and with the one-time COD path.
- Read-only Dev inspection on 2026-12-04 found 4 standard-milk inventory rows, 2 canteen-milk rows and 16 grocery-dairy rows; all counters were zero and there were no movement-ledger rows. No hosted writes were made.

## Product and safety invariants

1. Physical inventory is for active, orderable non-milk `grocery_dairy` SKUs only.
2. Cow, Buffalo and Canteen milk are centrally supplied and must not consume physical inventory reservations.
3. Existing historical migrations are immutable; corrections ship as new forward migrations.
4. `available_stock` is physical on-hand. `reserved_stock` is an allocation within on-hand. Free-to-allocate is `available_stock - reserved_stock - safety_stock`.
5. Receipt, adjustment, reservation, release and fulfilment changes must update counters and append immutable movements atomically.
6. A replay with the same idempotency key and identical payload must not double-apply stock; a changed payload with the same key must fail.
7. Negative adjustments cannot reduce on-hand below reserved stock; no mutation may create negative on-hand or reserved greater than on-hand.
8. Reconciliation is report-only. It must never auto-repair, rewrite counters, or delete ledger history.
9. Use the cookie-scoped Supabase client and existing Primary Admin guard. No service-role shortcut in app mutations.
10. CI database tests use only disposable local Supabase. No hosted Dev/Production writes, migrations, merge or deployment.

## Approaches considered

- **Rebuild inventory from scratch:** rejected; it duplicates the existing receipt, adjustment, reservation and ledger schema and increases migration risk.
- **Patch only the UI:** rejected; UI checks are bypassable through direct RPC calls and do not prove database invariants.
- **Harden the existing database contracts, then add missing visibility and report-only reconciliation:** selected. It reuses the current schema and RPCs, adds only the missing read-only interface/UI, and protects business rules at the database boundary.

## Work breakdown

The implementation is split into six independently gated plans:

1. **P4.1 Central milk reservation policy** — remove the stale milk reservation block from the subscription delivery generator; keep subscription order generation, snapshots and vendor data unchanged.
2. **P4.2 Vendor receiving and ledger invariants** — enforce active/orderable non-milk SKU eligibility inside the receipt RPC and add fixture-backed success, rollback and idempotency tests.
3. **P4.3 Stock adjustment integrity** — enforce the same SKU boundary and quantity limits inside the adjustment RPC; test reserved-stock protection, idempotency and immutable movements.
4. **P4.4 Reservation visibility** — add a read-only Admin RPC and UI table showing active physical reservations by order/SKU/area without exposing customer PII.
5. **P4.5 Stock reconciliation** — surface existing read-only stock and reservation audit RPCs in Admin; add fixture-backed drift and authorization tests; no repair action.
6. **P4.6 End-to-end exit gate** — exercise receipt → order reservation → release/fulfilment → reconciliation on disposable local Supabase, including customer denial and mobile layout.

Each task gets its own plan, commit and fresh CI gate before the next task begins.

## Explicit non-goals

- No new inventory table or parallel stock ledger.
- No milk physical inventory or milk stock reservation.
- No automatic stock refill, fabricated receipt, or zero-stock override.
- No batch/expiry/serial tracking, warehouse transfer, purchase-order approval or replenishment automation in this phase.
- No changes to customer-facing availability copy or approved storefront presentation.
- No production database writes, hosted migrations, merge, Hostinger deployment, DNS or production settings.

## Open-source workflow patterns adopted

- Superpowers: brainstorming → writing-plans → executing-plans; systematic debugging for failures; test-first red/green; verification-before-completion.
- Supabase RLS guidance: pair grants and policies and prove allow/deny behaviour with database tests.
- pgTAP: fixed `plan()`, descriptive assertions, `finish()`, transaction rollback.
- Stockroom / StockFlow case studies: all-or-nothing reservation, deterministic row-lock ordering, payload-aware idempotency, append-only movement ledger and report-only reconciliation.
- These are design/test patterns only; no external application code is copied into Dairybuy.

## References

- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
- Supabase database testing: https://supabase.com/docs/guides/local-development/testing/overview
- pgTAP: https://pgtap.org/documentation.html
- Stockroom: https://github.com/cancinoray/stockroom
- StockFlow: https://github.com/aditya0si/stockflow
- Existing Dairybuy migration: `supabase/migrations/20261122173000_cod_first_order_offer_and_milk_stock_policy.sql`
