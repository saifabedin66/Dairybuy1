# P1-3 Group B — Shared Password Policy and HIBP Core

**Status:** Implementation in isolated PR; not yet wired to signup/reset actions.  
**Runtime:** Node.js 22.  
**Owner decision:** Supabase Free + HIBP k-anonymity; no Pro purchase.

## Implemented

- Pure shared password policy: minimum 12 Unicode code points, maximum 72 UTF-8 bytes, and a small reviewed local common-password denylist.
- Server-only HIBP range client: SHA-1 over the exact UTF-8 password bytes; only the first five uppercase hex characters are sent.
- HIBP request sends `Add-Padding: true`, uses a five-second timeout, no-store cache semantics and a fixed non-sensitive User-Agent.
- Response parser validates suffix shape, count syntax/range, duplicate rows, row count and streamed body size; zero-count padding entries are ignored.
- HIBP errors, timeout, non-200 responses, malformed/empty/oversized responses fail closed through a generic typed error.
- Server-only orchestration returns stable reason codes and fails closed on unexpected errors.
- Unit tests cover policy boundaries, Unicode/UTF-8 length, common passwords, request privacy, padding, compromised/not-compromised results, malformed responses, HTTP/network failures, oversized bodies and orchestration fail-closed behavior.

## Important limitations and invariants

- The common-password denylist is intentionally small and deterministic; it is not represented as a comprehensive breach corpus. HIBP provides the broader compromised-password check.
- Passwords are never trimmed or Unicode-normalized before byte-length checks or HIBP hashing. The hash must match the exact password that Supabase Auth receives.
- SHA-1 is used only as HIBP's range lookup protocol, not for storage or authentication.
- Plaintext password, full SHA-1 digest, suffix, HIBP response and response body are not logged or persisted.
- Existing sign-in is not modified and must remain exempt from the new policy.
- This group does not wire signup/reset actions. Group C owns all mutation call sites.
- No rate limiter, database schema/function, MFA, remote Supabase setting, production database write or deployment is included.

## Supabase Auth length compatibility

Supabase Auth source defines a 72-character bcrypt input ceiling and checks Go string length (`len(password)`), which counts UTF-8 bytes. This implementation therefore enforces a maximum of 72 UTF-8 bytes before Auth receives the value, while the Dairybuy minimum is counted as Unicode code points. This avoids bcrypt truncation/ambiguity for multibyte passwords.

References:
- https://github.com/supabase/auth/blob/master/internal/api/password.go
- https://supabase.com/docs/guides/auth/password-security
- https://haveibeenpwned.com/API/v3
- https://haveibeenpwned.com/NIST

## Exit gate

Do not proceed to Group C until focused tests and exact-head CI pass, the complete diff is reviewed, and the PR is squash-merged. A failure is debugged in this group before moving on.
