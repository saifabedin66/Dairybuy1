/**
 * Accept only same-origin application paths for post-auth navigation.
 * The fallback is supplied by the caller so login and signup can differ.
 */
export function safeAuthRedirectPath(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  const candidate = value.trim();
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) {
    return fallback;
  }
  try {
    const parsed = new URL(candidate, "https://dairybuy.invalid");
    if (parsed.origin !== "https://dairybuy.invalid") return fallback;
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return fallback;
  }
}
