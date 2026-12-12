# Phase C — Production Operational Risk Assessment & Closure Plan

**Status:** Planning baseline; no remediation implementation authorized  
**Repository:** `saifabedin66/Dairybuy1`  
**Base:** current `main` at branch creation  
**Production host:** Hostinger  
**Production database:** Supabase Production  
**Production domain:** https://dairybuy.com  
**Mode:** Read-only assessment, followed by separately approved remediation proposals

## 1. Specify

### Problem
Phase B established source-to-deployment identity, Dev/Production migration-version parity, reviewed schema/security comparisons, active SSL/HTTPS, and successful public HTTP 200 responses for the homepage and three read-only API endpoints. A small set of operational observations remains unresolved:
- Hostinger runtime logs contain repeated `lsnode: no request in 300 seconds, exit.` entries, followed by successful Next.js starts.
- Supabase Security Advisor reports native leaked-password protection disabled in both Dev and Production. Owner decision (2026-12-11): keep the Supabase organization on Free; do not purchase Pro for this feature now. Implement application-level HIBP Pwned Passwords k-anonymity screening during P1-3 signup and password changes. This is a locked decision, not an open plan-tier decision.
- Hostinger's build environment cannot load the native Next.js SWC binary because its GLIBC is older than the binary requires; the build completes using WASM.
- CDN and server-side cache are disabled. Any enablement must preserve correct behavior for authenticated, dynamic, catalogue, pricing and API routes.
- The Phase B audit plan retains an obsolete baseline SHA in its header and should be corrected as documentation maintenance.

These are not confirmed production incidents. Phase C must establish severity and evidence before proposing a change.

### Desired outcome
Produce a current, evidence-backed operational risk register and an ordered, independently verifiable remediation proposal. Close observations that can be explained safely without changing Production. Separate owner decisions from code changes and hosting/database operations.

### Users and impact
Customers, delivery operations and the single Primary Admin depend on the live Hostinger application and Supabase Production. Assessment must not interrupt requests, alter customer data, change security configuration, or trigger scheduled delivery generation.

### In scope
- Read-only Hostinger runtime log trend and deployment/restart evidence.
- Read-only investigation of the idle-exit message and whether it correlates with user-visible 5xx, latency or restart loops.
- Leaked-password protection: current setting evidence, security impact, compatibility/UX implications, and a separately gated recommendation.
- SWC native/WASM build compatibility: exact Hostinger runtime/GLIBC evidence where available, build timing and safe compatibility options.
- Route-by-route caching eligibility analysis, including authenticated/dynamic and API responses; no cache enablement.
- Correct Phase B audit document baseline metadata if it is demonstrably stale; documentation-only change.
- Final risk register with severity, evidence, owner decision, remediation class, rollback and acceptance criteria.

### Explicit non-goals
- No Production or Dev Supabase setting changes, migrations, ledger/schema/data/financial writes.
- No Hostinger restart, build, deployment, environment edit, cache/CDN/HTTPS/DNS change or Git reconnection.
- No cron/scheduler invocation, live order, checkout, inventory, wallet, COD or subscription mutation.
- No RLS, grants, SECURITY DEFINER, auth-provider, service-role or password policy changes.
- No broad dependency upgrades, Next.js/SWC upgrade, runtime switch, or unrelated refactor.
- No reopening completed P0–P8 product features.
- No claim that HTTP 200 proves response-body correctness or full customer journey success.

## 2. Clarify — locked decisions

- Canonical repo: `saifabedin66/Dairybuy1`; production host: Hostinger; production DB: Dairybuy-production.
- Node.js 22; do not change runtime version.
- One Primary Admin identity; recovery contact is not a second login.
- COD-only; no online payment gateway.
- Delivery windows remain 08:00–11:00 and 17:00–21:00 Kolkata time; cutoffs remain 07:00 and 16:00.
- Production operations require separate explicit approval for the exact action and target.
- A code merge may trigger Hostinger auto-deployment; no merge of application code is in scope for this audit.
- Green CI, matching migration versions, successful build, or HTTP 200 alone do not prove end-to-end business correctness.
- Preserve current customer access and existing auth flows; do not enable a stricter auth setting without assessing user impact and owner approval.

## 3. Audit-first plan

### C1 — Runtime idle-exit investigation
1. Read the latest Hostinger runtime logs and deployment timestamps; compare pre/post-deploy entries.
2. Establish whether idle-exit messages are followed by successful automatic starts and whether they repeat under active request load.
3. Correlate available Hostinger error logs/build events and user-provided timestamps for any reported 5xx or failed journeys.
4. Do not clear logs, restart the app, run load tests against Production, or alter process settings.
5. Classify as normal idle lifecycle, transient restart, or unresolved runtime instability only when evidence supports that classification.

**Exit:** evidence-backed classification, or an explicit unresolved item with the exact additional evidence required.

### C2 — Leaked-password protection decision (OWNER DECISION LOCKED)
1. Confirm current Dev and Production native setting state using read-only evidence; native Supabase leaked-password protection requires Pro or above.
2. Preserve the owner's 2026-12-11 decision: remain on Supabase Free; do not purchase Pro for this control now.
3. Track application-level HIBP Pwned Passwords k-anonymity screening for signup and password changes in P1-3. Send only the first five SHA-1 hash characters; compare suffixes locally; use response padding where supported. Never send the password or full hash, and never log either.
4. P1-3 must also cover a 12-character minimum, common-password checks, durable rate limiting, safe timeout/failure behavior, Admin MFA, reauthentication for sensitive actions, secure reset/session handling, and audit of all auth paths and bypasses.
5. Phase C itself remains read-only: do not implement auth changes or toggle Supabase settings here.

**Exit:** document the already-made Free + HIBP P1-3 decision and link it to the separately approved P1-3 implementation. Do not reopen the Pro purchase question.

### C3 — SWC native/WASM compatibility
1. Capture current Hostinger build log evidence, Node version, Next.js version and native binary failure reason.
2. Determine whether WASM fallback is functionally successful and whether build duration is operationally acceptable from available evidence.
3. Compare supported options without changing package versions or build configuration.
4. Any compatibility experiment must occur in CI or a non-production environment and have a separate scoped approval if code/config changes are required.

**Exit:** classify as acceptable warning, performance concern, or remediation candidate with evidence and measurable acceptance criteria.

### C4 — CDN and server-cache safety review
1. Inventory routes and classify static public pages, revalidated public catalogue data, pricing/availability APIs, authenticated customer pages, admin pages, checkout/order routes and health diagnostics.
2. Inspect cache headers, Next.js cache/revalidation directives and Hostinger cache controls from source/configuration.
3. Define explicit allowlist and denylist requirements; authenticated, personalized, order, wallet, admin and sensitive API responses must never be shared-cached.
4. Do not enable CDN or cache in this phase.

**Exit:** route-level cache policy matrix and a safe test plan; recommendation may be to leave both disabled.

### C5 — Audit-document integrity
1. Verify the exact Phase B baseline and final audit evidence.
2. Correct only demonstrably stale metadata/wording in the Phase B audit document; preserve its historical findings and do not rewrite historical snapshots as current facts.
3. Review links, dates, SHA references and the conditional release decision.

**Exit:** documentation is internally consistent and still clearly read-only/historical where appropriate.

### C6 — Final operational risk register
1. Combine C1–C5 evidence.
2. Assign severity, confidence, user impact, evidence freshness, owner decision, dependency, rollback and remediation class.
3. Separate documentation-only work, code PRs, Dev-only changes, Production Supabase changes and Hostinger changes.
4. Recommend an execution order and state exactly which actions need additional approval.

**Exit:** owner-readable go/no-go register; no unresolved item silently treated as approved work.

## 4. Task breakdown and dependencies

| Task | Depends on | Deliverable | Completion criteria |
|---|---|---|---|
| C1.1 Runtime evidence refresh | None | Current logs/build/restart timeline | Exact timestamps and evidence recorded |
| C1.2 Idle-exit classification | C1.1 | Runtime finding | No unsupported crash/healthy claim |
| C2.1 Auth setting review | None | Dev/Prod state and impact note | Read-only evidence, no toggle |
| C2.2 Owner decision brief | C2.1 | Recommendation and validation plan | Separate approval clearly stated |
| C3.1 SWC compatibility review | C1.1 | Build compatibility note | Native failure and fallback outcome recorded |
| C4.1 Route/cache inventory | Current source | Route policy matrix | Sensitive routes explicitly excluded |
| C4.2 Cache safety recommendation | C4.1 | Allow/deny policy and tests | No setting changed |
| C5.1 Phase B doc correction | Verified audit baseline | Documentation-only diff | Historical evidence preserved |
| C6.1 Risk register and sequence | C1–C5 | Phase C closeout | Every item classified and gated |

## 5. Analyze — safeguards and decision rules

- Runtime idle-exit text alone is not proof of a customer-facing outage. Repeated starts under active traffic or correlated 5xx would increase severity.
- Native Supabase leaked-password protection remains disabled under the owner's locked Free-plan decision; HIBP application-level screening is planned for P1-3. Do not reopen the Pro purchase question or treat native disabled state as an unmade owner decision.
- WASM fallback has already produced a successful Hostinger build. Do not classify the warning as a release blocker without measured impact.
- CDN/cache enablement is not inherently beneficial if dynamic or personalized responses could be cached. Default recommendation is to keep caching disabled until route-level safety is proven.
- Existing migration version parity and schema comparisons are Phase B evidence; do not rerun or modify migration history without a concrete reason.
- Any finding requiring a Production write, Dev auth setting change, Hostinger setting change, restart, deployment, cron call or live transaction stops at a recommendation pending separate approval.
- If a required read-only evidence source is unavailable, record the limitation instead of inferring the result.
- No application code implementation is authorized by this planning phase.

## 6. Implementation and approval boundary

This Phase C plan authorizes read-only investigation and documentation planning only. It does not authorize code remediation, Dev/Production setting changes, Hostinger changes, deployment, scheduler execution or live transactions. P1-3 password-screening implementation is tracked separately and requires its own scoped implementation plan/approval; this owner message authorizes proceeding through that planned sequence, but does not authorize Production settings, migration, deployment or live operations.

After Phase C closeout, each remediation must receive its own scoped approval:
- **Documentation-only:** isolated PR, exact-head diff review and CI.
- **Code/configuration:** feature/bug specification, tests, isolated PR, exact-head review and CI; account for Hostinger auto-deploy on merge.
- **Dev auth/config change:** explicit Dev target approval and validation plan.
- **Production Supabase change:** exact setting/action approval, impact/rollback plan and separate execution approval.
- **Hostinger change:** exact setting/action approval, maintenance/rollback plan and separate execution approval.

## 7. Required Phase C final report

- Exact `main` SHA and evidence timestamps.
- Runtime log timeline and idle-exit classification.
- Leaked-password protection state and owner decision brief.
- SWC native/WASM compatibility assessment.
- Route-by-route cache safety matrix.
- Phase B document metadata correction, if required.
- Ordered operational risk register with severity, evidence, owner and approval gates.
- Explicit confirmation of any Production/Dev/Hostinger actions not taken.
