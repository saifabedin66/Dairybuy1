"use server";

import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";

export type ProfileActionState = {
  status: "idle" | "success" | "error";
  message: string;
};

export async function updateCustomerProfileAction(
  _previousState: ProfileActionState,
  formData: FormData,
): Promise<ProfileActionState> {
  if (!isServerSupabaseConfigured()) {
    return { status: "error", message: "Account service is unavailable. Please try again shortly." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { status: "error", message: "Your session has expired. Please sign in again." };
  }

  const fullName = String(formData.get("full_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  if (!fullName || fullName.length > 120 || phone.length > 20 || (phone && !/^[+0-9 ()-]{7,20}$/.test(phone))) {
    return { status: "error", message: "Please check your name and phone number and try again." };
  }

  const { data, error } = await supabase
    .from("profiles")
    .update({ full_name: fullName, phone: phone || null, updated_at: new Date().toISOString() })
    .eq("id", user.id)
    .select("id")
    .maybeSingle();

  if (error || !data) {
    console.error("[account.profile.update] failed", { code: error?.code ?? "PROFILE_ROW_NOT_UPDATED" });
    return { status: "error", message: "We couldn't save your details. Please try again." };
  }

  return { status: "success", message: "Your profile has been updated." };
}
