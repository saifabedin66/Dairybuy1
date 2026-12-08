"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { adminSignInAction } from "./actions";
import type { AuthState } from "@/app/auth/actions";
import { Container } from "@/components/brand/Container";
import { buttonClasses } from "@/components/ui/button";

const initial: AuthState = {};

export default function AdminLoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [state, action, pending] = useActionState(adminSignInAction, initial);

  return (
    <main className="db-page min-h-[70vh] py-(--section-y)">
      <Container className="max-w-lg">
        <section className="rounded-3xl border border-[#BAE6FD] bg-[#F0F9FF]/70 p-6 shadow-soft sm:p-9">
          <p className="text-xs font-semibold tracking-[0.16em] text-[#0369A1] uppercase">
            Dairybuy · Restricted access
          </p>
          <h1 className="mt-2 text-3xl font-bold text-[#141923]">
            Admin sign in
          </h1>
          <p className="mt-2 text-sm leading-6 text-[#64748B]">
            This sign-in is reserved for the verified Dairybuy Primary Admin.
            Customer accounts must use the customer login.
          </p>

          <form action={action} className="mt-7 space-y-5">
            <div>
              <label htmlFor="admin-email" className="mb-2 block text-sm font-semibold text-[#141923]">
                Admin email
              </label>
              <input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="username"
                required
                className="min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="mb-2 block text-sm font-semibold text-[#141923]">
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  className="min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4 pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  className="absolute inset-y-0 right-2 inline-flex w-10 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F0F9FF] hover:text-[#0284C7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
                >
                  {showPassword ? (
                    <EyeOff className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {state.error ? (
              <p role="alert" className="rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 py-3 text-sm text-[#9D174D]">
                {state.error}
              </p>
            ) : null}

            <button
              disabled={pending}
              className={buttonClasses("primary", "w-full justify-center disabled:opacity-60")}
            >
              {pending ? "Verifying access…" : "Sign in to Admin"}
            </button>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-sm">
            <Link href="/forgot-password" className="font-semibold text-[#0284C7] underline underline-offset-2">
              Forgot password?
            </Link>
            <Link href="/login" className="font-semibold text-[#64748B] underline underline-offset-2">
              Customer login
            </Link>
          </div>
        </section>
      </Container>
    </main>
  );
}
