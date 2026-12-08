import "server-only";

import { redirect } from "next/navigation";
import { isAdminOrOwner, isPrimaryAdminEmail } from "@/lib/services/auth-service";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

/** Cookie-scoped Admin lookup; never uses the Supabase service-role key. */
export async function getAdminContext() {
  if (!isServerSupabaseConfigured()) {
    return { ok: false as const, reason: "unconfigured" as const };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false as const, reason: "unauthenticated" as const };
  }

  // Defense in depth: a stale or manually provisioned Admin role must never
  // authorize any identity other than the approved primary mailbox.
  if (!isPrimaryAdminEmail(user.email)) {
    return { ok: false as const, reason: "forbidden" as const };
  }

  const { data: roles, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);

  if (roleError) {
    return { ok: false as const, reason: "role_lookup_failed" as const };
  }
  if (!(roles ?? []).some((entry) => isAdminOrOwner(entry.role))) {
    return { ok: false as const, reason: "forbidden" as const };
  }

  return { ok: true as const, supabase, user };
}

/** Protects every route nested under /admin. Mutations must re-check too. */
export async function requireAdmin() {
  const context = await getAdminContext();
  if (!context.ok) {
    if (
      context.reason === "unauthenticated" ||
      context.reason === "unconfigured"
    ) {
      redirect("/admin/login?next=%2Fadmin");
    }
    redirect("/account");
  }
  return context;
}
