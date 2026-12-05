# P5 Subscription Administration Closeout Design

## Intent

Close P5 of the Admin P0–P8 roadmap by auditing and strengthening the already-present customer subscription lifecycle, scheduled delivery generation, and Admin delivery operations. The owner asked for a phased task plan first and explicitly prohibited implementation before approving that plan.

## Current state observed

- Customer subscription pages and server actions exist for pause, resume, skip, cancel, and future vendor changes.
- Admin has a subscription-delivery queue and detail page with dispatch, complete, and fail transitions.
- `GET /api/cron/subscription-deliveries` checks `CRON_SECRET`, computes the Asia/Kolkata date, and invokes `generate_subscription_deliveries` using the service-role client.
- The generator has a private service-role-only definition, `FOR UPDATE ... SKIP LOCKED`, and conflict handling keyed by subscription/date/slot.
- CI includes route unit tests, checkout browser tests, subscription RLS regression, and a pgTAP contract test. Current checkout E2E covers new 7-day and 30-day subscriptions, quote validation, and idempotent checkout replay. Contract checks cover RPC existence/grants and selected source invariants.
- The Admin queue now uses bounded 50-row pages with exact counts and preserves date/status filters across navigation.
- The phase roadmap now records P5 as authorized; P6–P8 remain roadmap-only pending separate owner approval.

This is a source and test inventory, not a claim that every branch of lifecycle or scheduler behavior has been fully validated. Exact remaining gaps must be confirmed during the first planned audit task.

## Goals

- Establish a current, evidence-backed P5 task scope without rebuilding existing features.
- Verify customer lifecycle rules, cutoff behavior, schedule generation, replay safety, concurrency, Admin delivery transitions, and customer/Admin access boundaries.
- Add only regression coverage or code changes justified by that audit.
- Keep each task independently reviewable with a defined acceptance gate.
- Reuse the repository's Supabase CLI, pgTAP, Vitest, and Playwright workflows where they fit.

## Non-goals

- P6 payment/refund workflows, including changing the current subscription payment contract.
- Notifications, staff roles, production deployment, hosted database changes, or live scheduler configuration.
- Replacing the app-route scheduler with `pg_cron` or another scheduler unless audit evidence demonstrates a concrete unmet P5 requirement and the owner separately approves that scope.
- Adding an OSS package/framework merely because it is available.

## Constraints and invariants

- P5 closeout stays on `feat/p5-closeout`, created from the squash-merged `main`; leave the diverged pre-squash `feat/admin-p0-p8` branch untouched. No merge to `main` or deployment under P5.
- Do not use service-role access as a shortcut in customer or Admin request paths; retain existing authorization and RLS boundaries.
- Preserve subscription idempotency, duplicate prevention, delivery cutoff rules, and Asia/Kolkata date semantics.
- Preserve centralized milk fulfillment policy: subscription milk does not reserve physical inventory.
- Do not alter payments/refunds or hosted Supabase state under this P5 scope.
- P5 implementation is authorized only within the reviewed plan and demonstrated gaps. PR #2 remains open pending owner review; no merge, hosted database migration, production scheduler change, or deployment without separate approval.

## Approaches considered

1. **Gap-driven P5 closeout (recommended):** map current requirements to implementation and tests, then address only demonstrated gaps in dependency order. This minimizes risk and avoids duplicating substantial existing work.
2. **Broad subscription rebuild:** replace or restructure lifecycle, scheduler, and Admin operations together. This increases migration and regression risk without evidence that current architecture is insufficient.
3. **Documentation-only closeout:** update the roadmap and call P5 complete based on feature presence. This would leave behavior-level coverage gaps unresolved and would not prove the exit criteria.

Selected approach: gap-driven closeout, chosen by the owner in the conversation on 2026-12-05. Detailed task sequence and any candidate code/migration files will be fixed in the implementation plan after this design is approved.

## Proposed audit and work boundaries

The plan should begin with a read-only trace from P5 acceptance criteria to customer RPCs/actions, generator and cron path, Admin transitions, RLS/grants, and CI. It should explicitly distinguish proven coverage from structural assertions. Based on findings, candidate follow-up work may include database behavior tests for lifecycle/cutoffs and duplicate/concurrent generation, customer/Admin journey coverage, delivery queue usability beyond the current 100-row cap, and roadmap/CI documentation alignment. These are investigation targets, not pre-approved implementation commitments.

The plan must identify a per-task review gate and a P5 final gate. A confirmed finding that requires changing the payment contract, hosted scheduler setup, or production state is outside this authorization and must be returned to the owner before that work is added.

## Open implementation decisions for the plan

- Whether the 100-row Admin queue cap creates a material operational gap; inspect current usage and existing pagination patterns before deciding.
- Which lifecycle/scheduler cases are actually absent from behavior-level tests after tracing the migrations and current local CI suite.
- Whether additional database concurrency tests are warranted and how they can run deterministically in disposable local Supabase.
- The precise task boundaries, file list, and commands, based on the completed audit rather than assumed gaps.

## OSS workflow assessment

No new dependency is proposed. pgTAP is already used for database contract/regression coverage; Supabase CLI runs the local database suite; Vitest and Playwright cover application and browser behavior. Supabase documents Cron as using `pg_cron`, with job run history available for observation, but this project currently invokes generation through a secret-protected application route. Scheduler replacement is not part of the recommended plan absent evidence and separate approval. References: [Supabase Cron](https://supabase.com/docs/guides/cron), [pgTAP documentation](https://pgtap.org/documentation.html).


## P5 closeout audit addendum (2026-12-05)

- The P5 Admin queue and dispatch-to-terminal E2E journey now pass on PR #2's previously verified head; the original failure was an invalid test transition from `scheduled` directly to `failed`, corrected by dispatching first.
- The central-milk policy allows zero physical reservation for all-milk subscription deliveries. It must also reject stale legacy reservation movements before either completion consumes stock or failure releases stock. The completion guard is present; a matching failed-delivery guard and pgTAP structural assertion are being added as forward-only changes.
- The existing P4.1 pgTAP suite currently proves generation leaves milk stock unchanged and writes no milk reservation movements. Its new guard assertions are structural; behavior-level stale-movement rejection and unchanged-stock proof remain a closeout verification item unless covered by dedicated disposable-database behavior tests.
- No production database or scheduler was accessed or modified during this audit.
