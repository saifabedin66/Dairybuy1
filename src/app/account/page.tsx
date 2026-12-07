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

const accountLinks = [
  { href: "/account/orders", title: "My orders", description: "Track deliveries and view past orders", icon: "▤" },
  { href: "/account/subscriptions", title: "My subscriptions", description: "Manage your daily milk plans", icon: "↻" },
  { href: "/account/wallet", title: "Dairybuy wallet", description: "View approved refund credits and wallet activity", icon: "₹" },
  { href: "/products", title: "Browse products", description: "Explore fresh dairy products", icon: "◈" },
];

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const query = await searchParams;
  if (!isServerSupabaseConfigured()) redirect("/login?next=/account");
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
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

  // Keep role lookup server-side for authorization and admin navigation only.
  // Never render internal role names or permission metadata to customers.
  const { data: rolesData } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);
  const roles = rolesData as Array<{ role: string }> | null;
  const canManageOrders = (roles ?? []).some((entry) =>
    isAdminOrOwner(entry.role as UserRole),
  );

  return (
    <main className="db-page min-h-[70vh] py-8 sm:py-12">
      <Container className="max-w-4xl">
        <section className="overflow-hidden rounded-[2rem] border border-[#BAE6FD] bg-gradient-to-br from-[#F0F9FF] via-white to-[#FFF5F8] shadow-soft">
          <div className="border-b border-[#BAE6FD]/70 px-5 py-7 sm:px-9 sm:py-9">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#0284C7]">Your Dairybuy account</p>
            <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h1 className="text-3xl font-bold tracking-tight text-[#141923] sm:text-4xl">
                  Hello, {profile?.full_name || "there"}!
                </h1>
                <p className="mt-2 max-w-xl text-sm leading-6 text-[#4D596B] sm:text-base">
                  Your deliveries, subscriptions and personal details — all in one place.
                </p>
              </div>
              <span className="inline-flex w-fit items-center rounded-full border border-[#BAE6FD] bg-white/90 px-3 py-1.5 text-xs font-semibold text-[#0369A1]">
                Dairybuy customer
              </span>
            </div>
            {query["profile"] === "updated" ? (
              <p role="status" className="mt-4 rounded-xl border border-[#BAE6FD] bg-white px-4 py-3 text-sm font-medium text-[#0369A1]">Your profile has been updated.</p>
            ) : query["profile"] === "invalid" ? (
              <p role="alert" className="mt-4 rounded-xl border border-[#FBCFE8] bg-white px-4 py-3 text-sm font-medium text-[#9D174D]">Please check your name and phone number and try again.</p>
            ) : query["profile"] === "failed" ? (
              <p role="alert" className="mt-4 rounded-xl border border-[#FBCFE8] bg-white px-4 py-3 text-sm font-medium text-[#9D174D]">We could not save your profile. Please try again.</p>
            ) : null}
          </div>

          <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-7">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:col-span-2">
              <p className="text-xs font-medium text-[#64748B]">Email address</p>
              <p className="mt-1 break-all text-base font-semibold text-[#141923]">{profile?.email || user.email}</p>
            </div>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:col-span-2">
              <p className="text-xs font-medium text-[#64748B]">Phone number</p>
              <p className="mt-1 text-base font-semibold text-[#141923]">{profile?.phone || "Not added yet"}</p>
            </div>
          </div>

          <div className="px-5 pb-7 sm:px-7">
            <form action={updateCustomerProfileAction} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#141923]">Personal details</h2>
                  <p className="mt-1 text-sm text-[#64748B]">Keep your contact information up to date.</p>
                </div>
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#F0F9FF] text-lg text-[#0284C7]">✎</span>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="grid gap-1.5 text-sm font-semibold text-[#334155]">
                  Full name
                  <input name="full_name" required maxLength={120} defaultValue={profile?.full_name ?? ""} autoComplete="name" className="min-h-12 rounded-xl border border-[#CBD5E1] px-3 text-[#141923] focus:border-[#0284C7] focus:outline-none" />
                </label>
                <label className="grid gap-1.5 text-sm font-semibold text-[#334155]">
                  Phone number
                  <input name="phone" type="tel" maxLength={20} defaultValue={profile?.phone ?? ""} autoComplete="tel" placeholder="Add your phone number" className="min-h-12 rounded-xl border border-[#CBD5E1] px-3 text-[#141923] focus:border-[#0284C7] focus:outline-none" />
                </label>
              </div>
              <button type="submit" className="mt-5 inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-[#0284C7] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0369A1] sm:w-auto">Save changes</button>
            </form>
          </div>
        </section>

        <AddressBook
          initialRecipientName={profile?.full_name ?? ""}
          initialPhone={profile?.phone ?? ""}
        />

        <section className="mt-8">
          <div className="mb-4">
            <h2 className="text-xl font-bold text-[#141923]">Your Dairybuy</h2>
            <p className="mt-1 text-sm text-[#64748B]">Quick access to the things you use most.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {accountLinks.map((item) => (
              <Link key={item.href} href={item.href} className="group rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:border-[#BAE6FD] hover:shadow-pop focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]">
                <span aria-hidden="true" className="grid size-11 place-items-center rounded-xl bg-[#F0F9FF] text-xl font-semibold text-[#0284C7]">{item.icon}</span>
                <span className="mt-4 block font-bold text-[#141923]">{item.title}</span>
                <span className="mt-1 block text-sm leading-5 text-[#64748B]">{item.description}</span>
                <span className="mt-4 block text-sm font-semibold text-[#0284C7] group-hover:underline">Open section →</span>
              </Link>
            ))}
          </div>
        </section>

        {canManageOrders ? (
          <section className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-bold text-[#141923]">Management</h2>
            <p className="mt-1 text-sm text-[#64748B]">Authorized management tools.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Link href="/admin/orders" className={buttonClasses("secondary", "no-underline")}>Order management</Link>
              <Link href="/admin/subscription-deliveries" className={buttonClasses("secondary", "no-underline")}>Subscription deliveries</Link>
              <Link href="/admin/inventory" className={buttonClasses("secondary", "no-underline")}>Physical inventory</Link>
            </div>
          </section>
        ) : null}

        <div className="mt-6 flex justify-end">
          <form action={signOutAction}>
            <button type="submit" className="min-h-11 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-5 py-2.5 text-sm font-semibold text-[#9D174D] transition-colors hover:bg-[#FBCFE8]/40">Logout</button>
          </form>
        </div>
      </Container>
    </main>
  );
}
