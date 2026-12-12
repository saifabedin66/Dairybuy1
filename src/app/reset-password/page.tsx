"use client";

import Link from "next/link";
import { useState, useActionState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { updatePasswordAction, type AuthState } from "@/app/auth/actions";
import { Container } from "@/components/brand/Container";
import { buttonClasses } from "@/components/ui/button";

const initial: AuthState = {};

export default function ResetPasswordPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [state, action, pending] = useActionState(updatePasswordAction, initial);
  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-lg">
        <section className="rounded-3xl border border-[#E2E8F0] bg-[#F0F9FF]/60 p-6 shadow-soft sm:p-9">
          <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">Account recovery</p>
          <h1 className="mt-2 text-3xl text-[#141923]">Set a new password</h1>
          <p className="mt-3 text-sm text-[#4D596B]">Choose a new password with at least 12 characters.</p>
          <form action={action} className="mt-7 space-y-5">
            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-semibold text-[#141923]">New password</label>
              <div className="relative">
                <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={12} required className="min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4 pr-12" />
                <button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute inset-y-0 right-2 inline-flex w-10 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F0F9FF] focus-visible:outline-2 focus-visible:outline-[#0284C7]">
                  {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="confirm_password" className="mb-2 block text-sm font-semibold text-[#141923]">Confirm new password</label>
              <div className="relative">
                <input id="confirm_password" name="confirm_password" type={showConfirmation ? "text" : "password"} autoComplete="new-password" minLength={12} required className="min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4 pr-12" />
                <button type="button" onClick={() => setShowConfirmation(v => !v)} aria-label={showConfirmation ? "Hide confirmation password" : "Show confirmation password"} aria-pressed={showConfirmation} className="absolute inset-y-0 right-2 inline-flex w-10 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F0F9FF] focus-visible:outline-2 focus-visible:outline-[#0284C7]">
                  {showConfirmation ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>
            </div>
            {state.error ? <p role="alert" className="rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 py-3 text-sm text-[#9D174D]">{state.error}</p> : null}
            <button disabled={pending} className={buttonClasses("primary", "w-full justify-center disabled:opacity-60")}>{pending ? "Updating…" : "Update password"}</button>
          </form>
          <p className="mt-6 text-center text-sm text-[#4D596B]"><Link href="/login" className="font-semibold text-[#0284C7] underline">Back to login</Link></p>
        </section>
      </Container>
    </main>
  );
}
