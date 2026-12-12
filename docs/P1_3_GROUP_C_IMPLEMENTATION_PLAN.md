# P1-3 Group C — Signup/Password Reset Wiring + Cart Pricing UI

**Base:** `main@a99c090bdb7182a590f6a867a92fd33b467c032f`
**Branch:** `feat/p1-3-group-c-password-wiring-cart-pricing-ui`
**Runtime:** Node.js 22

## Gate and audit
- Group B post-merge `verify`, `auth-e2e`, `database-rbac`, and `production-health` all passed on the exact main commit above.
- Group A audit identifies exactly two password mutation call sites: `signUpAction` → `auth.signUp`, and `updatePasswordAction` → `auth.updateUser({ password })`.
- `requestPasswordResetAction` only sends the recovery email; preserve its generic response. `signInAction` is sign-in only and must not invoke new-password policy or HIBP.
- Group B exposes server-only `checkNewPassword` with a 12 Unicode-code-point minimum, 72 UTF-8-byte maximum, local common-password screening, HIBP k-anonymity and fail-closed reason codes.
- Signup currently leaks account existence with a distinct already-registered message. Group C must make signup duplicate/error handling generic so it does not disclose account existence.
- Current cart UI: `BagDrawer` renders the first-order gift offer in red/pink for both eligible and selected states; selected state is inferred from the server offer-selection endpoint. Cart Price Details only says delivery fee is calculated at checkout and does not show platform/packaging rows.
- Checkout Price Details displays Delivery fee as FREE when the server-calculated amount is zero; it has no platform-fee or packaging-fee rows. Database cart snapshot contract explicitly validates zero delivery fee and final customer price. Do not add fees to server calculations or order totals.

## Implementation status
- Password screening is wired before both signup and authenticated password update. Signup failures are generic; reset-request response remains generic; sign-in is unchanged.
- Signup/reset UI now advertises a 12-character minimum.
- Cart gift selected state is green and unselected state is red; fee rows are green in cart and checkout.
- E2E coverage added for the 12-character signup floor and the three free-fee disclosures. CI remains the final acceptance gate.

## Implementation scope
1. Wire `checkNewPassword` before every discovered new-password mutation: signup and authenticated recovery/update.
2. Map policy reasons to clear safe messages: 12-character minimum, maximum 72 UTF-8 bytes, common password, compromised password, and screening temporarily unavailable. Never include password/hash/prefix/suffix/response material in logs or UI.
3. Keep sign-in untouched and preserve the generic reset-request response.
4. Make signup duplicate and other auth failures generic to avoid account enumeration. Preserve email-confirmation flow, safe redirect, session verification and redirect behavior.
5. Update signup/reset UI minLength/copy to 12; set maxLength appropriate for UTF-8-byte policy only if browser-side handling is byte-correct. Server remains authoritative. Do not falsely describe code points as grapheme clusters.
6. Add tests for both mutation paths, all policy/HIBP outcomes, no mutation on screening failure, generic signup/reset responses, reset session validation and legacy sign-in bypass. Audit for any new direct password mutation bypass.
7. Cart gift offer: selected state is green; available/not-selected state is red. Keep the state driven by the persisted offer-selection API, not a local visual toggle. Avoid showing vendor or milk type details.
8. Cart and checkout Price Details must show three separate green rows: Delivery Charges — FREE; Platform Fee — FREE; Packaging Fee — FREE. These are presentation-only fee disclosures; preserve existing zero-fee database/order math and COD total. Cart currently uses a free-delivery contract; checkout should continue using authoritative server total.
9. Add/update component tests or E2E assertions for selected/unselected gift colors and all three fee rows in cart and checkout.

## Explicit exclusions
- No rate limiter (Group D), reauthentication/session redesign (Group E), MFA (Group F), Production deployment, Production database/Auth setting changes, migrations, or live transactions.
- No edits to RLS, grants, service-role boundaries, delivery windows, wallet, pricing formulas or order creation.
- Do not change the permanent delivery windows: 08:00–11:00 and 17:00–21:00 Kolkata time.

## Verification / exit
- Focused Vitest tests for password security and affected UI/service behavior.
- `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and relevant auth E2E.
- Review exact PR diff and ensure no plaintext password or HIBP material is logged.
- Require exact-head `verify`, `auth-e2e`, `database-rbac` green before squash merge; then verify post-merge CI.
