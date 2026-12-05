import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const mailpitApi = process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54324";
const appOrigin = new URL(process.env["PLAYWRIGHT_BASE_URL"] ?? "http://127.0.0.1:3000").origin;
const password = "Dairybuy-COD-E2E-Only-2026!";
const areaId = "00000000-0000-0000-0000-000000000001";
const inventoryVariantId = "ghee-red-cow-200ml";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  expect(value).toBeTruthy();
  expect(typeof value).toBe("object");
  return value as JsonRecord;
}

function newTestEmail() {
  return `dairybuy-cod-e2e+${randomUUID()}@example.test`;
}

function formatInr(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);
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
  await page.goto("/signup");
  await page.getByLabel("Full name").fill("Dairybuy COD E2E Customer");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("confirm your email address");
  await page.goto(await confirmationLink(request, email));
  await expect(page).toHaveURL((url) => url.origin === appOrigin && url.pathname === "/account");
  await expect(page.getByRole("heading", { name: /Hello, Dairybuy COD E2E Customer/i })).toBeVisible();
  return email;
}

async function saveAddressThroughCustomerUI(page: Page) {
  await page.goto("/account");
  await expect(page.getByRole("heading", { name: "Your delivery addresses" })).toBeVisible();
  await page.getByLabel("Recipient name").fill("COD E2E Recipient");
  await page.locator("form").filter({ has: page.getByLabel("Address label") }).getByLabel("Phone").fill("9876543210");
  await page.locator("form").filter({ has: page.getByLabel("Address label") }).getByRole("textbox", { name: "Pincode", exact: true }).fill("700046");
  await page.getByLabel("Address line 1").fill("10 COD E2E Test Road");
  await page.getByLabel("Address line 2").fill("Second Floor");
  await page.getByLabel("Landmark").fill("Near Topsia crossing");
  await page.getByRole("button", { name: "Save address" }).click();
  await expect(page.getByRole("status")).toContainText("Address saved.");
  await expect(page.getByText("COD E2E Recipient", { exact: false })).toBeVisible();
}

test.describe("Dairybuy full customer-facing one-time COD journey", () => {
  test("completes product-to-COD-order, My Orders, cancellation and customer delivery confirmation", async ({ page, request, browser }) => {
    const supabaseUrl = process.env["NEXT_PUBLIC_SUPABASE_URL"];
    const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    expect(supabaseUrl).toMatch(/^http:\/\/127\.0\.0\.1:/);
    expect(serviceRoleKey).toBeTruthy();

    const service = createClient(supabaseUrl!, serviceRoleKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const adminEmail = process.env["DAIRYBUY_ADMIN_E2E_EMAIL"];
    const adminPassword = process.env["DAIRYBUY_ADMIN_E2E_PASSWORD"];
    expect(adminEmail?.toLowerCase()).toBe("dairybuy@gmail.com");
    expect(adminPassword).toBeTruthy();
    const receiptPage = await browser.newPage({ baseURL: appOrigin });
    await receiptPage.goto("/login");
    await receiptPage.getByLabel("Email").fill(adminEmail!);
    await receiptPage.getByRole("textbox", { name: "Password", exact: true }).fill(adminPassword!);
    await receiptPage.getByRole("button", { name: "Login" }).click();
    await expect(receiptPage).toHaveURL(/\/account$/);
    await receiptPage.goto("/admin/inventory");
    const receiptForm = receiptPage.locator("form").filter({ has: receiptPage.getByRole("button", { name: "Record stock receipt" }) });
    await receiptForm.getByLabel("Approved vendor").selectOption({ index: 1 });
    await receiptForm.getByLabel("Service area").selectOption("00000000-0000-0000-0000-000000000001");
    expect(await receiptForm.locator('select[name="vendorId"]').inputValue()).toBeTruthy();
    expect(await receiptForm.locator('select[name="serviceAreaId"]').inputValue()).toMatch(/^[0-9a-f-]{36}$/i);
    await receiptForm.getByLabel("Product / SKU").selectOption(inventoryVariantId);
    await receiptForm.getByLabel("Quantity (units)").fill("50");
    await receiptForm.getByLabel("Unit cost (₹)").fill("1.00");
    await receiptForm.getByLabel("Vendor invoice / reference (optional)").fill(`P4.6-${Date.now()}`);
    await receiptForm.getByRole("button", { name: "Record stock receipt" }).click();
    await expect(receiptForm.getByRole("status")).toContainText(/Receipt DBY-RCV-.* recorded/);
    await receiptPage.close();

    let customerId: string | null = null;
    let adminUserId: string | null = null;
    let orderIds: string[] = [];
    try {
      await signupAndConfirm(page, request);

      const cartResponse = await page.request.get("/api/cart");
      expect(cartResponse.status()).toBe(200);
      const cartPayload = record(await cartResponse.json());
      const cartData = record(cartPayload["data"]);
      customerId = cartData["userId"] as string;
      expect(customerId).toBeTruthy();

      await saveAddressThroughCustomerUI(page);

      // A real product detail page and real quantity selector feed the bag.
      await page.goto("/products/ghee-red-cow");
      await expect(page.getByRole("heading", { name: "Red Cow Pure Ghee" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Choose pack size" })).toBeVisible();
      await expect(page.getByText("Selected price")).toBeVisible();
      await page.getByRole("button", { name: /Add 1 to Bag/ }).click();

      const bagDialog = page.getByRole("dialog", { name: "Selection Bag" });
      await expect(bagDialog).toBeVisible();
      await expect(bagDialog.getByText("Red Cow Pure Ghee", { exact: false })).toBeVisible();
      const bagLine = bagDialog.locator("li").filter({ hasText: "Red Cow Pure Ghee" });
      await bagLine.getByRole("button", { name: "Increase quantity of Red Cow Pure Ghee" }).click();
      await expect(bagLine.getByText("2", { exact: true })).toBeVisible();
      await bagLine.getByRole("button", { name: "Decrease quantity of Red Cow Pure Ghee" }).click();
      await expect(bagLine.getByText("1", { exact: true })).toBeVisible();
      await bagLine.getByRole("button", { name: "Remove Red Cow Pure Ghee from bag" }).click();
      await expect(bagDialog.getByText("Your bag is empty", { exact: true })).toBeVisible();
      await bagDialog.getByRole("button", { name: "Close selection bag" }).click();

      // Re-add through the product UI and verify the authenticated cart survives a reload.
      await page.goto("/products/ghee-red-cow");
      await page.getByRole("button", { name: /Add 1 to Bag/ }).click();
      await expect(page.getByRole("dialog", { name: "Selection Bag" })).toBeVisible();
      await expect.poll(async () => {
        const response = await page.request.get("/api/cart");
        if (!response.ok()) return false;
        const payload = record(await response.json());
        const data = record(payload["data"]);
        const items = data["items"] as Array<JsonRecord>;
        return items.some((item) => item["productVariantId"] === inventoryVariantId && item["quantity"] === 1);
      }).toBe(true);
      await page.reload();
      await page.getByRole("button", { name: /Open bag/ }).click();
      await expect(page.getByRole("dialog", { name: "Selection Bag" })).toBeVisible();

      await page.getByRole("link", { name: "Continue to Checkout" }).click();
      await expect(page).toHaveURL((url) => url.origin === appOrigin && url.pathname === "/checkout");
      await expect(page.getByRole("heading", { name: "Complete your order" })).toBeVisible();
      await expect(page.getByText("COD E2E Recipient", { exact: false })).toBeVisible();
      await expect(page.getByText(/Cash on delivery|Pay cash to the delivery agent/i)).toBeVisible();

      await page.getByRole("button", { name: "Review latest total" }).click();
      await expect(page.getByText("Delivering to")).toBeVisible();
      await expect(page.getByText("Asia/Kolkata")).toBeVisible();
      await expect(page.getByRole("button", { name: "Place COD order" })).toBeEnabled();

      // Capture the real checkout intent so the same idempotency key can be replayed.
      let createOrderPayload: JsonRecord | null = null;
      page.on("request", (outgoing) => {
        if (outgoing.method() === "POST" && new URL(outgoing.url()).pathname === "/api/orders") {
          createOrderPayload = JSON.parse(outgoing.postData() ?? "{}") as JsonRecord;
        }
      });
      // Place the actual order from the browser. No cart or order API seeding.
      await page.getByRole("button", { name: "Place COD order" }).click();
      await expect(page).toHaveURL((url) => url.origin === appOrigin && /^\/orders\/[0-9a-f-]+$/i.test(url.pathname), { timeout: 30_000 });
      const orderId = new URL(page.url()).pathname.split("/").pop()!;
      orderIds = [orderId];

      await expect(page.getByRole("heading", { name: "Thanks, your order is placed!" })).toBeVisible();
      await expect(page.getByText("Cash on delivery · pending", { exact: true })).toBeVisible();
      await expect(page.getByText("COD E2E Recipient", { exact: false })).toBeVisible();
      await expect(page.getByText("Address captured and preserved when this order was placed.", { exact: true })).toBeVisible();
      const clearedCartResponse = await page.request.get("/api/cart");
      expect(clearedCartResponse.status()).toBe(200);
      const clearedCart = record(record(await clearedCartResponse.json())["data"]);
      expect(clearedCart["items"]).toEqual([]);
      if (!createOrderPayload) throw new Error("The browser did not submit a COD order payload.");
      const replayResponse = await page.request.post("/api/orders", { data: createOrderPayload });
      expect(replayResponse.status()).toBe(200);
      expect(record(await replayResponse.json())).toMatchObject({
        success: true,
        data: { orderId, replayed: true, paymentMethod: "cod", paymentStatus: "pending" },
      });

      // A separately registered customer cannot read or mutate another customer's order.
      const foreignCustomerPage = await browser.newPage({ baseURL: appOrigin });
      try {
        await signupAndConfirm(foreignCustomerPage, request);
        const foreignDetail = await foreignCustomerPage.request.get(`/orders/${orderId}`);
        expect(foreignDetail.status()).toBe(404);
        const foreignCancel = await foreignCustomerPage.request.post(`/api/orders/${orderId}/cancel`);
        expect(foreignCancel.status()).toBe(404);
        const foreignDelivery = await foreignCustomerPage.request.post(`/api/orders/${orderId}/confirm-delivery`);
        expect(foreignDelivery.status()).toBe(404);
        const { data: protectedOrder, error: protectedOrderError } = await service
          .from("orders").select("customer_id,status").eq("id", orderId).single();
        expect(protectedOrderError).toBeNull();
        expect(protectedOrder).toEqual({ customer_id: customerId, status: "pending_confirmation" });
      } finally {
        await foreignCustomerPage.close();
      }

      // My Orders must show the order created by the preceding UI flow.
      await page.getByRole("link", { name: "My Orders", exact: true }).click();
      await expect(page).toHaveURL(/\/account\/orders$/);
      await expect(page.getByText(/DBY-/)).toBeVisible();
      await expect(page.getByText("Red Cow Pure Ghee", { exact: false })).toBeVisible();
      await expect(page.getByText("pending confirmation", { exact: true })).toBeVisible();

      await page.getByRole("link", { name: "View order details" }).click();
      await expect(page).toHaveURL(new RegExp(`/orders/${orderId}$`));
      await expect(page.getByRole("heading", { name: "Items ordered" })).toBeVisible();

      // The delivery date defaults to tomorrow, so cancellation remains inside
      // the configured inclusive Kolkata deadline in the isolated test run.
      // Confirm through the in-page cancellation flow.
      await expect(page.getByText(/^Cancellation deadline:/)).toHaveCount(0);
      await page.getByRole("button", { name: "Cancel order" }).click();
      const beforeCancellation = await service
        .from("orders")
        .select("delivery_slot_id,delivery_address_snapshot,subtotal_paise,delivery_fee_paise,total_paise,delivery_address_snapshot_source")
        .eq("id", orderId)
        .single();
      expect(beforeCancellation.error).toBeNull();
      const cancellationSlot = await service
        .from("delivery_slots")
        .select("cancellation_deadline_time")
        .eq("id", beforeCancellation.data!.delivery_slot_id)
        .single();
      expect(cancellationSlot.error).toBeNull();
      const deadlineParts = cancellationSlot.data!.cancellation_deadline_time.slice(0, 5).split(":");
      const deadlineHour = Number(deadlineParts[0] ?? "0");
      const deadlineMinute = Number(deadlineParts[1] ?? "0");
      const deadlineLabel = `${deadlineHour % 12 || 12}${deadlineMinute === 0 ? "" : ":" + String(deadlineMinute).padStart(2, "0")} ${deadlineHour >= 12 ? "PM" : "AM"} IST`;
      await expect(page.getByText(`Cancellation deadline: ${deadlineLabel}`, { exact: true })).toBeVisible();
      const beforeCancellationItems = await service
        .from("order_items")
        .select("product_variant_id,product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,quantity,unit_price_paise,delivery_fee_paise,total_price_paise")
        .eq("order_id", orderId)
        .order("id");
      expect(beforeCancellationItems.error).toBeNull();
      await page.getByRole("button", { name: "Confirm cancellation" }).click();
      await expect(page.getByText("Order cancelled successfully.", { exact: true })).toBeVisible();
      await expect(page.getByText("Order status", { exact: true }).locator("..").getByText("cancelled", { exact: true })).toBeVisible();
      await expect(page.getByText("Cash on delivery · no payment due", { exact: true })).toBeVisible();
      await expect(page.getByText("This order was cancelled. No payment is due.", { exact: true })).toBeVisible();

      // Verify persisted records with a local-only service role client.
      const { data: order, error: orderError } = await service
        .from("orders")
        .select("id,customer_id,status,payment_method,payment_status,delivery_address_snapshot,delivery_address_snapshot_source,subtotal_paise,delivery_fee_paise,total_paise")
        .eq("id", orderId)
        .single();
      expect(orderError).toBeNull();
      expect(order).toMatchObject({
        id: orderId,
        customer_id: customerId,
        status: "cancelled",
        payment_method: "cod",
        payment_status: "pending",
        delivery_address_snapshot_source: "checkout",
      });
      expect((order?.delivery_address_snapshot as JsonRecord)["recipient_name"]).toBe("COD E2E Recipient");
      expect(order?.total_paise).toBe(order?.subtotal_paise + order?.delivery_fee_paise);
      expect(order).toMatchObject({
        delivery_address_snapshot: beforeCancellation.data!.delivery_address_snapshot,
        subtotal_paise: beforeCancellation.data!.subtotal_paise,
        delivery_fee_paise: beforeCancellation.data!.delivery_fee_paise,
        total_paise: beforeCancellation.data!.total_paise,
        delivery_address_snapshot_source: beforeCancellation.data!.delivery_address_snapshot_source,
      });
      const totalPayable = page.getByText("Total to pay on delivery", { exact: true }).locator("..").getByRole("definition");
      await expect(totalPayable).toHaveText(formatInr(order!.total_paise));

      const { data: orderItems, error: itemsError } = await service
        .from("order_items")
        .select("product_variant_id,product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,quantity,unit_price_paise,delivery_fee_paise,total_price_paise")
        .eq("order_id", orderId)
        .order("id");
      expect(itemsError).toBeNull();
      expect(orderItems).toHaveLength(1);
      expect(orderItems?.[0]).toMatchObject({ product_variant_id: inventoryVariantId, quantity: 1 });
      expect(orderItems).toEqual(beforeCancellationItems.data);

      const { data: paymentRows, error: paymentError } = await service
        .from("payments")
        .select("method,status,amount_paise")
        .eq("order_id", orderId);
      expect(paymentError).toBeNull();
      expect(paymentRows).toHaveLength(1);
      expect(paymentRows?.[0]).toMatchObject({ method: "cod", status: "pending" });

      const { data: history, error: historyError } = await service
        .from("order_status_history")
        .select("to_status")
        .eq("order_id", orderId)
        .order("created_at");
      expect(historyError).toBeNull();
      expect(history?.map((row) => row.to_status)).toEqual(["pending_confirmation", "cancelled"]);

      const { data: inventory, error: inventoryError } = await service
        .from("inventory")
        .select("reserved_stock")
        .eq("product_variant_id", inventoryVariantId)
        .eq("service_area_id", areaId)
        .single();
      expect(inventoryError).toBeNull();
      expect(inventory?.reserved_stock).toBe(0);

      // Exercise the real milk selector from the 500 ml minimum to the 10 L
      // maximum, including vendor pricing and the separate canteen arrangement.
      // Delay the account-cart GET to reproduce route-hydration races deterministically.
      let delayedAccountCartRead = false;
      await page.route("**/api/cart", async (route) => {
        if (route.request().method() === "GET" && !delayedAccountCartRead) {
          delayedAccountCartRead = true;
          await page.waitForTimeout(3_000);
        }
        await route.continue();
      });
      await page.goto("/milk");
      await expect(page.getByRole("heading", { name: "Choose Your Milk Vendor" })).toBeVisible();
      const healthyHaryana = page.locator('section[aria-labelledby="vendor-healthy-haryana"]');
      await expect(healthyHaryana.getByRole("heading", { name: "Healthy Haryana Milk Centre" })).toBeVisible();
      const cowVolume = healthyHaryana.getByLabel("Select milk volume for Healthy Haryana Milk Centre Cow Milk");
      await cowVolume.selectOption("0.5");
      await expect(healthyHaryana.getByText("Selected: 500 ml · Final price: ₹41", { exact: true })).toBeVisible();
      await healthyHaryana.getByRole("button", { name: /Add 500 ml to Bag/ }).click();

      const milkSummary = page.getByRole("complementary", { name: "Selected milk summary" });
      await expect(milkSummary.getByText("500 ml total", { exact: true })).toBeVisible();
      await milkSummary.getByRole("button", { name: "Remove Cow Milk (500 ml)" }).click();
      await expect(milkSummary).toContainText("No milk added yet");

      await cowVolume.selectOption("10");
      await expect(healthyHaryana.getByText("Selected: 10 L · Final price: ₹780", { exact: true })).toBeVisible();
      await healthyHaryana.getByRole("button", { name: /Add 10 L to Bag/ }).click();
      await expect(milkSummary.getByText("10 L total", { exact: true })).toBeVisible();

      const canteenSection = page.locator('section[aria-labelledby="canteen-milk-title"]');
      await expect(canteenSection.getByRole("heading", { name: "Canteen Milk Centre" })).toBeVisible();
      await canteenSection.getByLabel("Select canteen milk volume").selectOption("10");
      await expect(canteenSection.getByText("Selected: 10 L · Final price: ₹500", { exact: true })).toBeVisible();
      await canteenSection.getByRole("button", { name: /Add 10 L to Bag/ }).click();
      await expect(milkSummary.getByText("20 L total", { exact: true })).toBeVisible();
      // The bag shows the approved final milk price with no additional delivery fee.
      await expect(milkSummary.getByText("₹780", { exact: true })).toBeVisible();
      await expect(milkSummary.getByText("₹500", { exact: true })).toBeVisible();

      await expect.poll(async () => {
        const response = await page.request.get("/api/cart");
        if (!response.ok()) return false;
        const payload = record(await response.json());
        const data = record(payload["data"]);
        const items = data["items"] as Array<JsonRecord>;
        const cow = items.find((item) => item["productVariantId"] === "milk-cow-1l");
        const canteen = items.find((item) => item["productVariantId"] === "milk-canteen-1l");
        return cow?.["litres"] === 10 && cow["unitPriceInr"] === 780 &&
          cow["deliveryFeeInr"] === 0 &&
          canteen?.["litres"] === 10 && canteen["unitPriceInr"] === 500 &&
          canteen["deliveryFeeInr"] === 0;
      }).toBe(true);
      await milkSummary.getByRole("button", { name: "Remove Cow Milk (10 L)" }).click();
      await milkSummary.getByRole("button", { name: "Remove Canteen Milk (10 L)" }).click();
      await expect(milkSummary).toContainText("No milk added yet");
      await expect.poll(async () => {
        const response = await page.request.get("/api/cart");
        if (!response.ok()) return false;
        const payload = record(await response.json());
        const data = record(payload["data"]);
        return Array.isArray(data["items"]) && data["items"].length === 0;
      }).toBe(true);
      await page.unroute("**/api/cart");

      // After the milk selection, place the second COD order with a fixed-price SKU
      // and advance it through the real owner/admin fulfillment actions.
      await page.goto("/products/ghee-red-cow");
      await expect(page.getByRole("heading", { name: "Red Cow Pure Ghee" })).toBeVisible();
      await page.getByRole("button", { name: /Add 1 to Bag/ }).click();
      // Navigate immediately to exercise the debounced authenticated-cart race.
      await page.getByRole("link", { name: "Continue to Checkout" }).click();
      await expect.poll(async () => {
        const response = await page.request.get("/api/cart");
        if (!response.ok()) return false;
        const payload = record(await response.json());
        const data = record(payload["data"]);
        const items = data["items"] as Array<JsonRecord>;
        return items.some((item) =>
          item["productVariantId"] === inventoryVariantId && item["quantity"] === 1,
        );
      }, { timeout: 15_000 }).toBe(true);
      // The latest database total is loaded automatically; manual review is optional.
      await expect(page.getByRole("button", { name: "Place COD order" })).toBeEnabled({ timeout: 15_000 });
      await page.getByRole("button", { name: "Place COD order" }).click();
      await expect(page).toHaveURL((url) => url.origin === appOrigin && /^\/orders\/[0-9a-f-]+$/i.test(url.pathname), { timeout: 30_000 });
      const deliveryOrderId = new URL(page.url()).pathname.split("/").pop()!;
      orderIds.push(deliveryOrderId);
      await expect(page.getByRole("heading", { name: "Thanks, your order is placed!" })).toBeVisible();

      // Reuse the one canonical Primary Admin provisioned by the disposable
      // Auth E2E workflow. Never create a second Admin identity in the journey.
      if (typeof adminEmail !== "string" || adminEmail.toLowerCase() !== "dairybuy@gmail.com") {
        throw new Error("The canonical Primary Admin E2E email is missing or invalid.");
      }
      if (typeof adminPassword !== "string" || adminPassword.length === 0) {
        throw new Error("The disposable Primary Admin E2E password is missing.");
      }
      const { data: adminUsers, error: adminListError } = await service.auth.admin.listUsers({ page: 1, perPage: 1000 });
      expect(adminListError).toBeNull();
      const canonicalAdmin = adminUsers.users.find((user) => user.email?.toLowerCase() === adminEmail!.toLowerCase());
      expect(canonicalAdmin).toBeTruthy();
      adminUserId = canonicalAdmin!.id;
      const { data: adminRole, error: adminRoleError } = await service
        .from("user_roles")
        .select("role")
        .eq("user_id", adminUserId)
        .single();
      expect(adminRoleError).toBeNull();
      expect(adminRole?.role).toBe("admin");

      const adminPage = await browser.newPage({ baseURL: appOrigin });
      try {
        await adminPage.goto("/login");
        await adminPage.getByLabel("Email").fill(adminEmail!);
        await adminPage.getByRole("textbox", { name: "Password", exact: true }).fill(adminPassword!);
        await adminPage.getByRole("button", { name: "Login" }).click();
        await expect(adminPage).toHaveURL(/\/account$/);
        await adminPage.goto(`/admin/orders/${deliveryOrderId}`);
        await expect(adminPage.getByRole("heading", { name: /DBY-/ })).toBeVisible();
        await adminPage.getByRole("button", { name: "Move to confirmed" }).click();
        await expect(adminPage.getByRole("button", { name: "Move to processing" })).toBeVisible();
        await adminPage.getByRole("button", { name: "Move to processing" }).click();
        await expect(adminPage.getByRole("button", { name: "Move to out for delivery" })).toBeVisible();
        adminPage.once("dialog", (dialog) => dialog.accept());
        await adminPage.getByRole("button", { name: "Move to out for delivery" }).click();
        await expect(adminPage.getByText("out for delivery", { exact: true })).toBeVisible();
        await adminPage.goto("/admin/inventory");
        const activeReservations = adminPage.getByRole("region", { name: "Active physical reservations" });
        await expect(activeReservations.getByRole("columnheader", { name: "Reserved now" })).toBeVisible();
        await expect(activeReservations.getByRole("cell", { name: "1", exact: true }).last()).toBeVisible();
      } finally {
        await adminPage.close();
      }

      const dispatchedOrder = await service
        .from("orders")
        .select("status,customer_id")
        .eq("id", deliveryOrderId)
        .single();
      expect(dispatchedOrder.error).toBeNull();
      if (dispatchedOrder.data === null) {
        throw new Error(
          `Expected dispatched order ${deliveryOrderId} to be readable; query returned no row.`,
        );
      }
      const persistedDispatchedOrder = dispatchedOrder.data;
      expect(persistedDispatchedOrder).toMatchObject({
        status: "out_for_delivery",
        customer_id: customerId,
      });

      const customerOrderResponse = await page.goto(`/orders/${deliveryOrderId}`);
      const customerOrderHttpStatus = customerOrderResponse?.status() ?? "no response";
      const customerOrderFinalUrl = page.url();
      const customerOrderBody = await page.locator("body").innerText().catch(() => "Unable to read customer order page body");
      await expect(
        page.getByRole("button", { name: "I have received my order" }),
        `Customer delivery confirmation should render. HTTP status: ${customerOrderHttpStatus}. Final URL: ${customerOrderFinalUrl}. DB order status: ${persistedDispatchedOrder.status}. Body: ${customerOrderBody.slice(0, 2200)}`,
      ).toBeVisible();
      page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: "I have received my order" }).click();
      await expect(page.getByRole("heading", { name: "Order delivered" })).toBeVisible();
      const { data: deliveredOrder, error: deliveredError } = await service
        .from("orders")
        .select("status,order_number,order_type,payment_method,payment_status,total_paise,delivery_date")
        .eq("id", deliveryOrderId)
        .single();
      expect(deliveredError).toBeNull();
      expect(deliveredOrder).toMatchObject({ status: "delivered", order_type: "one_time", payment_method: "cod", payment_status: "pending" });
      // Direct reads from cod_collections are intentionally revoked even for
      // service_role. The authenticated Primary Admin detail RPC below is the
      // supported way to confirm that no collection exists: it must render the
      // "Record cash received" form rather than a collection record.

      // P3.3: exercise the real Primary Admin cash collection, verification,
      // handover and report journey after customer-confirmed delivery.
      const cashAdminPage = await browser.newPage({ baseURL: appOrigin });
      try {
        await cashAdminPage.goto("/login");
        await cashAdminPage.getByLabel("Email").fill(adminEmail);
        await cashAdminPage.getByRole("textbox", { name: "Password", exact: true }).fill(adminPassword!);
        await cashAdminPage.getByRole("button", { name: "Login" }).click();
        await expect(cashAdminPage).toHaveURL(/\/account$/);
        // P6.2: exercise the collection workflow at a narrow mobile viewport.
        await cashAdminPage.setViewportSize({ width: 390, height: 844 });

        const cashPageResponse = await cashAdminPage.goto(`/admin/cod/${deliveryOrderId}`);
        const cashPageStatus = cashPageResponse?.status() ?? "no response";
        const cashPageText = await cashAdminPage.locator("body").innerText().catch(() => "Unable to read rendered page body");
        await expect(cashAdminPage.getByRole("heading", { name: "Record cash received" }),
          `COD cash page should render the recording form. HTTP status: ${cashPageStatus}. Body: ${cashPageText.slice(0, 1800)}`,
        ).toBeVisible();
        // P6.1: collection amount is derived from the locked order total, never entered by the Admin.
        await expect(cashAdminPage.locator('input[name="amountRupees"]')).toHaveCount(0);
        await expect(cashAdminPage.getByText(formatInr(deliveredOrder!.total_paise), { exact: true })).toBeVisible();
        await expect(cashAdminPage.getByLabel("Receipt reference (optional)")).toBeVisible();
        await expect(cashAdminPage.getByLabel("Collection notes (optional)")).toBeVisible();
        expect(await cashAdminPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await cashAdminPage.getByRole("button", { name: "Record COD cash" }).click();
        await expect(cashAdminPage.getByRole("status")).toContainText("Cash collection recorded");
        await expect(cashAdminPage.getByText("Collection record", { exact: true })).toBeVisible();
        await expect(cashAdminPage.getByText("Collected at", { exact: true })).toBeVisible();
        await expect(cashAdminPage.getByText("Operator ID", { exact: true })).toBeVisible();
        await expect(cashAdminPage.getByText(adminUserId!, { exact: true })).toBeVisible();
        // P6.3: the Admin closeout page reads the same persisted collection ledger.
        const closeoutResponse = await cashAdminPage.goto("/admin/cod");
        expect(closeoutResponse?.ok()).toBeTruthy();
        await expect(cashAdminPage.getByRole("heading", { name: "Primary Admin closeout summary" })).toBeVisible();
        await expect(cashAdminPage.getByText(deliveredOrder!.order_number, { exact: true })).toBeVisible();
        await expect(cashAdminPage.getByText("Cash recorded", { exact: true })).toBeVisible();
        expect(await cashAdminPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

        // Recording an exact amount must not itself settle the COD payment.
        const { data: pendingPayment } = await service
          .from("payments").select("status").eq("order_id", deliveryOrderId).single();
        expect(pendingPayment?.status).toBe("pending");

        await cashAdminPage.getByRole("button", { name: "Verify & capture payment" }).click();
        await expect(cashAdminPage.getByRole("status")).toContainText("Cash verified and COD payment captured");
        const { data: capturedPayment, error: capturedPaymentError } = await service
          .from("payments").select("status").eq("order_id", deliveryOrderId).single();
        expect(capturedPaymentError).toBeNull();
        expect(capturedPayment?.status).toBe("captured");

        const reportUrl = `/admin/cod?from=${deliveredOrder!.delivery_date}&to=${deliveredOrder!.delivery_date}`;
        const reportResponse = await cashAdminPage.goto(reportUrl);
        const reportStatus = reportResponse?.status() ?? "no response";
        const reportFinalUrl = cashAdminPage.url();
        const reportBody = await cashAdminPage.locator("body").innerText().catch(() => "Unable to read report page body");
        await expect(
          cashAdminPage.getByRole("heading", { name: "COD & cash reconciliation" }),
          `COD report page did not render. HTTP status: ${reportStatus}. Final URL: ${reportFinalUrl}. Body: ${reportBody.slice(0, 2400)}`,
        ).toBeVisible();
        const handoverForm = cashAdminPage.locator("form").filter({
          has: cashAdminPage.getByRole("button", { name: "Submit handover" }),
        });
        await expect(handoverForm).toBeVisible();
        await expect(handoverForm.locator('input[name="collectionIds"]')).toBeChecked();
        await handoverForm.locator('input[name="receivedAmountRupees"]').fill((deliveredOrder!.total_paise / 100).toFixed(2));
        await handoverForm.getByRole("button", { name: "Submit handover" }).click();
        await expect(cashAdminPage.getByRole("status")).toContainText("Cash handover submitted");
        // Actions intentionally return to the safe default route; restore the
        // report's selected business date before reviewing the submitted batch.
        await cashAdminPage.goto(reportUrl);
        await cashAdminPage.getByRole("button", { name: "Accept exact handover" }).click();
        await expect(cashAdminPage.getByRole("status")).toContainText("Cash handover accepted");
        await cashAdminPage.goto(reportUrl);
        // Direct reads from delivery_cash_handovers are intentionally revoked,
        // including for service_role. Verify the accepted batch through the
        // authenticated Primary Admin report, which uses the protected RPC.
        await expect(cashAdminPage.getByRole("heading", { name: "Cash handover batches" })).toBeVisible();
        await expect(cashAdminPage.getByText(/^accepted$/i).first()).toBeVisible();
        const expectedHandoverAmount = `₹${(deliveredOrder!.total_paise / 100).toFixed(2)}`;
        await expect(
          cashAdminPage.getByText(
            `Expected ${expectedHandoverAmount} · Received ${expectedHandoverAmount}`,
            { exact: true },
          ),
        ).toBeVisible();

        // Handover acceptance is an office cash event, never a payment capture.
        const { data: finalPayment, error: finalPaymentError } = await service
          .from("payments").select("status").eq("order_id", deliveryOrderId).single();
        expect(finalPaymentError).toBeNull();
        expect(finalPayment?.status).toBe("captured");
      } finally {
        await cashAdminPage.close();
      }

      expect(orderIds).toHaveLength(2);
      const reconciliationPage = await browser.newPage({ baseURL: appOrigin });
      try {
        await reconciliationPage.goto("/login");
        await reconciliationPage.getByLabel("Email").fill(adminEmail!);
        await reconciliationPage.getByRole("textbox", { name: "Password", exact: true }).fill(adminPassword!);
        await reconciliationPage.getByRole("button", { name: "Login" }).click();
        await expect(reconciliationPage).toHaveURL(/\/account$/);
        await reconciliationPage.goto("/admin/inventory");
        const stockAudit = reconciliationPage.getByRole("region", { name: "Stock balance audit" });
        const reservationAudit = reconciliationPage.getByRole("region", { name: "Reservation audit" });
        await expect(stockAudit.getByRole("alert")).toHaveCount(0);
        await expect(reservationAudit.getByRole("alert")).toHaveCount(0);
        console.log("P4.6 final stock audit:", await stockAudit.innerText());
        console.log("P4.6 final reservation audit:", await reservationAudit.innerText());
        await expect(stockAudit.getByText("No stock anomalies found.", { exact: true })).toBeVisible();
        await expect(reservationAudit.getByText("No reservation anomalies found.", { exact: true })).toBeVisible();
      } finally {
        await reconciliationPage.close();
      }
    } finally {
      // The local Supabase stack is disposable and is stopped with --no-backup
      // after the workflow asserts the two persisted COD lifecycle records.
      // The canonical Admin belongs to the isolated workflow fixture; never delete it here.

    }
  });
});
