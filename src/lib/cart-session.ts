export const SYNCED_CART_USER_KEY = "dairybuy_phase4_2_synced_user_v1";
export const PENDING_CART_USER_KEY = "dairybuy_phase4_2_pending_user_v1";
export const GUEST_BAG_STORAGE_KEY = "dairybuy_phase3_guest_bag_v1";

type CartSessionStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Mark the browser snapshot as belonging to an authenticated user immediately
 * after the server confirms that identity, before any debounced network save.
 * This closes the logout-before-first-save window where another account could
 * otherwise mistake the previous account's local cart for a guest cart.
 */
export function markCartSyncPending(storage: CartSessionStorage, userId: string): void {
  storage.setItem(PENDING_CART_USER_KEY, userId);
}

export function hasCartSessionMarker(storage: CartSessionStorage): boolean {
  return storage.getItem(SYNCED_CART_USER_KEY) !== null ||
    storage.getItem(PENDING_CART_USER_KEY) !== null;
}

export function clearCartSessionMarkers(storage: CartSessionStorage): void {
  storage.removeItem(SYNCED_CART_USER_KEY);
  storage.removeItem(PENDING_CART_USER_KEY);
}

/**
 * Guest bags are mirrored into localStorage so a confirmation link opened in a
 * new tab (which starts with empty sessionStorage) can recover the selection.
 * Authenticated carts stay session-backed so different accounts in the same
 * browser never share a bag.
 */
export function readGuestBagSnapshot(storage: CartSessionStorage): string | null {
  return storage.getItem(GUEST_BAG_STORAGE_KEY);
}

export function writeGuestBagSnapshot(storage: CartSessionStorage, serialized: string): void {
  storage.setItem(GUEST_BAG_STORAGE_KEY, serialized);
}

export function clearGuestBagSnapshot(storage: CartSessionStorage): void {
  storage.removeItem(GUEST_BAG_STORAGE_KEY);
}

export function resolveStoredBagSnapshot(
  sessionSnapshot: string | null,
  guestSnapshot: string | null,
  hasAuthenticatedOwner: boolean,
): string | null {
  if (sessionSnapshot !== null) return sessionSnapshot;
  return hasAuthenticatedOwner ? null : guestSnapshot;
}

export function guestSnapshotToPersist(
  serialized: string,
  hasAuthenticatedOwner: boolean,
): string | null {
  return hasAuthenticatedOwner ? null : serialized;
}
