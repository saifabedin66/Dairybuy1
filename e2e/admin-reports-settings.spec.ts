import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

const appOrigin = new URL(process.env["PLAYWRIGHT_BASE_URL"] ?? "http://127.0.0.1:3000").origin;

async function loginAsPrimaryAdmin(page: import("@playwright/test").Page) {
  const email = process.env["DAIRYBUY_ADMIN_E2E_EMAIL"];
  const password = process.env["DAIRYBUY_ADMIN_E2E_PASSWORD"];
  if (!email || !password) {
    throw new Error("Disposable Primary Admin E2E credentials were not provisioned by the isolated CI workflow.");
  }

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).toHaveURL((url) => url.origin === appOrigin && url.pathname === "/account");
}

test.describe("Primary Admin reports and settings", () => {
  test("Primary Admin can review report pages, preserve filters, and download every CSV export", async ({ page }) => {
    await loginAsPrimaryAdmin(page);

    await page.goto("/admin/reports");
    await expect(page.getByRole("heading", { name: "Reports", exact: true, level: 1 })).toBeVisible();
    await expect(page.getByLabel("From date (Kolkata)")).toBeVisible();
    await expect(page.getByLabel("To date (Kolkata)")).toBeVisible();
    await page.getByLabel("From date (Kolkata)").fill("2026-12-01");
    await page.getByLabel("To date (Kolkata)").fill("2026-12-08");
    await page.getByRole("button", { name: "Apply filters" }).click();
    await expect(page).toHaveURL((url) =>
      url.searchParams.get("from") === "2026-12-01" && url.searchParams.get("to") === "2026-12-08",
    );
    await expect(page.getByLabel("From date (Kolkata)")).toHaveValue("2026-12-01");
    await expect(page.getByLabel("To date (Kolkata)")).toHaveValue("2026-12-08");
    await expect(page.getByRole("link", { name: "Open COD reconciliation" }).first()).toBeVisible();

    const reportPages = [
      { key: "orders", path: "/admin/reports/orders", heading: "Orders & sales", header: "section" },
      { key: "subscriptions", path: "/admin/reports/subscriptions", heading: "Subscriptions report", header: "metric" },
      { key: "products", path: "/admin/reports/products", heading: "Products report", header: "sales_channel", dateColumns: false },
      { key: "deliveries", path: "/admin/reports/deliveries", heading: "Delivery report", header: "delivery_status" },
      { key: "inventory", path: "/admin/reports/inventory", heading: "Inventory report", header: "movement_type" },
      { key: "refunds-wallet", path: "/admin/reports/refunds-wallet", heading: "Refunds & wallet report", header: "metric" },
    ];

    for (const report of reportPages) {
      await page.goto(`${report.path}?from=2026-12-01&to=2026-12-08`);
      await expect(page.getByRole("heading", { name: report.heading, exact: true, level: 1 })).toBeVisible();
      await expect(page.getByLabel("From date (Kolkata)")).toHaveValue("2026-12-01");
      await expect(page.getByLabel("To date (Kolkata)")).toHaveValue("2026-12-08");

      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("link", { name: "Download CSV" }).click(),
      ]);

      expect(download.suggestedFilename()).toBe(`dairybuy-report-${report.key}-2026-12-01-2026-12-08.csv`);
      const filePath = await download.path();
      if (!filePath) throw new Error(`${report.path} CSV download did not produce a file.`);
      const csv = await readFile(filePath, "utf8");
      expect(csv.trim().length).toBeGreaterThan(0);
      const header = csv.split(/\r?\n/, 1)[0] ?? "";
      expect(header).toContain(report.header);
      if (report.dateColumns !== false) {
        expect(header).toContain("from_date_kolkata");
        expect(header).toContain("to_date_kolkata");
      }
    }

    await page.goto("/admin/reports");
    await page.getByRole("link", { name: "Open COD reconciliation" }).first().click();
    await expect(page).toHaveURL((url) => url.origin === appOrigin && url.pathname === "/admin/cod");
    await expect(page.getByRole("heading", { name: "COD & cash reconciliation", exact: true })).toBeVisible();
  });

  test("Primary Admin settings inventory is explicitly read-only", async ({ page }) => {
    await loginAsPrimaryAdmin(page);
    await page.goto("/admin/settings");

    await expect(page.getByRole("heading", { name: "Settings inventory", exact: true, level: 1 })).toBeVisible();
    await expect(page.getByText("Important: stored value is not necessarily the active setting")).toBeVisible();
    await expect(page.getByText("Read-only").first()).toBeVisible();
    await expect(page.getByRole("alert")).toHaveText("");
    await expect(page.locator("main input, main button, main select, main textarea")).toHaveCount(0);
  });
  
  test("Primary Admin can create service areas and public serviceability reflects the saved pincode", async ({ page }) => {
    await loginAsPrimaryAdmin(page);
    await page.goto("/admin/service-areas");
    await expect(page.getByRole("heading", { name: "Service areas & pincodes", exact: true })).toBeVisible();

    const form = page.locator("form").filter({ has: page.getByRole("heading", { name: "Add service area", exact: true }) });
    await form.getByLabel("Area code").fill("ci-service-area-e2e");
    await form.getByLabel("Area name").fill("CI Service Area");
    await form.getByLabel("City").fill("Kolkata");
    await form.getByLabel("State").fill("West Bengal");
    await form.getByLabel("Serviceable pincodes").fill("799999");
    await form.getByRole("button", { name: "Create service area" }).click();
    await expect(form.getByRole("status")).toHaveText("Service area saved successfully.");

    const serviceability = await page.request.get("/api/service-areas/check?pincode=799999");
    expect(serviceability.status()).toBe(200);
    const payload = await serviceability.json();
    expect(payload.data.isServiceable).toBe(true);
    expect(payload.data.serviceArea.code).toBe("ci-service-area-e2e");

    const conflictingForm = page.locator("form").filter({ has: page.getByRole("heading", { name: "Add service area", exact: true }) });
    await conflictingForm.getByLabel("Area code").fill("ci-service-area-conflict");
    await conflictingForm.getByLabel("Area name").fill("CI Conflicting Area");
    await conflictingForm.getByLabel("Serviceable pincodes").fill("799999");
    await conflictingForm.getByRole("button", { name: "Create service area" }).click();
    await expect(conflictingForm.getByRole("status")).toContainText("already assigned");
  });
});
