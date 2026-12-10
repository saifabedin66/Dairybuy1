import { Clock3, CalendarClock, ShieldCheck, LockKeyhole } from "lucide-react";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { AdminPageHeader, AdminStat, AdminStats, AdminSection } from "@/app/admin/_components/AdminPage";
import { DeliverySlotForm } from "./DeliverySlotForm";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminDeliverySlotsPage() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("delivery_slots")
    .select("id,slot_code,label,start_time,end_time,order_cutoff_time,cancellation_deadline_time,is_active")
    .order("start_time", { ascending: true });
  if (error) {
    console.error("[admin/delivery-slots] query failed", { code: error.code });
    throw new Error("Unable to load delivery-slot configuration.");
  }
  const slots = data ?? [];

  return (
    <main className="min-h-[70vh] bg-slate-50/80 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <AdminPageHeader
          title="Delivery slots"
          description="View the fixed customer delivery schedule and its order/cancellation cutoffs. All times use Asia/Kolkata (IST)."
        />

        <div role="note" className="mb-6 flex gap-3 rounded-2xl border border-sky-100 bg-sky-50/70 px-4 py-3 text-sm leading-6 text-sky-950">
          <LockKeyhole aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <p><span className="font-semibold">Locked business policy:</span> Delivery windows cannot be edited, renamed, deactivated, or deleted from Admin. This restriction is also enforced by the database.</p>
        </div>

        <AdminStats>
          <AdminStat label="Configured slots" value={slots.length} detail="Fixed delivery windows" icon={Clock3} tone="slate" />
          <AdminStat label="Active slots" value={slots.filter((slot) => slot.is_active).length} detail="Customer-visible windows" icon={CalendarClock} tone="emerald" />
          <AdminStat label="Timezone" value="IST" detail="Asia/Kolkata" icon={ShieldCheck} tone="sky" />
          <AdminStat label="Configuration" value="Locked" detail="Read-only policy" icon={LockKeyhole} tone="amber" />
        </AdminStats>

        <AdminSection
          title="Fixed delivery schedule"
          description="These windows are shared by checkout, one-time orders, and subscriptions. Cutoff times are shown for operational reference."
        >
          {slots.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm font-medium text-slate-900">No delivery slots found.</p>
              <p className="mt-1 text-sm text-slate-500">Delivery slots are system-configured records; contact engineering if expected slots are missing.</p>
            </div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {slots.map((row) => <DeliverySlotForm key={row.id} row={row} />)}
            </div>
          )}
        </AdminSection>
      </div>
    </main>
  );
}
