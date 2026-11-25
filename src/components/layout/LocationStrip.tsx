"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, MapPin, Search, AlertCircle } from "lucide-react";

type CheckState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "serviceable"; pincode: string; message: string }
  | { status: "unserviceable"; pincode: string; message: string }
  | { status: "error"; message: string };

export function LocationStrip() {
  const [pincode, setPincode] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [state, setState] = useState<CheckState>({ status: "idle" });

  async function handleCheck(event: FormEvent) {
    event.preventDefault();
    const cleaned = pincode.trim();
    if (!/^\d{6}$/.test(cleaned)) {
      setState({
        status: "error",
        message: "Enter a valid 6-digit Kolkata pincode.",
      });
      return;
    }

    setState({ status: "loading" });
    try {
      const response = await fetch(
        `/api/service-areas/check?pincode=${encodeURIComponent(cleaned)}`,
        { cache: "no-store" },
      );
      const payload = (await response.json()) as {
        success?: boolean;
        error?: string;
        data?: {
          pincode?: string;
          isServiceable?: boolean;
          message?: string;
        };
      };

      if (!response.ok || !payload.success || !payload.data) {
        setState({
          status: "error",
          message:
            payload.error ||
            "Delivery area lookup is temporarily unavailable.",
        });
        return;
      }

      if (payload.data.isServiceable) {
        setState({
          status: "serviceable",
          pincode: payload.data.pincode ?? cleaned,
          message: payload.data.message ?? "Deliverable in your area.",
        });
      } else {
        setState({
          status: "unserviceable",
          pincode: payload.data.pincode ?? cleaned,
          message:
            payload.data.message ??
            "Outside Dairybuy current launch area.",
        });
      }
    } catch {
      setState({
        status: "error",
        message: "Unable to check pincode right now.",
      });
    }
  }

  return (
    <div className="border-b border-[#E2E8F0] bg-[#F0F9FF] text-xs text-[#141923]">
      <div className="mx-auto flex max-w-[76rem] flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-7 lg:px-10">
        <div className="flex items-center gap-2 text-[#141923]">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0284C7]" aria-hidden="true" />
          <span className="font-medium whitespace-nowrap">
            Kolkata, West Bengal
          </span>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex min-h-11 items-center px-2 font-semibold text-[#0284C7] underline-offset-2 hover:underline sm:hidden"
            aria-expanded={expanded}
          >
            {expanded ? "Hide" : "Check pincode"}
          </button>
        </div>

        <form
          onSubmit={(event) => void handleCheck(event)}
          className={`${expanded ? "flex" : "hidden"} w-full items-center gap-1.5 sm:flex sm:w-auto`}
        >
          <label htmlFor="header-pincode-check" className="sr-only">
            Check delivery pincode
          </label>
          <input
            id="header-pincode-check"
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pincode}
            onChange={(event) => setPincode(event.target.value.replace(/\D/g, ""))}
            placeholder="Pincode (e.g. 700046)"
            className="min-h-11 w-full rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs text-[#141923] placeholder:text-[#4D596B] focus:border-[#0284C7] focus:outline-none sm:w-36"
          />
          <button
            type="submit"
            disabled={state.status === "loading"}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg bg-[#0284C7] px-3 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#0369A1] disabled:opacity-60"
          >
            <Search className="h-3 w-3" aria-hidden="true" />
            <span>{state.status === "loading" ? "Checking…" : "Check"}</span>
          </button>
        </form>
      </div>

      {state.status !== "idle" && state.status !== "loading" ? (
        <div
          role="status"
          className={`border-t px-4 py-1.5 text-xs ${
            state.status === "serviceable"
              ? "border-[#BAE6FD] bg-[#ECFDF5] text-[#0F5132]"
              : "border-[#FBCFE8] bg-[#FFF5F8] text-[#9D174D]"
          }`}
        >
          <div className="mx-auto flex max-w-[76rem] items-center gap-2 sm:px-3 lg:px-6">
            {state.status === "serviceable" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="font-medium">
              {state.status === "serviceable" || state.status === "unserviceable"
                ? `${state.pincode}: ${state.message}`
                : state.message}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
