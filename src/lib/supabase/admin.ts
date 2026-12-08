import "server-only";
// SERVER-ONLY: import this module exclusively from Next.js route handlers/services.
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./types";

/**
 * Server-only elevated client for authoritative catalogue/pricing reads.
 * Never import this module from a Client Component or expose its key to the browser.
 * Customer-owned cart/address/order operations must continue using the cookie-scoped client.
 */
export function createSupabaseServiceRoleClient() {
  const url = process.env["NEXT_PUBLIC_SUPABASE_URL"] || process.env["SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!url || !serviceRoleKey) {
    throw new Error("Server-side Supabase service role configuration is required for authoritative pricing.");
  }
  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
