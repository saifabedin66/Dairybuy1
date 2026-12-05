import { expect, test } from "@playwright/test";

test("Primary Admin receives physical stock and sees clean inventory reconciliation", async ({ page }) => {
  test.setTimeout(60_000);
  const email = process.env["DAIRYBUY_ADMIN_E2E_EMAIL"];
  const password = process.env["DAIRYBUY_ADMIN_E2E_PASSWORD"];
  expect(email?.toLowerCase()).toBe("dairybuy@gmail.com");
  expect(password).toBeTruthy();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password!);
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/admin/inventory");

  const receipt = page.locator("form").filter({ has: page.getByRole("button", { name: "Record stock receipt" }) });
  await receipt.getByLabel("Approved vendor").selectOption({ index: 1 });
  await receipt.getByLabel("Service area").selectOption({ index: 1 });
  const sku = receipt.getByLabel("Product / SKU");
  await sku.selectOption({ index: 1 });
  const selectedSku = await sku.inputValue();
  await receipt.getByLabel("Quantity (units)").fill("1");
  await receipt.getByLabel("Unit cost (₹)").fill("1.00");
  const reference = `P4.6-${Date.now()}`;
  await receipt.getByLabel("Vendor invoice / reference (optional)").fill(reference);
  await receipt.getByRole("button", { name: "Record stock receipt" }).click();
  await expect(receipt.getByRole("status")).toContainText(/Receipt DBY-RCV-.* recorded/);
  await expect(page.getByText(reference, { exact: false })).toBeVisible();
  await expect(receipt.getByRole("status")).toContainText(/DBY-RCV-/);

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
  }));
  expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
  await expect(page.getByRole("heading", { name: "Inventory reconciliation" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Stock balance audit" }).getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Reservation audit" }).getByRole("alert")).toHaveCount(0);

  // Retain the SKU in the test output when a fixture mismatch needs diagnosis.
  expect(selectedSku).toBeTruthy();
});
