"use server";
import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/services/admin-authorization";
export type ServiceAreaMutationState={success:boolean;message:string};
function value(form:FormData,key:string):string{return String(form.get(key)??"").trim();}
function checked(form:FormData,key:string):boolean{const raw=value(form,key).toLowerCase();return raw==="on"||raw==="true"||raw==="1";}
export async function saveServiceAreaAction(_previous:ServiceAreaMutationState,form:FormData):Promise<ServiceAreaMutationState>{
 const id=value(form,"id"),code=value(form,"code").toLowerCase(),name=value(form,"name"),city=value(form,"city"),state=value(form,"state"),description=value(form,"description"),isActive=checked(form,"is_active");
 const parsedPincodes=value(form,"pincodes").split(/[\s,;]+/).map(pin=>pin.trim()).filter(Boolean);\n const pincodes=[...new Set(parsedPincodes)].sort();
 if((id&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code)||code.length>50||name.length<2||name.length>100||city.length<2||city.length>100||state.length<2||state.length>100||description.length>500||parsedPincodes.length!==pincodes.length||pincodes.length>100||(isActive&&pincodes.length===0)||pincodes.some(pin=>!/^[0-9]{6}$/.test(pin))){
  return {success:false,message:"Check the area details and enter unique six-digit pincodes. Active areas need at least one pincode."};
 }
 const context=await getAdminContext();
 if(!context.ok)return {success:false,message:context.reason==="unauthenticated"?"Your Admin session has expired. Sign in again.":"Only the verified primary Dairybuy Admin can make this change."};
 const {data,error}=await context.supabase.rpc("admin_save_service_area",{p_operation:id?"update":"create",p_area_id:id||null,p_code:code,p_name:name,p_city:city,p_state:state,p_description:description||null,p_is_active:isActive,p_pincodes:pincodes});
 if(error||!data){
  console.error("[admin/service-areas] save failed",{code:error?.code??"UNKNOWN",operation:id?"update":"create"});
  if(error?.code==="23505")return {success:false,message:"That area code or one of those pincodes is already assigned. Review the existing service areas."};
  if(error?.code==="42501")return {success:false,message:"Only the verified primary Dairybuy Admin can make this change."};
  if(error?.code==="22023")return {success:false,message:"The service-area details or pincode list are invalid."};
  return {success:false,message:"The service area could not be saved. Refresh and try again."};
 }
 revalidatePath("/admin/service-areas");revalidatePath("/admin");revalidatePath("/api/service-areas/check");revalidatePath("/account");revalidatePath("/checkout");
 return {success:true,message:"Service area saved successfully."};
}
