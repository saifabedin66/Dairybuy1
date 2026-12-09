"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { updateCustomerProfileAction, type ProfileActionState } from "@/app/account/actions";

const initialState: ProfileActionState = { status: "idle", message: "" };

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#0284C7] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0369A1] disabled:cursor-wait disabled:opacity-70 sm:w-auto"
    >
      {pending ? "Saving…" : "Save changes"}
    </button>
  );
}

export function PersonalDetailsForm({
  fullName,
  phone,
}: {
  fullName: string;
  phone: string;
}) {
  const [state, formAction] = useActionState(updateCustomerProfileAction, initialState);

  return (
    <form action={formAction} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#141923]">Personal details</h2>
          <p className="mt-1 text-sm text-[#64748B]">Keep your contact information up to date.</p>
        </div>
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#F0F9FF] text-lg text-[#0284C7]">✎</span>
      </div>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold text-[#334155]">
          Full name
          <input name="full_name" required maxLength={120} defaultValue={fullName} autoComplete="name" className="min-h-12 rounded-xl border border-[#CBD5E1] px-3 text-[#141923] focus:border-[#0284C7] focus:outline-none" />
        </label>
        <label className="grid gap-1.5 text-sm font-semibold text-[#334155]">
          Phone number
          <input name="phone" type="tel" maxLength={20} defaultValue={phone} autoComplete="tel" placeholder="Add your phone number" className="min-h-12 rounded-xl border border-[#CBD5E1] px-3 text-[#141923] focus:border-[#0284C7] focus:outline-none" />
        </label>
      </div>
      <SubmitButton />
      {state.message ? (
        <p aria-live="polite" role={state.status === "error" ? "alert" : "status"} className={`mt-3 min-h-5 text-sm font-medium ${state.status === "error" ? "text-[#9D174D]" : "text-[#0369A1]"}`}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
