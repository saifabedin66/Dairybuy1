# P1-3 Group A — Authentication Surface Audit

**Audit date:** 2026-12-12  
**Audited base:** `a6977cdefa109f7b90723628557d8f88ea6ccb1f`  
**Scope:** repository source and checked-in Supabase configuration/migrations only. No remote Supabase dashboard settings, Production Auth state, secrets or live user records were accessed.

## 1. Password mutation and identity call graph

| Flow | Source | Auth operation | Audit result |
|---|---|---|---|
| Customer sign-in | `src/app/auth/actions.ts` → `signInAction` | `auth.signInWithPassword` | Existing-password login path; must remain exempt from new-password policy and HIBP. |
| Customer signup | `src/app/auth/actions.ts` → `signUpAction` | `auth.signUp` | Password mutation path #1. Server currently enforces 8 characters; no common-password or breach screening. |
| Reset request | `src/app/auth/actions.ts` → `requestPasswordResetAction` | `auth.resetPasswordForEmail` | Sends recovery email; does not set a password. Response is generic to avoid account enumeration. Keep generic. |
| Recovery callback | `src/app/auth/callback/route.ts` | `auth.exchangeCodeForSession` | Exchanges one-time auth code for a cookie-scoped session; no password write in callback. Uses `hasExpectedAuthUser`. |
| Password reset/update | `src/app/auth/actions.ts` → `updatePasswordAction` | `auth.getUser`, then `auth.updateUser({ password })` | Password mutation path #2. Server currently enforces 8 characters and matching confirmation; authenticated cookie session required. |
| Admin sign-in | `src/app/admin-login/actions.ts` → `adminSignInAction` | `auth.signOut`, `auth.signInWithPassword`, `auth.getUser` via verifier | Sign-in only; no password write. Checks the one Primary Admin email and Admin role. No MFA challenge/assurance check is present in this action. |
| Logout | `src/app/auth/logout/route.ts` | `auth.signOut({ scope: 'local' })` | Session termination only; not a password mutation. |
| Auth user provisioning | `supabase/migrations/20261105171227_phase5_auth_provisioning.sql` | `auth.users` insert trigger `handle_new_user()` | Creates profile and customer role only. Does not set/change password or assign Admin. |
| Primary Admin provisioning | `supabase/migrations/20261203100000_single_super_admin_security_and_audit_foundation.sql`, hardened by `20261211140000_batch4_primary_admin_bootstrap_fail_loud.sql` | `private.provision_primary_admin()` | Assigns the verified existing Auth user the single Admin role; does not create an Auth user or set a password. Private function execution is revoked from API roles. |

### Mutation-path conclusion

The checked-in application auth flow contains two password mutation call sites: signup (`signUp`) and reset/update (`updateUser({ password })`). The reset-email request and callback are recovery/session steps, not password writes. No other password write or Auth Admin user-creation operation was found in the reviewed app actions, route handlers, provisioning trigger and Primary Admin migration sources.

This inventory must be kept current if future routes, server actions, Edge Functions, scripts or external admin tooling are added.

## 2. Password policy baseline

- Server signup minimum: 8 characters in `signUpAction`.
- Server reset/update minimum: 8 characters in `updatePasswordAction`.
- Signup UI: `src/app/signup/SignupForm.tsx` advertises 8 characters and sets `minLength={8}`.
- Reset UI: `src/app/reset-password/page.tsx` advertises 8 characters and sets `minLength={8}`.
- No shared password-policy module, HIBP client, common-password check or password-specific tests were found in the inspected source paths.
- No explicit maximum UTF-8 byte-length validation exists in these actions. The safe limit must be verified against the pinned Supabase Auth behavior before Group B implementation; do not assume JavaScript character count equals UTF-8 byte count.

## 3. Session, callback and recovery observations

- `hasExpectedAuthUser` in `src/lib/supabase/verify-session.ts` calls `auth.getUser()` and verifies the persisted cookie identity matches the user returned by credential/code exchange.
- Customer and Admin sign-in use cookie-scoped server clients. Admin sign-in clears the prior session before privileged authentication and verifies email plus role.
- `src/lib/supabase/proxy.ts` refreshes claims only when an auth session cookie is present; anonymous storefront requests avoid an Auth round-trip.
- Reset request response is generic. Reset/update requires an authenticated user in the current cookie session before calling `updateUser`.
- The repository does not currently demonstrate a recent-authentication/reauthentication gate specifically for password changes. Group E must verify supported Supabase reauthentication semantics and add the gate without breaking the recovery-link path.
- The callback accepts an exchanged code and safe local `next` path; the current callback does not itself mutate passwords.

## 4. Rate limiting and remote configuration boundary

- Checked-in `supabase/config.toml` defines local Auth enablement, signup, email confirmation and local SMTP. It does not declare explicit custom `[auth.rate_limit]` settings.
- No reusable shared/durable application rate-limiter module or configured external limiter was identified in the inspected source tree.
- The repo configuration does not prove the current remote Dev or Production Auth rate-limit values. Those dashboard/API values remain unverified and require a separate read-only inspection with appropriate authorization.
- Group D must not use process-local memory or spoofable forwarded-IP headers as the enforcement boundary. Any new database function/table/migration is a separate additive migration review and Dev validation gate.

## 5. MFA and Admin boundary

- Admin sign-in verifies the exact Primary Admin mailbox and an `admin` role after session persistence verification.
- The current Admin sign-in action has no MFA factor enrollment/challenge or assurance-level check.
- The single Admin identity is enforced in the database; customer signup provisioning assigns only `customer`. The recovery contact is not an additional login.
- Group F must integrate MFA without creating another privileged identity or bypassing existing database authorization.

## 6. Existing test coverage and gaps

- `src/lib/services/__tests__/auth-and-security.test.ts` covers the single Primary Admin email/role boundary and denial of application role assignment; it does not test password policy, HIBP, rate limiting, recovery, or MFA.
- `e2e/auth.spec.ts` covers signup + email confirmation, customer login/session refresh/logout, customer denial from Admin routes, and Admin login denial for a customer account.
- The reviewed E2E file does not cover completing a password reset, setting a new password through `updatePasswordAction`, HIBP behavior, login compatibility after a password policy change, Admin MFA, or password-change reauthentication.
- Package scripts: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, `npm run build`. The repository CI also runs database/RBAC and isolated Supabase + Mailpit browser suites.
- Baseline for this audit: the immediately preceding docs-only PRs #90 and #91 passed `verify`, `database-rbac`, `auth-e2e` and Vercel on their exact heads. This is not a claim that new password-security tests exist or have run.

## 7. Group A findings and exit decision

| Finding | Severity | Required next action |
|---|---|---|
| Signup and password reset/update still use 8-character minimum | High | Group B shared policy + Group C wiring; keep existing login exempt |
| No common/compromised password screening | High | Group B local denylist and HIBP k-anonymity service |
| No verified durable app-level limiter | High | Group D design/implementation; inspect remote Auth limits separately |
| Password-change recent-auth gate not demonstrated | Medium | Group E reauthentication design and tests |
| Admin MFA absent from current login action | High | Group F MFA implementation and assurance enforcement |
| Reset-completion and security-specific E2E gaps | Medium | Add coverage in Groups C–G |
| Remote Dev/Production Auth settings not visible from repo | Unverified | Read-only inspection only; no settings changes |

**Group A source audit exit:** completed for the checked-in application auth actions, callback/logout handlers, signup/reset UI, Supabase server/session helpers, local Auth config, customer provisioning trigger and Primary Admin provisioning boundary. Remote Supabase Auth settings remain explicitly unverified. The audit found no additional password mutation call site in the reviewed repository paths.

**Next approved sequence:** Group B — implement the isolated server-only password policy and HIBP service with pure/unit tests. Do not wire signup/reset actions until Group B passes its focused gate. Do not add rate-limit schema or touch remote Supabase settings in Group B.

## 8. Non-actions

No application code, Supabase setting, migration, database record, Hostinger setting, deployment, scheduled job or live customer transaction was changed during this audit.
