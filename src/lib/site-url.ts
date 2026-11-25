/**
 * Resolve the public origin used in email confirmation links.
 * Explicit deployment configuration wins so Hostinger preview/staging never
 * sends a customer back to the production domain.
 */
export function getPublicSiteUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured =
    env["NEXT_PUBLIC_SITE_URL"] ||
    env["PLAYWRIGHT_BASE_URL"] ||
    (env["NODE_ENV"] === "production"
      ? "https://dairybuy.com"
      : "http://localhost:3000");

  return configured.replace(/\/+$/, "");
}
