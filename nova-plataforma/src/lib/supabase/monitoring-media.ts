import "server-only";
import type {SupabaseClient} from "@supabase/supabase-js";
export type MediaRow={kind:string;record_id:string;side:string;path:string;name:string;mime:string;url:string|null};
export async function loadMonitoringMedia(s:SupabaseClient,kind:string,ids:string[]):Promise<MediaRow[]>{
 if(!ids.length)return [];
 const {data,error}=await s.from("monitoring_message_media").select("kind,record_id,side,path,name,mime").eq("kind",kind).in("record_id",[...new Set(ids)]);
 if(error||!data?.length)return [];
 const {data:urls}=await s.storage.from("monitoring-media").createSignedUrls(data.map(m=>m.path),3600);
 const map=new Map((urls||[]).map(u=>[u.path,u.signedUrl]));
 return data.map(m=>({...m,url:map.get(m.path)||null}));
}
export function formMedia(form:FormData){try{const data=JSON.parse(String(form.get("media")||"[]"));return Array.isArray(data)?data:[];}catch{return [];}}
