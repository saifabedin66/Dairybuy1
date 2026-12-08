"use server";

import { redirect } from "next/navigation";
import type { AuthState } from "@/app/auth/actions";
import {
  isAdminOrOwner,
  isPrimaryAdminEmail,
} from "@/lib/services/auth-service";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { hasExpectedAuthUser } from "@/lib/supabase/verify-session";

const deniedMessage =
  "Admin access is not enabled for this account. Please use the customer login if you are a customer.";

export async function adminSignInAction(
  _state: AuthState,
  form: FormData,
): Promise<AuthState> {
  const email = String(form.get("email") || "").trim().toLowerCase();
  const password = String(form.get("password") || "");

  if (!email || !password) {
    return { error: "Email and password are required." };
  }
  if (!isServerSupabaseConfigured()) {
    return { error: "The Admin sign-in service is temporarily unavailable." };
  }

  try {
    const supabase = await createSupabaseServerClient();

    // Admin sign-in is an isolated entry point: discard any existing customer
    // session before attempting the privileged identity check.
    await supabase.auth.signOut();

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.user) {
      return { error: "The email or password is incorrect." };
    }

    // Verify that the credential exchange was persisted in this request's
    // cookie-scoped session before checking any privileged role.
    if (!await hasExpectedAuthUser(supabase.auth, data.user.id)) {
      await supabase.auth.signOut();
      return { error: "The Admin sign-in could not be verified. Please try again." };
    }

    if (!isPrimaryAdminEmail(data.user.email)) {
      await supabase.auth.signOut();
      return { error: deniedMessage };
    }

    const { data: roles, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", data.user.id);

    if (
      roleError ||
      !(roles ?? []).some((entry) => isAdminOrOwner(entry.role))
    ) {
      await supabase.auth.signOut();
      return { error: deniedMessage };
    }
  } catch (cause) {
    console.error("[admin-auth:sign-in] request failed", {
      name: cause instanceof Error ? cause.name : "UnknownError",
      message: cause instanceof Error ? cause.message : "Non-Error exception",
    });
    return {
      error: "The Admin sign-in service is temporarily unavailable. Please try again later.",
    };
  }

  redirect("/admin");
}
