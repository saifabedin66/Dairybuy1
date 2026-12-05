# P1 — Admin Foundation Implementation Plan

Status: IN PROGRESS
Branch: feat/admin-p0-p8
P0 prerequisite: final-head CI green at 27820856a4de522bccb2d511c3ddb1f36f8bda2e

## Scope
1. Central server-only Admin identity guard using the cookie-scoped Supabase client.
2. Protect the complete /admin route tree at its layout boundary.
3. Replace storefront navigation/footer chrome on Admin routes with an Admin-only responsive shell.
4. Provide desktop sidebar and mobile horizontal navigation for existing Admin modules.
5. Keep Server Actions independently authorized; layout protection is not a substitute for mutation authorization.
6. Consolidate Server Action authorization onto the shared guard and retain database RPC authorization.
7. Add anonymous/customer/primary-Admin route and mutation regression coverage.
8. Verify accessibility, keyboard focus, mobile viewport behavior and no horizontal page overflow.

## Existing modules
- /admin dashboard
- /admin/orders and /admin/orders/[id]
- /admin/subscription-deliveries and /admin/subscription-deliveries/[id]
- /admin/inventory
- /admin/customers and /admin/customers/[id]

## Implementation sequence
- P1.1 shared authorization service and protected Admin layout.
- P1.2 responsive Admin navigation and isolation from storefront header/footer/mobile navigation.
- P1.3 consolidate Admin Server Action checks while retaining database RPC authorization.
- P1.4 add anonymous/customer/primary-Admin route and mutation tests.
- P1.5 run lint, typecheck, unit, database/RLS, Auth E2E, build and performance smoke.
- P1.6 review diff, commit P1 on this same branch and report evidence.

## Security invariants
- Only the provisioned primary Admin can enter /admin.
- Recovery mailbox is not a login or second Admin identity.
- Never use the service-role key for ordinary Admin reads/actions.
- Every Server Action and privileged RPC independently verifies authorization.
- No staff roles, notifications, production migrations or production deployment in P1.
