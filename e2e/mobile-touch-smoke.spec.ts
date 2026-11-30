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

  test("mobile taps update visible UI within the interaction budget", async ({ page }) => {
    await page.goto("/");

    async function measureTapToRender(
      buttonSelector: string,
      observedSelector: string,
      expectedText: string,
    ) {
      const button = page.locator(buttonSelector);
      const rendered = page.evaluate(
        ({ buttonSelector, observedSelector, expectedText }) =>
          new Promise<number>((resolve, reject) => {
            const buttonElement = document.querySelector(buttonSelector);
            const observedElement = document.querySelector(observedSelector);
            if (!buttonElement || !observedElement) {
              reject(new Error("Tap performance target was not found."));
              return;
            }
            buttonElement.addEventListener("click", () => {
              const startedAt = performance.now();
              const observer = new MutationObserver(() => {
                if (observedElement.textContent?.includes(expectedText)) {
                  observer.disconnect();
                  resolve(performance.now() - startedAt);
                }
              });
              observer.observe(observedElement, {
                childList: true,
                characterData: true,
                subtree: true,
              });
            }, { once: true, capture: true });
          }),
        { buttonSelector, observedSelector, expectedText },
      );
      await button.tap();
      const duration = await rendered;
      expect(duration, "browser tap-to-render should stay under 500ms").toBeLessThan(500);
    }

    await measureTapToRender(
      'button[aria-label="Next slide"]',
      '[aria-live="polite"]',
      "Slide 2 of 4",
    );

    await measureTapToRender(
      '#milk-configurator button[aria-label="Increase milk quantity"]',
      "#milk-configurator",
      "2",
    );
  });


  test("public catalogue API keeps price fields and safe shared-cache headers", async ({ page }) => {
    await page.goto("/");
    const response = await page.request.get("/api/catalogue");
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toContain("public");
    expect(response.headers()["cache-control"]).toContain("s-maxage=15");

    const payload = await response.json() as {
      success: boolean;
      data?: { products: Array<{ variants: Array<Record<string, unknown>> }> };
    };
    expect(payload.success).toBe(true);
    expect(payload.data?.products.length).toBeGreaterThan(0);
    const variant = payload.data?.products.flatMap((product) => product.variants)[0];
    expect(variant).toBeDefined();
    expect(variant).toHaveProperty("packUnit");
    expect(variant).toHaveProperty("unitQuantity");
    expect(variant).toHaveProperty("formattedFinalPrice");

    const milkResponse = await page.request.get("/api/vendors/milk");
    expect(milkResponse.status()).toBe(200);
    expect(milkResponse.headers()["cache-control"]).toContain("s-maxage=15");
    const milkPayload = await milkResponse.json() as {
      success: boolean;
      data?: { vendors: unknown[] };
    };
    expect(milkPayload.success).toBe(true);
    expect(milkPayload.data?.vendors.length).toBeGreaterThan(0);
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
  test("bag quantity and remove controls meet the 44px mobile target", async ({ page }) => {
    await page.goto("/");
    const featuredProducts = page.getByRole("region", { name: "Featured products" });
    const addToBag = featuredProducts.getByRole("button", { name: "Add to Bag", exact: true }).first();
    await expect(addToBag).toBeEnabled({ timeout: 20000 });
    await addToBag.tap();

    const bag = page.getByRole("dialog", { name: "Selection Bag" });
    await expect(bag).toBeVisible();
    const controls = [
      bag.getByRole("button", { name: /Remove .* from bag/ }).first(),
      bag.getByRole("button", { name: /Decrease quantity of/ }).first(),
      bag.getByRole("button", { name: /Increase quantity of/ }).first(),
    ];
    for (const control of controls) {
      const box = await control.boundingBox();
      expect(box, "bag control must have a measurable hit area").not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await controls[2]!.tap();
    await expect(bag.getByText("2", { exact: true })).toBeVisible();
  });

  test("milk configurator quantity controls and pincode toggle are touch-sized", async ({ page }) => {
    await page.goto("/");
    const locationToggle = page.getByRole("button", { name: "Check pincode" });
    const toggleBox = await locationToggle.boundingBox();
    expect(toggleBox).not.toBeNull();
    expect(toggleBox!.height).toBeGreaterThanOrEqual(44);
    await locationToggle.tap();
    await expect(page.getByRole("textbox", { name: "Check delivery pincode" })).toBeVisible();

    const configurator = page.locator("#milk-configurator");
    const decrease = configurator.getByRole("button", { name: "Decrease milk quantity" });
    const increase = configurator.getByRole("button", { name: "Increase milk quantity" });
    for (const control of [decrease, increase]) {
      const box = await control.boundingBox();
      expect(box, "milk pack control must have a measurable hit area").not.toBeNull();
      expect(box!.width).toBeGreaterThanOrEqual(44);
      expect(box!.height).toBeGreaterThanOrEqual(44);
    }
    await increase.tap();
    await expect(configurator.getByText("2", { exact: true })).toBeVisible();
  });


  test("homepage text CTAs have 44px touch targets and reach the intended pages", async ({ page }) => {
    await page.goto("/");

    const catalogueLink = page.getByRole("link", { name: "View full catalogue" });
    const catalogueBox = await catalogueLink.boundingBox();
    expect(catalogueBox).not.toBeNull();
    expect(catalogueBox!.height).toBeGreaterThanOrEqual(44);
    await catalogueLink.tap();
    await expect(page).toHaveURL(/\/products$/);

    await page.goto("/");
    const milkLink = page.getByRole("link", { name: "Compare milk options" });
    const milkBox = await milkLink.boundingBox();
    expect(milkBox).not.toBeNull();
    expect(milkBox!.height).toBeGreaterThanOrEqual(44);
    await milkLink.tap();
    await expect(page).toHaveURL(/\/milk$/);

    await page.goto("/");
    const vendorLink = page.getByRole("link", { name: "Compare all vendors & rate chart" });
    const vendorBox = await vendorLink.boundingBox();
    expect(vendorBox).not.toBeNull();
    expect(vendorBox!.height).toBeGreaterThanOrEqual(44);
    await vendorLink.tap();
    await expect(page).toHaveURL(/\/milk$/);
  });

});