# Dairybuy P4 — Inventory Implementation Plan

**Status:** Authorized; task-by-task execution in progress  
**Repository:** `editorsasaQs/Dairybuy1`  
**Branch:** `feat/admin-p0-p8` (reuse the existing branch)  
**Baseline head:** `c49c5135fabd332bb5c4b3cac3deca7cc12439e2`  
**Production boundary:** No merge, deployment, hosted Supabase migration, migration-ledger repair, or production configuration changes.

## P4 invariants

- Physical inventory is only for active, orderable non-milk dairy SKUs (`grocery_dairy`).
- Cow, buffalo and canteen milk are centrally supplied by Dairybuy and must never reserve, receive, adjust or reconcile against physical inventory.
- `available_stock` is physical on-hand; `reserved_stock` is a subset of on-hand, not additional stock.
- Every stock mutation must be one guarded database transaction that updates counters and appends immutable movement evidence together.
- Primary Admin is the only operator; server authorization and database authorization both apply.
- Idempotent replay must return the original result without duplicate stock movements.
- Negative adjustments must never reduce on-hand below reserved quantity.
- Reconciliation is read-only; anomalies are reported, never silently repaired.
- Preserve current storefront availability presentation; do not fabricate stock receipts or seed fake inventory.

## Execution gates

For each task: (1) inspect current implementation and migration history, (2) write a focused task plan and acceptance tests, (3) run a red test or prove the regression gap, (4) implement the smallest forward-only change, (5) run focused tests plus full relevant CI, (6) review exact commit SHA and diff. Do not start the next task until the current task's required CI is green.

## P4.1 — Centrally supplied milk must not use physical inventory

**Goal:** Remove the remaining subscription-delivery stock reservation path while preserving COD checkout's existing non-milk-only reservation behavior.

**Baseline evidence:** `20261122173000_cod_first_order_offer_and_milk_stock_policy.sql` already changes `private.create_cod_order` to populate required stock only from `WHERE NOT l.is_milk`. The subscription generator still reserved selected subscription SKUs through `public.inventory` and `public.inventory_movements`.

**Implementation:**
- [x] Add forward-only migration `20261204170000_p4_1_central_milk_no_physical_reservation.sql` to remove inventory reservation from `private.generate_subscription_deliveries(date)` while retaining delivery/order/item snapshots, activation checks, locks and idempotency.
- [ ] Add pgTAP regression proving subscription generation contains no physical inventory reads/writes.
- [ ] Add pgTAP regression proving COD order creation reserves only non-milk SKU lines.
- [ ] Run Database/RBAC, Auth E2E, Verify and Performance CI on the exact head; inspect SQL logs and migration preflight.
- [ ] Review generated function definition for no inventory dependency and preserved service-role-only execution.

**Acceptance:** subscription generation remains service-role-only and idempotent; COD checkout retains transactional reservation for physical non-milk SKUs; no milk flow changes `available_stock` or `reserved_stock`.

## P4.2 — Harden vendor receiving and immutable stock ledger

**Goal:** Ensure only real, verified vendor receipts for physical non-milk SKUs can increase on-hand stock.

**Inspect:**
- `private.receive_inventory_stock`, public wrapper grants, receipt tables, movement immutability trigger and current `phase4_6_1_inventory_receiving_adjustments.test.sql`.
- Validate approved vendor, active service area, inventory row/variant/product consistency, no milk SKU, positive bounded quantity, non-negative integer paise costs, unique SKU lines, bounded notes/reference, actor binding to `auth.uid()`.
- Verify receipt header, receipt lines, inventory counter increment and `stock_receipt` movements commit or roll back atomically.
- Verify actor-scoped idempotency key + request fingerprint: identical replay returns original receipt; same key with changed payload fails.
- Verify immutable ledger trigger blocks update/delete; authenticated clients cannot write tables directly.

**Planned tests:** successful multi-line receipt; duplicate identical replay; conflicting replay; unauthorized caller; unapproved vendor; inactive area; milk SKU rejection at DB boundary; duplicate/unknown variant; missing inventory row; movement/header/item atomic rollback; ledger mutation denied; concurrent same-key and distinct-key receipts.

**Acceptance:** all receipt invariants are database-enforced, transactional, immutable and idempotent. No direct counter/table write path exists.

## P4.3 — Harden stock adjustments

**Goal:** Protect reserved stock and make every adjustment auditable and replay-safe.

**Inspect:**
- `private.adjust_inventory_stock`, wrapper grants, adjustment table constraints and current pgTAP tests.
- Validate allowed types (`spoilage`, `damage`, `stocktake_adjustment`), signed delta rules, nonblank reason, evidence length, actor binding, physical non-milk SKU and inventory/product consistency.
- Lock inventory row before computing the new on-hand value.
- Enforce new on-hand >= reserved stock; no negative stock; update counter + immutable movement + adjustment row atomically.
- Verify identical replay is a no-op and changed-payload replay is rejected.
- Verify concurrent negative adjustments serialize and cannot overdraw reserved stock.

**Planned tests:** positive/negative stocktake, spoilage/damage semantics, below-reserved rejection, concurrent decrement race, duplicate replay, changed-payload replay, unauthorized caller, milk SKU rejection, transaction rollback, immutable adjustment/movement rows.

**Acceptance:** no adjustment can consume reserved stock; retries never duplicate a delta; all mutation evidence is immutable.

## P4.4 — Per-order reservation visibility

**Goal:** Give the Primary Admin a read-only view of physical non-milk reservations by order and SKU.

**Inspect:** current inventory movement ledger, one-time order snapshots, order state transitions, release/fulfilment semantics, existing reservation audit RPC and current Admin orders/inventory data-access patterns.

**Implementation plan:**
- Add a bounded, read-only, Admin-authorized query/RPC that groups reservation, release and fulfilment movements by order + inventory/SKU.
- Include order number/status/date/slot/area, product/variant, initial reserved units, released units, fulfilled units and current outstanding units.
- Exclude milk and subscription deliveries; preserve historical rows and avoid joining customer PII not needed for stock operations.
- Add pagination/filtering and link each reservation row to existing Admin order detail.
- Do not derive reservations from mutable current cart or catalogue state.

**Tests:** customer/anon denied; Primary Admin allowed; only physical non-milk; pending/confirmed/out-for-delivery/cancelled/delivered states; release and fulfilment math; duplicate movements flagged; bounded pagination; stable snapshots.

**Acceptance:** per-order physical reservation state is explainable from immutable ledger movements and matches order lifecycle.

## P4.5 — Read-only stock and reservation reconciliation workspace

**Goal:** Surface existing stock and reservation audits in the Primary Admin inventory workspace without automatic repair.

**Inspect:** `audit_inventory_stock()`, `audit_inventory_reservations()`, their grants/RLS and current `src/app/admin/inventory` page/actions/components.

**Implementation plan:**
- Query both audit RPCs server-side after `requireAdmin()`; retain database-side Admin authorization.
- Show separate stock-balance and order-reservation anomaly sections with clear severity, SKU, area, order and ledger/counter values.
- Add safe loading/empty/error states and bounded result display.
- Show last checked time; never label stale cached data as live.
- Provide no “fix”, “sync”, “rebuild” or direct stock-counter write action.
- Add audit navigation from the inventory page and link relevant orders to existing order details.

**Tests:** non-admin denied; empty clean state; each anomaly type visible; milk rows excluded; read-only/no mutation; query errors surfaced; pagination/limit; mobile accessibility.

**Acceptance:** Primary Admin can inspect stock and reservation drift; no UI or RPC auto-repairs inventory.

## Final P4 exit gate

- All P4.1–P4.5 task gates green on exact reviewed head.
- Focused pgTAP, database/RBAC, concurrency, unit, lint, TypeScript, build, Auth/Admin E2E and performance checks pass.
- Review SQL grants, RLS, SECURITY DEFINER/search_path, lock ordering, idempotency and immutability.
- Confirm no milk SKU can affect physical inventory through checkout, subscriptions, receiving, adjustment or Admin visibility.
- Update P4 handover with commit SHAs, CI run URLs, tests, unresolved risks and production boundary.
- Stop before merge, deployment, or hosted database migration; these require separate explicit approval.
