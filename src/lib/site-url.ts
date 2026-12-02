/**
 * Resolve the public origin used in email confirmation links.
 * Explicit deployment configuration wins so Hostinger preview/staging never
 * sends a customer back to the production domain. Invalid values are ignored
 * rather than allowing URL construction in auth actions to throw.
 */
export function getPublicSiteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const fallback =
    env["NODE_ENV"] === "production"
      ? "https://dairybuy.com"
      : "http://localhost:3000";

  const candidates = [env["NEXT_PUBLIC_SITE_URL"], env["PLAYWRIGHT_BASE_URL"]];

  for (const candidate of candidates) {
    if (!candidate?.trim()) continue;

    try {
      const parsed = new URL(candidate.trim());
      if (
        (parsed.protocol === "https:" || parsed.protocol === "http:") &&
        parsed.hostname
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed deployment values and try the next safe candidate.
    }
  }

  return fallback;
}
