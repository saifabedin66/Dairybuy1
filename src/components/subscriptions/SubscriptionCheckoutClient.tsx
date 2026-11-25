"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { MilkVendor, MilkOption } from "@/lib/milk";
import type { CanteenMilkData } from "@/lib/services/vendor-db-service";
import type { DeliverySlotInfo } from "@/lib/services/delivery-config-service";

type Address = {
  id: string; address_type: string; recipient_name: string; phone: string;
  address_line1: string; address_line2: string | null; city: string; state: string;
  pincode: string; is_default: boolean;
};
type Props = { vendors: MilkVendor[]; canteen: CanteenMilkData | null; addresses: Address[]; slots: DeliverySlotInfo[] };
type Line = { key: string; product_variant_id: string; vendor_id: string; milk_type: "cow"|"buffalo"|"canteen"; quantity: number; quantity_litres: number; title: string; vendorName: string };
type Quote = { plan_type: string; duration_days: number; start_date: string; end_date: string; subtotal_paise: number; delivery_fee_paise: number; discount_paise: number; total_paise: number; items: Array<{product_name_snapshot:string;variant_name_snapshot:string;vendor_name_snapshot:string;quantity:number;quantity_litres:number;price_per_delivery_paise:number;line_total_paise:number}> };

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
const tomorrow = () => {
  const d = new Date(Date.now() + 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};

export function SubscriptionCheckoutClient({ vendors, canteen, addresses, slots }: Props) {
  const router = useRouter();
  const [planType, setPlanType] = useState<"7_day"|"30_day">("7_day");
  const [startDate, setStartDate] = useState(tomorrow);
  const [addressId, setAddressId] = useState(addresses[0]?.id ?? "");
  const [slotId, setSlotId] = useState(slots[0]?.id ?? "");
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [quote, setQuote] = useState<Quote|null>(null);
  const paymentMode = "cod" as const;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");

  const selectedLines = useMemo(() => Object.values(lines), [lines]);
  const canteenLine = canteen ? lines[canteen.id + ":canteen"] : undefined;
  const formatQty = (litres:number) => litres < 1 ? Math.round(litres*1000)+" ml" : litres+" L";
  const setLine = (line: Line | null, key: string) => {
    setLines(current => {
      const next = {...current};
      if (line) next[key] = line; else delete next[key];
      return next;
    });
    setQuote(null); setIdempotencyKey(""); setMessage("");
  };
  const updateLine = (key:string, patch:Partial<Line>) => {
    setLines(current => current[key] ? {...current,[key]:{...current[key],...patch}} : current);
    setQuote(null); setIdempotencyKey(""); setMessage("");
  };
  const resetQuote = () => { setQuote(null); setIdempotencyKey(""); setMessage(""); };

  const makeItem = (vendor:MilkVendor, option:MilkOption, litres:number, quantity:number):Line|null => {
    const variantId = litres === 0.5 ? option.variantId500ml : option.variantId1l;
    if (!variantId) return null;
    const key = vendor.id+":"+option.type;
    return {key,product_variant_id:variantId,vendor_id:vendor.id,milk_type:option.type,quantity,quantity_litres:litres,title:option.type==="cow"?"Cow Milk":"Buffalo Milk",vendorName:vendor.name};
  };

  const requestBody = () => ({
    addressId, deliverySlotId:slotId, startDate, planType,
    items:selectedLines.map(({product_variant_id,vendor_id,milk_type,quantity,quantity_litres})=>({product_variant_id,vendor_id,milk_type,quantity,quantity_litres})),
  });

  async function getQuote() {
    setBusy(true); setMessage(""); setQuote(null);
    try {
      const response = await fetch("/api/subscriptions/quote",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(requestBody()),cache:"no-store"});
      const payload = await response.json() as {success:boolean;data?:Quote;error?:string};
      if (!response.ok || !payload.success || !payload.data) throw new Error(payload.error ?? "Unable to calculate quote.");
      setQuote(payload.data);
    } catch(error) { setMessage(error instanceof Error?error.message:"Unable to calculate quote."); }
    finally { setBusy(false); }
  }

  async function createSubscription() {
    if (!quote) return;
    setBusy(true); setMessage("");
    const key = idempotencyKey || crypto.randomUUID();
    setIdempotencyKey(key);
    try {
      const response = await fetch("/api/subscriptions/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...requestBody(),paymentMode,idempotencyKey:key,expectedTotalPaise:quote.total_paise}),cache:"no-store"});
      const payload = await response.json() as {success:boolean;data?:{subscriptionId:string;status:string;paymentMode:string};error?:string};
      if (!response.ok || !payload.success || !payload.data) throw new Error(payload.error ?? "Unable to create subscription.");
      router.push("/account/subscriptions/"+encodeURIComponent(payload.data.subscriptionId)+"?checkout=created");
      router.refresh();
    } catch(error) { setMessage(error instanceof Error?error.message:"Unable to create subscription."); setBusy(false); }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
        <h2 className="font-bold text-[#141923]">1. Choose your milk</h2>
        <p className="mt-1 text-xs text-[#64748B]">Select one or more available milk options. Quantities are 500 ml to 10 L in 500 ml steps per delivery.</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {vendors.flatMap(vendor => vendor.verifiedOptions.map(option => {
            const key=vendor.id+":"+option.type, selected=lines[key];
            const defaultLine=makeItem(vendor,option,1,1);
            return (
              <div key={key} className="rounded-xl border border-[#E2E8F0] p-4">
                <label className="flex items-start gap-3">
                  <input type="checkbox" checked={Boolean(selected)} disabled={!vendor.orderingEnabled || !defaultLine} onChange={e=>setLine(e.target.checked?defaultLine:null,key)} className="mt-1 h-4 w-4 accent-[#0284C7]" />
                  <span><span className="block font-semibold text-[#141923]">{option.type==="cow"?"Cow Milk":"Buffalo Milk"}</span><span className="block text-xs text-[#64748B]">{vendor.name}</span></span>
                </label>
                {selected ? (
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <label className="grid gap-1 text-xs text-[#64748B]">Volume per delivery
                      <select value={String(selected.quantity_litres)} onChange={e=>{const litres=Number(e.target.value);const next=makeItem(vendor,option,litres,selected.quantity);if(next)updateLine(key,next);}} className="min-h-10 rounded-lg border border-[#CBD5E1] px-2 text-sm text-[#141923]">
                        {Array.from({length:20},(_,i)=>(i+1)*0.5).map(l=> <option key={l} value={l}>{formatQty(l)}</option>)}
                      </select>
                    </label>
                    <label className="grid gap-1 text-xs text-[#64748B]">Units per delivery
                      <input type="number" min="1" max="100" value={selected.quantity} onChange={e=>updateLine(key,{quantity:Math.max(1,Math.min(100,Number(e.target.value)||1))})} className="min-h-10 rounded-lg border border-[#CBD5E1] px-2 text-sm text-[#141923]" />
                    </label>
                  </div>
                ):null}
              </div>
            );
          }))}
          {canteen?.orderable ? (
            <div className="rounded-xl border border-[#FBCFE8] bg-[#FFF5F8]/40 p-4">
              <label className="flex items-start gap-3">
                <input type="checkbox" checked={Boolean(canteenLine)} onChange={e=>{
                  const selected=e.target.checked;
                  const reference=canteen.pricing.find(p=>p.litres===1) ?? canteen.pricing[0];
                  if (!reference) return;
                  const line:Line={key:canteen.id+":canteen",product_variant_id:reference.productVariantId,vendor_id:canteen.id,milk_type:"canteen",quantity:1,quantity_litres:1,title:"Canteen Milk",vendorName:canteen.name};
                  setLine(selected?line:null,line.key);
                }} className="mt-1 h-4 w-4 accent-[#0284C7]" />
                <span><span className="block font-semibold text-[#141923]">Canteen Milk</span><span className="block text-xs text-[#64748B]">{canteen.name} · Single vendor</span></span>
              </label>
              {canteenLine ? (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <label className="grid gap-1 text-xs text-[#64748B]">Volume per delivery
                    <select value={String(canteenLine.quantity_litres)} onChange={e=>{
                      const litres=Number(e.target.value);const ref=canteen.pricing.find(p=>p.litres===(litres===0.5?0.5:1));
                      if(ref)updateLine(canteen.id+":canteen",{quantity_litres:litres,product_variant_id:ref.productVariantId});
                    }} className="min-h-10 rounded-lg border border-[#CBD5E1] px-2 text-sm text-[#141923]">
                      {Array.from({length:20},(_,i)=>(i+1)*0.5).map(l=><option key={l} value={l}>{formatQty(l)}</option>)}
                    </select>
                  </label>
                  <label className="grid gap-1 text-xs text-[#64748B]">Units per delivery
                    <input type="number" min="1" max="100" value={canteenLine.quantity} onChange={e=>updateLine(canteen.id+":canteen",{quantity:Math.max(1,Math.min(100,Number(e.target.value)||1))})} className="min-h-10 rounded-lg border border-[#CBD5E1] px-2 text-sm text-[#141923]" />
                  </label>
                </div>
              ):null}
            </div>
          ):null}
        </div>
      </section>

      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
        <h2 className="font-bold text-[#141923]">2. Plan and delivery</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm text-[#4D596B]">Subscription duration
            <select value={planType} onChange={e=>{setPlanType(e.target.value as "7_day"|"30_day");resetQuote();}} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-[#141923]">
              <option value="7_day">7 days</option><option value="30_day">30 days</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm text-[#4D596B]">First delivery date
            <input type="date" min={tomorrow()} value={startDate} onChange={e=>{setStartDate(e.target.value);resetQuote();}} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-[#141923]" />
          </label>
          <label className="grid gap-1.5 text-sm text-[#4D596B]">Delivery address
            <select value={addressId} onChange={e=>{setAddressId(e.target.value);resetQuote();}} disabled={!addresses.length} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-[#141923]">
              {addresses.map(a=><option key={a.id} value={a.id}>{a.recipient_name} · {a.address_line1} · {a.pincode}{a.is_default?" (Default)":""}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm text-[#4D596B]">Delivery window
            <select value={slotId} onChange={e=>{setSlotId(e.target.value);resetQuote();}} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-[#141923]">
              {slots.map(s=><option key={s.id} value={s.id}>{s.label} · {s.startTime.slice(0,5)}–{s.endTime.slice(0,5)}</option>)}
            </select>
          </label>
        </div>
        {!addresses.length?<p className="mt-3 text-sm text-[#9D174D]">Add a serviceable delivery address in <a className="underline" href="/account">your account</a> before continuing.</p>:null}
        {!slots.length?<p className="mt-3 text-sm text-[#9D174D]">No active delivery windows are currently available.</p>:null}
      </section>

      <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
        <h2 className="font-bold text-[#141923]">3. Review your subscription</h2>
        <p className="mt-1 text-xs text-[#64748B]">The server validates every SKU, vendor, volume, address and live price before returning this quote.</p>
        <button type="button" onClick={getQuote} disabled={busy || !selectedLines.length || !addressId || !slotId || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)} className="mt-4 min-h-11 rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy?"Please wait…":"Calculate official plan total"}</button>
        {quote?(
          <div className="mt-4 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF]/60 p-4">
            <div className="mb-3 space-y-3">
              {quote.items.map((item,index)=>(
                <div key={item.product_name_snapshot+":"+item.vendor_name_snapshot+":"+index} className="flex flex-wrap items-start justify-between gap-2 border-b border-[#BAE6FD]/70 pb-3 text-sm">
                  <div>
                    <p className="font-semibold text-[#141923]">{item.product_name_snapshot} · {item.variant_name_snapshot}</p>
                    <p className="mt-1 text-xs text-[#64748B]">{item.vendor_name_snapshot} · {formatQty(item.quantity_litres)} × {item.quantity} per delivery</p>
                    <p className="mt-1 text-xs text-[#64748B]">{money(item.price_per_delivery_paise)} per {formatQty(item.quantity_litres)} unit × {item.quantity} = {money(Math.round(item.line_total_paise/quote.duration_days))} per delivery · {quote.duration_days} deliveries</p>
                  </div>
                  <strong className="text-[#141923]">{money(item.line_total_paise)}</strong>
                </div>
              ))}
            </div>
            <div className="flex justify-between text-sm"><span>Plan subtotal</span><strong>{money(quote.subtotal_paise)}</strong></div>
            {quote.delivery_fee_paise === 0 ? <div className="mt-2 flex justify-between text-sm"><span>Delivery fee</span><strong>text-free</strong></div> : <div className="mt-2 flex justify-between text-sm"><span>Delivery fee</span><strong>{money(quote.delivery_fee_paise)}</strong></div>}
            {quote.discount_paise > 0 ? <div className="mt-2 flex justify-between text-sm"><span>Plan discount</span><strong>− {money(quote.discount_paise)}</strong></div> : null}
            <div className="mt-3 flex justify-between border-t border-[#BAE6FD] pt-3 text-lg font-bold"><span>Total for {quote.duration_days} days</span><strong>{money(quote.total_paise)}</strong></div>
            <p className="mt-2 text-xs text-[#64748B]">From {quote.start_date} to {quote.end_date}. Per-delivery prices are frozen in your subscription record.</p>
            <div className="mt-4 border-t border-[#BAE6FD] pt-3">
              <h3 className="text-sm font-semibold text-[#141923]">Per-delivery breakdown</h3>
              <ul className="mt-2 space-y-2 text-xs text-[#475569]">
                {quote.items.map((item,index)=><li key={index} className="flex justify-between gap-3"><span>{item.product_name_snapshot} · {item.variant_name_snapshot} · {item.vendor_name_snapshot} × {item.quantity} per delivery · {quote.duration_days} deliveries</span><strong className="shrink-0">{money(item.price_per_delivery_paise * item.quantity)}</strong></li>)}
              </ul>
            </div>
            <div className="mt-4 border-t border-[#BAE6FD] pt-3">
              <h3 className="text-sm font-semibold text-[#141923]">4. Payment method</h3>
              <div className="mt-2 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] p-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <strong className="block text-[#0C4A6E]">Cash on Delivery (COD)</strong>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#0369A1]">Available now</span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                  Your subscription activates when you confirm. Pay the delivery amount to the delivery agent for each scheduled delivery. Online payment will be added after Razorpay is activated.
                </p>
              </div>
              <button type="button" onClick={createSubscription} disabled={busy || !quote} className="mt-4 min-h-12 w-full rounded-xl bg-[#141923] px-5 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
                {busy ? "Creating subscription…" : "Confirm COD subscription"}
              </button>
            </div>
          </div>
        ):null}
        {message?<p role="alert" className="mt-3 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-3 py-2 text-sm text-[#9D174D]">{message}</p>:null}
      </section>
    </div>
  );
}
