import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const mailpitApi = process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54324";
const appOrigin = new URL(process.env["PLAYWRIGHT_BASE_URL"] ?? "http://127.0.0.1:3000").origin;
const supabaseUrl = process.env["NEXT_PUBLIC_SUPABASE_URL"]!;
const anonKey = process.env["NEXT_PUBLIC_SUPABASE_ANON_KEY"]!;
const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"]!;
const password = "Dairybuy-Subscription-E2E-Only-2026!";
const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

async function signupAndConfirm(page: Page, request: APIRequestContext, email: string) {
  await page.goto("/signup?next=%2Faccount");
  await page.getByLabel("Full name").fill("Dairybuy Subscription Lifecycle E2E");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("confirm your email address");

  let link: string | undefined;
  await expect.poll(async () => {
    const list = await request.get(`${mailpitApi}/api/v1/messages?limit=100`);
    if (!list.ok()) return false;
    const messages = (await list.json()) as { messages?: Array<{ ID: string; To?: Array<{ Address?: string }> }> };
    const message = messages.messages?.find((item) => item.To?.some((to) => to.Address?.toLowerCase() === email.toLowerCase()));
    if (!message) return false;
    const detail = await request.get(`${mailpitApi}/api/v1/message/${encodeURIComponent(message.ID)}`);
    if (!detail.ok()) return false;
    const body = (await detail.json()) as { HTML?: string; Text?: string };
    const match = `${body.HTML ?? ""} ${body.Text ?? ""}`.match(/href=["']([^"']*(?:\/auth\/v1\/verify|\/verify)[^"']*)["']/i);
    if (!match) return false;
    link = match[1]!.replace(/&amp;/g, "&").replace(/&#x3D;/gi, "=");
    return true;
  }, { timeout: 20000, intervals: [250, 500, 1000] }).toBe(true);

  if (!link) throw new Error("Subscription lifecycle E2E confirmation email did not arrive.");
  expect(new URL(link).hostname).toBe("127.0.0.1");
  await page.goto(link);
  await expect(page).toHaveURL((current) => current.origin === appOrigin && current.pathname === "/account");
}

async function post(page: Page, path: string, body: unknown) {
  return page.evaluate(async ({ path, body }) => {
    const response = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    return { status: response.status, body: await response.json() };
  }, { path, body });
}

async function customerClient(request: APIRequestContext, email: string) {
  const tokenResponse = await request.post(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    headers: { apikey: anonKey },
    data: { email, password },
  });
  expect(tokenResponse.ok()).toBeTruthy();
  const token = await tokenResponse.json() as { access_token: string };
  return createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${token.access_token}` } },
  });
}

async function createSubscription(page: Page) {
  const addressResponse = await post(page, "/api/addresses", {
    addressType: "Home",
    recipientName: "Subscription Lifecycle Customer",
    phone: "9876543210",
    addressLine1: "20 Subscription Lifecycle Road",
    landmark: "Near Topsia crossing",
    city: "Kolkata",
    state: "West Bengal",
    pincode: "700046",
  });
  expect(addressResponse.status).toBe(201);
  const addressBody = addressResponse.body as { data: { address: { id: string } } };

  const [vendorsResponse, slotsResponse] = await Promise.all([
    page.request.get(`${appOrigin}/api/vendors/milk`),
    page.request.get(`${appOrigin}/api/delivery-slots`),
  ]);
  expect(vendorsResponse.ok()).toBeTruthy();
  expect(slotsResponse.ok()).toBeTruthy();
  const vendorPayload = await vendorsResponse.json() as {
    data: { vendors: Array<{ id: string; orderingEnabled: boolean; verifiedOptions: Array<{ type: string; variantId1l?: string | null }> }> };
  };
  const slotPayload = await slotsResponse.json() as { data: { slots: Array<{ id: string }> } };
  const vendor = vendorPayload.data.vendors.find((item) => item.orderingEnabled && item.verifiedOptions.some((option) => option.type === "cow" && option.variantId1l));
  const option = vendor?.verifiedOptions.find((item) => item.type === "cow" && item.variantId1l);
  const slot = slotPayload.data.slots[0];
  expect(vendor).toBeTruthy();
  expect(option?.variantId1l).toBeTruthy();
  if (!vendor || !option?.variantId1l || !slot) throw new Error("No eligible vendor or delivery slot for subscription lifecycle E2E.");

  const tomorrow = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const startDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(tomorrow);
  const input = {
    addressId: addressBody.data.address.id,
    deliverySlotId: slot.id,
    startDate,
    planType: "7_day",
    items: [{ product_variant_id: option.variantId1l, vendor_id: vendor.id, milk_type: "cow", quantity: 1, quantity_litres: 1 }],
  };
  const quoteResponse = await post(page, "/api/subscriptions/quote", input);
  expect(quoteResponse.status).toBe(200);
  const quote = quoteResponse.body as { data: { total_paise: number } };
  const checkoutResponse = await post(page, "/api/subscriptions/checkout", {
    ...input,
    paymentMode: "cod",
    idempotencyKey: randomUUID(),
    expectedTotalPaise: quote.data.total_paise,
  });
  expect(checkoutResponse.status).toBe(200);
  const checkout = checkoutResponse.body as { data: { subscriptionId: string; subscriptionNumber: string; status: string } };
  expect(checkout.data.status).toBe("active");
  return checkout.data;
}

function dateAfter(days: number) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

test.describe("Customer subscription lifecycle and isolation", () => {
  test("customer can manage an owned subscription and cannot read or mutate another customer's plan", async ({ page, request }) => {
    const ownerEmail = `dairybuy-subscription-owner+${randomUUID()}@example.test`;
    await signupAndConfirm(page, request, ownerEmail);
    const subscription = await createSubscription(page);

    await page.goto("/account/subscriptions");
    await expect(page.getByRole("heading", { name: "My subscriptions" })).toBeVisible();
    await expect(page.getByText(subscription.subscriptionNumber)).toBeVisible();
    await page.goto(`/account/subscriptions/${subscription.subscriptionId}`);
    await expect(page.getByRole("heading", { name: subscription.subscriptionNumber })).toBeVisible();
    await expect(page.getByText("Active", { exact: true })).toBeVisible();

    const beforePause = await admin.from("subscriptions").select("end_date,next_delivery_date").eq("id", subscription.subscriptionId).single();
    expect(beforePause.error).toBeNull();
    await page.getByRole("button", { name: "Pause subscription" }).click();
    await expect(page).toHaveURL(/action=success/);
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
    const paused = await admin.from("subscriptions").select("status").eq("id", subscription.subscriptionId).single();
    expect(paused.data?.status).toBe("paused");

    await page.getByRole("button", { name: "Resume subscription" }).click();
    await expect(page).toHaveURL(/action=success/);
    await expect(page.getByText("Active", { exact: true })).toBeVisible();
    const resumed = await admin.from("subscriptions").select("status,end_date,next_delivery_date").eq("id", subscription.subscriptionId).single();
    expect(resumed.data?.status).toBe("active");
    expect(resumed.data?.end_date).toBeTruthy();
    expect(Date.parse(resumed.data!.end_date!)).toBeGreaterThanOrEqual(Date.parse(beforePause.data!.end_date!));
    expect(Date.parse(resumed.data!.next_delivery_date!)).toBeGreaterThanOrEqual(Date.parse(beforePause.data!.next_delivery_date!));

    const skipDate = dateAfter(4);
    await page.goto(`/account/subscriptions/${subscription.subscriptionId}`);
    const skipDateField = page.getByLabel("Skip a delivery");
    await skipDateField.fill(skipDate);
    await page.getByRole("button", { name: "Skip selected date" }).click();
    await expect(page).toHaveURL(/action=success/);
    await expect.poll(async () => {
      const result = await admin.from("subscription_skip_records").select("id", { count: "exact" })
        .eq("subscription_id", subscription.subscriptionId).eq("skip_date", skipDate);
      expect(result.error).toBeNull();
      return result.count;
    }).toBe(1);

    await page.goto(`/account/subscriptions/${subscription.subscriptionId}`);
    await page.getByLabel("Skip a delivery").fill(skipDate);
    await page.getByRole("button", { name: "Skip selected date" }).click();
    await expect(page).toHaveURL(/action=success/);
    const replayedSkips = await admin.from("subscription_skip_records").select("id", { count: "exact" })
      .eq("subscription_id", subscription.subscriptionId).eq("skip_date", skipDate);
    expect(replayedSkips.error).toBeNull();
    expect(replayedSkips.count).toBe(1);

    await page.goto(`/account/subscriptions/${subscription.subscriptionId}`);
    const itemResult = await admin.from("subscription_items").select("id,vendor_id,product_variant_id,milk_type,price_per_delivery_paise,quantity_litres").eq("subscription_id", subscription.subscriptionId).single();
    expect(itemResult.error).toBeNull();
    expect(itemResult.data?.vendor_id).toBeTruthy();
    const vendorSelect = page.locator('select[name="new_vendor_id"]');
    await expect(vendorSelect).toBeVisible();
    const replacementId = await vendorSelect.locator("option").nth(1).getAttribute("value");
    expect(replacementId).toBeTruthy();
    const replacementPrice = await admin.from("vendor_prices")
      .select("price_per_delivery_paise,delivery_fee_paise,total_customer_delivery_paise")
      .eq("vendor_id", replacementId!).eq("product_variant_id", itemResult.data!.product_variant_id)
      .eq("milk_type", itemResult.data!.milk_type!).eq("is_current", true).is("effective_to", null).single();
    expect(replacementPrice.error).toBeNull();
    expect(replacementPrice.data).toBeTruthy();
    expect(itemResult.data).toBeTruthy();
    expect(replacementPrice.data!.price_per_delivery_paise + replacementPrice.data!.delivery_fee_paise)
      .toBe(itemResult.data!.price_per_delivery_paise);
    const effectiveFrom = dateAfter(3);
    await vendorSelect.selectOption(replacementId!);
    await page.getByLabel("Effective from").fill(effectiveFrom);
    await page.getByRole("button", { name: "Request change" }).click();
    await expect(page).toHaveURL(/action=success/);
    const ownerClient = await customerClient(request, ownerEmail);
    const vendorChanges = await ownerClient.from("subscription_item_vendor_changes")
      .select("old_vendor_id,new_vendor_id,effective_from").eq("subscription_id", subscription.subscriptionId);
    expect(vendorChanges.error).toBeNull();
    expect(vendorChanges.data).toHaveLength(1);
    expect(vendorChanges.data?.[0]).toMatchObject({
      old_vendor_id: itemResult.data?.vendor_id,
      new_vendor_id: replacementId,
      effective_from: effectiveFrom,
    });

    const secondEmail = `dairybuy-subscription-other+${randomUUID()}@example.test`;
    await page.goto("/account");
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login/);
    await signupAndConfirm(page, request, secondEmail);
    const detailResponse = await page.goto(`/account/subscriptions/${subscription.subscriptionId}`);
    expect(detailResponse?.status()).toBe(404);

    const tokenResponse = await request.post(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      headers: { apikey: anonKey },
      data: { email: secondEmail, password },
    });
    expect(tokenResponse.ok()).toBeTruthy();
    const token = await tokenResponse.json() as { access_token: string };
    const deniedMutation = await request.post(`${supabaseUrl}/rest/v1/rpc/pause_subscription`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token.access_token}` },
      data: { p_subscription_id: subscription.subscriptionId },
    });
    expect(deniedMutation.status()).toBeGreaterThanOrEqual(400);
    const unchanged = await admin.from("subscriptions").select("status").eq("id", subscription.subscriptionId).single();
    expect(unchanged.data?.status).toBe("active");

    await page.goto("/account");
    await page.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/login/);
    await page.getByLabel("Email").fill(ownerEmail);
    await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
    await page.getByRole("button", { name: "Login" }).click();
    await expect(page).toHaveURL(/\/account/);
    await page.goto(`/account/subscriptions/${subscription.subscriptionId}`);
    await page.getByRole("button", { name: "Cancel subscription" }).click();
    await expect(page).toHaveURL(/action=success/);
    await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Pause subscription" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Resume subscription" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Cancel subscription" })).toHaveCount(0);
    const cancelled = await admin.from("subscriptions").select("status").eq("id", subscription.subscriptionId).single();
    expect(cancelled.data?.status).toBe("cancelled");
  });
});
