import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAdminContext: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
}));

vi.mock("@/lib/services/admin-authorization", () => ({
  getAdminContext: mocks.getAdminContext,
}));
vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

import {
  correctCashHandoverAction,
  recordCodCashCollectionAction,
  resolveCodCollectionDiscrepancyAction,
  reviewCashHandoverAction,
  reviewCodCashCollectionAction,
  submitCashHandoverAction,
} from "./actions";

const orderId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const handoverId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const collectionId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const idempotencyKey = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const rpc = vi.fn();

function form(entries: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    if (Array.isArray(value)) value.forEach((entry) => data.append(key, entry));
    else data.set(key, value);
  }
  return data;
}

async function expectRedirect(promise: Promise<unknown>, includes: string) {
  try {
    await promise;
    throw new Error("Expected the server action to redirect.");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const comparable = includes.includes("%") ? message : decodeURIComponent(message);
    expect(comparable).toContain(includes);
  }
}

describe("Admin COD cash operations actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ data: [{}], error: null });
    mocks.getAdminContext.mockResolvedValue({
      ok: true,
      user: { id: "primary-admin" },
      supabase: { rpc },
    });
  });

  it("records a collection in integer paise without capturing payment", async () => {
    await expectRedirect(recordCodCashCollectionAction(form({
      orderId,
      amountRupees: "123.45",
      receiptReference: "RCPT-32",
      collectionNotes: "Cash received at doorstep",
    })), "/admin/cod/" + orderId + "?notice=");

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("record_cod_cash_collection", {
      p_order_id: orderId,
      p_amount_collected_paise: 12345,
      p_receipt_reference: "RCPT-32",
      p_collection_notes: "Cash received at doorstep",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/cod");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/cod/" + orderId);
  });

  it("verifies exact cash through the separate audited review RPC", async () => {
    await expectRedirect(reviewCodCashCollectionAction(form({
      orderId,
      decision: "verify",
      reviewNote: "",
    })), "COD payment captured");

    expect(rpc).toHaveBeenCalledWith("review_cod_cash_collection", {
      p_order_id: orderId,
      p_decision: "verify",
      p_note: null,
    });
  });

  it("requires a reason before collection rejection", async () => {
    await expectRedirect(reviewCodCashCollectionAction(form({
      orderId,
      decision: "reject",
      reviewNote: "bad",
    })), "/admin/cod?error=");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("submits discrepancy correction using integer paise and evidence", async () => {
    await expectRedirect(resolveCodCollectionDiscrepancyAction(form({
      orderId,
      correctedAmountRupees: "100.00",
      reason: "Receipt recount confirmed",
      evidenceReference: "CCTV-32",
    })), "Discrepancy adjustment recorded");

    expect(rpc).toHaveBeenCalledWith("resolve_cod_collection_discrepancy", {
      p_order_id: orderId,
      p_corrected_amount_paise: 10000,
      p_reason: "Receipt recount confirmed",
      p_evidence_reference: "CCTV-32",
    });
  });

  it("submits a handover batch with unique collections and its idempotency key", async () => {
    await expectRedirect(submitCashHandoverAction(form({
      collectionIds: [collectionId],
      receivedAmountRupees: "50.25",
      idempotencyKey,
    })), "Cash handover submitted");

    expect(rpc).toHaveBeenCalledWith("submit_delivery_cash_handover", {
      p_collection_ids: [collectionId],
      p_received_amount_paise: 5025,
      p_idempotency_key: idempotencyKey,
    });
  });

  it("reviews a handover separately from COD payment verification", async () => {
    await expectRedirect(reviewCashHandoverAction(form({
      handoverId,
      decision: "accept",
      reviewNote: "",
    })), "Cash handover accepted");

    expect(rpc).toHaveBeenCalledWith("review_delivery_cash_handover", {
      p_handover_id: handoverId,
      p_decision: "accept",
      p_note: null,
    });
  });

  it("records handover recount corrections with evidence", async () => {
    await expectRedirect(correctCashHandoverAction(form({
      handoverId,
      correctedReceivedAmountRupees: "48.00",
      reason: "Office recount completed",
      evidenceReference: "SAFE-RECOUNT-2",
    })), "Handover recount saved");

    expect(rpc).toHaveBeenCalledWith("correct_delivery_cash_handover", {
      p_handover_id: handoverId,
      p_corrected_received_amount_paise: 4800,
      p_reason: "Office recount completed",
      p_evidence_reference: "SAFE-RECOUNT-2",
    });
  });

  it("does not expose raw database errors to the Admin UI", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "private SQL detail" } });
    await expectRedirect(recordCodCashCollectionAction(form({
      orderId,
      amountRupees: "25.00",
      receiptReference: "",
      collectionNotes: "",
    })), "cash%20values%20or%20current%20status%20are%20invalid");
    expect(mocks.redirect).toHaveBeenCalled();
  });

  it("rejects rupee amounts with more than two decimals before the RPC", async () => {
    await expectRedirect(recordCodCashCollectionAction(form({
      orderId,
      amountRupees: "25.001",
      receiptReference: "",
      collectionNotes: "",
    })), "/admin/cod?error=");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects paise values beyond the database integer range", async () => {
    await expectRedirect(recordCodCashCollectionAction(form({
      orderId,
      amountRupees: "21474836.48",
      receiptReference: "",
      collectionNotes: "",
    })), "/admin/cod?error=");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not call any cash RPC when the shared Admin guard denies access", async () => {
    mocks.getAdminContext.mockResolvedValueOnce({ ok: false, reason: "forbidden" });
    await expectRedirect(recordCodCashCollectionAction(form({
      orderId,
      amountRupees: "25.00",
      receiptReference: "",
      collectionNotes: "",
    })), "not%20authorized");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects duplicate collection IDs in a handover batch", async () => {
    await expectRedirect(submitCashHandoverAction(form({
      collectionIds: [collectionId, collectionId],
      receivedAmountRupees: "50.00",
      idempotencyKey,
    })), "/admin/cod?error=");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed handover IDs before reaching the database", async () => {
    await expectRedirect(submitCashHandoverAction(form({
      collectionIds: ["not-a-uuid"],
      receivedAmountRupees: "20.00",
      idempotencyKey,
    })), "/admin/cod?error=");
    expect(rpc).not.toHaveBeenCalled();
  });
});
