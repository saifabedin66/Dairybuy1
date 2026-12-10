"use server";

export type DeliverySlotMutationState = { success: boolean; message: string };

/**
 * Delivery windows are a finalized business rule. Keep this server action as a
 * fail-closed compatibility guard for stale clients; it must never call the
 * database mutation RPC.
 */
export async function saveDeliverySlotAction(
  _previous: DeliverySlotMutationState,
  _form: FormData,
): Promise<DeliverySlotMutationState> {
  return {
    success: false,
    message: "Delivery slots are locked by Dairybuy policy and cannot be changed from Admin.",
  };
}
