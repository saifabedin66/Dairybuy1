# Stage B — Subscription, Payments, Refunds & Customer Operations

Base: `main` at `2b8b714cc91a099ebe68bf769e6d9191212783f2`
Working branch: `feat/stage-b-subscription-payment-lifecycle`
Status: Audit and implementation plan; no application or database behavior changed by this plan.

## Goal

Complete the customer-facing subscription purchase and operational lifecycle on top of the existing Phase 5 database foundation, then integrate trusted payment verification, refunds/reconciliation, notifications, and end-to-end customer/admin verification. Preserve the centrally managed Dairybuy model and existing database authority.

## Current repository findings

### Already present

- Subscription schema and pending-payment status.
- `private.build_subscription_quote` / `public.quote_subscription` for database-authoritative 7-day and 30-day milk subscription quotes.
- `private.create_subscription_payment_intent` / `public.create_subscription_payment_intent` with customer-scoped idempotency and pending payment intent persistence.
- Subscription lifecycle RPCs for pause, resume, skip, cancel and vendor changes.
- Subscription delivery generation and operations RPCs (assign, start, complete, fail).
- Subscription per-delivery COD schema/logic and admin/customer delivery confirmation support.
- Customer subscription list and detail pages, including lifecycle server action wiring.

### Missing or incomplete in the customer journey

- No customer-facing subscription enrolment/checkout flow is exposed from the subscription list page; it explicitly says online enrolment is not enabled.
- No payment provider adapter, provider order/session creation, signature verification, webhook handling or trusted payment-success transition has been identified in the current application routes.
- Pending payment intent creation exists in SQL, but the UI does not complete the purchase journey.
- Subscription lifecycle controls are present on the detail page, but list-page messaging says management is not enabled; these states and messages need a consistent audited UX.
- No refund orchestration, provider refund reconciliation, or customer-visible refund status flow has been identified.
- No subscription/order notification delivery pipeline has been identified.
- Existing admin order management is for one-time COD orders; subscription delivery operations need a dedicated audited admin workflow.
- Existing CI covers lint/typecheck/unit/build, database RBAC/pgTAP and authenticated E2E; subscription purchase/payment/refund/notification journeys need dedicated tests.

## Non-negotiable invariants

- Keep repository private; no visibility changes.
- Do not duplicate or bypass existing Phase 5 RPCs and schema.
- Database remains authoritative for customer identity, ownership, product/vendor eligibility, price, discounts, delivery schedule, inventory and subscription state.
- A browser redirect or client callback must never mark a payment as successful.
- Only verified provider events/server-side verification may activate a subscription or generate its paid-plan deliveries.
- Preserve customer-scoped idempotency for quote/intent creation and provider event processing.
- Never expose service-role credentials to browser code or logs.
- Preserve existing RLS, private helper boundaries and Stage C security hardening.
- Use disposable local Supabase for automated write/E2E tests. No production database writes or production deployment during implementation.
- Keep delivery windows and cutoff rules sourced from the database; do not hardcode alternate times.
- Subscription plans remain fixed 7-day or 30-day plans. Owner decision (2026-11-20): expose both full-plan upfront online payment and per-delivery COD as explicit, distinct subscription payment modes. The selected mode must be persisted and enforced end-to-end; never mix COD delivery records with prepaid subscriptions. Prepaid subscriptions activate only after trusted provider verification; COD subscriptions use the existing per-delivery COD agreement/collection workflow. One-time COD remains unchanged.

## Workstreams and gates

### B0 — Contract and implementation audit
- Map every subscription/payment/refund table, enum, RPC, grant, RLS policy and trigger.
- Inspect hosted-dev migration parity and existing test coverage before proposing schema changes.
- Freeze payment provider, refund policy, notification channels and subscription start-date semantics with the owner.
- Output a gap matrix and data-flow/security diagram.
- Gate: no implementation until current RPC contracts and provider requirements are documented.

### B1 — Customer subscription enrolment and checkout
- Build a customer-facing milk subscription selection journey for 7-day and 30-day plans.
- Support supported milk type, vendor, quantity/volume, saved address, delivery slot and start date.
- Quote through `quote_subscription`; render only server-returned line totals, discounts and plan total.
- Create a payment-mode-specific subscription intent through `create_subscription_checkout` with stable idempotency; preserve the legacy six-argument COD RPC only for compatibility.
- Add review, retry, pending-payment and failure states.
- Gate: quote/intent ownership, pricing, duplicate-submit and no-premature-activation tests pass.

### B2 — Payment provider integration and verification
- Implement a provider adapter only after the owner selects the provider and credentials/configuration approach.
- Create provider checkout/order from the server using the persisted intent amount and currency.
- Verify provider signature/server-side payment status and bind provider identifiers to the intent.
- Add authenticated webhook endpoint with signature verification, replay/idempotency protection and event audit.
- Add a trusted database transition that marks payment verified and activates the subscription atomically.
- Gate: forged callback, wrong amount/currency, wrong customer, replayed event, duplicate webhook, failed/pending payment and successful payment tests pass.

### B3 — Subscription schedule and lifecycle operations
- Validate delivery generation, inventory reservation/release, pause/resume/skip/cancel boundaries, vendor changes and delivery status transitions.
- Add or complete role-protected admin subscription/delivery operations.
- Ensure scheduler/cron execution is idempotent and observable; never generate deliveries from unverified pending subscriptions.
- Gate: concurrency and lifecycle pgTAP tests plus customer/admin E2E pass.

### B4 — Refunds and reconciliation
- Define eligible refund reasons, amount rules, timelines and cancellation interaction from the owner-approved policy.
- Add provider refund requests from trusted server operations only.
- Persist refund requests, provider references, status transitions and audit events idempotently.
- Reconcile provider webhook/status with local payment/refund records; surface exceptions for admin review.
- Gate: duplicate refund prevention, partial/full refund accounting, failed refund retry and reconciliation tests pass.

### B5 — Customer notifications
- Add an outbox/event-driven notification flow for subscription created/pending/paid/failed, pause/resume/cancel, delivery updates and refund status.
- Select channels/provider and templates only after owner confirmation.
- Keep delivery retries idempotent; do not block order/payment transactions on provider availability.
- Gate: notification event creation, retry, dedupe and PII-safe logging tests pass.

### B6 — End-to-end release verification
- Exercise customer subscription selection → quote → intent → provider payment verification → active subscription → generated deliveries → lifecycle actions → refund/reconciliation → notifications.
- Exercise admin assignment, dispatch, completion/failure and reconciliation views.
- Run lint, typecheck, unit tests, production build, disposable Supabase pgTAP/RBAC, concurrency tests and Playwright E2E.
- Preview-only rollout; production promotion requires explicit owner approval and a separate production readiness review.

## Execution order

1. Complete B0 audit and gap matrix.
2. Implement B1 and validate with local Supabase.
3. Confirm payment provider and implement B2.
4. Complete B3 schedule/admin operations.
5. Implement B4 refund/reconciliation.
6. Implement B5 notifications.
7. Complete B6 release gates and prepare a single reviewed PR or logically separated PRs.

## Explicitly deferred

- GitHub main branch protection enforcement while the repository remains private on the current plan.
- Supabase leaked-password protection dashboard setting (tracked as a separate Stage C security follow-up).
- Production database migrations, production payment credentials, production deployment or live transactions without explicit approval.


## B0 audit addendum — verified implementation conflict (2026-11-20)

The later migrations `20261115131358_phase5_6_subscription_per_delivery_cod.sql` and `20261115131401_phase5_7_admin_customer_delivery_confirmation.sql` materially change the earlier online-intent design:

- The Phase 5.2 migration creates a pending-online payment intent and leaves the subscription in `pending_payment`; its comments explicitly require trusted online verification before activation.
- Phase 5.6 patches that same RPC to activate the subscription as COD, writes a COD agreement payment row, and changes daily generated deliveries to separate pending COD order/payment records.
- Phase 5.6 also extends COD cash collection, staff handover and admin financial reporting to subscription delivery orders.
- Phase 5.7 changes dispatch to owner/admin-only (no delivery-agent interface) and allows the subscription owner to confirm receipt.
- Therefore the current database's later migration chain implements **subscription plan activation with per-delivery COD**, not the earlier prepaid-online-only flow. The repository's previous owner-confirmed business notes say subscription plans are online-payment-only. This is a genuine product-contract conflict and must be resolved before payment/checkout implementation; do not silently choose either behavior or write a migration to reverse it.

Additional UI audit:
- `/account/subscriptions` lists records but explicitly states online enrolment is not enabled and pause/skip/resume are not enabled.
- `/account/subscriptions/[id]` does wire pause/resume/cancel/skip server actions to existing RPCs.
- No subscription enrolment page or API route is present in the repository tree.
- No payment-provider/webhook/refund/notification application route or integration file is present in the repository tree.
- Existing customer list/detail pages are not proof that the end-to-end subscription purchase/payment lifecycle is complete.

### Owner decision required before B1/B2

Confirm the authoritative subscription payment model:
1. Prepaid 7/30-day subscription plan (online payment before activation), or
2. Subscription activation with per-delivery COD (pay cash on each delivered milk order), as implemented by Phase 5.6.

Until confirmed, B0 can continue with read-only audits and test-gap mapping, but no payment model changes, migrations, or subscription checkout behavior should be implemented.


## Owner decision — subscription payment contract (2026-11-20)

Owner selected **both explicit payment modes** for 7-day / 30-day subscriptions:

1. **Prepaid online:** full plan amount paid upfront; subscription remains `pending_payment` until trusted server-side provider verification succeeds.
2. **Per-delivery COD:** subscription activation is governed by the existing COD agreement path; each generated delivery has its own COD collection/payment lifecycle.

These modes must remain mutually exclusive per subscription and visible as a deliberate customer choice. Do not silently convert a prepaid intent to COD or vice versa. One-time COD remains unchanged.

## B0 — detailed database contract audit

### Pre-COD baseline (Phase 5.2 / 5.3 / 5.4)

- `private.build_subscription_quote` / `public.quote_subscription` validates authenticated customer, saved address, serviceability, active delivery slot, fixed 7/30-day plan, milk-only lines, 0.5 L increments, active/orderable product, approved vendor/milk-type compatibility, vendor price and the 30-day discount.
- Quote requires a start date at least one day ahead and returns price/address/slot snapshots and server-calculated amounts.
- `private.create_subscription_payment_intent` / public wrapper uses a customer-scoped idempotency key and transaction advisory lock, creates a `pending_payment` subscription and a pending online payment intent, and does not activate or generate deliveries.
- The migration documents that only trusted server-side payment verification may set `payment_verified_at`.
- Lifecycle controls require active/payment-verified subscription before pause; skip/cancel/vendor change are constrained by status, future date, delivery cutoffs and assignment state.
- Delivery generation in Phase 5.4 filters to active subscriptions with verified online payment and a captured online payment row with gateway payment reference. It creates prepaid subscription delivery orders and allocates plan discount across deliveries.

### Later COD override (Phase 5.6)

- Phase 5.6 uses `pg_get_functiondef` and string replacement to rewrite the existing private payment-intent function. It changes subscription creation from `pending_payment` to `active`, writes `cod_activated_at`, and records a COD agreement marker.
- It removes the online payment verification filter from subscription delivery generation and replaces the captured-online payment requirement with COD delivery order/payment creation.
- It expands COD cash collection, staff handover and admin COD reporting to subscription delivery orders.
- This is not a small optional feature toggle. It replaces the core checkout and fulfilment payment contract and changes the meaning of `create_subscription_payment_intent`.
- Phase 5.7 then adjusts delivery dispatch/confirmation permissions for that COD path.

### Critical B0 conclusion

The current migration chain on `main` is internally coherent for the later COD subscription design, but it is **not compliant with the owner-confirmed prepaid plan model**. Do not call the existing `create_subscription_payment_intent` RPC from a new checkout until a forward-only migration restores prepaid semantics.

## Required B0 remediation design before B1 can call the RPC

Create a new forward-only migration; never edit already-applied migrations or hosted migration history.

1. Restore the private payment-intent function from the trusted Phase 5.2 definition (or a fully reviewed explicit replacement), preserving the quote validation, customer ownership, advisory lock, idempotency and price/address/slot snapshots.
2. Restore subscription creation to `pending_payment`; do not set `cod_activated_at`; create only a pending online payment intent for the full plan total.
3. Reinstate the constraint that active/paused/completed subscription states require `payment_verified_at IS NOT NULL` (COD activation must not satisfy this constraint).
4. Restore delivery generation to require active subscription + `payment_verified_at` + a captured online/UPI/card payment with non-null gateway payment reference; generated deliveries must not create COD payment rows.
5. Preserve COD support for one-time orders. Do not remove generic COD cash collection for one-time orders.
6. Explicitly reject COD subscription-plan payment at the database boundary; do not rely on UI hiding the option.
7. Review and safely retire or constrain COD-only subscription activation paths, payment constraints and helper functions introduced by 5.6/5.7. Do not drop shared COD helpers used by one-time orders.
8. Add pgTAP tests proving pending intent cannot activate or generate deliveries; verified full online payment can activate and generate deliveries; COD subscription intent/activation is rejected; one-time COD remains unaffected.
9. Compare the exact resulting migration history with hosted-dev after local tests. No direct edits to `supabase_migrations.schema_migrations`, and no production migration.

The exact migration must be authored only after full function definitions and dependencies are reviewed. The 5.6 implementation uses function-definition text replacement, so a naive reverse string replacement is not acceptable.

## B1 — customer prepaid subscription checkout implementation plan

### Customer journey

1. Customer opens a subscription entry point from milk/product browsing and account subscriptions.
2. Choose fixed plan: 7 days or 30 days.
3. Choose eligible milk line(s), volume in 0.5 L increments, quantity and vendor. Respect existing customer ability to change milk vendor where permitted.
4. Select saved delivery address, service area eligibility, active delivery slot and start date (at least one day ahead).
5. Server requests `quote_subscription`; UI displays only database-returned authoritative per-delivery price, subtotal, discount, number of deliveries and full upfront amount.
6. Customer reviews full amount and prepaid terms, then submits checkout.
7. Server creates a stable idempotency UUID and calls the seven-argument `create_subscription_checkout` RPC after B0's dual-mode contract is installed.
8. Create a pending checkout record/response for the payment provider in B2; until B2 is integrated, B1 must show a truthful `payment pending / payment gateway not yet connected` state and must not activate the subscription.
9. After trusted payment verification in B2, show confirmation and the subscription in My Subscriptions.

### B1 scope

- New subscription selection/review route(s), server actions or route handlers, and typed server-only service functions.
- Reuse current authenticated Supabase server client and quote/payment-intent RPCs; no direct browser writes to subscription/payment tables.
- Validate all submitted IDs and quantities server-side; never trust client totals, discounts, customer IDs or payment status.
- Preserve customer ownership and RLS.
- Generate one idempotency key per deliberate checkout attempt and retain it across retries for that attempt; prevent accidental duplicate subscriptions.
- Provide loading, stale-quote, validation, unavailable vendor/slot, duplicate-submit, pending-payment and retry/error states.
- Remove inaccurate UI copy claiming online enrolment is not enabled only when the flow is genuinely enabled; keep payment status truthful until B2 completes.
- No payment provider selection, provider API calls, webhooks, refunds or notifications in B1.

### B1 exclusions / dependencies

- B0 prepaid-restoration migration and pgTAP gate must pass first.
- B2 requires owner selection of a payment provider and secure server-side credentials.
- Refund policy and notification channel/templates remain separate decisions before B4/B5.
- No live production credentials, production DB writes, or production deployment during B1.

### B1 acceptance criteria

- Customer can configure 7-day and 30-day milk plans with supported product/vendor/volume rules.
- Invalid address, unsupported date/slot, inactive product/vendor and malformed item selection are rejected by the database quote.
- Displayed total exactly matches server quote; tampered client amount/discount cannot alter intent amount.
- Prepaid stores the full plan amount as a pending online intent; COD is an explicit, separate per-delivery agreement. Payment markers and delivery settlement must never mix between modes.
- Subscription remains `pending_payment`; no delivery records/orders/inventory reservation are generated before trusted payment verification.
- Duplicate submit/retry with same idempotency key returns the same intent/subscription; a different attempt has its own key.
- Cross-customer subscription/intent access is denied.
- Automated tests cover quote, intent, ownership, idempotency, pricing tampering, pending state, payment-mode separation and no-delivery-before-prepaid-verification.
- Lint, typecheck, unit tests, production build, pgTAP/RBAC and customer Playwright E2E pass.

## Next execution sequence

1. Finish B0 dependency inventory: enumerate all Phase 5.6/5.7 functions, triggers, policies, constraints and callers that assume subscription COD; classify shared one-time COD dependencies.
2. Produce the reviewed forward-only prepaid restoration migration and pgTAP plan.
3. Implement and validate B0 migration in disposable local Supabase only; reconcile hosted-dev migration parity only after owner review and explicit approval.
4. Once B0 passes, implement B1 customer selection, quote and pending-intent checkout on this branch.
5. Keep B2 provider integration blocked until the owner selects the payment provider and provides configuration through secure deployment secrets.


## Owner decision — 250ml first-100-customer offer (2026-11-20)

### Confirmed customer experience
- A customer taps **Claim Free 250ml**.
- Customer chooses Cow or Buffalo milk and selects an eligible vendor for that milk type.
- The 250ml offer line is added to the cart at zero customer charge, with the selected milk type/vendor snapshot.
- The free 250ml line cannot be checked out by itself. At least one regular paid product line is mandatory.
- Offer is limited to 100 successful redemptions globally and one successful redemption per eligible customer.

### Reservation and redemption semantics
- Claim creates a temporary, expiring reservation; it does not permanently consume one of the 100 redemptions.
- Successful paid order placement atomically converts the reservation into a permanent redemption.
- Expired, abandoned, invalidated, or failed checkout reservations release their slot.
- The backend—not the browser—owns reservation status, expiry, remaining capacity, eligibility, product/vendor validation, zero-price treatment, and redemption count.
- Enforce global capacity under database transaction/locking so concurrent claims cannot exceed 100; enforce one redemption per authenticated customer with a unique constraint.
- A checkout must atomically verify a live reservation, at least one paid item, valid 250ml milk/vendor selection, and paid order success before redeeming.
- The offer item must not be independently purchasable or price-editable. Client-supplied zero price/discount is never trusted.
- Reservation TTL should be configurable server-side; initial implementation default proposed as 15 minutes, subject to operational review. Expiry cleanup must be idempotent and capacity must be calculated from active reservations plus permanent redemptions.
- Decide whether an offer can be used with subscriptions only if/when explicitly approved; initial scope is one-time cart checkout.

### Required implementation and tests
- Inventory current cart/order schema and transactional checkout RPC before adding any offer tables or columns.
- Prefer extending existing cart/order RPC contracts over introducing a second checkout system.
- Add reservation/claim/redemption persistence with RLS and narrowly scoped RPCs; no direct customer writes to global counters.
- Add concurrency tests for >100 simultaneous claims, duplicate claims by one customer, expiry/release, race between expiry and checkout, and idempotent successful checkout.
- Add checkout tests proving free-only carts fail, paid+free carts succeed, customer cannot alter free quantity/type/vendor/price, and regular one-time COD/online paths remain unaffected.
- Admin visibility should include claim/reservation/redemption audit and remaining capacity, without exposing customer PII unnecessarily.


## B1 implementation addendum — customer subscription checkout (2026-11-20)

Implemented on `feat/stage-b-subscription-payment-lifecycle`:

- Added authenticated `/account/subscriptions/new` enrolment page and entry point from My Subscriptions.
- Added milk vendor/type selection, 0.5 L–10 L volume selector in 0.5 L increments, per-delivery quantity, fixed 7/30-day plan, saved address, database-backed delivery slots and start date.
- Added authenticated `POST /api/subscriptions/quote` using `quote_subscription`; browser never calculates or submits a payable total.
- Added authenticated `POST /api/subscriptions/checkout` using the eight-argument `create_subscription_checkout` RPC, customer-scoped idempotency UUID and database-atomic expected-quote-total comparison.
- Added truthful subscription detail messaging: prepaid stays `pending_payment` until a trusted provider event activates it; COD is explicitly active under the existing COD agreement and is collected per generated delivery.
- Added unit coverage for auth, malformed volume, database quote authority, prepaid pending state, and explicit COD checkout.
- Added browser journeys for API COD, idempotent replay, stale-quote rejection, prepaid pending state and the full customer UI (30-day plan, 1.5 L × 2 per delivery, quote and COD submit). They run after one-time COD persistence assertions. Added database assertions for exact COD/prepaid payment markers and no premature subscription deliveries/orders.
- Updated generated database TypeScript contracts for the new RPC, pending-payment status, subscription duration and per-line plan totals. Added two-customer RLS coverage for subscriptions and their payment rows, registered in CI. Serialized PR workflows to avoid concurrent disposable-Supabase port collisions.

B1 does not create a payment provider session or accept client-side payment-success callbacks. Provider selection, credentials, signature verification and activation webhooks remain B2. Hosted development and production databases remain untouched; CI uses only disposable local Supabase.

The B1 plan's earlier "COD rejection" wording is superseded by the owner's explicit dual-mode decision: both prepaid and per-delivery COD are supported, but are mutually exclusive per subscription.
