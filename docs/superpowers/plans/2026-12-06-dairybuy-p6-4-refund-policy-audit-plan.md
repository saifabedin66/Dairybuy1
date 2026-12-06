# Dairybuy P6.4 — COD Refund / Return Policy Audit & Plan

**Status:** Owner policy partially approved; implementation design in progress; timeline/eligibility copy remains gated  
**Repository:** `saifabedin66/Dairybuy1`  
**Branch:** `feat/p5-closeout`  
**Scope:** COD only. No Razorpay or online payment gateway integration.

## 1. Audit findings

### 1.1 Customer-facing policy
- `src/app/refund-cancellation/page.tsx` currently says cancellation follows live backend eligibility and order status.
- Its refund section does **not** define eligibility, amount calculation, payout method, approval authority, evidence, or a processing timeline. It explicitly says the amount/eligibility/timeline must be confirmed against the order and approved operational policy.
- `PolicyPage` also displays an owner-review warning: business identity, official contact details and missing legal/operational terms must be confirmed before the policy is treated as final.
- Prior Dairybuy project notes recorded a **7-working-day** refund timeline. The current repository policy page does not publish or define that commitment. Treat it as an unconfirmed prior business requirement until the owner confirms what event starts the clock (request, approval, or payout initiation).

### 1.2 Existing database structures
- The base schema creates `public.refunds` with only: `id`, `payment_id`, `amount_paise`, `reason`, `gateway_refund_id`, `status`, `created_at`, and `updated_at`.
- It is a generic payment refund table, not a COD cash-payout workflow. It has no explicit approver/actor, approval timestamp, cash payout method, payout reference, proof/evidence, paid timestamp, idempotency key, or COD collection linkage.
- `public.payments` has payment amount, currency, gateway, status and method. The payment status enum includes `refunded` and `partially_refunded`, but those labels alone do not establish that cash was physically returned.
- The initial RLS migration enables RLS on `refunds` and provides an owner/customer read policy. The sensitive-table grants hardening removes broad direct table privileges; no approved customer/admin refund mutation workflow was identified in the inspected migrations.
- Repository migration paths contain no refund-specific migration or refund-specific database test file. No purpose-built refund approval/payout RPC was found in the audited paths. This is not proof that no reference exists anywhere in external operational records.

### 1.3 Existing COD behavior
- Customer cancellation is limited to owned, pending one-time COD orders before the configured Asia/Kolkata delivery-slot cutoff. It locks the order, releases stock reservations and writes order history.
- The cancellation RPC explicitly does not mutate `payments` or `cod_collections`; its SQL contract test asserts that no refund or COD collection is created.
- Subscription cancellation marks future eligible deliveries skipped/releases reservations and writes lifecycle metadata with `refund_created=false`; it does not define a refund.
- Delivered one-time COD cash is recorded separately from delivery. The collection is initially unverified; only Primary Admin verification of the exact amount captures the COD payment.
- P6.1 makes collection Primary Admin-only and derives the amount from the locked order total. P6.3 provides a read-only closeout summary. Neither implements a cash refund.

## 2. Main conclusion

**Do not implement cash refund execution yet.** The repository contains a generic refund record table and payment status labels, but it does not define the operational policy or a safe COD cash payout state machine. Creating a refund row or setting payment status to `refunded` must not be presented as proof that money was returned.

P6.4 can safely proceed with policy documentation and tests for existing boundaries. A write-capable refund workflow is blocked until the owner explicitly approves the decisions below.

## 3. Owner decisions required before any refund mutation

1. **Eligible scenarios:** Is refund limited to cancelled-before-dispatch orders, or does it also cover delivered-order quality/shortage/return cases? Pre-delivery pending COD cancellation currently has no cash collected, so it must not create a cash refund.
2. **COD eligibility basis:** Must a one-time COD payment be both `captured` and linked to a `verified` COD collection before any refund can be recorded? Define how rejected/disputed/unverified collections are handled.
3. **Refund amount:** Full or partial refunds? Define how product value, delivery fee, discounts, free-offer value and any partial return affect the maximum refundable amount. The cap must never exceed verified cash actually collected.
4. **Payout channel:** Which manual method(s) are allowed (e.g. physical cash returned or manually initiated bank/UPI transfer)? No gateway integration or provider refund claim is permitted under the current P6 scope.
5. **Approval authority:** Confirm Primary Admin only, and whether a separate request/approval step is required or the Primary Admin can approve and record payout in one audited operation.
6. **Evidence:** Which fields are mandatory for each payout method (receipt/reference, proof reference, reason, customer acknowledgement)? Define retention and privacy rules.
7. **Timeline:** Confirm whether the previously discussed 7 working days remains approved, and define when the clock starts and what happens when the payout is delayed.
8. **Returns and subscriptions:** Define product return/quality evidence and whether future subscription deliveries are cancelled/credited separately from already delivered COD orders.
9. **Customer communication:** Confirm the official support contact/channel and what customer-visible states/messages are truthful before payout is actually completed.

Until these are approved, leave refund creation, approval, payout and payment-status mutation unavailable.

## 4. Safe implementation plan after policy approval

### P6.4-A — Policy contract
- Record the approved owner decisions in a versioned policy document.
- Align `/refund-cancellation` customer copy with the approved terms; do not publish a timeline or contact detail until confirmed.
- Explicitly distinguish cancellation, refund approval, payout initiation, and confirmed payout.

### P6.4-B — Data and state-machine design
- Inspect live branch schema, grants, RLS, triggers and all payment/refund writers again before choosing a migration.
- Reuse `public.refunds` only if its generic shape can safely represent the approved COD workflow without misrepresenting gateway activity; otherwise propose a minimal additive schema.
- Store immutable order/payment linkage, amount in paise, reason, Primary Admin actor, decision/payout timestamps, payout method, evidence/reference, and idempotency identity as policy requires.
- Do not store sensitive bank/UPI credentials or unnecessary customer financial details.
- Keep refund approval distinct from actual payout completion. Do not set payment status to `refunded` merely because a refund is requested or approved.
- Enforce the maximum refundable amount against verified COD cash and the remaining refundable balance under row locks and a transaction.
- No `gateway_refund_id`, gateway webhook, provider SDK, or online-payment integration is to be added for COD.

### P6.4-C — Database and authorization tests
Only after the policy is approved, test:
- Primary Admin authorization; anonymous/customer/staff denial for mutations.
- Refund amount positive and never above verified collected cash or remaining refundable balance.
- Pending, uncollected, disputed, rejected, cancelled-unpaid and wrong-method orders cannot be paid back as COD refunds.
- Wrong-order/payment/customer references are rejected.
- Duplicate idempotent replay returns the same result; conflicting replay fails.
- Concurrent partial refunds cannot over-refund.
- Approval, payout evidence, audit log and financial state remain transactionally consistent.
- Refund requested/approved does not falsely imply payout completed.
- No gateway refund identifier or provider confirmation is fabricated.
- Customer read visibility remains limited to their own records.

### P6.4-D — Admin/customer experience
- Show order-level refund history and accurate states only from persisted records.
- Keep the Primary Admin as the sole privileged actor.
- Provide no payout button until the policy and database boundary are approved and tested.
- Add customer-facing copy only after policy sign-off; never show success before the database confirms the relevant state.
- Add E2E coverage for eligible/ineligible orders, customer isolation and mobile layout.

## 5. Current P6.4 gate

- [x] Inspect customer refund/cancellation page and shared policy component.
- [x] Inspect one-time COD cancellation RPC and its contract tests.
- [x] Inspect subscription cancellation behavior.
- [x] Inspect base refunds/payments schema and RLS/grant hardening.
- [x] Inspect P6.1 collection and P6.3 reconciliation boundaries.
- [ ] Owner approval of refund eligibility, amount, payout channel, approval, evidence and timing.
- [ ] Only then decide whether any schema/RPC/UI mutation is safe.

**Current disposition:** Audit and plan only. No refund migration, RPC, action, payout, payment-status change, or customer-policy publication is authorized by this document.

## 6. Release / merge controls
- Keep all P6 work on `feat/p5-closeout`.
- Do not merge any P6 commit or independently mergeable task before the complete P6 phase is finished and reviewed together.
- Run relevant tests and CI after each logical task; final P6 CI must pass on the exact final head SHA.
- No hosted Supabase migration or production deployment without separate explicit approval.

## Owner-approved policy update — 2026-12-06

The owner has confirmed the following P6.4 business rules:

- Refund destination is the customer's internal Dairybuy wallet. Wallet funds are non-withdrawable and may only be applied to future Dairybuy product orders.
- A customer cancellation/refund request is persisted and surfaced in the Primary Admin panel. Only the Primary Admin may approve or reject it.
- Wallet credit is created only after approval and must be an atomic, idempotent ledger credit. Approval is not a completed wallet credit until the ledger transaction commits.
- Full and partial refund requests are supported. The approved amount must not exceed eligible cancelled subscription-day value and must never exceed money already paid/collected for the relevant subscription/order. Unpaid future COD deliveries produce no refund credit.
- Subscription-day value must use immutable checkout-time price snapshots, not current catalogue prices or client input. Any 30-day plan discount must be allocated deterministically across delivery days; daily allocations must sum exactly to the frozen plan total.
- No cash withdrawal, manual bank/UPI payout, Razorpay, online gateway refund, provider SDK, webhook, or source-account refund is in current scope. A later online/source-account flow requires separate approval.

### Important implementation boundary discovered during follow-up audit

The current subscription checkout is COD-per-delivery: each generated delivery owns a separate pending COD receivable, and COD is captured only after that delivery's cash is verified. Therefore, future cancelled COD delivery days are ordinarily unpaid and cannot generate wallet credit under the approved paid-amount cap. A wallet refund is possible only where a corresponding payment was already captured. Do not invent a prepaid subscription balance or refund unpaid future COD days.

The repository tree has no existing wallet/credit ledger implementation. The generic public.refunds table is not a wallet ledger and must not be repurposed. Design a separate append-only wallet ledger with balance derived from immutable credit/debit entries. Credit must reference the approved refund and source paid payment/order. Wallet redemption against future COD orders must be a separate atomic debit plus order-total allocation, protected against concurrency and replay.

### Remaining policy gates

The earlier 7-working-day note is not reconfirmed. Do not publish a processing SLA until its duration and start event (request submission vs Primary Admin approval) are confirmed. Do not extend eligibility to delivered quality/shortage/return cases without a separately recorded rule. Implement only cancellation scenarios where a positive paid amount exists.

### Revised P6.4 delivery sequence

1. Freeze this policy and document the exact subscription-day proration/discount rounding algorithm with SQL-level examples.
2. Audit every order/payment writer and the subscription daily COD settlement path; prove which subscription days can have captured money before cancellation.
3. Design the append-only wallet ledger, refund request/decision records, and wallet redemption transaction; preserve one Primary Admin only.
4. Add database constraints/RPCs and pgTAP coverage for paid-amount caps, per-day allocation, approval-only credit, idempotency, concurrency, customer isolation, no withdrawal, and no online provider states.
5. Add customer request UI, Primary Admin review UI, wallet balance/history, and COD checkout redemption with E2E coverage.
6. Update customer policy copy only after the timeline and eligibility text are finalized.

No production migration/deployment. All work remains on feat/p5-closeout; do not merge until all P6 tasks are complete and final CI is green.