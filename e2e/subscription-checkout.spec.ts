import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const mailpitApi = process.env["MAILPIT_API_URL"] ?? "http://127.0.0.1:54324";
const appOrigin = new URL(process.env["PLAYWRIGHT_BASE_URL"] ?? "http://127.0.0.1:3000").origin;
const password = "Dairybuy-Subscription-E2E-Only-2026!";

async function signupAndConfirm(page: Page, request: APIRequestContext) {
  const email = `dairybuy-subscription-e2e+${randomUUID()}@example.test`;
  await page.goto("/signup?next=%2Faccount");
  await page.getByLabel("Full name").fill("Dairybuy Subscription E2E");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("textbox", { name: "Password", exact: true }).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText("confirm your email address");
  let link: string | undefined;
  await expect.poll(async () => {
    const list = await request.get(`${mailpitApi}/api/v1/messages?limit=50`);
    if (!list.ok()) return false;
    const messages = (await list.json()) as { messages?: Array<{ID:string;To?:Array<{Address?:string}>}> };
    const message = messages.messages?.find(m=>m.To?.some(t=>t.Address?.toLowerCase()===email.toLowerCase()));
    if (!message) return false;
    const detail = await request.get(`${mailpitApi}/api/v1/message/${encodeURIComponent(message.ID)}`);
    if (!detail.ok()) return false;
    const body = await detail.json() as {HTML?:string;Text?:string};
    const match = `${body.HTML??""} ${body.Text??""}`.match(/href=["']([^"']*(?:\/auth\/v1\/verify|\/verify)[^"']*)["']/i);
    if (!match) return false;
    link = match[1]!.replace(/&amp;/g,"&").replace(/&#x3D;/gi,"=");
    return true;
  },{timeout:20000,intervals:[250,500,1000]}).toBe(true);
  if (!link) throw new Error("Subscription E2E confirmation email did not arrive.");
  const url = new URL(link);
  expect(url.hostname).toBe("127.0.0.1");
  await page.goto(link);
  await expect(page).toHaveURL((current)=>current.origin===appOrigin&&current.pathname==="/account");
}

async function post(page:Page,path:string,body:unknown) {
  return page.evaluate(async ({path,body})=>{
    const response=await fetch(path,{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),cache:"no-store"});
    return {status:response.status,body:await response.json()};
  },{path,body});
}

async function checkoutInput(page:Page) {
  const address = await post(page,"/api/addresses",{
    addressType:"Home",recipientName:"Subscription E2E Customer",phone:"9876543210",
    addressLine1:"10 Subscription Test Road",landmark:"Near Topsia crossing",
    city:"Kolkata",state:"West Bengal",pincode:"700046",
  });
  expect(address.status).toBe(201);
  const addressBody=address.body as {data:{address:{id:string}}};
  const [vendorsResponse,slotsResponse]=await Promise.all([
    page.request.get(`${appOrigin}/api/vendors/milk`),
    page.request.get(`${appOrigin}/api/delivery-slots`),
  ]);
  expect(vendorsResponse.ok()).toBeTruthy();
  expect(slotsResponse.ok()).toBeTruthy();
  const vendorPayload=await vendorsResponse.json() as {data:{vendors:Array<{id:string;name:string;orderingEnabled:boolean;verifiedOptions:Array<{type:"cow"|"buffalo";variantId1l?:string|null}>}>}};
  const slotPayload=await slotsResponse.json() as {data:{slots:Array<{id:string}>}};
  const vendor=vendorPayload.data.vendors.find(v=>v.orderingEnabled&&v.verifiedOptions.some(o=>o.type==="cow"&&o.variantId1l));
  const option=vendor?.verifiedOptions.find(o=>o.type==="cow"&&o.variantId1l);
  const slot=slotPayload.data.slots[0];
  expect(vendor).toBeTruthy();
  expect(option?.variantId1l).toBeTruthy();
  if (!vendor || !option?.variantId1l || !slot) throw new Error("No eligible milk vendor or delivery slot is available in the local database.");
  const startDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(Date.now()+48*60*60*1000));
  return {
    addressId:addressBody.data.address.id,deliverySlotId:slot.id,startDate,planType:"7_day",
    items:[{product_variant_id:option.variantId1l,vendor_id:vendor.id,milk_type:"cow",quantity:1,quantity_litres:1}],
  };
}

test.describe("Customer subscription checkout",()=>{
  test("COD checkout creates an active subscription and idempotent replay returns the same record",async({page,request})=>{
    await signupAndConfirm(page,request);
    const base=await checkoutInput(page);
    const quote=await post(page,"/api/subscriptions/quote",base);
    expect(quote.status).toBe(200);
    const quoteBody=quote.body as {success:boolean;data:{subtotal_paise:number;delivery_fee_paise:number;discount_paise:number;total_paise:number;duration_days:number}};
    expect(quoteBody.success).toBe(true);
    expect(quoteBody.data.total_paise).toBeGreaterThan(0);
    expect(quoteBody.data.duration_days).toBe(7);
    expect(quoteBody.data.discount_paise).toBe(0);
    expect(quoteBody.data.delivery_fee_paise).toBeGreaterThanOrEqual(0);
    expect(quoteBody.data.total_paise).toBe(
      quoteBody.data.subtotal_paise+quoteBody.data.delivery_fee_paise-quoteBody.data.discount_paise
    );
    const idempotencyKey=randomUUID();
    const stale=await post(page,"/api/subscriptions/checkout",{...base,paymentMode:"cod",idempotencyKey,expectedTotalPaise:quoteBody.data.total_paise+1});
    expect(stale.status).toBe(422);
    const payload={...base,paymentMode:"cod",idempotencyKey,expectedTotalPaise:quoteBody.data.total_paise};
    const first=await post(page,"/api/subscriptions/checkout",payload);
    expect(first.status).toBe(200);
    const firstBody=first.body as {data:{subscriptionId:string;status:string;subscriptionNumber:string}};
    expect(firstBody.data.status).toBe("active");
    const replay=await post(page,"/api/subscriptions/checkout",payload);
    expect(replay.status).toBe(200);
    const replayBody=replay.body as {data:{subscriptionId:string;wasReplayed:boolean}};
    expect(replayBody.data.subscriptionId).toBe(firstBody.data.subscriptionId);
    expect(replayBody.data.wasReplayed).toBe(true);
    await page.goto(`/account/subscriptions/${encodeURIComponent(firstBody.data.subscriptionId)}`);
    await expect(page.getByRole("heading",{name:firstBody.data.subscriptionNumber})).toBeVisible();
    await expect(page.getByText("Active",{exact:true})).toBeVisible();
    await expect(page.getByRole("heading",{name:"Prepaid package & refund requests"})).toBeVisible();
    await expect(page.getByText("Your package is paid once at the first delivery.",{exact:false})).toBeVisible();
    await expect(page.getByText(/Due in cash at first delivery/)).toBeVisible();
  });

  test("customer can configure and submit a 30-day milk subscription from the customer UI",async({page,request})=>{
    await signupAndConfirm(page,request);
    await checkoutInput(page);
    await page.goto("/account/subscriptions/new");
    await expect(page.getByRole("heading",{name:"Start a milk subscription"})).toBeVisible();
    const milkChoices=page.getByRole("checkbox");
    let selectedMilk=false;
    for(let index=0;index<await milkChoices.count();index++){
      const choice=milkChoices.nth(index);
      if(await choice.isEnabled()){await choice.check();selectedMilk=true;break;}
    }
    if(!selectedMilk) throw new Error("No orderable milk option is available in the subscription UI test.");
    await page.getByLabel("Volume per delivery").first().selectOption("1.5");
    await page.getByLabel("Units per delivery").first().fill("2");
    await page.getByLabel("Subscription duration").selectOption("30_day");
    const quoteResponsePromise=page.waitForResponse(response=>
      response.url().endsWith("/api/subscriptions/quote")&&response.request().method()==="POST"
    );
    await page.getByRole("button",{name:"Calculate official plan total"}).click();
    const quoteResponse=await quoteResponsePromise;
    expect(quoteResponse.ok()).toBeTruthy();
    const quotePayload=await quoteResponse.json() as {
      success:boolean;
      data:{subtotal_paise:number;delivery_fee_paise:number;discount_paise:number;total_paise:number;duration_days:number};
    };
    expect(quotePayload.success).toBe(true);
    expect(quotePayload.data.duration_days).toBe(30);
    expect(quotePayload.data.discount_paise).toBe(8000);
    expect(quotePayload.data.delivery_fee_paise).toBeGreaterThanOrEqual(0);
    expect(quotePayload.data.total_paise).toBe(
      quotePayload.data.subtotal_paise+quotePayload.data.delivery_fee_paise-quotePayload.data.discount_paise
    );
    await expect(page.getByText("Products subtotal",{exact:true})).toBeVisible();
    await expect(page.getByText("Cash on Delivery (COD)")).toBeVisible();
    await expect(page.getByText("Available now",{exact:true})).toBeVisible();
    await expect(page.getByText("Prepaid online")).toHaveCount(0);
    await expect(page.getByText("Total amount · 30 days",{exact:true})).toBeVisible();
    await expect(page.getByText(/per delivery · 30 deliveries/).first()).toBeVisible();
    await page.getByRole("button",{name:"Confirm COD subscription"}).click();
    await expect(page).toHaveURL(/\/account\/subscriptions\/[0-9a-f-]+\?checkout=created/i);
    await expect(page.getByText("Active",{exact:true})).toBeVisible();
    await expect(page.getByText(/^1\.5 L × 2 per delivery · Cow/)).toBeVisible();
    await expect(page.getByRole("heading",{name:"Prepaid package & refund requests"})).toBeVisible();
  });


});
