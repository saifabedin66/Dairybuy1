import {Container} from "@/components/brand/Container";
import {requireAdmin} from "@/lib/services/admin-authorization";
import {ServiceAreaForm} from "./ServiceAreaForms";
export const dynamic="force-dynamic";export const revalidate=0;
export default async function AdminServiceAreasPage(){
 const {supabase}=await requireAdmin();
 const [areaResult,pincodeResult]=await Promise.all([
  supabase.from("service_areas").select("id,code,name,city,state,description,is_active,created_at,updated_at").order("name",{ascending:true}),
  supabase.from("service_area_pincodes").select("id,service_area_id,pincode,is_active,created_at").order("pincode",{ascending:true})
 ]);
 if(areaResult.error||pincodeResult.error){console.error("[admin/service-areas] query failed",{areas:areaResult.error?.code,pincodes:pincodeResult.error?.code});throw new Error("Unable to load service-area management data.");}
 const pincodesByArea=new Map<string,string[]>();
 for(const row of pincodeResult.data??[]){if(!row.is_active)continue;const values=pincodesByArea.get(row.service_area_id)??[];values.push(row.pincode);pincodesByArea.set(row.service_area_id,values);}
 const areas=(areaResult.data??[]).map(area=>({...area,pincodes:pincodesByArea.get(area.id)??[]}));
 const activePincodes=(pincodeResult.data??[]).filter(row=>row.is_active).length;
 return <main className="min-h-[70vh] bg-slate-50 py-8"><Container className="max-w-7xl">
  <header className="mb-7"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Dairybuy · Primary Admin</p><h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Service areas &amp; pincodes</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Manage customer delivery coverage. Only active areas and active pincode assignments are exposed by the public serviceability check.</p></header>
  <section className="mb-7 grid grid-cols-2 gap-3 sm:grid-cols-3">
   <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Service areas</p><p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{areas.length}</p></div>
   <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Active areas</p><p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{areas.filter(area=>area.is_active).length}</p></div>
   <div className="col-span-2 rounded-xl border border-slate-200 bg-white p-4 sm:col-span-1"><p className="text-xs text-slate-500">Active pincodes</p><p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{activePincodes}</p></div>
  </section>
  <section className="grid gap-4 xl:grid-cols-2"><ServiceAreaForm/>{areas.map(row=><ServiceAreaForm key={row.id} row={row}/>)}</section>
 </Container></main>;
}
