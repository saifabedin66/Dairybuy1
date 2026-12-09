# Admin shell and dashboard completion plan

## Objective
Finish the Admin shell and dashboard as a dependable, responsive Primary Admin control surface before starting the customer-management workstream.

## Scope and sequence

### A. Shell and navigation
- Keep every Admin route protected by the existing `requireAdmin()` boundary.
- Render the identity from the verified Supabase session; do not hardcode the mailbox.
- Provide consistent desktop sidebar and mobile navigation.
- Mark the current route with `aria-current="page"` and a visible active state.
- Add desktop route breadcrumbs, a sticky desktop sidebar, keyboard skip navigation, and clear sign-out.
- Keep all navigation links mapped to existing Admin routes only.

### B. Dashboard
- Keep counts sourced from live Supabase queries; never substitute zero when a query fails.
- Show the three currently verified operational queues: open one-time orders, upcoming subscription deliveries, and failed deliveries.
- Add direct quick actions to orders, delivery runs, and reports.
- Display the refresh timestamp in Asia/Kolkata time.
- Keep module descriptions aligned with Dairybuy's centrally managed model and existing operational boundaries.

### C. Verification
- Extend mobile E2E coverage for active navigation, identity, quick actions, and horizontal overflow.
- Run the repository's PR checks (lint, typecheck, database/RBAC, browser E2E and performance checks).
- Review the exact PR head and merge only after all required checks pass.
- Verify production deployment separately; do not claim a live change based on a Git merge alone.

## Explicit non-goals
- No changes to customer checkout, payment methods, order lifecycle, subscription scheduling, vendor marketplace behavior, stock rules, wallet/refund logic, database schema, or production data.
- No new staff roles or unrestricted settings editor.
- Customer Management starts only after this workstream is merged and verified.

## Acceptance criteria
- Only the verified Primary Admin can access the shell and dashboard.
- Desktop and mobile navigation expose all current modules and identify the active route.
- Dashboard metrics show live values or an explicit unavailable state.
- Quick actions navigate to the correct existing modules.
- Mobile viewport has no horizontal overflow.
- Required CI is green and production deployment status is reported accurately.
