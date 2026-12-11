// Regression coverage for P4.7 centrally supplied milk COD lifecycle.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const mailpitApi = process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54324";
const appOrigin = new URL(process.env["PLAYWRIGHT_BASE_URL"] ?? "http://127.0.0.1:3000").origin;
const password = "Dairybuy-Milk-COD-E2E-Only-2026!";
const milkVariantId = "milk-cow-1l";

function newTestEmail() {
  return `dairybuy-milk-cod-e2e+${randomUUID()}@example.test`;
}

function newTestPhone() {
  return `9${randomUUID().replace(/\D/g, "").slice(0, 9).padEnd(9, "0")}`;
}

async function confirmationLink(request: APIRequestContext, email: string): Promise<string> {
  let link: string | undefined;
  await expect.poll(async () => {
    const listResponse = await request.get(`${mailpitApi}/api/v1/messages?limit=50`);
    if (!listResponse.ok()) return false;
    const list = await listResponse.json() as {
      messages?: Array<{ ID: string; To?: Array<{ Address?: string }> }>;
    };
    const message = list.messages?.find((item) =>
      item.To?.some((recipient) => recipient.Address?.toLowerCase() === email.toLowerCase()),
    );
    if (!message) return false;
    const detailResponse = await request.get(
      `${mailpitApi}/api/v1/message/${encodeURIComponent(message.ID)}`,
    );
    if (!detailResponse.ok()) return false;
    const detail = await detailResponse.json() as { HTML?: string; Text?: string };
    const body = `${detail.HTML ?? ""}\n${detail.Text ?? ""}`;
    const href = body.match(/href=["']([^"']*(?:\/auth\/v1\/verify|\/verify)[^"']*)["']/i)?.[1];
    if (!href) return false;
    link = href.replace(/&amp;/g, "&").replace(/&#x3D;/gi, "=");
    return true;
  }, { timeout: 20_000, intervals: [250, 500, 1_000] }).toBe(true);
  if (!link) throw new Error(`No confirmation email arrived for ${email}`);
  const parsed = new URL(link);
  expect(parsed.hostname).toBe("127.0.0.1");
  expect(parsed.protocol).toBe("http:");
  return link;
}

async function signupAndConfirm(page: Page, request: APIRequestContext) {
  const email = newTestEmail();
  await page.goto("/signup?next=%2Faccount");
  await page.getByLabel("Full name").fill("Dairybuy Milk COD E2E Customer");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("confirm your email address");
  await page.goto(await confirmationLink(request, email));
  await expect(page).toHaveURL((url) => url.origin === appOrigin && url.pathname === "/account");
  await expect(page.getByRole("heading", { name: /Hello, Dairybuy Milk COD E2E Customer/i })).toBeVisible();
}

async function saveAddressThroughCustomerUI(page: Page) {
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Your delivery addresses" })).toBeVisible();
  await page.getByLabel("Recipient name").fill("Milk COD E2E Recipient");
  const addressForm = page.locator("form").filter({ has: page.getByLabel("Address label") });
  await addressForm.getByLabel("Phone").fill(newTestPhone());
  await addressForm.getByRole("textbox", { name: "Pincode", exact: true }).fill("700046");
  await page.getByLabel("Address line 1").fill("10 Milk COD E2E Test Road");
  await page.getByLabel("Address line 2").fill("Second Floor");
  await page.getByLabel("Landmark").fill("Near Topsia crossing");
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByRole("status")).toContainText("Address saved.");
}

async function placeMilkOnlyCodOrder(page: Page): Promise<string> {
  await page.goto("/milk");
  await expect(page.getByRole("heading", { name: "Choose Your Milk Vendor" })).toBeVisible();
  const vendor = page.locator('section[aria-labelledby="vendor-healthy-haryana"]');
  await expect(vendor.getByRole("heading", { name: "Healthy Haryana Milk Centre" })).toBeVisible();
  const cowVolume = vendor.getByLabel("Select milk volume for Healthy Haryana Milk Centre Cow Milk");
  const cowOption = cowVolume.locator("xpath=../..");
  await cowVolume.selectOption("1");
  await expect(cowOption.getByText(/^Selected: 1 L · Final price:/)).toBeVisible();
  await cowOption.getByRole("button", { name: /Add 1 L to Bag/ }).click();
  await page.getByRole("button", { name: /Open bag/ }).click();

  const bag = page.getByRole("dialog", { name: "Selection Bag" });
  await expect(bag).toBeVisible();
  await expect(bag.getByText("Cow Milk (1 L)", { exact: false }).first()).toBeVisible();
  await bag.getByRole("link", { name: "Continue to Checkout" }).click();
  await expect(page).toHaveURL((url) => url.origin === appOrigin && url.pathname === "/checkout");
  await expect(page.getByRole("heading", { name: "Complete your order" })).toBeVisible();
  await expect(page.getByText("Milk COD E2E Recipient", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Review latest total" }).click();
  await expect(page.getByRole("button", { name: "Place COD order" })).toBeEnabled();
  await page.getByRole("button", { name: "Place COD order" }).click();
  await expect(page).toHaveURL(
    (url) => url.origin === appOrigin && /^\/orders\/[0-9a-f-]+$/i.test(url.pathname),
    { timeout: 30_000 },
  );
  const orderId = new URL(page.url()).pathname.split("/").pop();
  if (!orderId) throw new Error("Milk-only COD order id was not returned");
  await expect(page.getByRole("heading", { name: "Thanks, your order is placed!" })).toBeVisible();
  return orderId;
}

async function loginPrimaryAdmin(page: Page) {
  const email = process.env["DAIRYBUY_ADMIN_E2E_EMAIL"];
  const adminPassword = process.env["DAIRYBUY_ADMIN_E2E_PASSWORD"];
  expect(email?.toLowerCase()).toBe("dairybuy@gmail.com");
  expect(adminPassword).toBeTruthy();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(adminPassword!);
  await page.getByRole("button", { name: "Login" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/account");
}

test.describe("one-time centrally supplied milk COD lifecycle", () => {
  test("customer can cancel a milk-only COD order without physical inventory reservations", async ({ page, request }) => {
    test.setTimeout(120_000);
    const supabaseUrl = process.env["NEXT_PUBLIC_SUPABASE_URL"];
    const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    expect(supabaseUrl).toMatch(/^http:\/\/127\.0\.0\.1:/);
    expect(serviceRoleKey).toBeTruthy();
    const service = createClient(supabaseUrl!, serviceRoleKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    await signupAndConfirm(page, request);
    await saveAddressThroughCustomerUI(page);
    const orderId = await placeMilkOnlyCodOrder(page);

    const { data: items, error: itemsError } = await service
      .from("order_items")
      .select("product_variant_id,milk_type,quantity")
      .eq("order_id", orderId);
    expect(itemsError).toBeNull();
    expect(items?.length).toBeGreaterThan(0);
    expect(items?.some((item) => item.product_variant_id === milkVariantId && item.milk_type === "cow")).toBe(true);
    expect(items?.every((item) => item.milk_type !== null)).toBe(true);

    await page.getByRole("button", { name: "Cancel order" }).click();
    await page.getByRole("button", { name: "Confirm cancellation" }).click();
    await expect(page.getByText("Order cancelled successfully.", { exact: true })).toBeVisible();
    const { data: order, error: orderError } = await service
      .from("orders")
      .select("status,payment_method,payment_status")
      .eq("id", orderId)
      .single();
    expect(orderError).toBeNull();
    expect(order).toEqual({ status: "cancelled", payment_method: "cod", payment_status: "pending" });
  });

  test("Admin dispatch and customer delivery confirmation complete a milk-only COD order", async ({ page, request, browser }) => {
    test.setTimeout(120_000);
    const supabaseUrl = process.env["NEXT_PUBLIC_SUPABASE_URL"];
    const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    expect(supabaseUrl).toMatch(/^http:\/\/127\.0\.0\.1:/);
    expect(serviceRoleKey).toBeTruthy();
    const service = createClient(supabaseUrl!, serviceRoleKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    await signupAndConfirm(page, request);
    await saveAddressThroughCustomerUI(page);
    const orderId = await placeMilkOnlyCodOrder(page);

    const { data: items, error: itemsError } = await service
      .from("order_items")
      .select("product_variant_id,milk_type,quantity")
      .eq("order_id", orderId);
    expect(itemsError).toBeNull();
    expect(items?.length).toBeGreaterThan(0);
    expect(items?.some((item) => item.product_variant_id === milkVariantId && item.milk_type === "cow")).toBe(true);
    expect(items?.every((item) => item.milk_type !== null)).toBe(true);

    const adminPage = await browser.newPage({ baseURL: appOrigin });
    try {
      await loginPrimaryAdmin(adminPage);
      await adminPage.goto(`/admin/orders/${orderId}`);
      await expect(adminPage.getByRole("heading", { name: /DBY-/ })).toBeVisible();
      await adminPage.getByRole("button", { name: "Move to confirmed" }).click();
      await adminPage.getByRole("button", { name: "Move to processing" }).click();
      adminPage.once("dialog", (dialog) => dialog.accept());
      await adminPage.getByRole("button", { name: "Move to out for delivery" }).click();
      await expect(adminPage.getByText(/out for delivery/i)).toBeVisible();
    } finally {
      await adminPage.close();
    }

    await page.goto(`/orders/${orderId}`);
    await expect(page.getByRole("button", { name: "I have received my order" })).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "I have received my order" }).click();
    await expect(page.getByRole("heading", { name: "Order delivered" })).toBeVisible();

    const { data: order, error: orderError } = await service
      .from("orders")
      .select("status,order_type,payment_method,payment_status")
      .eq("id", orderId)
      .single();
    expect(orderError).toBeNull();
    expect(order).toEqual({ status: "delivered", order_type: "one_time", payment_method: "cod", payment_status: "pending" });
  });
});
