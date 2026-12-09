"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";

export async function updateCustomerProfileAction(formData: FormData) {
  if (!isServerSupabaseConfigured()) redirect("/login?next=/account");
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login?next=/account");

  const fullName = String(formData.get("full_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  if (!fullName || fullName.length > 120 || phone.length > 20 || (phone && !/^[+0-9 ()-]{7,20}$/.test(phone))) {
    redirect("/account?profile=invalid");
  }

  // Contact numbers are not account identifiers: family members may share one.
  const { data, error } = await supabase
    .from("profiles")
    .update({ full_name: fullName, phone: phone || null, updated_at: new Date().toISOString() })
    .eq("id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    // Log only the database error code; never log customer contact details.
    console.error("[account.profile.update] failed", { code: error?.code ?? "PROFILE_ROW_NOT_UPDATED" });
    redirect("/account?profile=failed");
  }
  redirect("/account?profile=updated");
}
