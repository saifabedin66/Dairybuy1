import { expect, test } from "@playwright/test";

function isolatedQueueDateKolkata() {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00.000Z`) + 365 * 86_400_000).toISOString().slice(0, 10);
}

test.describe("Primary Admin subscription delivery queue", () => {
  test("filters and pages all matching deliveries, dispatches, completes, and fails valid rows", async ({ page }) => {
    const email = process.env["DAIRYBUY_ADMIN_E2E_EMAIL"];
    const password = process.env["DAIRYBUY_ADMIN_E2E_PASSWORD"];
    expect(email?.toLowerCase()).toBe("dairybuy@gmail.com");
    expect(password).toBeTruthy();

    await page.goto("/login");
    await page.getByLabel("Email").fill(email!);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill(password!);
    await page.getByRole("button", { name: "Login" }).click();
    await expect(page).toHaveURL(/\/account$/);

    const date = isolatedQueueDateKolkata();
    const queueUrl = `/admin/subscription-deliveries?date=${date}&status=scheduled`;
    await page.goto(queueUrl);
    await expect(page.getByRole("heading", { name: "Subscription deliveries", exact: true })).toBeVisible();
    await expect(page.getByLabel("Delivery date")).toHaveValue(date);
    await expect(page.getByLabel("Delivery status")).toHaveValue("scheduled");
    await expect(page.getByText("Showing 1–50 of 51 deliveries")).toBeVisible();
    await expect(page.locator("article")).toHaveCount(50);
    await expect(page.getByRole("link", { name: "Previous" })).toHaveCount(0);

    await page.getByRole("link", { name: "Next" }).click();
    await expect(page).toHaveURL(new RegExp(`date=${date}.*status=scheduled.*page=2`));
    await expect(page.getByLabel("Delivery date")).toHaveValue(date);
    await expect(page.getByLabel("Delivery status")).toHaveValue("scheduled");
    await expect(page.getByText("Showing 51–51 of 51 deliveries")).toBeVisible();
    await expect(page.locator("article")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Next" })).toHaveCount(0);
    await page.getByRole("link", { name: "Previous" }).click();
    await expect(page).toHaveURL(new RegExp(`date=${date}.*status=scheduled`));
    await expect(page.locator("article")).toHaveCount(50);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByText("Showing 1–50 of 51 deliveries")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(390);

    page.on("dialog", (dialog) => dialog.accept());
    const firstDetailHref = await page.locator("article").first()
      .getByRole("link", { name: "Open delivery details" }).getAttribute("href");
    expect(firstDetailHref).toBeTruthy();
    await page.goto(firstDetailHref!);
    await expect(page.getByRole("button", { name: "Dispatch delivery" })).toBeVisible();
    await page.getByRole("button", { name: "Dispatch delivery" }).click();
    await expect(page.getByText("Delivery dispatched. The database recorded the primary Admin dispatch action.")).toBeVisible();
    await expect(page.getByText("Out For Delivery", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Mark delivered" }).click();
    const completionStatus = page.getByRole("status");
    await expect(completionStatus).toHaveText("Delivery marked as delivered.");
    await page.reload();
    await expect(page.getByText("Delivered", { exact: true })).toBeVisible();
    await expect(page.getByText("This delivery is in a terminal state. No further fulfillment action is available.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Dispatch delivery" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Mark delivered" })).toHaveCount(0);

    await page.goto(queueUrl);
    const secondDetailHref = await page.locator("article").first()
      .getByRole("link", { name: "Open delivery details" }).getAttribute("href");
    expect(secondDetailHref).toBeTruthy();
    await page.goto(secondDetailHref!);
    await expect(page.getByRole("button", { name: "Dispatch delivery" })).toBeVisible();
    await page.getByRole("button", { name: "Dispatch delivery" }).click();
    await expect(page.getByText("Delivery dispatched. The database recorded the primary Admin dispatch action.")).toBeVisible();
    await expect(page.getByText("Out For Delivery", { exact: true })).toBeVisible();
    await page.getByLabel("Failure reason (required, max 500 characters)")
      .fill("Customer unavailable at the delivery address");
    await page.getByRole("button", { name: "Mark delivery failed" }).click();
    await expect(page.getByText("Delivery marked as failed. The database handled the reservation release.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Failed", { exact: true })).toBeVisible();
    await expect(page.getByText("This delivery is in a terminal state. No further fulfillment action is available.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Mark delivery failed" })).toHaveCount(0);
  });
});
