import { MapPinned, MapPinOff, Hash } from "lucide-react";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { AdminPageHeader, AdminStat, AdminStats, AdminSection } from "@/app/admin/_components/AdminPage";
import { ServiceAreaForm } from "./ServiceAreaForms";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminServiceAreasPage() {
  const { supabase } = await requireAdmin();
  const [areaResult, pincodeResult] = await Promise.all([
    supabase
      .from("service_areas")
      .select("id,code,name,city,state,description,is_active,created_at,updated_at")
      .order("name", { ascending: true }),
    supabase
      .from("service_area_pincodes")
      .select("id,service_area_id,pincode,is_active,created_at")
      .order("pincode", { ascending: true }),
  ]);
  if (areaResult.error || pincodeResult.error) {
    console.error("[admin/service-areas] query failed", {
      areas: areaResult.error?.code,
      pincodes: pincodeResult.error?.code,
    });
    throw new Error("Unable to load service-area management data.");
  }

  const pincodesByArea = new Map<string, string[]>();
  for (const row of pincodeResult.data ?? []) {
    if (!row.is_active) continue;
    const values = pincodesByArea.get(row.service_area_id) ?? [];
    values.push(row.pincode);
    pincodesByArea.set(row.service_area_id, values);
  }
  const areas = (areaResult.data ?? []).map((area) => ({
    ...area,
    pincodes: pincodesByArea.get(area.id) ?? [],
  }));
  const activeAreas = areas.filter((area) => area.is_active).length;
  const activePincodes = (pincodeResult.data ?? []).filter((row) => row.is_active).length;

  return (
    <main className="min-h-[70vh] bg-slate-50/80 py-6 sm:py-8">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        <AdminPageHeader
          title="Service areas & pincodes"
          description="Manage customer delivery coverage. Only active areas and active pincode assignments are exposed by the public serviceability check. Changes are audited and applied through the Primary Admin workflow."
        />

        <AdminStats>
          <AdminStat label="Service areas" value={areas.length} detail="Total configured areas" icon={MapPinned} tone="slate" />
          <AdminStat label="Active areas" value={activeAreas} detail="Visible for serviceability" icon={MapPinned} tone="emerald" />
          <AdminStat label="Inactive areas" value={areas.length - activeAreas} detail="Kept for records" icon={MapPinOff} tone="amber" />
          <AdminStat label="Active pincodes" value={activePincodes} detail="Unique active assignments" icon={Hash} tone="sky" />
        </AdminStats>

        <div className="space-y-6">
          <AdminSection
            title="Add service area"
            description="Create a new delivery area with unique six-digit pincodes. Save applies atomically and is audited."
          >
            <div className="grid gap-4 xl:grid-cols-2">
              <ServiceAreaForm />
            </div>
          </AdminSection>

          <AdminSection
            title="Configured service areas"
            description="Update area details or pincode coverage. Deactivating an area hides it from customer serviceability checks without deleting historical records."
          >
            {areas.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                <p className="text-sm font-medium text-slate-900">No service areas configured yet.</p>
                <p className="mt-1 text-sm text-slate-500">Create the first service area above to enable pincode-based delivery coverage.</p>
              </div>
            ) : (
              <div className="grid gap-4 xl:grid-cols-2">
                {areas.map((row) => <ServiceAreaForm key={row.id} row={row} />)}
              </div>
            )}
          </AdminSection>
        </div>
      </div>
    </main>
  );
}
