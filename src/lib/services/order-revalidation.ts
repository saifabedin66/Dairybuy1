import { revalidatePath } from "next/cache";

export function revalidateAdminOrderSurfaces(orderId?: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/orders");
  if (orderId) revalidatePath(`/admin/orders/${orderId}`);
}

export function revalidateCustomerOrderSurfaces(orderId?: string) {
  revalidatePath("/account/orders");
  if (orderId) revalidatePath(`/orders/${orderId}`);
}
