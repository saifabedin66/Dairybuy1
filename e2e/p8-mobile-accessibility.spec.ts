import { expect, test, type Page } from "@playwright/test";

const appOrigin = new URL(process.env["PLAYWRIGHT_BASE_URL"] ?? "http://127.0.0.1:3000").origin;

async function loginAsPrimaryAdmin(page: Page) {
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

async function expectNoHorizontalOverflow(page: Page, route: string) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(dimensions.document, `${route} must not overflow horizontally`)
    .toBeLessThanOrEqual(dimensions.viewport + 1);
}

async function contrastRatio(foreground: string, background: string) {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  const rgb = (value: string) => {
    const match = value.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!match) throw new Error(`Unsupported computed color: ${value}`);
    return [channel(Number(match[1])), channel(Number(match[2])), channel(Number(match[3]))];
  };
  const luminance = (value: string) => {
    const [red, green, blue] = rgb(value);
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
  };
  const first = luminance(foreground);
  const second = luminance(background);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

test.describe("P8 mobile and accessibility verification", () => {
  test("customer login has labelled controls, keyboard access, visible focus and announced errors", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/login");

    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Login to Dairybuy", level: 1 })).toBeVisible();
    const email = page.getByRole("textbox", { name: "Email" });
    const password = page.getByLabel("Password", { exact: true });
    await expect(email).toHaveAttribute("autocomplete", "email");
    await expect(password).toHaveAttribute("autocomplete", "current-password");

    await email.focus();
    await expect(email).toBeFocused();
    const focusStyle = await email.evaluate((element) => getComputedStyle(element).outlineStyle);
    expect(focusStyle).not.toBe("none");

    const passwordToggle = page.getByRole("button", { name: "Show password" });
    await expect(passwordToggle).toHaveAttribute("aria-pressed", "false");
    await passwordToggle.focus();
    await expect(passwordToggle).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");

    await email.fill("invalid@example.com");
    await password.fill("invalid-password");
    await page.getByRole("button", { name: "Login" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expectNoHorizontalOverflow(page, "/login");
  });

  test("Primary Admin mobile navigation and critical reports/settings remain keyboard accessible and fit phone width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginAsPrimaryAdmin(page);

    const routes = [
      { path: "/admin/reports", heading: "Reports" },
      { path: "/admin/reports/orders", heading: "Orders & sales" },
      { path: "/admin/reports/inventory", heading: "Inventory report" },
      { path: "/admin/reports/refunds-wallet", heading: "Refunds & wallet report" },
      { path: "/admin/settings", heading: "Settings inventory" },
      { path: "/admin/cod", heading: "COD & cash reconciliation" },
    ];

    for (const route of routes) {
      await page.goto(route.path);
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.getByRole("heading", { name: route.heading, exact: true, level: 1 })).toBeVisible();
      const navigation = page.getByRole("navigation", { name: "Admin navigation" });
      await expect(navigation).toBeVisible();
      const reportsLink = navigation.getByRole("link", { name: "Reports", exact: true });
      await expect(reportsLink).toBeVisible();
      await reportsLink.focus();
      await expect(reportsLink).toBeFocused();
      await expectNoHorizontalOverflow(page, route.path);

      const contrast = await reportsLink.evaluate((element) => ({
        foreground: getComputedStyle(element).color,
        background: getComputedStyle(element).backgroundColor,
      }));
      expect(await contrastRatio(contrast.foreground, contrast.background))
        .toBeGreaterThanOrEqual(4.5);
    }
  });

  test("tablet Admin shell exposes the desktop navigation and preserves readable report layout", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await loginAsPrimaryAdmin(page);
    await page.goto("/admin/reports");

    await expect(page.getByRole("main")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Reports", exact: true, level: 1 })).toBeVisible();
    const navigation = page.getByRole("navigation", { name: "Admin navigation" });
    await expect(navigation).toBeVisible();
    await expect(navigation.getByRole("link", { name: "Reports", exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page, "/admin/reports");
  });
});
