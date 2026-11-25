# Stage B3 — Subscription Schedule & Lifecycle Operations Audit and Implementation Plan

Base: `main` at `3f91bd74549b2d875deec2f45c109c65529019ba`
Working branch: `feat/stage-b3-subscription-operations`
Scope: B3 only. No production deployment, hosted Supabase writes, payment-provider setup, or destructive data changes.

## Audit scope and verified baseline

Reviewed the merged main tree, Stage B lifecycle/generation migrations, dual-mode B0.6 migration, customer subscription pages/actions, admin one-time order queue/detail pages, and current SQL/E2E test inventory.

### Existing database capabilities

- `pause_subscription`, `resume_subscription`, `skip_subscription_delivery`, `cancel_subscription`, and `change_subscription_item_vendor` RPCs exist.
- Delivery generation is implemented in `private.generate_subscription_deliveries(date)` and exposed only to `service_role`.
- Delivery operations exist: assign, start, complete, fail.
- The B0.6 generation routine explicitly admits exactly one valid activation mode: captured prepaid payment with provider reference, or COD activation marker plus pending COD agreement.
- Inventory reservation is created during generation and is consumed on completion or released on failure/skip/cancel paths.
- Subscription delivery status and associated order/payment are linked with uniqueness constraints.
- B3 lifecycle RPCs use row locks and append lifecycle events.

## Gap matrix

| ID | Severity | Finding | Evidence / impact | Planned remediation |
|---|---|---|---|---|
| B3-01 | Critical | No scheduler/cron/worker invocation is present in repository tree for `generate_subscription_deliveries`. | RPC is service-role-only; absent a trusted scheduled caller, subscriptions will not generate daily deliveries automatically. | Add a secure, idempotent scheduled invocation path with secret/auth guard, Kolkata date handling, bounded date validation, structured result and safe retry. Keep RPC service-role-only. |
| B3-02 | Critical | Admin operations UI is one-time-only. | `/admin/orders` filters `order_type='one_time'`; detail page also rejects subscription orders. Admin cannot see/process subscription deliveries from UI. | Add dedicated admin subscription delivery queue/detail/action surface, role-gated server-side, using existing RPCs only. |
| B3-03 | High | Subscription delivery status operations are not exposed in customer/admin UI. | SQL has assign/start/complete/fail; current customer detail only lists status and lifecycle buttons. | Add admin assignment/dispatch/fail/completion actions and customer receipt confirmation where allowed. Preserve owner/admin policy in DB. |
| B3-04 | High | Lifecycle SQL has no dedicated pgTAP coverage in current test tree. | Existing Stage B tests cover checkout contracts; no lifecycle, generation, schedule, delivery transition, inventory release or role-boundary suite. | Add isolated pgTAP tests for every transition, idempotency, cutoff, ownership, payment-mode gating, generation replay, stock consume/release and concurrency. |
| B3-05 | High | Customer skip action date validation regex appears double-escaped. | `customerSubscriptionAction` uses a regex literal whose source may match a literal backslash-d rather than numeric date digits. | Confirm exact runtime source; correct strict YYYY-MM-DD validation and add server-action tests. |
| B3-06 | Medium | Vendor change RPC exists but customer UI explicitly says vendor changes are unavailable. | No UI path to schedule a permitted equal-price vendor change; current note exposes backend limitation rather than offering supported workflow. | Add safe customer vendor-change UX only after reviewing RPC semantics and price equality; reject unsupported changes with clear feedback. |
| B3-07 | Medium | Inventory audit RPC is read-only and owner/admin-gated, but no operational admin surface or scheduled alert/report exists. | Drift is detectable only by calling the RPC manually. | Surface the reconciliation result in admin operations and log actionable anomalies; do not auto-repair inventory. |
| B3-08 | Medium | Delivery generation retry/observability contract is not documented or tested end-to-end. | RPC is idempotent by unique delivery/order constraints and locks, but no scheduler run ledger/health visibility exists. | Persist scheduler invocation outcome or use platform run history; ensure safe retries and expose last-run/error metadata without leaking customer data. |

## Implementation sequence

1. **B3-A — Contract tests first:** inspect exact SQL function bodies and constraints; add pgTAP lifecycle/generation/stock/role tests against disposable local Supabase.
2. **B3-B — Fix customer action validation:** strict date validation, idempotency behavior and focused unit tests.
3. **B3-C — Trusted scheduler:** add a service-role-only server endpoint/worker contract for date-scoped generation, protected by a dedicated server secret; add tests for unauthorized access, invalid dates, duplicate invocation and errors. Do not add a public unauthenticated cron endpoint.
4. **B3-D — Admin subscription operations:** add role-gated queue/detail UI for subscription deliveries and safe server actions for assignment/dispatch/fail/complete, using existing RPCs and rechecking role/ownership.
5. **B3-E — Customer delivery confirmation and vendor change:** add customer-owned receipt confirmation for eligible out-for-delivery rows; add vendor change UX only if RPC behavior and equal-price rule can be represented safely.
6. **B3-F — Inventory reconciliation visibility:** add owner/admin-only read-only view for audit findings.
7. **B3-G — Verification:** lint, TypeScript, unit tests, build, all pgTAP/RBAC/concurrency suites and authenticated Playwright customer/admin E2E. Fix failures and rerun affected checks until green.

## Invariants

- Never generate a delivery for `pending_payment`, paused, cancelled, expired, or otherwise unverified subscriptions.
- Prepaid and per-delivery COD activation markers remain mutually exclusive; each generated delivery retains the correct payment method/status.
- Never expose service-role credentials or privileged RPCs to browser code.
- Scheduler retries must not create duplicate deliveries, orders, inventory reservations, or payment rows.
- Inventory is only consumed on valid delivery completion and released once on valid failure/skip/cancel; never repair counters automatically.
- Customer may only act on their own subscription/delivery. Admin/owner privileges must be rechecked server-side and enforced again in SQL.
- Preserve Kolkata local delivery-date/cutoff semantics and database-configured delivery slots.
- Do not edit applied migrations. Any schema change must be a new forward-only migration with local pgTAP coverage.
- No hosted Supabase migration, production payment action, or production deployment without explicit approval.

## Current audit status

Audit identified the gaps above from the current repository. Implementation starts with B3-A/B3-B and will proceed in dependency order. Findings that require infrastructure-specific scheduler configuration will be documented separately if the repository does not contain enough deployment information to configure them safely.
