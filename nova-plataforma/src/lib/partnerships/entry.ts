import "server-only";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {partnerEntryPublished,validPartnerSlug} from "./entry-model";

type PublicEntry={id:string;name:string;slug:string;kind:string;logo_url:string;banner_url:string;accent:string;entry_title:string;entry_description:string;entry_cta:string;active:boolean;entry_enabled:boolean;contract_start:string|null;contract_end:string|null};
export async function getPublicPartnerEntry(slug:string){
 if(!validPartnerSlug(slug))return null;
 const db=createSupabaseAdminClient();
 const {data,error}=await db.from("partner_institutions").select("id,name,slug,kind,logo_url,banner_url,accent,entry_title,entry_description,entry_cta,active,entry_enabled,contract_start,contract_end").eq("slug",slug).eq("active",true).eq("entry_enabled",true).maybeSingle();
 if(error)throw Error("Não foi possível consultar o acesso institucional.");
 if(!data)return null;
 const entry=data as PublicEntry;
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 if(!partnerEntryPublished(entry,today))return null;
 // No contact, billing, student or contract details cross the public boundary.
 return {id:entry.id,name:entry.name,kind:entry.kind,logo_url:entry.logo_url,banner_url:entry.banner_url,accent:entry.accent,title:entry.entry_title,description:entry.entry_description,cta:entry.entry_cta};
}
