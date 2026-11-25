import { expect, test } from "@playwright/test";

test.describe("mobile storefront touch targets", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  test("hero carousel controls are touch-sized and respond to taps", async ({ page }) => {
    await page.goto("/");

    const next = page.getByRole("button", { name: "Next slide" });
    const previous = page.getByRole("button", { name: "Previous slide" });
    const slideStatus = page.locator('[aria-live="polite"]').filter({ hasText: /Slide \d of 4/ });

    await expect(next).toBeVisible();
    await expect(previous).toBeVisible();

    for (const control of [next, previous]) {
      const box = await control.boundingBox();
      expect(box, "carousel control must have a measurable hit area").not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    await next.tap();
    await expect(slideStatus).toHaveText("Slide 2 of 4");

    await previous.tap();
    await expect(slideStatus).toHaveText("Slide 1 of 4");
  });

  test("hero slide selectors expose a minimum 44px touch area", async ({ page }) => {
    await page.goto("/");
    const selectors = page.getByRole("tab", { name: /Show slide/ });
    await expect(selectors).toHaveCount(4);

    for (let index = 0; index < await selectors.count(); index += 1) {
      const box = await selectors.nth(index).boundingBox();
      expect(box, "slide selector must have a measurable hit area").not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    await selectors.nth(2).tap();
    await expect(page.locator('[aria-live="polite"]')).toHaveText("Slide 3 of 4");
  });
});


test.describe("mobile navigation and shopping interactions", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  });

  test("mobile menu, bag and catalogue navigation respond to taps", async ({ page }) => {
    await page.goto("/");

    const menu = page.getByRole("button", { name: "Open navigation menu" });
    const menuBox = await menu.boundingBox();
    expect(menuBox?.width).toBeGreaterThanOrEqual(44);
    expect(menuBox?.height).toBeGreaterThanOrEqual(44);
    await menu.tap();

    const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
    await expect(mobileNav).toBeVisible();
    await mobileNav.getByRole("link", { name: "About" }).tap();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByRole("heading", { name: "Your local dairy, just a tap away" })).toBeVisible();

    await page.goto("/");
    await page.getByRole("button", { name: /^Open bag/ }).tap();
    const bag = page.getByRole("dialog", { name: "Selection Bag" });
    await expect(bag).toBeVisible();
    await bag.getByRole("button", { name: "Close selection bag" }).tap();
    await expect(bag).toBeHidden();

    await page.getByRole("link", { name: "Browse All Products" }).tap();
    await expect(page).toHaveURL(/\/products(?:\?.*)?$/);
    await expect(page.getByRole("heading", { name: "Product Catalogue" })).toBeVisible();
  });

  test("milk pack quantity controls have 44px touch targets and respond to taps", async ({ page }) => {
    await page.goto("/");
    const configurator = page.locator("#milk-configurator");
    await expect(configurator).toBeVisible();

    const increase = configurator.getByRole("button", { name: "Increase milk quantity" });
    const decrease = configurator.getByRole("button", { name: "Decrease milk quantity" });

    for (const control of [increase, decrease]) {
      const box = await control.boundingBox();
      expect(box, "milk pack quantity control must have a measurable hit area").not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }

    const packsRow = configurator.getByText("Packs", { exact: true }).locator("..");
    await increase.tap();
    await expect(packsRow).toContainText("2");
    await decrease.tap();
    await expect(packsRow).toContainText("1");
  });
});
