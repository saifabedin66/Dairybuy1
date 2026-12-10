"use client";

import { useState, type FormEvent, type ChangeEvent } from "react";
import { AlertCircle, CheckCircle2, MapPin, Search, XCircle } from "lucide-react";
import { Container } from "@/components/brand/Container";

type ServiceabilityResponse = {
  success?: boolean;
  data?: {
    pincode?: string;
    isServiceable?: boolean;
    serviceArea?: { name?: string; city?: string; state?: string } | null;
    message?: string;
  };
  error?: string;
};

type CheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "serviceable"; areaName: string }
  | { status: "unavailable"; message: string }
  | { status: "error"; message: string };

export function sanitizePincodeInput(value: string): string {
  return value.replace(/\\D/g, "").slice(0, 6);
}

export function ServiceabilityChecker() {
  const [pincode, setPincode] = useState("");
  const [check, setCheck] = useState<CheckState>({ status: "idle" });

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    setPincode(sanitizePincodeInput(event.target.value));
    setCheck({ status: "idle" });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pincode.length !== 6) {
      setCheck({ status: "error", message: "Please enter a valid 6-digit pincode." });
      return;
    }

    setCheck({ status: "checking" });
    try {
      const query = new URLSearchParams({ pincode });
      const response = await fetch(`/api/service-areas/check?${query.toString()}`, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const payload = (await response.json()) as ServiceabilityResponse;

      if (!response.ok || payload.success !== true || !payload.data) {
        setCheck({
          status: "error",
          message: response.status === 400
            ? "Please enter a valid 6-digit pincode."
            : "We couldn't check delivery availability right now. Please try again.",
        });
        return;
      }

      if (payload.data.isServiceable === true) {
        const areaName = payload.data.serviceArea?.name ?? "your area";
        setCheck({ status: "serviceable", areaName });
      } else {
        setCheck({
          status: "unavailable",
          message: payload.data.message ?? "Dairybuy delivery is not available at this pincode yet.",
        });
      }
    } catch {
      setCheck({
        status: "error",
        message: "We couldn't check delivery availability right now. Please try again.",
      });
    }
  }

  const isChecking = check.status === "checking";

  return (
    <section aria-labelledby="serviceability-heading" className="bg-white py-7 sm:py-9">
      <Container>
        <div className="overflow-hidden rounded-3xl border border-[#BAE6FD] bg-gradient-to-r from-[#F0F9FF] via-white to-[#FFF5F8] p-5 shadow-sm sm:p-7">
          <div className="mx-auto max-w-3xl">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="max-w-xl">
                <p className="flex items-center gap-2 text-xs font-bold tracking-[0.14em] text-[#0284C7] uppercase">
                  <MapPin className="h-4 w-4" aria-hidden="true" />
                  Delivery availability
                </p>
                <h2 id="serviceability-heading" className="mt-2 text-xl font-semibold text-[#141923] sm:text-2xl">
                  Is Dairybuy delivering to your area?
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#4D596B]">
                  Enter your 6-digit pincode to check whether your address is in our active delivery area.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="w-full sm:max-w-sm" noValidate>
                <label htmlFor="serviceability-pincode" className="mb-1.5 block text-sm font-semibold text-[#141923]">
                  Your pincode
                </label>
                <div className="flex gap-2">
                  <input
                    id="serviceability-pincode"
                    name="pincode"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={pincode}
                    onChange={handleChange}
                    placeholder="e.g. 700046"
                    aria-describedby="serviceability-result"
                    aria-invalid={check.status === "error"}
                    disabled={isChecking}
                    className="min-w-0 flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-3 text-base font-medium tracking-wider text-[#141923] outline-none transition focus:border-[#0284C7] focus:ring-2 focus:ring-[#BAE6FD] disabled:cursor-wait disabled:bg-slate-50"
                  />
                  <button
                    type="submit"
                    disabled={isChecking}
                    className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white transition hover:bg-[#0369A1] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7] disabled:cursor-wait disabled:opacity-60"
                  >
                    <Search className="h-4 w-4" aria-hidden="true" />
                    <span>{isChecking ? "Checking…" : "Check"}</span>
                  </button>
                </div>
              </form>
            </div>

            <div id="serviceability-result" className="mt-4 min-h-6" aria-live="polite" aria-atomic="true">
              {check.status === "checking" ? (
                <p className="flex items-center gap-2 text-sm text-[#0369A1]" role="status">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#BAE6FD] border-t-[#0284C7]" aria-hidden="true" />
                  Checking delivery availability…
                </p>
              ) : check.status === "serviceable" ? (
                <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800" role="status">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span><strong>Great news!</strong> Dairybuy delivers to {check.areaName}. You can continue shopping.</span>
                </p>
              ) : check.status === "unavailable" ? (
                <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-900" role="status">
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{check.message}</span>
                </p>
              ) : check.status === "error" ? (
                <p className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800" role="alert">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{check.message}</span>
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
