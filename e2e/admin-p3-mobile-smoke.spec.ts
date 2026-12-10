import { expect, test } from "@playwright/test";

test.describe("Primary Admin P3 mobile operations", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  test("order, COD and subscription delivery workspaces fit a mobile viewport", async ({ page }) => {
    const email = process.env["DAIRYBUY_ADMIN_E2E_EMAIL"];
    const password = process.env["DAIRYBUY_ADMIN_E2E_PASSWORD"];
    expect(email?.toLowerCase()).toBe("dairybuy@gmail.com");
    expect(password).toBeTruthy();

    await page.goto("/login");
    await page.getByLabel("Email").fill(email!);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill(password!);
    await page.getByRole("button", { name: "Login" }).tap();
    await expect(page).toHaveURL(/\/account$/);

    const routes = [
      { path: "/admin/orders", heading: "Order management" },
      { path: "/admin/inventory", heading: "Physical inventory" },
      { path: "/admin/cod", heading: "COD & cash reconciliation" },
      { path: "/admin/subscription-deliveries", heading: "Subscription deliveries" },
    ];

    for (const route of routes) {
      await page.goto(route.path);
      await expect(page.getByRole("heading", { name: route.heading, exact: true, level: 1 })).toBeVisible();
      if (route.path === "/admin/inventory") {
        await expect(page.getByRole("heading", { name: "Inventory reconciliation", exact: true })).toBeVisible();
        const stockAudit = page.getByRole("region", { name: "Stock balance audit" });
        const reservationAudit = page.getByRole("region", { name: "Reservation audit" });
        await expect(stockAudit).toBeVisible();
        await expect(reservationAudit).toBeVisible();
        await expect(stockAudit.getByRole("alert")).toHaveCount(0);
        await expect(reservationAudit.getByRole("alert")).toHaveCount(0);
        await expect(page.getByText(/Last checked/)).toBeVisible();
        await expect(page.getByRole("button", { name: /repair|fix stock/i })).toHaveCount(0);
      }
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        document: document.documentElement.scrollWidth,
      }));
      expect(dimensions.document, `${route.path} must not overflow horizontally on mobile`)
        .toBeLessThanOrEqual(dimensions.viewport + 1);

      const visibleControls = page.locator("main button:visible, main a:visible, main input:visible, main select:visible");
      const count = await visibleControls.count();
      for (let index = 0; index < Math.min(count, 12); index += 1) {
        const box = await visibleControls.nth(index).boundingBox();
        if (!box) continue;
        expect(box.x, `${route.path} control must remain inside the left viewport edge`).toBeGreaterThanOrEqual(-1);
        expect(box.x + box.width, `${route.path} control must remain inside the right viewport edge`)
          .toBeLessThanOrEqual(dimensions.viewport + 1);
      }
    }
  });

  test("Admin dashboard exposes every existing workspace and the verified identity on mobile", async ({ page }) => {
    const email = process.env["DAIRYBUY_ADMIN_E2E_EMAIL"];
    const password = process.env["DAIRYBUY_ADMIN_E2E_PASSWORD"];
    expect(email?.toLowerCase()).toBe("dairybuy@gmail.com");
    expect(password).toBeTruthy();

    await page.goto("/login");
    await page.getByLabel("Email").fill(email!);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill(password!);
    await page.getByRole("button", { name: "Login" }).tap();
    await expect(page).toHaveURL((url) => url.pathname === "/account");

    await page.goto("/admin");
    await expect(page.getByRole("heading", { name: "Admin dashboard", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "View customer website" })).toHaveAttribute("href", "/");
    await expect(page.getByText(/Updated .* Kolkata time/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Review one-time orders" })).toHaveAttribute("href", "/admin/orders");
    await expect(page.getByRole("link", { name: "Manage delivery runs" })).toHaveAttribute("href", "/admin/subscription-deliveries");
    await expect(page.getByRole("link", { name: "View business reports" })).toHaveAttribute("href", "/admin/reports");

    const details = page.locator("header details");
    await details.locator("summary").tap();
    await expect(details.getByText(email!, { exact: true })).toBeVisible();
    await expect(details.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
    for (const label of ["Orders", "Deliveries", "Reports", "Refunds", "Settlements", "COD cash", "Stock", "Customers", "Catalogue", "Vendors", "Pricing", "Settings"]) {
      await expect(details.getByRole("link", { name: label, exact: true })).toBeVisible();
    }
    await expect(details.getByRole("link", { name: "Settlements", exact: true })).toHaveAttribute("href", "/admin/subscription-vendor-settlements");

    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
    }));
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
  });

  test("Primary Admin can sign out from the mobile workspace", async ({ page }) => {
    const email = process.env["DAIRYBUY_ADMIN_E2E_EMAIL"];
    const password = process.env["DAIRYBUY_ADMIN_E2E_PASSWORD"];
    expect(email?.toLowerCase()).toBe("dairybuy@gmail.com");
    expect(password).toBeTruthy();

    await page.goto("/login");
    await page.getByLabel("Email").fill(email!);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill(password!);
    await page.getByRole("button", { name: "Login" }).tap();
    await expect(page).toHaveURL((url) => url.pathname === "/account");

    await page.goto("/admin");
    const menu = page.locator("header details");
    await menu.locator("summary").tap();
    const originBeforeLogout = new URL(page.url()).origin;
    const logoutResponsePromise = page.waitForResponse((response) =>
      response.url().endsWith("/auth/logout") && response.request().method() === "POST",
    );
    await menu.getByRole("button", { name: "Sign out of Admin" }).click();
    const logoutResponse = await logoutResponsePromise;
    expect(logoutResponse.status()).toBe(303);
    await expect(page).toHaveURL((url) => url.origin === originBeforeLogout && url.pathname === "/login");

    await page.goto("/admin");
    await expect(page).toHaveURL((url) => url.pathname === "/admin/login" && url.searchParams.get("next") === "/admin");
    await expect(page.getByRole("heading", { name: "Admin sign in" })).toBeVisible();
  });
});
