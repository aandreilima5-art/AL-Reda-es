import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

const GROUP_LIMIT=25;
const DISCOVERY_PAGE=250;
const SUMMARY_PAGE=500;

export type NoticeSeed={
  id:string; event_key:string|null; notification_type:string; title:string; body:string; created_at:string; email_status:string;
};
export type NotificationGroup={
  id:string; title:string; body:string; type:string; createdAt:string;
  total:number; sent:number; pending:number; failed:number; other:number; manual?:boolean;
};

export function noticeGroupKey(row:NoticeSeed) {
  // A real dispatch always has an immutable event key. Older course broadcasts
  // used one multi-row INSERT; only group exact same-message, same-time rows.
  return row.event_key ? JSON.stringify(["event",row.event_key])
    : JSON.stringify(["legacy",row.notification_type,row.created_at,row.title,row.body]);
}

const seedFields="id,event_key,notification_type,title,body,created_at,email_status";
function addStatus(group:NotificationGroup,status:string) {
  group.total++;
  if(status==="sent") group.sent++;
  else if(status==="pending") group.pending++;
  else if(status==="failed") group.failed++;
  else group.other++;
}

/** Select recent distinct dispatches, then count all their recipients, even when
 * a single broadcast spans more rows than the discovery page. */
export async function loadNotificationGroups(db:SupabaseClient) {
  const seeds=new Map<string,NoticeSeed>();
  for(let offset=0;offset<2500 && seeds.size<GROUP_LIMIT;offset+=DISCOVERY_PAGE) {
    const {data,error}=await db.from("user_notifications").select(seedFields)
      .order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+DISCOVERY_PAGE-1);
    if(error) throw error;
    const rows=(data||[]) as NoticeSeed[];
    for(const row of rows) {
      const key=noticeGroupKey(row);
      if(!seeds.has(key)) seeds.set(key,row);
      if(seeds.size===GROUP_LIMIT) break;
    }
    if(rows.length<DISCOVERY_PAGE) break;
  }
  const groups=new Map<string,NotificationGroup>();
  for(const [key,row] of seeds) groups.set(key,{id:row.id,title:row.title,body:row.body,type:row.notification_type,
    createdAt:row.created_at,manual:row.event_key?.startsWith("manual:")===true,total:0,sent:0,pending:0,failed:0,other:0});
  const eventKeys=[...seeds.values()].flatMap(r=>r.event_key?[r.event_key]:[]);
  const legacyTimes=[...new Set([...seeds.values()].filter(r=>!r.event_key).map(r=>r.created_at))];

  if(eventKeys.length) for(let offset=0;;offset+=SUMMARY_PAGE) {
    const {data,error}=await db.from("user_notifications").select("event_key,email_status").in("event_key",eventKeys)
      .order("id").range(offset,offset+SUMMARY_PAGE-1);
    if(error) throw error;
    for(const row of data||[]) {
      const group=groups.get(JSON.stringify(["event",row.event_key]));
      if(group) addStatus(group,row.email_status);
    }
    if(!data||data.length<SUMMARY_PAGE) break;
  }
  if(legacyTimes.length) for(let offset=0;;offset+=SUMMARY_PAGE) {
    const {data,error}=await db.from("user_notifications").select(seedFields).is("event_key",null).in("created_at",legacyTimes)
      .order("id").range(offset,offset+SUMMARY_PAGE-1);
    if(error) throw error;
    for(const row of (data||[]) as NoticeSeed[]) {
      const group=groups.get(noticeGroupKey(row));
      if(group) addStatus(group,row.email_status);
    }
    if(!data||data.length<SUMMARY_PAGE) break;
  }
  return [...groups.values()];
}

export type RecipientRow={
  id:string; user_id:string; email_status:string; email_error:string|null; email_sent_at:string|null;
  read_at:string|null; in_app_visible?:boolean; email_provider_id:string|null; email_attempt_count:number; email_retryable:boolean;
  email_expires_at:string|null; name:string|null; email:string|null;
};
export type RecipientPage={rows:RecipientRow[];total:number};

export const RECIPIENT_PAGE_SIZE=20;
