"use client";

import { useActionState, useRef, useState } from "react";
import {
  adjustInventoryStockAction,
  receiveInventoryStockAction,
  type InventoryActionState,
} from "./actions";

type Option = { id: string; label: string };
type ReceiptLine = {
  id: number;
  variantId: string;
  quantity: string;
  unitCostRupees: string;
};

const INITIAL_STATE: InventoryActionState = { success: false, message: "" };

function ActionMessage({ state }: { state: InventoryActionState }) {
  if (!state.message) return null;
  return (
    <p
      role="status"
      aria-live="polite"
      className={
        "mt-3 rounded-xl border px-3 py-2 text-sm " +
        (state.success
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-rose-200 bg-rose-50 text-rose-900")
      }
    >
      {state.message}
    </p>
  );
}

export function InventoryOperations({
  vendors,
  areas,
  variants,
  inventoryRows,
}: {
  vendors: Option[];
  areas: Option[];
  variants: Option[];
  inventoryRows: Option[];
}) {
  const [receiptState, receiptAction, receiptPending] = useActionState(
    receiveInventoryStockAction,
    INITIAL_STATE,
  );
  const [adjustmentState, adjustmentAction, adjustmentPending] = useActionState(
    adjustInventoryStockAction,
    INITIAL_STATE,
  );
  const receiptFormRef = useRef<HTMLFormElement>(null);
  const receiptKeyRef = useRef<HTMLInputElement>(null);
  const adjustmentFormRef = useRef<HTMLFormElement>(null);
  const adjustmentKeyRef = useRef<HTMLInputElement>(null);
  const [lines, setLines] = useState<ReceiptLine[]>([
    { id: 1, variantId: "", quantity: "1", unitCostRupees: "0.00" },
  ]);

  function updateLine(id: number, patch: Partial<ReceiptLine>) {
    setLines((current) =>
      current.map((line) => (line.id === id ? { ...line, ...patch } : line)),
    );
  }

  return (
    <div className="grid min-w-0 gap-5 lg:grid-cols-2">
      <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
            Procurement
          </p>
          <h2 className="mt-1 text-lg font-bold text-[#141923]">Receive stock</h2>
          <p className="mt-1 text-sm leading-6 text-[#64748B]">
            Record a real vendor delivery. Stock and its immutable movement ledger update together.
          </p>
        </div>

        <form
          ref={receiptFormRef}
          action={receiptAction}
          onSubmit={() => {
            if (receiptKeyRef.current && !receiptKeyRef.current.value) {
              receiptKeyRef.current.value = globalThis.crypto.randomUUID();
            }
          }}
          className="mt-4 grid min-w-0 gap-3"
        >
          <input ref={receiptKeyRef} type="hidden" name="idempotencyKey" defaultValue="" />
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#334155]">
            Approved vendor
            <select
              name="vendorId"
              required
              defaultValue=""
              className="min-h-11 w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#141923]"
            >
              <option value="" disabled>Select vendor</option>
              {vendors.map((vendor) => (
                <option key={vendor.id} value={vendor.id}>{vendor.label}</option>
              ))}
            </select>
          </label>

          <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#334155]">
            Service area
            <select
              name="serviceAreaId"
              required
              defaultValue=""
              className="min-h-11 w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#141923]"
            >
              <option value="" disabled>Select service area</option>
              {areas.map((area) => (
                <option key={area.id} value={area.id}>{area.label}</option>
              ))}
            </select>
          </label>

          <div className="grid gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#334155]">Received SKUs</span>
              <button
                type="button"
                onClick={() =>
                  setLines((current) => [
                    ...current,
                    {
                      id: Math.max(0, ...current.map((line) => line.id)) + 1,
                      variantId: "",
                      quantity: "1",
                      unitCostRupees: "0.00",
                    },
                  ])
                }
                disabled={lines.length >= 100}
                className="min-h-9 rounded-lg border border-[#BAE6FD] px-3 text-xs font-semibold text-[#0369A1] disabled:opacity-50"
              >
                Add SKU line
              </button>
            </div>

            {lines.map((line, index) => (
              <div key={line.id} className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#64748B]">Line {index + 1}</span>
                  {lines.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setLines((current) => current.filter((entry) => entry.id !== line.id))}
                      className="text-xs font-semibold text-[#9D174D]"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                <label className="grid min-w-0 gap-1 text-xs font-medium text-[#334155]">
                  Product / SKU
                  <select
                    name="variantId"
                    required
                    value={line.variantId}
                    onChange={(event) => updateLine(line.id, { variantId: event.target.value })}
                    className="min-h-10 w-full min-w-0 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#141923]"
                  >
                    <option value="" disabled>Select non-milk product</option>
                    {variants.map((variant) => (
                      <option key={variant.id} value={variant.id}>{variant.label}</option>
                    ))}
                  </select>
                </label>
                <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                  <label className="grid gap-1 text-xs font-medium text-[#334155]">
                    Quantity (units)
                    <input
                      name="quantity"
                      type="number"
                      min="1"
                      max="1000000"
                      step="1"
                      required
                      value={line.quantity}
                      onChange={(event) => updateLine(line.id, { quantity: event.target.value })}
                      className="min-h-10 min-w-0 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#141923]"
                    />
                  </label>
                  <label className="grid gap-1 text-xs font-medium text-[#334155]">
                    Unit cost (₹)
                    <input
                      name="unitCostRupees"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={line.unitCostRupees}
                      onChange={(event) => updateLine(line.id, { unitCostRupees: event.target.value })}
                      className="min-h-10 min-w-0 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#141923]"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>

          <label className="grid gap-1 text-xs font-semibold text-[#334155]">
            Vendor invoice / reference (optional)
            <input
              name="vendorReference"
              maxLength={120}
              className="min-h-10 rounded-xl border border-[#CBD5E1] px-3 text-sm font-normal text-[#141923]"
              placeholder="Invoice number or challan"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#334155]">
            Receipt notes (optional)
            <textarea
              name="notes"
              maxLength={500}
              rows={2}
              className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm font-normal text-[#141923]"
              placeholder="Condition, batch or receiving notes"
            />
          </label>
          <button
            type="submit"
            disabled={receiptPending || vendors.length === 0 || areas.length === 0 || variants.length === 0}
            className="min-h-11 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white hover:bg-[#0369A1] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {receiptPending ? "Recording receipt…" : "Record stock receipt"}
          </button>
          <ActionMessage state={receiptState} />
          {receiptState.success ? (
            <button
              type="button"
              onClick={() => {
                receiptFormRef.current?.reset();
                if (receiptKeyRef.current) receiptKeyRef.current.value = globalThis.crypto.randomUUID();
                setLines([{ id: 1, variantId: "", quantity: "1", unitCostRupees: "0.00" }]);
              }}
              className="min-h-10 rounded-xl border border-[#CBD5E1] px-4 text-sm font-semibold text-[#334155]"
            >
              Start another receipt
            </button>
          ) : null}
        </form>
      </section>

      <section className="min-w-0 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
            Stock control
          </p>
          <h2 className="mt-1 text-lg font-bold text-[#141923]">Adjust physical stock</h2>
          <p className="mt-1 text-sm leading-6 text-[#64748B]">
            Adjustments require a reason and are recorded in the immutable stock movement ledger.
          </p>
        </div>

        <form
          ref={adjustmentFormRef}
          action={adjustmentAction}
          onSubmit={() => {
            if (adjustmentKeyRef.current && !adjustmentKeyRef.current.value) {
              adjustmentKeyRef.current.value = globalThis.crypto.randomUUID();
            }
          }}
          className="mt-4 grid min-w-0 gap-3"
        >
          <input ref={adjustmentKeyRef} type="hidden" name="idempotencyKey" defaultValue="" />
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#334155]">
            Inventory item / service area
            <select
              name="inventoryId"
              required
              defaultValue=""
              className="min-h-11 w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#141923]"
            >
              <option value="" disabled>Select inventory row</option>
              {inventoryRows.map((row) => (
                <option key={row.id} value={row.id}>{row.label}</option>
              ))}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-xs font-semibold text-[#334155]">
            Adjustment type
            <select
              name="adjustmentType"
              required
              defaultValue="spoilage"
              className="min-h-11 w-full min-w-0 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal text-[#141923]"
            >
              <option value="spoilage">Spoilage (deduct)</option>
              <option value="damage">Damage (deduct)</option>
              <option value="stocktake_adjustment">Stocktake difference (+ / −)</option>
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#334155]">
            Quantity
            <input
              name="quantity"
              type="number"
              required
              step="1"
              className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-sm font-normal text-[#141923]"
              placeholder="Positive units; stocktake may be negative"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#334155]">
            Reason (required)
            <textarea
              name="reason"
              required
              minLength={5}
              maxLength={500}
              rows={3}
              className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm font-normal text-[#141923]"
              placeholder="Explain the physical stock difference"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#334155]">
            Evidence reference (optional)
            <input
              name="evidenceReference"
              maxLength={200}
              className="min-h-10 rounded-xl border border-[#CBD5E1] px-3 text-sm font-normal text-[#141923]"
              placeholder="Photo, report or document reference"
            />
          </label>
          <button
            type="submit"
            disabled={adjustmentPending || inventoryRows.length === 0}
            className="min-h-11 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 text-sm font-semibold text-[#9D174D] hover:bg-[#FCE7F3] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {adjustmentPending ? "Saving adjustment…" : "Record stock adjustment"}
          </button>
          <ActionMessage state={adjustmentState} />
          {adjustmentState.success ? (
            <button
              type="button"
              onClick={() => {
                adjustmentFormRef.current?.reset();
                if (adjustmentKeyRef.current) adjustmentKeyRef.current.value = globalThis.crypto.randomUUID();
              }}
              className="min-h-10 rounded-xl border border-[#CBD5E1] px-4 text-sm font-semibold text-[#334155]"
            >
              Start another adjustment
            </button>
          ) : null}
        </form>
      </section>
    </div>
  );
}
