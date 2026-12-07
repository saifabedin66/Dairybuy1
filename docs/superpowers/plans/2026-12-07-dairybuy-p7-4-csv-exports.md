# P7.4 CSV Exports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Add safe, bounded CSV downloads for the existing Primary Admin Orders, Products and Subscriptions reports without introducing a second metric-calculation path.

**Architecture:** One authenticated server route dispatches to the existing report services with the same validated date, area and slot filters as the visible pages. A small pure serializer quotes CSV cells and neutralizes spreadsheet formulas. Exports remain aggregate-only and use fixed filenames/headers; no customer PII is introduced.

**Tech Stack:** Next.js 16 Route Handler, TypeScript, existing server-only report services, Vitest.

**Spec:** `docs/superpowers/plans/2026-12-07-dairybuy-p7-reports-settings-master-plan.md` (P7.4).

## Global Constraints

- Primary Admin only; authenticate server-side and fail closed.
- Maximum date range: 367 calendar days; reuse `validateAdminReportingOrderFilters`.
- Export the exact filtered aggregates already used by the corresponding report pages; do not duplicate SQL or metric calculations.
- Aggregate-only by default; no customer name, address, phone, email, order number, credentials or payment secrets.
- CSV cells must neutralize values beginning with `=`, `+`, `-`, `@`, tab or carriage return; quote commas, quotes and newlines correctly.
- UTF-8 CSV with explicit Kolkata date labels and integer-paise calculations converted to INR only at the export boundary.
- Fixed safe filename pattern: `dairybuy-report-{report}-{from}-{to}.csv`; no user-controlled filename.
- Hard maximum: 500 data rows; no cache; no service-role key; no production/hosted migration or deployment.
- Report data is already aggregated by bounded RPCs; do not add raw row-level reads or unnecessary chunking.

## Review Focus

- Anonymous, non-primary and unconfigured sessions receive no CSV bytes.
- Invalid dates, reversed ranges, ranges over 367 days and malformed UUID filters are rejected.
- Formula-like text, leading whitespace before formula characters, embedded commas, quotes, CR/LF and Unicode are safe.
- A report producing more than 500 data rows fails closed rather than truncating silently.
- CSV totals and filters remain aligned with the exact dashboard/report service results.

---

### Task 1: CSV serializer and export-link contract

**Files:**
- Create: `src/lib/services/admin-report-csv.ts`
- Test: `src/lib/services/admin-report-csv.test.ts`
- Create: `src/lib/services/admin-report-export.ts`
- Test: `src/lib/services/admin-report-export.test.ts`

**Interfaces:**
- Produce `serializeAdminReportCsv(rows: readonly (readonly (string | number | null)[])[]): string`.
- Produce `buildAdminReportExportHref(report: "orders" | "products" | "subscriptions", filters: { fromDate: string; toDate: string; serviceAreaId?: string | null; deliverySlotId?: string | null }): string`.
- CSV serializer returns UTF-8 text with BOM and CRLF row endings; every cell is quoted and embedded quotes doubled. Formula-like values are prefixed with an apostrophe, including when whitespace precedes the formula character.

- [ ] Step 1: Write tests for quoting, Unicode, nulls, CR/LF, formula neutralization and deterministic export URLs.
- [ ] Step 2: Run `npm test -- src/lib/services/admin-report-csv.test.ts src/lib/services/admin-report-export.test.ts`; confirm expected missing-export failures.
- [ ] Step 3: Implement the two pure helpers with no browser or Node-only dependencies.
- [ ] Step 4: Re-run the targeted tests and confirm all pass.
- [ ] Step 5: Commit as `feat(reporting): add safe CSV serialization helpers`.

### Task 2: Authenticated export route

**Files:**
- Create: `src/app/api/admin/reports/export/route.ts`
- Test: `src/app/api/admin/reports/export/route.test.ts`

**Interfaces:**
- GET query: `report=orders|products|subscriptions`, `from`, `to`, optional `area`, `slot`.
- Reuse `getAdminReportingOrderSummary`, `getAdminReportingOrderStatusBreakdown`, `getAdminReportingProductSummary`, and `getAdminReportingSubscriptionSummary`.
- Route returns `text/csv; charset=utf-8`, `Content-Disposition: attachment`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`; invalid requests return JSON errors with 400/401/403/413/503 as appropriate.
- Orders CSV contains labelled created-cohort and delivered-cohort summary rows plus current-status rows. Products CSV exports the same grouped rows as the Products page. Subscriptions CSV exports a metric/value/cohort-description table.
- Maximum 500 data rows; overflow returns 413 rather than silently truncating.

- [ ] Step 1: Write route tests for each report shape, unauthenticated/forbidden states, invalid filters, unknown report, row cap, safe headers and no PII.
- [ ] Step 2: Run the route test and confirm it fails because the route is absent.
- [ ] Step 3: Implement GET using existing report services and serializer; do not query tables directly.
- [ ] Step 4: Run route tests and confirm all pass.
- [ ] Step 5: Commit as `feat(reporting): add protected aggregate CSV export route`.

### Task 3: Connect report pages to CSV downloads

**Files:**
- Modify: `src/app/admin/reports/orders/page.tsx`
- Modify: `src/app/admin/reports/products/page.tsx`
- Modify: `src/app/admin/reports/subscriptions/page.tsx`
- Test: `src/lib/services/admin-report-export.test.ts`

- [ ] Step 1: Extend URL helper tests to prove the current date/area/slot filters are retained and absent filters are omitted.
- [ ] Step 2: Run helper tests and confirm the new cases fail before implementation.
- [ ] Step 3: Add a clear Download CSV link to each report page using the helper and the exact normalized filters displayed by that page.
- [ ] Step 4: Run targeted tests and confirm all pass.

### Task 4: Full verification and closeout

**Files:**
- Review: all P7.4 files and P7.3 report pages/services.

- [ ] Step 1: Run `npm run lint`.
- [ ] Step 2: Run `npm run typecheck`.
- [ ] Step 3: Run `npm test`.
- [ ] Step 4: Run the repository CI workflow and confirm Verify, Auth E2E, Database/RBAC and Storefront performance checks pass on the final commit.
- [ ] Step 5: Review the complete branch diff for auth leaks, PII, formula injection, incorrect filters, and metric drift; update the PR and closeout notes. Do not merge or deploy.


## Branch reconciliation — 2026-12-07

- P7.3 product-report overflow protection (`LIMIT 501`) and its pgTAP contract assertion are owned by the P7.3 branch, not duplicated as P7.4 changes.
- P7.4 is now a merge descendant of the latest P7.3 branch head. The PR diff against P7.3 contains only the 10 P7.4 implementation/plan files.
- P7.4's original implementation CI passed on `4c6737b5766f990c2514dfc97f198dadf39d4618`; this reconciled branch head requires fresh CI validation before review/merge.
- PR #7 remains stacked on PR #6. No PR merge or production deployment is part of this task.
