const inFlight = new Map<string, Promise<unknown>>();

/**
 * Coalesce concurrent requests for the same public, non-user-scoped resource.
 * The underlying Next.js data cache remains responsible for persistence and
 * revalidation; this map only prevents a same-process cold-cache stampede.
 */
export function singleFlight<T>(
  key: string,
  operation: () => Promise<T>,
): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;

  const pending = Promise.resolve().then(operation);
  inFlight.set(key, pending);

  const clear = () => {
    if (inFlight.get(key) === pending) inFlight.delete(key);
  };
  void pending.then(clear, clear);

  return pending;
}
