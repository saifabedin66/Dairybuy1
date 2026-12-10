import { Clock3, LockKeyhole } from "lucide-react";
import { StatusBadge } from "@/app/admin/_components/AdminPage";

type Row = {
  id: string;
  slot_code: string;
  label: string;
  start_time: string;
  end_time: string;
  order_cutoff_time: string;
  cancellation_deadline_time: string;
  is_active: boolean;
};

function formatTime(value: string) {
  const [hours = "0", minutes = "0"] = value.slice(0, 5).split(":");
  const date = new Date(2000, 0, 1, Number(hours), Number(minutes));
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export function DeliverySlotForm({ row }: { row: Row }) {
  return (
    <article
      aria-label={`${row.label} delivery slot`}
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.02]"
    >
      <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <Clock3 aria-hidden="true" size={16} />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{row.slot_code}</p>
              <h3 className="text-base font-semibold text-slate-950">{row.label}</h3>
            </div>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">Timezone: Asia/Kolkata (IST)</p>
        </div>
        <StatusBadge active={row.is_active} />
      </div>

      <dl className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs font-medium text-slate-500">Delivery window</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums text-slate-950">
            {formatTime(row.start_time)} – {formatTime(row.end_time)}
          </dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3">
          <dt className="text-xs font-medium text-slate-500">Order cutoff</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums text-slate-950">{formatTime(row.order_cutoff_time)}</dd>
        </div>
        <div className="rounded-xl bg-slate-50 p-3 sm:col-span-2">
          <dt className="text-xs font-medium text-slate-500">Cancellation deadline</dt>
          <dd className="mt-1 text-base font-semibold tabular-nums text-slate-950">{formatTime(row.cancellation_deadline_time)}</dd>
        </div>
      </dl>

      <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs leading-5 text-slate-600">
        <LockKeyhole aria-hidden="true" className="size-4 shrink-0" />
        <span>Fixed system schedule · View only</span>
      </div>
    </article>
  );
}
