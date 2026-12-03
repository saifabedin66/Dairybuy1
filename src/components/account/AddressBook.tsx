"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type Address = {
  id: string;
  address_type: string;
  recipient_name: string;
  phone: string;
  address_line1: string;
  address_line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
};

function createEmptyForm(initialRecipientName = "", initialPhone = "") {
  return {
    addressType: "Home",
    recipientName: initialRecipientName,
    phone: initialPhone,
    addressLine1: "",
    addressLine2: "",
    landmark: "",
    city: "Kolkata",
    state: "West Bengal",
    pincode: "",
  };
}

export function AddressBook({
  initialRecipientName = "",
  initialPhone = "",
}: {
  initialRecipientName?: string;
  initialPhone?: string;
} = {}) {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [form, setForm] = useState(() => createEmptyForm(initialRecipientName, initialPhone));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/addresses", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Unable to load addresses.");
      }
      setAddresses(payload.data.addresses as Address[]);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to load addresses.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/addresses", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok || !payload.success) {
          throw new Error(payload.error || "Unable to load addresses.");
        }
        return payload.data.addresses as Address[];
      })
      .then((nextAddresses) => {
        if (active) setAddresses(nextAddresses);
      })
      .catch((error: unknown) => {
        if (active) {
          setMessage(
            error instanceof Error ? error.message : "Unable to load addresses.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const response = await fetch(
        editingId ? "/api/addresses/" + editingId : "/api/addresses",
        {
          method: editingId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        },
      );
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Unable to save address.");
      }
      setForm(createEmptyForm(initialRecipientName, initialPhone));
      setEditingId(null);
      setMessage(editingId ? "Address updated." : "Address saved.");
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Unable to save address.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function action(id: string, kind: "default" | "delete") {
    setMessage("");
    try {
      const response = await fetch(
        kind === "default" ? `/api/addresses/${id}/default` : `/api/addresses/${id}`,
        {
          method: kind === "default" ? "POST" : "DELETE",
        },
      );
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.error || "Address action failed.");
      }
      setMessage(
        kind === "default" ? "Default address updated." : "Address deleted.",
      );
      await load();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Address action failed.",
      );
    }
  }

  return (
    <section className="mt-8 rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-soft sm:p-7">
      <h2 className="text-xl font-bold text-[#141923]">Your delivery addresses</h2>
      <p className="mt-1 text-sm text-[#4D596B]">
        Save an address in an active Dairybuy delivery area.
      </p>

      {loading ? (
        <p className="mt-4 text-sm text-[#4D596B]" role="status">
          Loading addresses…
        </p>
      ) : addresses.length === 0 ? (
        <p className="mt-4 text-sm text-[#4D596B]">No saved addresses yet.</p>
      ) : (
        <ul className="mt-4 grid gap-3">
          {addresses.map((address) => (
            <li
              key={address.id}
              className="rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/45 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-[#141923]">
                  {address.address_type} · {address.recipient_name}
                </p>
                {address.is_default ? (
                  <span className="rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#0F5132]">
                    Default
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-sm text-[#141923]">
                {address.address_line1}
                {address.address_line2 ? `, ${address.address_line2}` : ""}
                {address.landmark ? `, ${address.landmark}` : ""}
              </p>
              <p className="text-sm text-[#4D596B]">
                {address.city}, {address.state} – {address.pincode} ·{" "}
                {address.phone}
              </p>
              <div className="mt-3 flex gap-4 text-sm font-semibold">
                <button
                  type="button"
                  className="text-[#0284C7] underline"
                  onClick={() => {
                    setEditingId(address.id);
                    setForm({
                      addressType: address.address_type,
                      recipientName: address.recipient_name,
                      phone: address.phone,
                      addressLine1: address.address_line1,
                      addressLine2: address.address_line2 ?? "",
                      landmark: address.landmark ?? "",
                      city: address.city,
                      state: address.state,
                      pincode: address.pincode,
                    });
                    setMessage("");
                  }}
                >
                  Edit
                </button>
                {!address.is_default ? (
                  <button
                    type="button"
                    className="text-[#0284C7] underline"
                    onClick={() => void action(address.id, "default")}
                  >
                    Set as default
                  </button>
                ) : null}
                <button
                  type="button"
                  className="text-[#9D174D] underline"
                  onClick={() => void action(address.id, "delete")}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={submit} className="mt-6 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium text-[#141923]">
          Address label
          <select
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.addressType}
            onChange={(e) => setForm({ ...form, addressType: e.target.value })}
          >
            <option>Home</option>
            <option>Work</option>
            <option>Other</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium text-[#141923]">
          Recipient name
          <input
            required
            maxLength={120}
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.recipientName}
            onChange={(e) =>
              setForm({ ...form, recipientName: e.target.value })
            }
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-[#141923]">
          Phone
          <input
            required
            inputMode="tel"
            maxLength={16}
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-[#141923]">
          Pincode
          <input
            required
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.pincode}
            onChange={(e) => setForm({ ...form, pincode: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-[#141923] sm:col-span-2">
          Address line 1
          <input
            required
            maxLength={240}
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.addressLine1}
            onChange={(e) => setForm({ ...form, addressLine1: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-[#141923]">
          Address line 2
          <input
            maxLength={240}
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.addressLine2}
            onChange={(e) => setForm({ ...form, addressLine2: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-[#141923]">
          Landmark
          <input
            maxLength={160}
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.landmark}
            onChange={(e) => setForm({ ...form, landmark: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-[#141923]">
          City
          <input
            required
            maxLength={100}
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium text-[#141923]">
          State
          <input
            required
            maxLength={100}
            className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            value={form.state}
            onChange={(e) => setForm({ ...form, state: e.target.value })}
          />
        </label>
        <div className="flex flex-wrap gap-3 sm:col-span-2">
          <button
            disabled={saving}
            className="min-h-11 rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] disabled:opacity-60"
          >
            {saving ? "Saving…" : editingId ? "Update address" : "Save address"}
          </button>
          {editingId ? (
            <button
              type="button"
              className="min-h-11 rounded-xl border border-[#E2E8F0] bg-white px-5 py-2.5 text-sm font-semibold text-[#141923]"
              onClick={() => {
                setEditingId(null);
                setForm(createEmptyForm(initialRecipientName, initialPhone));
              }}
            >
              Cancel edit
            </button>
          ) : null}
        </div>
      </form>

      {message ? (
        <p className="mt-3 text-sm font-medium text-[#0284C7]" role="status">
          {message}
        </p>
      ) : null}
    </section>
  );
}
