export const ADMIN_SUBSCRIPTION_DELIVERY_STATUSES = [
  "scheduled",
  "assigned",
  "out_for_delivery",
  "delivered",
  "skipped",
  "failed",
] as const;

export type AdminSubscriptionDeliveryStatus =
  (typeof ADMIN_SUBSCRIPTION_DELIVERY_STATUSES)[number];

export type AdminSubscriptionDeliveryAction = "dispatch" | "complete" | "fail";

export type AdminSubscriptionDeliveryFilters = {
  deliveryDate?: string;
  status?: AdminSubscriptionDeliveryStatus;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

export function isValidSubscriptionDeliveryId(value: string): boolean {
  return uuidPattern.test(value);
}

export function isValidSubscriptionDeliveryDate(value: string): boolean {
  if (!datePattern.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function parseAdminSubscriptionDeliveryFilters(
  params: Record<string, string | string[] | undefined>,
): AdminSubscriptionDeliveryFilters {
  const rawDate = first(params["date"]);
  const rawStatus = first(params["status"]);

  return {
    ...(rawDate && isValidSubscriptionDeliveryDate(rawDate)
      ? { deliveryDate: rawDate }
      : {}),
    ...(rawStatus &&
    ADMIN_SUBSCRIPTION_DELIVERY_STATUSES.includes(
      rawStatus as AdminSubscriptionDeliveryStatus,
    )
      ? { status: rawStatus as AdminSubscriptionDeliveryStatus }
      : {}),
  };
}

/**
 * The current database contract has no separate delivery-agent assignment UI.
 * Dispatching a scheduled delivery records the acting owner/admin as the
 * assigned staff member inside the atomic start_subscription_delivery RPC.
 */
export function getAvailableAdminSubscriptionDeliveryActions(
  status: string,
): AdminSubscriptionDeliveryAction[] {
  if (status === "scheduled" || status === "assigned") {
    return ["dispatch", "fail"];
  }
  if (status === "out_for_delivery") {
    return ["complete", "fail"];
  }
  return [];
}
