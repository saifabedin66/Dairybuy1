# P1-3 — Password Screening and Authentication Hardening

**Status:** Scoped implementation plan; owner authorized continuation on 2026-12-12  
**Repository:** `saifabedin66/Dairybuy1`  
**Base:** `main` at plan branch creation  
**Runtime:** Node.js 22, Next.js server actions, Supabase Auth  
**Supabase tier decision:** remain on Free; no Pro purchase for native leaked-password protection  
**Mode:** application implementation in isolated PRs; no Production settings, migrations, deployment or live operations without separate approval

## 1. Specify

### Problem
Dairybuy currently enforces an 8-character password minimum in the server-side signup and reset/update actions. It does not screen passwords against compromised/common password lists. The native Supabase leaked-password control is unavailable on the current Free plan.

### Owner decisions (locked)
- On 2026-12-11, the owner chose Option A: keep Supabase Free and implement Have I Been Pwned (HIBP) Pwned Passwords k-anonymity screening in P1-3. Do not reopen the Pro purchase decision.
- Enforce a 12-character minimum for newly set passwords.
- Screen signup and all password-change/reset paths. Login must continue accepting existing passwords, including passwords that predate the new policy.
- Never transmit the plaintext password or complete password hash to HIBP; never log either.
- Preserve one Primary Admin identity, existing email confirmation, reset callback, session cookies and customer login behavior.
- COD-only, existing business rules and locked delivery windows are unrelated and must remain unchanged.

### Desired outcome
New or changed passwords meet the new policy and are checked against common and known-compromised passwords before Supabase Auth accepts them. Existing accounts remain able to sign in. Failure paths are safe, understandable and do not leak account existence or password material.

### In scope
- Audit every signup, password update, reset, recovery, admin provisioning and other password mutation path.
- Shared server-only password policy: minimum 12 characters, maximum compatible with Supabase Auth's password hashing limit, and common-password denylist/check.
- HIBP Pwned Passwords range API using SHA-1 k-anonymity: send only first five hex characters; compare suffixes locally; use `Add-Padding: true`; bounded timeout and response parsing.
- Explicit fail-closed behavior for a password mutation if screening cannot be completed; generic temporary error, no mutation.
- Durable rate limiting for password mutation/screening entry points, designed for multi-instance/serverless safety. Do not use process-local memory as the enforcement store.
- Secure reset/session handling and reauthentication for authenticated password changes.
- Admin MFA assessment/implementation preserving exactly one Primary Admin identity.
- Regression tests for signup, reset, update, login compatibility, email confirmation, session and admin boundaries.
- Documentation of limitations, operations and rollback.

### Non-goals
- No Supabase Pro upgrade.
- No native Supabase Auth leaked-password setting toggle.
- No production Auth configuration, production database write/migration, ledger repair, Hostinger setting/deploy or DNS change.
- No changes to payment, order, subscription, delivery, inventory, wallet, vendor or pricing behavior.
- No weakening RLS, grants, service-role boundaries, audit immutability or SECURITY DEFINER controls.
- No forced password reset for existing customers.
- No password complexity rule requiring arbitrary mixtures of upper/lower/digits/symbols unless the audited Supabase configuration already enforces it and compatibility tests prove it safe.

## 2. Clarify — technical constraints

- HIBP Pwned Passwords range endpoint is free and does not require an API key. A SHA-1 hash is used only as the lookup key defined by HIBP; it is not a storage hash.
- HIBP range API accepts a five-character SHA-1 prefix and returns suffix/count rows. The full hash comparison happens only in Dairybuy server memory.
- Enable response padding via `Add-Padding: true`; ignore zero-count padding entries.
- Set a strict request timeout and cap accepted response size/row count. Reject malformed responses and non-200 status.
- On network failure, timeout, malformed response or unexpected status, reject the attempted password mutation with a generic retry-later response (fail closed); never fall back to allowing the password.
- The endpoint is not rate-limited by HIBP. Application abuse protection is a separate concern and must use durable shared state, not an in-memory map.
- Supabase Auth's password hash implementation has a maximum input length; confirm the exact byte/character behavior against current Supabase docs/source and enforce a safe UTF-8 byte limit before calling Auth.
- New password policy must not be applied to sign-in. Existing users must not be locked out solely because their old password is shorter or appears in the compromised corpus.
- Admin MFA must not create a second Admin login or elevate any customer account.

## 3. Audit-first implementation plan

### P1-3.1 — Complete auth surface and security audit
1. Inventory all password writes and user creation paths across server actions, API routes, callbacks, Admin flows, Supabase config, tests and any SQL/bootstrap scripts.
2. Trace signup, email confirmation, reset request, reset callback, password update, Admin sign-in/provisioning and session refresh.
3. Identify existing Supabase Auth rate limits and any durable shared rate-limit infrastructure; confirm if there is none.
4. Inspect current MFA factors, enrollment/verification APIs, Admin route guards and recovery contact behavior.
5. Identify all current session invalidation and reauthentication mechanisms.
6. Record exact test commands and baseline results before implementation.

**Exit:** complete call graph and risk map; no password mutation path unaccounted for.

### P1-3.2 — Shared password policy and HIBP service
1. Add server-only password policy module and pure unit-testable validation helpers.
2. Apply 12-character minimum and safe maximum byte length.
3. Add a maintained, reviewed common-password denylist (no external password corpus downloaded into the repo unless licensed and size-reviewed).
4. Implement HIBP range lookup with SHA-1, prefix-only request, response padding, timeout, response validation and local suffix match.
5. Keep password, full hash, suffix match and response body out of logs/telemetry.
6. Unit test pwned/not-pwned, malformed response, timeout, network failure, HTTP failure, padding rows, case handling and unicode/UTF-8 boundary behavior.

**Exit:** deterministic tests prove privacy and fail-closed behavior.

### P1-3.3 — Wire signup and password mutation paths
1. Enforce policy before `auth.signUp`.
2. Enforce policy before every `auth.updateUser({ password })` or equivalent password write.
3. Ensure reset callback/session is validated before password update.
4. Keep reset-request response generic to prevent account enumeration.
5. Do not apply new policy to `signInWithPassword`.
6. Update signup/reset UI hints and errors without disclosing whether a password was found in a particular breach.
7. Add integration tests for all discovered mutation routes and negative tests proving login compatibility.

**Exit:** all mutation routes use the same policy; no bypass remains.

### P1-3.4 — Durable rate limiting
1. Reuse a verified existing shared rate-limit provider if one is already configured.
2. If none exists, design a narrow database-backed or external shared limiter with atomic counters, bounded retention, privacy-minimal keys and safe concurrency semantics.
3. Keep HIBP API rate limits separate from application endpoint abuse controls.
4. Define limits by action and source/account without exposing whether an email exists.
5. Add tests for concurrent requests, window rollover, spoofed forwarding headers, unavailable limiter and fail-safe behavior.
6. Any new schema/function/migration requires its own additive migration review and Dev validation; Production migration remains separately gated.

**Exit:** rate limiting is durable across application instances and cannot be bypassed by process restarts or spoofed client headers.

### P1-3.5 — Reauthentication and secure session/reset behavior
1. Verify current Supabase reauthentication support and project configuration.
2. Require recent authentication/reauthentication for authenticated password changes where supported; reset-link flow remains its own verified recovery path.
3. Confirm reset tokens are single-use/expiring according to Supabase behavior; do not log tokens or expose them to analytics.
4. Review session refresh, sign-out and credential-change behavior; invalidate/revoke sessions where supported and safe.
5. Test stale sessions, expired/used reset links, replay, cross-user reset attempts and callback redirects.
6. Preserve generic reset-request response.

**Exit:** password changes are authorized by a valid recent session or valid recovery flow; stale/replayed tokens cannot change another account.

### P1-3.6 — Primary Admin MFA
1. Audit available Supabase MFA factor APIs and current Admin login flow.
2. Implement enrollment and verification only for the single provisioned Primary Admin identity.
3. Require verified MFA for Admin route/API access and sensitive Admin actions according to an explicit policy.
4. Provide recovery without creating a second privileged login; recovery contact remains contact-only.
5. Test factor enrollment, challenge, removal/recovery, lost-factor flow, customer denial and session assurance claims.
6. Do not change role provisioning, RLS or service-role boundaries as a shortcut.

**Exit:** only the single Primary Admin can satisfy Admin MFA policy; customers and recovery contacts cannot gain Admin access.

### P1-3.7 — Full regression, review and release boundary
1. Run focused unit tests, auth service tests, typecheck, lint, full unit suite, build and auth E2E.
2. Add security regression tests for bypasses, enumeration, rate-limit concurrency, MFA assurance and session isolation.
3. Review exact PR head diff and every changed password mutation path.
4. Require exact-head required CI checks green before squash merge.
5. Verify post-merge CI. Treat Hostinger deployment as a separate observed event; no production deployment or production Auth change is authorized here.

**Exit:** all application checks green, exact diff reviewed, no unapproved production operation.

## 4. Task order and dependencies

| Group | Depends on | Scope | Exit gate |
|---|---|---|---|
| A — Auth audit | None | P1-3.1 | Complete mutation-path map and baseline |
| B — Password core | A | P1-3.2 | Unit-tested shared policy + HIBP |
| C — Signup/reset wiring | B | P1-3.3 | Every password mutation screened |
| D — Rate limiting | A | P1-3.4 | Durable shared limiter tested |
| E — Reauth/session | A, C | P1-3.5 | Recovery/session security verified |
| F — Admin MFA | A, E | P1-3.6 | Single Primary Admin MFA enforced |
| G — Final regression | B–F | P1-3.7 | Full exact-head verification/review |

Groups are implemented one at a time. A failed gate is debugged before advancing.

## 5. Analyze — security invariants

- Plaintext passwords exist only transiently in the server action and are never stored, logged, sent to HIBP or included in error telemetry.
- Only the five-character SHA-1 prefix is transmitted to HIBP; the remaining hash is compared locally and discarded.
- HIBP response rows are untrusted input: validate exact suffix format and numeric count; discard padding count 0; do not persist results.
- HIBP outage fails closed for new password mutations, with a generic retry-later message. Login remains unaffected.
- The common-password list is local, deterministic and covered by tests; do not create a false sense that a short hand-picked list equals a comprehensive breached-password corpus.
- No process-local rate limiter may be described as durable or production-safe.
- Forwarded IP headers are untrusted unless supplied by a verified proxy boundary; do not rate-limit solely on spoofable values.
- Avoid account enumeration in reset, signup duplicate handling and limiter responses.
- Keep the Primary Admin identity singular; MFA recovery is not an additional login.
- Never weaken authorization, RLS, grants, SECURITY DEFINER checks, audit immutability, idempotency or concurrency protections.
- Existing sign-in must continue to work for legacy passwords.
- No Production writes, settings changes, migrations, deployments or live customer operations without separate explicit approval.

## 6. Acceptance criteria

- Signup rejects passwords under 12 characters, over the verified safe maximum, on local common-password matches, or when HIBP confirms a positive prevalence count.
- Password reset/update applies exactly the same policy before Supabase mutation.
- HIBP request contains only a five-character prefix, requests padding, uses timeout and does not expose sensitive material in logs.
- HIBP timeout/outage/malformed response prevents password mutation and returns a generic retry-later message.
- Login does not call HIBP and accepts existing valid credentials.
- Password reset request does not disclose account existence.
- Durable rate limiter behaves correctly under concurrent requests and multi-instance assumptions.
- Reauthentication and reset token/session tests pass.
- Admin MFA is required for the single Primary Admin and does not grant access to customers/recovery contacts.
- Focused and full CI checks pass on the exact reviewed PR head.
- No Production setting, database, Hostinger or live business operation is performed.

## 7. References

- Supabase password security: https://supabase.com/docs/guides/auth/password-security
- Supabase Auth reauthentication: https://supabase.com/docs/guides/auth/auth-reauthentication
- HIBP Pwned Passwords API: https://haveibeenpwned.com/API/v3
- HIBP Pwned Passwords privacy/K-anonymity: https://haveibeenpwned.com/NIST
