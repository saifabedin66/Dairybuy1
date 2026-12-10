"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

export const adminInputClass =
  "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-sky-500 focus:ring-2 focus:ring-sky-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500";
export const adminLabelClass = "grid gap-1.5 text-xs font-semibold text-slate-700";
export const adminHintClass = "text-xs leading-5 text-slate-500";

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className={adminLabelClass}>
      <span>{label}</span>
      {children}
      {hint ? <span className="font-normal text-slate-500">{hint}</span> : null}
    </label>
  );
}

export function SubmitButton({
  idleLabel,
  pendingLabel,
  className = "",
}: {
  idleLabel: string;
  pendingLabel: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`inline-flex min-h-11 items-center justify-center rounded-xl bg-sky-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-70 ${className}`.trim()}
    >
      {pending ? (
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />
          {pendingLabel}
        </span>
      ) : (
        idleLabel
      )}
    </button>
  );
}

export function FormStatus({
  state,
}: {
  state: { success: boolean; message: string };
}) {
  if (!state.message) return <div aria-live="polite" className="min-h-5" />;
  return (
    <p
      role="status"
      aria-live="polite"
      className={state.success
        ? "rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800"
        : "rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"}
    >
      {state.message}
    </p>
  );
}

export function CheckboxField({
  name,
  defaultChecked,
  label,
  hint,
}: {
  name: string;
  defaultChecked: boolean;
  label: string;
  hint?: string;
}) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-3 text-sm text-slate-700">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="mt-0.5 size-4 rounded border-slate-300 text-sky-700 focus:ring-sky-500"
      />
      <span className="min-w-0">
        <span className="block font-medium text-slate-900">{label}</span>
        {hint ? <span className="mt-0.5 block text-xs leading-5 text-slate-500">{hint}</span> : null}
      </span>
    </label>
  );
}
