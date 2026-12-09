"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import {
  isAddableBagItem,
  mergeBagItems,
  sanitizeStoredBagItems,
  type AddBagItemInput,
  type BagItem,
} from "@/lib/bag";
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
} from "@/lib/cart-session";

export type { AddBagItemInput, BagItem, BagItemKind } from "@/lib/bag";

type BagContextValue = {
  items: readonly BagItem[];
  totalCount: number;
  isAuthenticated: boolean;
  isOpen: boolean;
  openBag: () => void;
  closeBag: () => void;
  addItem: (input: AddBagItemInput) => void;
  incrementItem: (key: string) => void;
  decrementItem: (key: string) => void;
  removeItem: (key: string) => void;
  clearBag: () => void;
  flushCart: () => Promise<boolean>;
  getQuantity: (key: string) => number;
};

const STORAGE_KEY = "dairybuy_phase3_bag_v1";
const EMPTY_ITEMS: readonly BagItem[] = [];

let memoryItems: readonly BagItem[] = EMPTY_ITEMS;
let initializedFromStorage = false;
const listeners = new Set<() => void>();

function readInitialStorage(): readonly BagItem[] {
  if (typeof window === "undefined") {
    return EMPTY_ITEMS;
  }
  if (!initializedFromStorage) {
    initializedFromStorage = true;
    try {
      const hasMarker = hasCartSessionMarker(window.sessionStorage);
      const sessionSnapshot = window.sessionStorage.getItem(STORAGE_KEY);
      const raw = resolveStoredBagSnapshot(
        sessionSnapshot,
        sessionSnapshot === null && !hasMarker
          ? readGuestBagSnapshot(window.localStorage)
          : null,
        hasMarker,
      );
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        memoryItems = sanitizeStoredBagItems(parsed);
      }
    } catch {
      memoryItems = EMPTY_ITEMS;
    }
  }
  return memoryItems;
}

function writeItems(next: readonly BagItem[]) {
  memoryItems = next;
  initializedFromStorage = true;
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(next);
      window.sessionStorage.setItem(STORAGE_KEY, serialized);
      const guestSnapshot = guestSnapshotToPersist(
        serialized,
        hasCartSessionMarker(window.sessionStorage),
      );
      if (guestSnapshot === null) {
        clearGuestBagSnapshot(window.localStorage);
      } else {
        writeGuestBagSnapshot(window.localStorage, guestSnapshot);
      }
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): readonly BagItem[] {
  return readInitialStorage();
}

function getServerSnapshot(): readonly BagItem[] {
  return EMPTY_ITEMS;
}

const BagContext = createContext<BagContextValue | null>(null);

export function BagProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [remoteState, setRemoteState] = useState<{ ready: boolean; userId: string | null }>({
    ready: false,
    userId: null,
  });
  const remoteStateRef = useRef<{ ready: boolean; userId: string | null }>({
    ready: false,
    userId: null,
  });
  const localMutationRevisionRef = useRef(0);
  // Track which local mutation revision was durably saved for the current
  // account. This survives route changes while the account re-hydration is
  // temporarily pending, without borrowing another account's session marker.
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const lastSyncedMutationRevisionRef = useRef(0);
  const cartSyncTimerRef = useRef<number | null>(null);
  const inFlightCartSyncRef = useRef<Promise<void> | null>(null);

  // The server cookie session is authoritative. A 401 means guest mode; a
  // successful GET hydrates the account cart and performs a one-time guest merge.
  useEffect(() => {
    let cancelled = false;
    const mutationRevisionAtStart = localMutationRevisionRef.current;
    // A route transition can be a sign-in/sign-out redirect. Pause writes
    // until the server cookie session has been re-checked for this route.
    remoteStateRef.current = { ready: false, userId: null };

    async function hydrateAccountCart() {
      try {
        const response = await fetch("/api/cart", { cache: "no-store" });
        if (cancelled) return;
        if (response.status === 401) {
          const hadAccountMarker = hasCartSessionMarker(window.sessionStorage);
          clearCartSessionMarkers(window.sessionStorage);
          lastSyncedUserIdRef.current = null;
          lastSyncedMutationRevisionRef.current = localMutationRevisionRef.current;
          if (hadAccountMarker) {
            writeItems(EMPTY_ITEMS);
            clearGuestBagSnapshot(window.localStorage);
          }
          remoteStateRef.current = { ready: true, userId: null };
          setRemoteState({ ready: true, userId: null });
          return;
        }
        if (!response.ok) {
          remoteStateRef.current = { ready: true, userId: null };
          setRemoteState({ ready: true, userId: null });
          return;
        }

        const payload: unknown = await response.json();
        if (cancelled) return;
        if (!payload || typeof payload !== "object" || !("data" in payload)) {
          remoteStateRef.current = { ready: true, userId: null };
          setRemoteState({ ready: true, userId: null });
          return;
        }
        const data = payload.data;
        if (!data || typeof data !== "object" ||
            !("userId" in data) || typeof data.userId !== "string" ||
            !("items" in data) || !Array.isArray(data.items)) {
          remoteStateRef.current = { ready: true, userId: null };
          setRemoteState({ ready: true, userId: null });
          return;
        }

        const userId = data.userId;
        const remoteItems = data.items as BagItem[];
        const syncedUser = window.sessionStorage.getItem(SYNCED_CART_USER_KEY);
        const pendingUser = window.sessionStorage.getItem(PENDING_CART_USER_KEY);
        let nextItems: readonly BagItem[];

        if (pendingUser === userId) {
          // A failed or interrupted save takes precedence over the last
          // successful marker. Keep the local snapshot and retry it.
          if (lastSyncedUserIdRef.current !== userId) {
            lastSyncedUserIdRef.current = userId;
            lastSyncedMutationRevisionRef.current = 0;
          }
          nextItems = readInitialStorage();
        } else if (syncedUser === userId) {
          // A mutation can happen after the previous route's hydration began
          // but before this route starts its own GET. Comparing only against
          // this request's start revision misses that navigation race. Keep
          // the same account's local snapshot whenever its revision is newer
          // than the last revision we know was saved.
          const changedDuringHydration =
            localMutationRevisionRef.current !== mutationRevisionAtStart;
          const hasUnsyncedMutation =
            lastSyncedUserIdRef.current === userId
              ? localMutationRevisionRef.current > lastSyncedMutationRevisionRef.current
              : localMutationRevisionRef.current > 0;
          if (changedDuringHydration || hasUnsyncedMutation) {
            // The session marker proves this is the same account. If this
            // provider mounted during an earlier route transition, the local
            // revision may predate the current hydration request.
            if (lastSyncedUserIdRef.current !== userId) {
              lastSyncedUserIdRef.current = userId;
              lastSyncedMutationRevisionRef.current = 0;
            }
            markCartSyncPending(window.sessionStorage, userId);
            nextItems = readInitialStorage();
          } else {
            nextItems = remoteItems;
            lastSyncedUserIdRef.current = userId;
            lastSyncedMutationRevisionRef.current = localMutationRevisionRef.current;
          }
        } else if (syncedUser || pendingUser) {
          // Never merge one account's cached lines into a different account.
          nextItems = remoteItems;
          window.sessionStorage.removeItem(PENDING_CART_USER_KEY);
          window.sessionStorage.setItem(SYNCED_CART_USER_KEY, userId);
          lastSyncedUserIdRef.current = userId;
          lastSyncedMutationRevisionRef.current = localMutationRevisionRef.current;
        } else {
          // Establish ownership before enabling the debounced save effect.
          // If logout happens during its 400 ms delay, the next 401 response
          // can still identify and clear this account's local snapshot.
          markCartSyncPending(window.sessionStorage, userId);
          // Only merge the localStorage guest mirror. Another tab that already
          // completed confirmation removes that mirror, so this tab must not
          // re-merge its stale session snapshot and double the quantities.
          let hasGuestMirror = false;
          try {
            hasGuestMirror = readGuestBagSnapshot(window.localStorage) !== null;
          } catch {
            // Restricted browsing modes may deny localStorage access.
          }
          nextItems = mergeBagItems(
            hasGuestMirror ? readInitialStorage() : EMPTY_ITEMS,
            remoteItems,
          );
          lastSyncedUserIdRef.current = userId;
          lastSyncedMutationRevisionRef.current = 0;
        }

        writeItems(nextItems);
        remoteStateRef.current = { ready: true, userId };
        setRemoteState({ ready: true, userId });
      } catch {
        if (!cancelled) {
          remoteStateRef.current = { ready: true, userId: null };
          setRemoteState({ ready: true, userId: null });
        }
      }
    }

    void hydrateAccountCart();
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  // Debounced full-snapshot sync. The database RPC replaces the cart atomically
  // and derives customer_id from auth.uid(), never from browser input.
  useEffect(() => {
    const currentAuth = remoteStateRef.current;
    if (!remoteState.ready || !remoteState.userId ||
        !currentAuth.ready || currentAuth.userId !== remoteState.userId) return;
    const snapshot = items.map((item) => ({ ...item }));
    const snapshotRevision = localMutationRevisionRef.current;
    const timeout = window.setTimeout(() => {
      cartSyncTimerRef.current = null;
      const currentAuthAtSend = remoteStateRef.current;
      if (!currentAuthAtSend.ready || currentAuthAtSend.userId !== remoteState.userId) return;
      window.sessionStorage.setItem(PENDING_CART_USER_KEY, remoteState.userId as string);
      const syncPromise = (inFlightCartSyncRef.current ?? Promise.resolve())
        .catch(() => undefined)
        .then(async () => {
          const latestAuthAtSend = remoteStateRef.current;
          if (!latestAuthAtSend.ready || latestAuthAtSend.userId !== remoteState.userId) return;
          const response = await fetch("/api/cart", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            cache: "no-store",
            body: JSON.stringify({ items: snapshot }),
          });
        const currentAuthAtResponse = remoteStateRef.current;
        if (!currentAuthAtResponse.ready || currentAuthAtResponse.userId !== remoteState.userId) return;
        if (response.ok) {
          const syncedUserId = remoteState.userId as string;
          window.sessionStorage.setItem(SYNCED_CART_USER_KEY, syncedUserId);
          if (lastSyncedUserIdRef.current !== syncedUserId) {
            lastSyncedUserIdRef.current = syncedUserId;
            lastSyncedMutationRevisionRef.current = snapshotRevision;
          } else {
            lastSyncedMutationRevisionRef.current = Math.max(
              lastSyncedMutationRevisionRef.current,
              snapshotRevision,
            );
          }
          if (localMutationRevisionRef.current === snapshotRevision) {
            window.sessionStorage.removeItem(PENDING_CART_USER_KEY);
          } else {
            // A newer local edit happened while this request was in flight.
            // Keep the dirty marker so route hydration cannot discard it.
            markCartSyncPending(window.sessionStorage, syncedUserId);
          }
          const payload: unknown = await response.json().catch(() => null);
          if (payload && typeof payload === "object" && "data" in payload) {
            const data = payload.data;
            if (data && typeof data === "object" && "items" in data && Array.isArray(data.items)) {
              const authoritative = new Map<string, { unitPriceInr: number; deliveryFeeInr: number }>();
              for (const raw of data.items) {
                if (!raw || typeof raw !== "object" || !("key" in raw) ||
                    typeof raw.key !== "string" || !("unitPriceInr" in raw) ||
                    typeof raw.unitPriceInr !== "number" || !("deliveryFeeInr" in raw) ||
                    typeof raw.deliveryFeeInr !== "number") continue;
                authoritative.set(raw.key, {
                  unitPriceInr: raw.unitPriceInr,
                  deliveryFeeInr: raw.deliveryFeeInr,
                });
              }
              if (authoritative.size > 0) {
                const currentItems = readInitialStorage();
                let changed = false;
                const nextItems = currentItems.map((item) => {
                  const price = authoritative.get(item.key);
                  if (!price || (item.unitPriceInr === price.unitPriceInr &&
                      (item.deliveryFeeInr ?? 0) === price.deliveryFeeInr)) return item;
                  changed = true;
                  return { ...item, ...price };
                });
                if (changed) writeItems(nextItems);
              }
            }
          }
          return;
        }
        if (response.status === 401) {
          clearCartSessionMarkers(window.sessionStorage);
          lastSyncedUserIdRef.current = null;
          lastSyncedMutationRevisionRef.current = localMutationRevisionRef.current;
          writeItems(EMPTY_ITEMS);
          clearGuestBagSnapshot(window.localStorage);
          remoteStateRef.current = { ready: true, userId: null };
          setRemoteState({ ready: true, userId: null });
        }
        }).catch(() => {
          // Keep the local snapshot and pending marker; retry after the next change/reload.
        });
      inFlightCartSyncRef.current = syncPromise;
      void syncPromise.finally(() => {
        if (inFlightCartSyncRef.current === syncPromise) {
          inFlightCartSyncRef.current = null;
        }
      });
    }, 400);
    cartSyncTimerRef.current = timeout;
    return () => {
      window.clearTimeout(timeout);
      if (cartSyncTimerRef.current === timeout) cartSyncTimerRef.current = null;
    };
  }, [items, pathname, remoteState.ready, remoteState.userId]);

  // Preserve an authenticated local mutation across route changes. The
  // debounced PUT can be cancelled when the customer immediately navigates
  // to checkout; the pending marker makes the next route's GET hydrate keep
  // this newer local snapshot and lets the sync effect retry it.
  const markCurrentAccountCartPending = useCallback(() => {
    if (typeof window === "undefined") return;
    const currentAuth = remoteStateRef.current;
    // During a route transition the new hydration request may not yet have
    // confirmed the cookie session. The last successful sync marker still
    // identifies the same account for this browser session, so mark the local
    // edit dirty before navigation can cancel the debounce timer.
    const ownerUserId = currentAuth.ready
      ? currentAuth.userId
      : window.sessionStorage.getItem(SYNCED_CART_USER_KEY);
    if (ownerUserId) {
      markCartSyncPending(window.sessionStorage, ownerUserId);
    }
  }, []);

  const flushCart = useCallback(async (): Promise<boolean> => {
    try {
      if (cartSyncTimerRef.current !== null) {
        window.clearTimeout(cartSyncTimerRef.current);
        cartSyncTimerRef.current = null;
      }
      // Wait for an older full-snapshot PUT before writing the latest snapshot.
      await inFlightCartSyncRef.current?.catch(() => undefined);
      // The completed request may have refreshed authoritative prices and
      // triggered a new debounce; cancel it before taking the final snapshot.
      if (cartSyncTimerRef.current !== null) {
        window.clearTimeout(cartSyncTimerRef.current);
        cartSyncTimerRef.current = null;
      }
      let currentAuth = remoteStateRef.current;
      if (!currentAuth.ready) {
        const sessionResponse = await fetch("/api/cart", { cache: "no-store" });
        if (sessionResponse.status === 401) return true;
        if (!sessionResponse.ok) return false;
        const sessionPayload: unknown = await sessionResponse.json();
        if (!sessionPayload || typeof sessionPayload !== "object" ||
            !("data" in sessionPayload) || !sessionPayload.data ||
            typeof sessionPayload.data !== "object" ||
            !("userId" in sessionPayload.data) ||
            typeof sessionPayload.data.userId !== "string") return false;
        currentAuth = { ready: true, userId: sessionPayload.data.userId };
        remoteStateRef.current = currentAuth;
        setRemoteState(currentAuth);
      }
      if (!currentAuth.userId) return true;

      const ownerUserId = currentAuth.userId;
      const snapshot = readInitialStorage().map((item) => ({ ...item }));
      const snapshotRevision = localMutationRevisionRef.current;
      markCartSyncPending(window.sessionStorage, ownerUserId);
      const explicitSync = fetch("/api/cart", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ items: snapshot }),
      });
      const trackedExplicitSync = explicitSync.then(() => undefined);
      inFlightCartSyncRef.current = trackedExplicitSync;
      let response: Response;
      try {
        response = await explicitSync;
      } finally {
        if (inFlightCartSyncRef.current === trackedExplicitSync) inFlightCartSyncRef.current = null;
      }
      if (!response.ok) return false;
      const latestAuth = remoteStateRef.current;
      if (latestAuth.ready && latestAuth.userId && latestAuth.userId !== ownerUserId) return false;
      window.sessionStorage.setItem(SYNCED_CART_USER_KEY, ownerUserId);
      if (localMutationRevisionRef.current === snapshotRevision) {
        window.sessionStorage.removeItem(PENDING_CART_USER_KEY);
      } else {
        markCartSyncPending(window.sessionStorage, ownerUserId);
      }
      lastSyncedUserIdRef.current = ownerUserId;
      lastSyncedMutationRevisionRef.current = snapshotRevision;
      return true;
    } catch {
      return false;
    }
  }, []);

  const openBag = useCallback(() => setIsOpen(true), []);
  const closeBag = useCallback(() => setIsOpen(false), []);

  const addItem = useCallback((input: AddBagItemInput) => {
    if (!isAddableBagItem(input)) {
      return;
    }
    markCurrentAccountCartPending();
    localMutationRevisionRef.current += 1;
    const step = input.quantity ?? 1;
    const current = readInitialStorage();
    const existingIndex = current.findIndex((item) => item.key === input.key);
    if (existingIndex >= 0) {
      const next = current.map((item, idx) =>
        idx === existingIndex
          ? { ...item, quantity: Math.min(100, item.quantity + step) }
          : item,
      );
      writeItems(next);
    } else {
      const { quantity: _ignored, ...rest } = input;
      void _ignored;
      writeItems([...current, { ...rest, quantity: Math.min(100, step) }]);
    }
  }, [markCurrentAccountCartPending]);

  const incrementItem = useCallback((key: string) => {
    markCurrentAccountCartPending();
    localMutationRevisionRef.current += 1;
    const current = readInitialStorage();
    writeItems(
      current.map((item) =>
        item.key === key ? { ...item, quantity: Math.min(100, item.quantity + 1) } : item,
      ),
    );
  }, [markCurrentAccountCartPending]);

  const decrementItem = useCallback((key: string) => {
    markCurrentAccountCartPending();
    localMutationRevisionRef.current += 1;
    const current = readInitialStorage();
    const next: BagItem[] = [];
    for (const item of current) {
      if (item.key !== key) {
        next.push(item);
      } else if (item.quantity > 1) {
        next.push({ ...item, quantity: item.quantity - 1 });
      }
    }
    writeItems(next);
  }, [markCurrentAccountCartPending]);

  const removeItem = useCallback((key: string) => {
    markCurrentAccountCartPending();
    localMutationRevisionRef.current += 1;
    const current = readInitialStorage();
    writeItems(current.filter((item) => item.key !== key));
  }, [markCurrentAccountCartPending]);

  const clearBag = useCallback(() => {
    markCurrentAccountCartPending();
    localMutationRevisionRef.current += 1;
    writeItems(EMPTY_ITEMS);
  }, [markCurrentAccountCartPending]);

  const getQuantity = useCallback(
    (key: string) => {
      const match = items.find((item) => item.key === key);
      return match ? match.quantity : 0;
    },
    [items],
  );

  const totalCount = useMemo(
    () => items.reduce((sum, item) => sum + item.quantity, 0),
    [items],
  );

  const value = useMemo<BagContextValue>(
    () => ({
      items,
      totalCount,
      isAuthenticated: Boolean(remoteState.userId),
      isOpen,
      openBag,
      closeBag,
      addItem,
      incrementItem,
      decrementItem,
      removeItem,
      clearBag,
      flushCart,
      getQuantity,
    }),
    [
      items,
      totalCount,
      remoteState.userId,
      isOpen,
      openBag,
      closeBag,
      addItem,
      incrementItem,
      decrementItem,
      removeItem,
      clearBag,
      flushCart,
      getQuantity,
    ],
  );

  return <BagContext.Provider value={value}>{children}</BagContext.Provider>;
}

export function useBag(): BagContextValue {
  const ctx = useContext(BagContext);
  if (!ctx) {
    throw new Error("useBag must be used inside a BagProvider");
  }
  return ctx;
}
