"use client";
import {useActionState} from "react";
import {saveServiceAreaAction,type ServiceAreaMutationState} from "./actions";
const initial:ServiceAreaMutationState={success:false,message:""};
const input="min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const label="grid gap-1 text-xs font-semibold text-slate-600";
function Status({state}:{state:ServiceAreaMutationState}){return state.message?<p role="status" className={state.success?"text-xs text-emerald-700":"text-xs text-rose-700"}>{state.message}</p>:null;}
export function ServiceAreaForm({row}:{row?:{id:string;code:string;name:string;city:string;state:string;description:string|null;is_active:boolean;pincodes:string[]}}){
 const [state,action]=useActionState(saveServiceAreaAction,initial);
 return <form action={action} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
  <div className="flex items-start justify-between gap-3"><h2 className="font-semibold text-slate-950">{row?row.name:"Add service area"}</h2><span className={row?.is_active??true?"rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800":"rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600"}>{row?(row.is_active?"Active":"Inactive"):"New"}</span></div>
  {row?<input type="hidden" name="id" value={row.id}/>:null}
  <div className="grid gap-3 sm:grid-cols-2">
   <label className={label}>Area code<input className={input} name="code" defaultValue={row?.code??""} required maxLength={50} pattern="[a-z0-9]+(-[a-z0-9]+)*"/></label>
   <label className={label}>Area name<input className={input} name="name" defaultValue={row?.name??""} required maxLength={100}/></label>
   <label className={label}>City<input className={input} name="city" defaultValue={row?.city??"Kolkata"} required maxLength={100}/></label>
   <label className={label}>State<input className={input} name="state" defaultValue={row?.state??"West Bengal"} required maxLength={100}/></label>
  </div>
  <label className={label}>Description<textarea className={input} name="description" defaultValue={row?.description??""} rows={2} maxLength={500}/></label>
  <label className={label}>Serviceable pincodes<textarea className={input} name="pincodes" defaultValue={row?.pincodes.join("\\n")??""} rows={3} placeholder={"700039\\n700046\\n700100"}/></label>
  <p className="text-xs leading-5 text-slate-500">Enter one six-digit pincode per line, or separate pincodes with spaces or commas. Pincodes assigned to another active area cannot be reused.</p>
  <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" name="is_active" defaultChecked={row?.is_active??true}/>Area is active and customer-visible</label>
  <Status state={state}/><button type="submit" className="min-h-10 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">{row?"Save service area":"Create service area"}</button>
 </form>;
}
