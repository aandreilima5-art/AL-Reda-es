import "server-only";
import {cache} from "react";
import {redirect} from "next/navigation";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";

export type Member={user_id:string;institution_id:string;role:"student"|"teacher"|"manager";active:boolean;class_id:string|null;plan_id:string|null};
export type Institution={id:string;name:string;slug:string;kind:string;active:boolean;logo_url:string;banner_url:string;accent:string;welcome_title:string;welcome_text:string;contact_email:string;contract_start:string|null;contract_end:string|null;billing_mode:string;minimum_students:number;maximum_students:number|null;fixed_monthly:number;coordination_fee:number;credit_mode:"individual"|"pool";pool_essay_credits:number;pool_monitoring_credits:number;auto_release:boolean;due_day:number;contract_reference:string;internal_notes:string;share_feedback:boolean;allow_partner_themes:boolean;entry_enabled:boolean;entry_title:string;entry_description:string;entry_cta:string};
export type ClassRow={id:string;name:string;period:string;shift:string;active:boolean};
export type PlanRow={id:string;name:string;description:string;price:number;essay_credits:number;monitoring_credits:number;active:boolean};
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const getPartnerMember=cache(async(userId:string):Promise<Member|null>=>{
 const supabase=await createSupabaseServerClient();
 const {data,error}=await supabase.from("partner_members").select("user_id,institution_id,role,active,class_id,plan_id").eq("user_id",userId).maybeSingle();
 if(error){
  // Rolling deployment: old database has no institutional module yet.
  if(error.code==="42P01"||error.code==="PGRST205")return null;
  throw new Error("Não foi possível verificar o acesso institucional.");
 }
 return data as Member|null;
});
export async function requireAdmin(){
 const user=await getRequestUser(); if(!user)redirect("/login");
 const s=await createSupabaseServerClient();
 const {data}=await s.from("profiles").select("role").eq("id",user.id).single();
 if(data?.role!=="admin")redirect("/");
 return createSupabaseAdminClient();
}
export async function requirePartner(){
 const user=await getRequestUser();if(!user)redirect("/login?next=/parceria");
 const member=await getPartnerMember(user.id);if(!member)redirect("/");
 const db=createSupabaseAdminClient();
 const {data,error}=await db.from("partner_institutions").select("*").eq("id",member.institution_id).single();
 if(error||!data)throw new Error("Instituição indisponível.");
 const institution=data as Institution;
 const today=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const active=member.active&&institution.active&&(!institution.contract_start||institution.contract_start<=today)&&(!institution.contract_end||institution.contract_end>=today);
 return {db,user,member,institution,active};
}
export async function requirePartnerStudent(){
 const ctx=await requirePartner();
 if(ctx.member.role!=="student"||!ctx.active)redirect("/parceria");
 const [cls,plan]=await Promise.all([ctx.db.from("partner_classes").select("active").eq("institution_id",ctx.institution.id).eq("id",ctx.member.class_id).single(),ctx.db.from("partner_plans").select("active").eq("institution_id",ctx.institution.id).eq("id",ctx.member.plan_id).single()]);
 if(!cls.data?.active||!plan.data?.active)redirect("/parceria");
 return ctx;
}
export async function getScopedClasses(ctx:Awaited<ReturnType<typeof requirePartner>>){
 const {db,member}=ctx;
 let q=db.from("partner_classes").select("id,name,period,shift,active").eq("institution_id",member.institution_id);
 if(member.role==="teacher"){
  const {data,error}=await db.from("partner_class_teachers").select("class_id").eq("institution_id",member.institution_id).eq("teacher_id",member.user_id);
  if(error)throw new Error("Não foi possível consultar suas turmas.");
  const ids=(data||[]).map(x=>x.class_id);
  if(!ids.length)return [] as ClassRow[];
  q=q.in("id",ids);
 }else if(member.role==="student"){if(!member.class_id)return [];q=q.eq("id",member.class_id);}
 const {data,error}=await q.order("name");if(error)throw new Error("Não foi possível consultar as turmas.");
 return (data||[]) as ClassRow[];
}
export async function getScopedStudents(ctx:Awaited<ReturnType<typeof requirePartner>>,classId?:string){
 if(!ctx.active||ctx.member.role==="student")return [];
 const classes=await getScopedClasses(ctx);const ids=classes.filter(c=>c.active&&(!classId||classId===c.id)).map(c=>c.id);
 if(!ids.length)return [];
 const students:{user_id:string;class_id:string|null;plan_id:string|null;active:boolean;name:string}[]=[];
 for(let offset=0;;offset+=500){
  const {data,error}=await ctx.db.from("partner_members").select("user_id,class_id,plan_id,active,profiles!partner_members_user_id_fkey(full_name)").eq("institution_id",ctx.member.institution_id).eq("role","student").eq("active",true).in("class_id",ids).order("user_id").range(offset,offset+499);
  if(error)throw new Error("Não foi possível consultar os estudantes.");
  students.push(...(data||[]).map(s=>({...s,name:(Array.isArray(s.profiles)?s.profiles[0]:s.profiles)?.full_name||"Estudante"})));
  if(!data||data.length<500)break;
 }
 return students;
}
export function money(value:number){return Number(value).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});}
