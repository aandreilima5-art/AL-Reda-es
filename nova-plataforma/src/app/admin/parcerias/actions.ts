"use server";
import {revalidatePath} from "next/cache";
import {redirect,unstable_rethrow} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {uploadDesignImage} from "@/lib/platform-design-upload";
import {requireAdmin,UUID} from "@/lib/partnerships/server";
const str=(f:FormData,k:string,max=5000)=>{const v=String(f.get(k)||"").trim();if(v.length>max)throw Error("Campo muito longo: "+k);return v};
const id=(f:FormData,k:string,optional=false)=>{const v=str(f,k,36);if(optional&&!v)return null;if(!UUID.test(v))throw Error("Identificador inválido.");return v};
const num=(f:FormData,k:string,min=0,max=1000000,int=false)=>{const v=Number(str(f,k));if(!Number.isFinite(v)||v<min||v>max||(int&&!Number.isInteger(v)))throw Error("Valor inválido: "+k);return v};
const flag=(f:FormData,k:string)=>f.get(k)==="on";
const date=(f:FormData,k:string)=>{const v=str(f,k,10);if(v&&!/^\d{4}-\d{2}-\d{2}$/.test(v))throw Error("Data inválida.");return v||null};
const url=(f:FormData,k:string)=>{const v=str(f,k,2000);if(!v)return "";const parsed=new URL(v);if(parsed.protocol!=="https:"||parsed.username||parsed.password)throw Error("Use uma URL HTTPS válida.");return parsed.toString()};
const currentPeriod=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Recife",year:"numeric",month:"2-digit"}).format(new Date())+"-01";
export async function savePartnership(form:FormData){
 const db=await requireAdmin();
 const operation=str(form,"operation",40);
 let institutionId=id(form,"institution_id",true), target=institutionId?"/admin/parcerias/"+institutionId:"/admin/parcerias";
 const tabByOperation:Record<string,string>={entry:"entry",appearance:"entry",plan:"plans",class:"classes",teacher:"classes",remove_teacher:"classes",member:"people",link:"people",invite:"people",bulk_invite:"people",revoke_invite:"people",theme:"themes",invoice:"finance",release:"finance",allocate:"finance",preset:"plans"};
 let success="Alterações salvas.";
 try{
  if(operation==="institution"){
   const values={name:str(form,"name",180),slug:str(form,"slug",100),kind:str(form,"kind",20),active:flag(form,"active"),logo_url:url(form,"logo_url"),banner_url:url(form,"banner_url"),accent:str(form,"accent",7)||"#174638",welcome_title:str(form,"welcome_title",180),welcome_text:str(form,"welcome_text",2500),contact_email:str(form,"contact_email",254),contract_start:date(form,"contract_start"),contract_end:date(form,"contract_end"),billing_mode:str(form,"billing_mode",25)||"per_student",minimum_students:num(form,"minimum_students",0,100000,true),maximum_students:str(form,"maximum_students")?num(form,"maximum_students",1,100000,true):null,fixed_monthly:num(form,"fixed_monthly"),coordination_fee:num(form,"coordination_fee"),credit_mode:str(form,"credit_mode",15)||"individual",pool_essay_credits:num(form,"pool_essay_credits",0,100000,true),pool_monitoring_credits:num(form,"pool_monitoring_credits",0,100000,true),auto_release:flag(form,"auto_release"),due_day:str(form,"due_day")?num(form,"due_day",1,28,true):5,contract_reference:str(form,"contract_reference"),internal_notes:str(form,"internal_notes"),share_feedback:flag(form,"share_feedback"),allow_partner_themes:flag(form,"allow_partner_themes")};
   const storage=await createSupabaseServerClient();
   for(const key of ["logo","banner"] as const){
    const path=await uploadDesignImage(storage,form.get(key+"_image"),"partners");
    if(path)values[key==="logo"?"logo_url":"banner_url"]=storage.storage.from("platform-design").getPublicUrl(path).data.publicUrl;
   }
   const {data,error}=institutionId?await db.from("partner_institutions").update(values).eq("id",institutionId).select("id").single():await db.from("partner_institutions").insert(values).select("id").single();
   if(error)throw Error(error.message);
   institutionId=data.id;target="/admin/parcerias/"+institutionId;
  }else{
   if(!institutionId)throw Error("Selecione uma instituição.");
   const {data:institution,error}=await db.from("partner_institutions").select("id,maximum_students").eq("id",institutionId).single();if(error||!institution)throw Error("Instituição não encontrada.");
   if(operation==="appearance"){
    const accent=str(form,"accent",7);
    if(!/^#[0-9a-f]{6}$/i.test(accent))throw Error("Selecione uma cor válida.");
    const values={logo_url:url(form,"logo_url"),banner_url:url(form,"banner_url"),accent,welcome_title:str(form,"welcome_title",180),welcome_text:str(form,"welcome_text",2500),contact_email:str(form,"contact_email",254)};
    const storage=await createSupabaseServerClient();
    for(const key of ["logo","banner"] as const){
     const path=await uploadDesignImage(storage,form.get(key+"_image"),"partners");
     if(path)values[key==="logo"?"logo_url":"banner_url"]=storage.storage.from("platform-design").getPublicUrl(path).data.publicUrl;
    }
    const {error}=await db.from("partner_institutions").update(values).eq("id",institutionId).select("id").single();
    if(error)throw Error(error.message);success="Identidade visual atualizada.";
   }else if(operation==="entry"){
    const {error}=await db.from("partner_institutions").update({entry_enabled:flag(form,"entry_enabled"),entry_title:str(form,"entry_title",180),entry_description:str(form,"entry_description",2000),entry_cta:str(form,"entry_cta",80)||"Entrar no portal"}).eq("id",institutionId).select("id").single();
    if(error)throw Error(error.message);success="Página de entrada atualizada.";
   }else if(operation==="plan"||operation==="class"||operation==="theme"||operation==="invoice"){
    const rowId=id(form,"row_id",true);
    let table:string;let values:Record<string,unknown>;
    if(operation==="plan"){table="partner_plans";values={name:str(form,"name",120),description:str(form,"description"),price:num(form,"price"),essay_credits:num(form,"essay_credits",0,500,true),monitoring_credits:num(form,"monitoring_credits",0,500,true),active:flag(form,"active")};}
    else if(operation==="class"){table="partner_classes";values={name:str(form,"name",120),period:str(form,"period",120),shift:str(form,"shift",120),active:flag(form,"active")};}
    else if(operation==="theme"){table="partner_themes";values={title:str(form,"title",160),kind:str(form,"kind",20)||"theme",description:str(form,"description"),class_id:id(form,"class_id",true),due_date:date(form,"due_date"),active:flag(form,"active")};}
    else{table="partner_invoices";const status=str(form,"status",20);values={period:date(form,"period"),amount:num(form,"amount"),status,due_date:date(form,"due_date"),paid_at:status==="paid"?date(form,"paid_at"):null,notes:str(form,"notes")};if(status==="paid"&&!values.paid_at)throw Error("Informe a data do pagamento.");}
    const r=rowId?await db.from(table).update(values).eq("id",rowId).eq("institution_id",institutionId).select("id").single():await db.from(table).insert({...values,institution_id:institutionId}).select("id").single();
    if(r.error)throw Error(r.error.message);
   }else if(operation==="invite"||operation==="bulk_invite"){
    const role=str(form,"role",20);
    const emails=[...new Set(str(form,operation==="invite"?"email":"emails",16000).toLowerCase().split(/[\s,;]+/).filter(Boolean))];
    if(!emails.length||emails.length>100||emails.some(email=>email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||!["student","teacher","manager"].includes(role))throw Error("Revise os e-mails ou perfil. Máximo de 100 convites por vez.");
    const classId=role==="student"?id(form,"class_id"):null,planId=role==="student"?id(form,"plan_id"):null;
    const {error}=await db.from("partner_invites").insert(emails.map(email=>({institution_id:institutionId,email,role,class_id:classId,plan_id:planId})));
    if(error)throw Error(error.message);success=emails.length+" convite(s) criado(s). Compartilhe os links exclusivos.";
   }else if(operation==="revoke_invite"){
    const token=id(form,"token");
    const {error}=await db.from("partner_invites").update({revoked:true}).eq("token",token).eq("institution_id",institutionId).is("redeemed_at",null).select("token").single();
    if(error)throw Error(error.message);
   }else if(operation==="link"){
    const userId=id(form,"user_id"),role=str(form,"role",20);
    if(!["student","teacher","manager"].includes(role))throw Error("Perfil inválido.");
    const {error}=await db.rpc("partner_link_member",{p_user:userId,p_institution:institutionId,p_role:role,p_class:role==="student"?id(form,"class_id"):null,p_plan:role==="student"?id(form,"plan_id"):null});
    if(error)throw Error(error.message);
   }else if(operation==="member"){
    const userId=id(form,"user_id");const {data:m,error}=await db.from("partner_members").select("role,active").eq("institution_id",institutionId).eq("user_id",userId).single();
    if(error||!m)throw Error("Vínculo inválido.");
    if(m.role==="student"&&!m.active&&flag(form,"active")&&institution.maximum_students!==null){
     const {count,error}=await db.from("partner_members").select("user_id",{count:"exact",head:true}).eq("institution_id",institutionId).eq("role","student").eq("active",true);if(error||count===null||count>=institution.maximum_students)throw Error("Limite de alunos atingido.");
    }
    const changes={active:flag(form,"active"),...(m.role==="student"?{class_id:id(form,"class_id"),plan_id:id(form,"plan_id")}:{})};
    const {error:update}=await db.from("partner_members").update(changes).eq("institution_id",institutionId).eq("user_id",userId).select("user_id").single();if(update)throw Error(update.message);
   }else if(operation==="teacher"||operation==="remove_teacher"){
    const teacherId=id(form,"teacher_id"),classId=id(form,"class_id");
    const {data:t}=await db.from("partner_members").select("role,active").eq("institution_id",institutionId).eq("user_id",teacherId).maybeSingle();
    if(operation==="teacher"&&(!t?.active||t.role!=="teacher"))throw Error("Selecione um professor ativo da instituição.");
    const r=operation==="teacher"?await db.from("partner_class_teachers").upsert({institution_id:institutionId,class_id:classId,teacher_id:teacherId},{onConflict:"class_id,teacher_id"}):await db.from("partner_class_teachers").delete().eq("institution_id",institutionId).eq("class_id",classId).eq("teacher_id",teacherId);
    if(r.error)throw Error(r.error.message);
   }else if(operation==="preset"){
    const {count,error}=await db.from("partner_plans").select("id",{count:"exact",head:true}).eq("institution_id",institutionId);
    if(error||count)throw Error("Os modelos só podem ser adicionados quando ainda não há planos.");
    const values=[["Essential",34.9,2,0],["Standard",59.9,4,0],["Silver",109.9,4,2],["Gold",159.9,4,4]] as const;
    const r=await db.from("partner_plans").insert(values.map(([name,price,essay_credits,monitoring_credits])=>({institution_id:institutionId,name,price,essay_credits,monitoring_credits})));
    if(r.error)throw Error(r.error.message);
   }else if(operation==="allocate"){
    const {error}=await db.rpc("partner_allocate_pool",{p_institution:institutionId,p_student:id(form,"student_id"),p_period:currentPeriod(),p_essays:num(form,"essay_credits",1,500,true),p_monitors:num(form,"monitoring_credits",0,500,true),p_request:id(form,"request_id")});
    if(error)throw Error(error.message);success="Créditos distribuídos.";
   }else if(operation==="release"){
    const {data,error}=await db.rpc("partner_release_cycle",{p_institution:institutionId,p_period:currentPeriod()});
    if(error)throw Error(error.message);success="Créditos liberados para "+Number(data||0)+" aluno(s). Nenhum crédito duplicado.";
   }else throw Error("Operação inválida.");
  }
 }catch(e){unstable_rethrow(e);redirect(target+"?tab="+(tabByOperation[operation]||"config")+"&error="+encodeURIComponent(e instanceof Error?e.message:"Não foi possível salvar."));}
 revalidatePath("/admin/parcerias");revalidatePath("/parceria","layout");
 redirect(target+"?tab="+(tabByOperation[operation]||"config")+"&success="+encodeURIComponent(success));
}
