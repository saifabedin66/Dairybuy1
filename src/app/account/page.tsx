import Link from "next/link";
import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { signOutAction } from "@/app/auth/actions";
import { updateCustomerProfileAction } from "@/app/account/actions";
import { AddressBook } from "@/components/account/AddressBook";
import { buttonClasses } from "@/components/ui/button";
import { isAdminOrOwner } from "@/lib/services/auth-service";
import type { UserRole } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const query = await searchParams;
  if (!isServerSupabaseConfigured()) redirect("/login?next=/account");
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect("/login?next=/account");

  const { data: profileData } = await supabase
    .from("profiles")
    .select("full_name,email,phone")
    .eq("id", user.id)
    .maybeSingle();
  const profile = profileData as {
    full_name: string | null;
    email: string | null;
    phone: string | null;
  } | null;

  const { data: rolesData } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);
  const roles = rolesData as Array<{ role: string }> | null;
  const canManageOrders = (roles ?? []).some((entry) =>
    isAdminOrOwner(entry.role as UserRole),
  );

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-3xl">
        <section className="rounded-3xl border border-[#BAE6FD] bg-[#F0F9FF]/70 p-6 shadow-soft sm:p-9">
          <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
            Your Dairybuy account
          </p>
          <h1 className="mt-2 text-3xl text-[#141923]">
            Hello, {profile?.full_name || user.email || "there"}!
          </h1>
          {query["profile"] === "updated" ? (
            <p role="status" className="mt-3 rounded-xl border border-[#BAE6FD] bg-white px-4 py-3 text-sm font-medium text-[#0369A1]">Your profile has been updated.</p>
          ) : query["profile"] === "invalid" ? (
            <p role="alert" className="mt-3 rounded-xl border border-[#FBCFE8] bg-white px-4 py-3 text-sm font-medium text-[#9D174D]">Please check your name and phone number and try again.</p>
          ) : query["profile"] === "failed" ? (
            <p role="alert" className="mt-3 rounded-xl border border-[#FBCFE8] bg-white px-4 py-3 text-sm font-medium text-[#9D174D]">We could not save your profile. Please try again.</p>
          ) : null}

          <dl className="mt-7 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:col-span-2">
              <dt className="text-xs text-[#4D596B]">Email</dt>
              <dd className="mt-1 break-all font-semibold text-[#141923]">
                {profile?.email || user.email}
              </dd>
            </div>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <dt className="text-xs text-[#4D596B]">Role</dt>
              <dd className="mt-1 font-semibold text-[#141923]">
                {(roles || []).map((r) => r.role).join(", ") || "customer"}
              </dd>
            </div>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:col-span-3">
              <dt className="text-xs text-[#4D596B]">Phone</dt>
              <dd className="mt-1 font-semibold text-[#141923]">
                {profile?.phone || "Not added yet"}
              </dd>
            </div>
          </dl>

          <form action={updateCustomerProfileAction} className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-heading text-base font-bold text-[#141923]">Edit profile</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium text-[#4D596B]">
                Full name
                <input name="full_name" required maxLength={120} defaultValue={profile?.full_name ?? ""} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-[#141923] focus:border-[#0284C7] focus:outline-none" />
              </label>
              <label className="grid gap-1.5 text-sm font-medium text-[#4D596B]">
                Phone
                <input name="phone" type="tel" maxLength={20} defaultValue={profile?.phone ?? ""} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-[#141923] focus:border-[#0284C7] focus:outline-none" />
              </label>
            </div>
            <button type="submit" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0369A1]">Save profile</button>
          </form>
          <p className="mt-6 text-sm text-[#4D596B]">
            Manage your saved addresses and review your recent orders from your account.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/account/orders"
              className={buttonClasses("primary", "no-underline")}
            >
              My orders
            </Link>
            <Link
              href="/account/subscriptions"
              className={buttonClasses("outline", "no-underline")}
            >
              My subscriptions
            </Link>
            <Link
              href="/products"
              className={buttonClasses("outline", "no-underline")}
            >
              Browse products
            </Link>
            {canManageOrders ? (
              <Link
                href="/admin/orders"
                className={buttonClasses("secondary", "no-underline")}
              >
                Order management
              </Link>
            ) : null}
            {canManageOrders ? (
              <Link
                href="/admin/subscription-deliveries"
                className={buttonClasses("secondary", "no-underline")}
              >
                Subscription deliveries
              </Link>
            ) : null}
            {canManageOrders ? (
              <Link
                href="/admin/inventory"
                className={buttonClasses("secondary", "no-underline")}
              >
                Physical inventory
              </Link>
            ) : null}
            <form action={signOutAction}>
              <button
                type="submit"
                className="min-h-11 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 py-2 text-sm font-semibold text-[#9D174D] transition-colors hover:bg-[#FBCFE8]/40"
              >
                Logout
              </button>
            </form>
          </div>
        </section>

        <AddressBook />
      </Container>
    </main>
  );
}
