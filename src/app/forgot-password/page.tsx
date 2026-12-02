"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordResetAction, type AuthState } from "@/app/auth/actions";
import { Container } from "@/components/brand/Container";
import { buttonClasses } from "@/components/ui/button";

const initial: AuthState = {};

export default function ForgotPasswordPage() {
  const [state, action, pending] = useActionState(requestPasswordResetAction, initial);
  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-lg">
        <section className="rounded-3xl border border-[#E2E8F0] bg-[#F0F9FF]/60 p-6 shadow-soft sm:p-9">
          <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">Account recovery</p>
          <h1 className="mt-2 text-3xl text-[#141923]">Forgot password?</h1>
          <p className="mt-3 text-sm text-[#4D596B]">Enter the email address linked to your Dairybuy account. If an account exists, we’ll send a secure reset link.</p>
          <form action={action} className="mt-7 space-y-5">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-semibold text-[#141923]">Email</label>
              <input id="email" name="email" type="email" autoComplete="email" required className="min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4" />
            </div>
            {state.error ? <p role="alert" className="rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 py-3 text-sm text-[#9D174D]">{state.error}</p> : null}
            {state.message ? <p role="status" className="rounded-xl border border-[#BAE6FD] bg-[#ECFDF5] px-4 py-3 text-sm text-[#0F5132]">{state.message}</p> : null}
            <button disabled={pending} className={buttonClasses("primary", "w-full justify-center disabled:opacity-60")}>{pending ? "Sending…" : "Send reset link"}</button>
          </form>
          <p className="mt-6 text-center text-sm text-[#4D596B]"><Link href="/login" className="font-semibold text-[#0284C7] underline">Back to login</Link></p>
        </section>
      </Container>
    </main>
  );
}
