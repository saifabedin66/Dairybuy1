"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { signUpAction, type AuthState } from "@/app/auth/actions";
import { Container } from "@/components/brand/Container";
import { buttonClasses } from "@/components/ui/button";

const initial: AuthState = {};

export default function SignupPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [nextPath, setNextPath] = useState("/account");

  useEffect(() => {
    const candidate = new URLSearchParams(window.location.search).get("next");
    if (candidate?.startsWith("/") && !candidate.startsWith("//") && !candidate.includes("\\\\")) {
      setNextPath(candidate);
    }
  }, []);
  const [state, action, pending] = useActionState(signUpAction, initial);

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-lg">
        <section className="rounded-3xl border border-[#E2E8F0] bg-[#F0F9FF]/60 p-6 shadow-soft sm:p-9">
          <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
            Join Dairybuy
          </p>
          <h1 className="mt-2 text-3xl text-[#141923]">Create your account</h1>

          <form action={action} className="mt-7 space-y-5">
            <input type="hidden" name="next" value={nextPath} />
            <div>
              <label htmlFor="full_name" className="mb-2 block text-sm font-semibold text-[#141923]">
                Full name
              </label>
              <input
                id="full_name"
                name="full_name"
                autoComplete="name"
                maxLength={100}
                required
                className="min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4"
              />
            </div>

            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-semibold text-[#141923]">
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                required
                className="min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-semibold text-[#141923]">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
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
                  {showPassword ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>
              <p className="mt-1 text-xs text-[#4D596B]">Minimum 8 characters.</p>
            </div>

            {state.error ? (
              <p role="alert" className="rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 py-3 text-sm text-[#9D174D]">
                {state.error}
              </p>
            ) : null}

            {state.message ? (
              <p role="status" className="rounded-xl border border-[#BAE6FD] bg-[#ECFDF5] px-4 py-3 text-sm text-[#0F5132]">
                {state.message}
              </p>
            ) : null}

            <button disabled={pending} className={buttonClasses("primary", "w-full justify-center disabled:opacity-60")}>
              {pending ? "Creating account…" : "Create account"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#4D596B]">
            Already registered?{" "}
            <Link href={`/login?next=${encodeURIComponent(nextPath)}`} className="font-semibold text-[#0284C7] underline">
              Login
            </Link>
          </p>
        </section>
      </Container>
    </main>
  );
}
