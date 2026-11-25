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
