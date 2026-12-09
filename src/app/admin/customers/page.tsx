import Link from "next/link";
import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { CustomerActivityRealtimeStatus } from "./CustomerActivityRealtimeStatus";
import { requireAdmin } from "@/lib/services/admin-authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const PAGE_SIZE = 25;
const CUSTOMER_ROLE_FILTERS = ["customer", "admin", "manager", "operations_staff", "owner"] as const;
type SearchParams = Record<string, string | string[] | undefined>;
type ProfileRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  created_at: string;
};
type ActivityRow = {
  id: string;
  user_id: string;
  event_type: string;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function eventLabel(value: string) {
  const labels: Record<string, string> = {
    sign_in: "Signed in",
    sign_out: "Signed out",
    auth_callback_completed: "Email verified / callback completed",
    product_view: "Viewed a product",
    cart_add: "Added to cart",
    cart_remove: "Removed from cart",
    vendor_selected: "Selected a milk vendor",
    checkout_started: "Started checkout",
  };
  return labels[value] ?? "Customer activity";
}

function pageHref(page: number, query: string, role: string) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (role) params.set("role", role);
  params.set("page", String(page));
  return `/admin/customers?${params.toString()}`;
}

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const rawQuery = typeof params["q"] === "string" ? params["q"] : "";
  // Restrict the search grammar before interpolating into PostgREST's .or filter.
  const query = rawQuery.replace(/[^\p{L}\p{N}\s@.+-]/gu, "").trim().slice(0, 80);
  const requestedPage = Number(typeof params["page"] === "string" ? params["page"] : "1");
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
    ? Math.min(requestedPage, 10000)
    : 1;
  const rawRole = typeof params["role"] === "string" ? params["role"] : "";
  const roleFilter = (CUSTOMER_ROLE_FILTERS as readonly string[]).includes(rawRole) ? rawRole : "";

  const { supabase } = await requireAdmin();
  const roleUsersResult = roleFilter
    ? await supabase.from("user_roles").select("user_id").eq("role", roleFilter)
    : null;
  if (roleUsersResult?.error) {
    console.error("[admin/customers] Role filter query failed:", roleUsersResult.error.message);
    throw new Error("Unable to filter customer accounts.");
  }
  const roleUserIds = (roleUsersResult?.data ?? []).map((entry) => entry.user_id);

  let profilesQuery = supabase
    .from("profiles")
    .select("id,full_name,email,phone,created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);

  if (roleFilter) {
    // A role filter is resolved through the protected role table before profiles are queried.
    // The sentinel UUID produces an empty result without relying on empty .in() semantics.
    profilesQuery = roleUserIds.length
      ? profilesQuery.in("id", roleUserIds)
      : profilesQuery.eq("id", "00000000-0000-0000-0000-000000000000");
  }
  if (query) {
    const pattern = `%${query}%`;
    profilesQuery = profilesQuery.or(
      `full_name.ilike.${pattern},email.ilike.${pattern},phone.ilike.${pattern}`,
    );
  }

  const [profilesResult, activityResult] = await Promise.all([
    profilesQuery,
    supabase
      .from("customer_activity_events")
      .select("id,user_id,event_type,entity_type,entity_id,created_at")
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  if (profilesResult.error || activityResult.error) {
    console.error("[admin/customers] Query failed:", {
      profiles: profilesResult.error?.message,
      activity: activityResult.error?.message,
    });
    throw new Error("Unable to load customer management.");
  }

  const profiles = (profilesResult.data ?? []) as ProfileRow[];
  const activities = (activityResult.data ?? []) as ActivityRow[];
  const userIds = profiles.map((profile) => profile.id);
  const activityUserIds = [...new Set(activities.map((activity) => activity.user_id))];
  const activityProfilesResult = activityUserIds.length
    ? await supabase
        .from("profiles")
        .select("id,full_name,email")
        .in("id", activityUserIds)
    : { data: [], error: null };
  if (activityProfilesResult.error) {
    throw new Error("Unable to load customer activity identities.");
  }
  const activityProfileById = new Map(
    (activityProfilesResult.data ?? []).map((profile) => [
      profile.id,
      profile.full_name || profile.email || `Customer ${profile.id.slice(0, 8)}`,
    ]),
  );
  const rolesResult = userIds.length
    ? await supabase.from("user_roles").select("user_id,role").in("user_id", userIds)
    : { data: [], error: null };
  if (rolesResult.error) throw new Error("Unable to load customer account roles.");

  const roleByUser = new Map(
    (rolesResult.data ?? []).map((entry) => [entry.user_id, entry.role]),
  );
  const latestActivityByUser = new Map<string, ActivityRow>();
  for (const activity of activities) {
    if (!latestActivityByUser.has(activity.user_id)) {
      latestActivityByUser.set(activity.user_id, activity);
    }
  }
  const total = profilesResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (page > totalPages) redirect(pageHref(totalPages, query, roleFilter));

  return (
    <main className="db-page min-h-[70vh] py-(--section-y)">
      <Container className="max-w-6xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#0284C7] uppercase">
              Dairybuy · Operations
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#141923] sm:text-4xl">
              Customer management
            </h1>
            <p className="mt-2 text-sm text-[#64748B]">
              Registered accounts, access roles and recently recorded activity
            </p>
          </div>
          <Link href="/admin" className="text-sm font-semibold text-[#0284C7] underline">
            Admin dashboard
          </Link>
        </header>

        <section aria-label="Customer summary" className="mb-6 grid gap-3 sm:grid-cols-3">
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm font-medium text-[#64748B]">Matching accounts</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{total}</p>
            <p className="mt-1 text-xs text-[#64748B]">Registered profiles in this result</p>
          </article>
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm font-medium text-[#64748B]">Recent activity events</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{activities.length}</p>
            <p className="mt-1 text-xs text-[#64748B]">Latest recorded events, across accounts</p>
          </article>
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm font-medium text-[#64748B]">Page</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{page} / {totalPages}</p>
            <p className="mt-1 text-xs text-[#64748B]">25 accounts per page</p>
          </article>
        </section>

        <form method="get" className="mb-5 flex flex-col gap-2 rounded-2xl border border-[#E2E8F0] bg-white p-4 sm:flex-row sm:flex-wrap">
          <label htmlFor="customer-search" className="sr-only">Search customers</label>
          <input
            id="customer-search"
            name="q"
            type="search"
            maxLength={80}
            defaultValue={query}
            placeholder="Search by name, email or phone"
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#CBD5E1] px-3 text-sm text-[#141923]"
          />
          <label htmlFor="customer-role-filter" className="sr-only">Filter customers by role</label>
          <select
            id="customer-role-filter"
            name="role"
            defaultValue={roleFilter}
            className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm text-[#141923]"
          >
            <option value="">All account roles</option>
            <option value="customer">Customers</option>
            <option value="admin">Admin</option>
            <option value="manager">Manager (legacy)</option>
            <option value="operations_staff">Operations staff (legacy)</option>
            <option value="owner">Owner (legacy)</option>
          </select>
          <button type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-5 text-sm font-semibold text-white hover:bg-[#0369A1]">
            Apply filters
          </button>
          {query || roleFilter ? <Link href="/admin/customers" className="inline-flex min-h-11 items-center justify-center px-3 text-sm font-semibold text-[#475569]">Clear filters</Link> : null}
        </form>

        <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <h2 className="font-bold text-[#141923]">Customer accounts</h2>
            <p className="mt-1 text-xs text-[#64748B]">Sensitive account data is limited to fields required for customer support.</p>
          </div>
          {profiles.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs uppercase tracking-wide text-[#64748B]">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Customer</th>
                    <th className="px-5 py-3 font-semibold">Phone</th>
                    <th className="px-5 py-3 font-semibold">Role</th>
                    <th className="px-5 py-3 font-semibold">Latest recorded activity</th>
                    <th className="px-5 py-3 font-semibold">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {profiles.map((profile) => {
                    const activity = latestActivityByUser.get(profile.id);
                    return (
                      <tr key={profile.id} className="align-top">
                        <td className="px-5 py-4">
                          <Link
                            href={`/admin/customers/${profile.id}`}
                            className="font-semibold text-[#0284C7] underline-offset-4 hover:underline focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
                            aria-label={`View customer: ${profile.full_name || profile.email || profile.id}`}
                          >
                            {profile.full_name || "Name not provided"}
                          </Link>
                          <p className="mt-1 break-all text-xs text-[#64748B]">{profile.email || "Email unavailable"}</p>
                          <p className="mt-1 text-xs font-semibold text-[#0284C7]">View customer details →</p>
                        </td>
                        <td className="px-5 py-4 text-[#334155]">{profile.phone || "—"}</td>
                        <td className="px-5 py-4">
                          <span className="rounded-full bg-[#F1F5F9] px-2.5 py-1 text-xs font-semibold capitalize text-[#334155]">
                            {roleByUser.get(profile.id) ?? "customer"}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          {activity ? (
                            <>
                              <p className="font-medium text-[#334155]">{eventLabel(activity.event_type)}</p>
                              <p className="mt-1 text-xs text-[#64748B]">{formatDate(activity.created_at)}</p>
                            </>
                          ) : <span className="text-xs text-[#94A3B8]">No tracked activity yet</span>}
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap text-xs text-[#64748B]">{formatDate(profile.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-12 text-center text-sm text-[#64748B]">
              {query ? "No customer accounts match this search." : "No customer profiles are available yet."}
            </p>
          )}
          <footer className="flex items-center justify-between border-t border-[#E2E8F0] px-5 py-4 text-sm">
            <span className="text-[#64748B]">Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              {page > 1 ? <Link href={pageHref(page - 1, query, roleFilter)} className="rounded-lg border border-[#CBD5E1] px-3 py-2 font-semibold text-[#334155]">Previous</Link> : null}
              {page < totalPages ? <Link href={pageHref(page + 1, query, roleFilter)} className="rounded-lg border border-[#CBD5E1] px-3 py-2 font-semibold text-[#334155]">Next</Link> : null}
            </div>
          </footer>
        </section>

        <section className="mt-7 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <h2 className="font-bold text-[#141923]">Recent customer activity</h2>
            <CustomerActivityRealtimeStatus />
            <p className="mt-1 text-xs text-[#64748B]">Authentication events are recorded now. Product, cart and checkout events appear as those workflows are instrumented.</p>
          </div>
          {activities.length ? (
            <ol className="divide-y divide-[#E2E8F0]">
              {activities.map((activity) => {
                return (
                  <li key={activity.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                    <div>
                      <p className="text-sm font-semibold text-[#334155]">{eventLabel(activity.event_type)}</p>
                      <p className="mt-1 text-xs text-[#64748B]">{activityProfileById.get(activity.user_id) ?? `Customer ${activity.user_id.slice(0, 8)}`}</p>
                    </div>
                    <time className="text-xs text-[#64748B]" dateTime={activity.created_at}>{formatDate(activity.created_at)}</time>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="px-5 py-8 text-sm text-[#64748B]">No customer activity has been recorded yet.</p>
          )}
        </section>
      </Container>
    </main>
  );
}
