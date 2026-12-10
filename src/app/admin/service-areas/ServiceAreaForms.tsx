"use client";

import { useActionState, useMemo, useState } from "react";
import { MapPin } from "lucide-react";
import { saveServiceAreaAction, type ServiceAreaMutationState } from "./actions";
import { StatusBadge } from "@/app/admin/_components/AdminPage";
import {
  adminHintClass,
  adminInputClass,
  CheckboxField,
  Field,
  FormStatus,
  SubmitButton,
} from "@/app/admin/_components/AdminForm";

const initial: ServiceAreaMutationState = { success: false, message: "" };

type ServiceAreaRow = {
  id: string;
  code: string;
  name: string;
  city: string;
  state: string;
  description: string | null;
  is_active: boolean;
  pincodes: string[];
};

function normalizePincodeText(value: string) {
  return value
    .split(/[\s,;]+/)
    .map((pin) => pin.trim())
    .filter(Boolean);
}

export function ServiceAreaForm({ row }: { row?: ServiceAreaRow }) {
  const [state, action] = useActionState(saveServiceAreaAction, initial);
  const [pincodeText, setPincodeText] = useState(row?.pincodes.join("\n") ?? "");
  const pincodeStats = useMemo(() => {
    const values = normalizePincodeText(pincodeText);
    const unique = new Set(values);
    const invalid = values.filter((pin) => !/^[0-9]{6}$/.test(pin));
    return { count: values.length, unique: unique.size, invalid: invalid.length };
  }, [pincodeText]);

  return (
    <form action={action} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/[0.02]">
      <div className="mb-4 flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <MapPin aria-hidden="true" size={16} />
            </span>
            <h3 className="text-base font-semibold text-slate-950">{row ? row.name : "New service area"}</h3>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-500">
            {row ? `Code: ${row.code} · ${row.pincodes.length} active pincode${row.pincodes.length === 1 ? "" : "s"}` : "Create an active coverage area and assign its pincodes."}
          </p>
        </div>
        <StatusBadge active={row?.is_active ?? true} />
      </div>

      {row ? <input type="hidden" name="id" value={row.id} /> : null}

      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Area code" hint="Lowercase letters/numbers and hyphens.">
            <input
              className={adminInputClass}
              name="code"
              defaultValue={row?.code ?? ""}
              required
              maxLength={50}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              autoCapitalize="off"
              spellCheck={false}
              placeholder="south-kolkata"
            />
          </Field>
          <Field label="Area name">
            <input className={adminInputClass} name="name" defaultValue={row?.name ?? ""} required maxLength={100} placeholder="South Kolkata" />
          </Field>
          <Field label="City">
            <input className={adminInputClass} name="city" defaultValue={row?.city ?? "Kolkata"} required maxLength={100} />
          </Field>
          <Field label="State">
            <input className={adminInputClass} name="state" defaultValue={row?.state ?? "West Bengal"} required maxLength={100} />
          </Field>
        </div>

        <Field label="Description" hint="Optional internal/customer-facing context.">
          <textarea className={adminInputClass} name="description" defaultValue={row?.description ?? ""} rows={2} maxLength={500} placeholder="Coverage notes for operations" />
        </Field>

        <Field label="Serviceable pincodes">
          <textarea
            className={`${adminInputClass} min-h-28 font-mono text-[13px]`}
            name="pincodes"
            value={pincodeText}
            onChange={(e) => setPincodeText(e.target.value)}
            rows={4}
            placeholder={"700039\n700046\n700100"}
            spellCheck={false}
            inputMode="numeric"
          />
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
            <span>{pincodeStats.count} entered</span>
            <span>{pincodeStats.unique} unique</span>
            <span className={pincodeStats.invalid > 0 ? "font-medium text-amber-700" : ""}>{pincodeStats.invalid} invalid</span>
          </div>
          <p className={adminHintClass}>One six-digit pincode per line (spaces/commas also accepted). Active pincodes cannot be assigned to another active area.</p>
        </Field>

        <CheckboxField
          name="is_active"
          defaultChecked={row?.is_active ?? true}
          label="Area is active and customer-visible"
          hint="Inactive areas are hidden from serviceability checks but existing records remain."
        />

        <FormStatus state={state} />

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-5 text-slate-500">Saved through the audited Primary Admin RPC. No direct table writes.</p>
          <SubmitButton
            idleLabel={row ? "Save service area" : "Create service area"}
            pendingLabel={row ? "Saving..." : "Creating..."}
          />
        </div>
      </div>
    </form>
  );
}
