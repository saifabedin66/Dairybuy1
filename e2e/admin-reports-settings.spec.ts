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
    await expect(page.getByRole("link", { name: "Open COD reconciliation" })).toBeVisible();

    const reportPages = [
      { path: "/admin/reports/orders", heading: "Orders & sales" },
      { path: "/admin/reports/subscriptions", heading: "Subscriptions report" },
      { path: "/admin/reports/products", heading: "Products report" },
      { path: "/admin/reports/deliveries", heading: "Delivery report" },
      { path: "/admin/reports/inventory", heading: "Inventory report" },
      { path: "/admin/reports/refunds-wallet", heading: "Refunds & wallet report" },
    ];

    for (const report of reportPages) {
      await page.goto(report.path);
      await expect(page.getByRole("heading", { name: report.heading, exact: true, level: 1 })).toBeVisible();
      await expect(page.getByLabel("From date (Kolkata)")).toBeVisible();
      await expect(page.getByLabel("To date (Kolkata)")).toBeVisible();

      const [response] = await Promise.all([
        page.waitForResponse((candidate) =>
          candidate.url().includes("/api/admin/reports/export") &&
          candidate.request().method() === "GET",
        ),
        page.getByRole("link", { name: "Download CSV" }).click(),
      ]);

      expect(response.status(), `${report.path} CSV export must succeed`).toBe(200);
      expect(response.headers()["content-type"]).toContain("text/csv");
      expect(response.headers()["content-disposition"]).toContain("attachment");
      const csv = await response.text();
      expect(csv.trim().length).toBeGreaterThan(0);
      expect(csv.split(/\r?\n/, 1)[0]).toContain(",");
    }

    await page.goto("/admin/reports");
    await page.getByRole("link", { name: "Open COD reconciliation" }).click();
    await expect(page).toHaveURL((url) => url.origin === appOrigin && url.pathname === "/admin/cod");
    await expect(page.getByRole("heading", { name: "COD & cash reconciliation", exact: true })).toBeVisible();
  });

  test("Primary Admin settings inventory is explicitly read-only", async ({ page }) => {
    await loginAsPrimaryAdmin(page);
    await page.goto("/admin/settings");

    await expect(page.getByRole("heading", { name: "Settings inventory", exact: true, level: 1 })).toBeVisible();
    await expect(page.getByText("Important: stored value is not necessarily the active setting")).toBeVisible();
    await expect(page.getByText("This page is read-only.", { exact: false })).toHaveCount(0);
    await expect(page.getByText("Read-only").first()).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.locator("main input, main button, main select, main textarea")).toHaveCount(0);
  });
});
