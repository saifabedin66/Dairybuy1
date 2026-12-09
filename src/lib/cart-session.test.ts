import { describe, expect, it } from "vitest";
import {
  clearCartSessionMarkers,
  clearGuestBagSnapshot,
  guestSnapshotToPersist,
  hasCartSessionMarker,
  markCartSyncPending,
  PENDING_CART_USER_KEY,
  readGuestBagSnapshot,
  resolveStoredBagSnapshot,
  SYNCED_CART_USER_KEY,
  writeGuestBagSnapshot,
} from "./cart-session";

function createStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => { values.delete(key); },
    snapshot: () => new Map(values),
  };
}

describe("cart session ownership markers", () => {
  it("marks the authenticated owner before the debounced save can run", () => {
    const storage = createStorage();

    markCartSyncPending(storage, "customer-a");

    expect(storage.getItem(PENDING_CART_USER_KEY)).toBe("customer-a");
    expect(hasCartSessionMarker(storage)).toBe(true);
  });

  it("lets logout detect an account cart even before the first save completes", () => {
    const storage = createStorage();

    // Simulate account hydration, followed by logout inside the 400 ms debounce.
    markCartSyncPending(storage, "customer-a");

    expect(hasCartSessionMarker(storage)).toBe(true);
    clearCartSessionMarkers(storage);
    expect(hasCartSessionMarker(storage)).toBe(false);
    expect(storage.getItem(PENDING_CART_USER_KEY)).toBeNull();
    expect(storage.getItem(SYNCED_CART_USER_KEY)).toBeNull();
  });

  it("does not leave a previous account marker after switching accounts", () => {
    const storage = createStorage();
    storage.setItem(SYNCED_CART_USER_KEY, "customer-a");

    clearCartSessionMarkers(storage);
    markCartSyncPending(storage, "customer-b");

    expect(storage.getItem(SYNCED_CART_USER_KEY)).toBeNull();
    expect(storage.getItem(PENDING_CART_USER_KEY)).toBe("customer-b");
  });
});

describe("guest bag storage mirror", () => {
  it("restores a guest snapshot into a tab with empty sessionStorage", () => {
    const session = createStorage();
    const local = createStorage();
    writeGuestBagSnapshot(local, '[{"key":"catalogue:ghee"}]');

    expect(resolveStoredBagSnapshot(
      session.getItem("bag"),
      readGuestBagSnapshot(local),
      hasCartSessionMarker(session),
    )).toBe('[{"key":"catalogue:ghee"}]');
  });

  it("never resurrects a guest snapshot owned by an authenticated account", () => {
    const session = createStorage();
    const local = createStorage();
    markCartSyncPending(session, "customer-a");
    writeGuestBagSnapshot(local, '[{"key":"catalogue:ghee"}]');

    expect(resolveStoredBagSnapshot(
      session.getItem("bag"),
      readGuestBagSnapshot(local),
      hasCartSessionMarker(session),
    )).toBeNull();
  });

  it("prefers the tab-scoped session snapshot when one exists", () => {
    expect(resolveStoredBagSnapshot("[]", '[{"key":"catalogue:ghee"}]', false)).toBe("[]");
  });

  it("does not mirror an authenticated cart into localStorage", () => {
    const local = createStorage();

    const guestSnapshot = guestSnapshotToPersist('[{"key":"catalogue:ghee"}]', true);
    if (guestSnapshot === null) clearGuestBagSnapshot(local);
    else writeGuestBagSnapshot(local, guestSnapshot);

    expect(readGuestBagSnapshot(local)).toBeNull();
  });

  it("mirrors a guest cart into localStorage", () => {
    const local = createStorage();
    const serialized = '[{"key":"catalogue:ghee"}]';

    const guestSnapshot = guestSnapshotToPersist(serialized, false);
    if (guestSnapshot === null) clearGuestBagSnapshot(local);
    else writeGuestBagSnapshot(local, guestSnapshot);

    expect(readGuestBagSnapshot(local)).toBe(serialized);
  });
});
