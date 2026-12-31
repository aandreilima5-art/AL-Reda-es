"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomBytes,timingSafeEqual } from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { configuredPin,financeTokenHash,FINANCE_COOKIE,FINANCE_TTL,requireFinanceAdmin,requireFinanceAccess } from "@/lib/finance-access";

const route="/admin/financeiro";
const periodOf=(form:FormData)=>{const v=String(form.get("period")||"");return /^\d{4}-(0[1-9]|1[0-2])$/.test(v)?v:"";};
const validDate=(v:string)=>/^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const money=(v:FormDataEntryValue|null)=>{const raw=String(v??"").trim().replace(",",".");return /^-?\d{1,12}(\.\d{1,2})?$/.test(raw)?Number(raw):NaN;};
const tabOf=(form:FormData)=>{const v=String(form.get("tab")||"");return ["overview","collaborators","fixed","partners","cash"].includes(v)?v:"overview";};
const centerOf=(form:FormData)=>String(form.get("cash_center")||"general");
const validCenter=(v:string)=>["general","mentorship"].includes(v);
function done(form:FormData,error?:string){const period=periodOf(form);revalidatePath(route);redirect(route+"?"+(period?"month="+encodeURIComponent(period)+"&":"")+"tab="+tabOf(form)+"&"+(error?"error="+encodeURIComponent(error):"saved=1"));}

export async function unlockFinance(form:FormData){
  const user=await requireFinanceAdmin(),pin=configuredPin();
  if(!pin)redirect(route+"?error=config");
  const input=String(form.get("pin")||"").trim();
  const db=createSupabaseAdminClient();
  const {data:allowed,error}=await db.rpc("finance_take_pin_attempt",{actor:user.id});
  if(error)redirect(route+"?error=access");
  if(!allowed)redirect(route+"?error=limit");
  if(!/^\d{4}$/.test(input)||!timingSafeEqual(Buffer.from(pin),Buffer.from(input)))redirect(route+"?error=pin");
  const token=randomBytes(32).toString("hex"),hash=financeTokenHash(token,pin);
  const {error:sessionError}=await db.from("finance_access_sessions").insert({token_hash:hash,profile_id:user.id,expires_at:new Date(Date.now()+FINANCE_TTL*1000).toISOString()});
  if(sessionError)redirect(route+"?error=access");
  await db.from("finance_access_attempts").delete().eq("profile_id",user.id);
  await db.from("finance_access_sessions").delete().lt("expires_at",new Date().toISOString());
  (await cookies()).set(FINANCE_COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:route,maxAge:FINANCE_TTL});
  redirect(route);
}
export async function lockFinance(){
  const user=await requireFinanceAdmin(),pin=configuredPin(),jar=await cookies(),token=jar.get(FINANCE_COOKIE)?.value;
  if(pin&&token)await createSupabaseAdminClient().from("finance_access_sessions").delete().eq("token_hash",financeTokenHash(token,pin)).eq("profile_id",user.id);
  jar.set(FINANCE_COOKIE,"",{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:route,maxAge:0});
  redirect(route);
}
export async function saveFinancePerson(form:FormData){
  const {db}=await requireFinanceAccess(),name=String(form.get("name")||"").trim(),salary=money(form.get("salary")),share=money(form.get("share")),kind=String(form.get("person_kind")||"collaborator"),center=centerOf(form);
  if(name.length<2||name.length>120||!Number.isFinite(salary)||salary<0||!Number.isFinite(share)||share<0||share>100||!["collaborator","partner","both"].includes(kind)||!validCenter(center)||(kind==="collaborator"&&share!==0)||(kind==="partner"&&salary!==0))done(form,"invalid");
  const {error}=await db.rpc("finance_save_workspace_person",{person_id:String(form.get("person_id")||"")||null,person_name:name,salary,share,active:form.get("active")==="on",target_kind:kind,target_center:center});
  done(form,error?"person":undefined);
}
export async function saveOpeningBalance(form:FormData){
  const {db}=await requireFinanceAccess(),day=String(form.get("opening_date")||""),value=money(form.get("opening_balance")),mentorship=money(form.get("mentorship_opening_balance")??"0");
  if(!validDate(day)||day>new Date().toLocaleDateString("en-CA",{timeZone:"America/Recife"})||!Number.isFinite(value)||!Number.isFinite(mentorship)||mentorship<0)done(form,"invalid");
  const {error}=await db.from("finance_settings").upsert({singleton:true,opening_date:day,opening_balance:value,mentorship_opening_balance:mentorship,updated_at:new Date().toISOString()},{onConflict:"singleton"});
  done(form,error?"save":undefined);
}
export async function generatePayroll(form:FormData){
  const {db,user}=await requireFinanceAccess(),month=periodOf(form);
  if(!month)done(form,"invalid");
  const {error}=await db.rpc("finance_generate_payroll",{target_period:month+"-01",actor:user.id});
  done(form,error?"payroll":undefined);
}
export async function changeMonthlySalary(form:FormData){
  const {db}=await requireFinanceAccess(),id=String(form.get("obligation_id")||""),amount=money(form.get("amount"));
  if(!id||!Number.isFinite(amount)||amount<0)done(form,"invalid");
  const {error}=await db.rpc("finance_update_salary",{obligation_id:id,new_amount:amount});
  done(form,error?"save":undefined);
}
export async function confirmFinancePayment(form:FormData){
  const {db,user}=await requireFinanceAccess(),id=String(form.get("obligation_id")||""),day=String(form.get("paid_date")||"");
  const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/Recife"});
  if(!id||!validDate(day)||day>today)done(form,"invalid");
  const paidAt=day===today?new Date().toISOString():new Date(day+"T12:00:00-03:00").toISOString();
  const {error}=await db.rpc("finance_confirm_consolidated",{p_obligation:id,p_paid_at:paidAt,p_reference:String(form.get("reference")||"").trim().slice(0,160),p_actor:user.id});
  done(form,error?"payment":undefined);
}
export async function addCashEntry(form:FormData){
  const {db,user}=await requireFinanceAccess(),month=periodOf(form),day=String(form.get("entry_date")||""),dir=String(form.get("direction")||""),description=String(form.get("description")||"").trim(),amount=money(form.get("amount")),center=centerOf(form);
  if(!validDate(day)||day.slice(0,7)!==month||!validCenter(center)||!["income","expense"].includes(dir)||description.length<2||description.length>300||!Number.isFinite(amount)||amount<=0)done(form,"invalid");
  const {error}=await db.rpc("finance_add_center_cash_entry",{entry_day:day,entry_direction:dir,entry_description:description,entry_amount:amount,target_center:center,actor:user.id});
  done(form,error?"entry":undefined);
}
export async function voidCashEntry(form:FormData){
  const {db,user}=await requireFinanceAccess();
  const {error}=await db.rpc("finance_void_cash_entry",{entry_id:String(form.get("entry_id")||""),actor:user.id});
  done(form,error?"entry":undefined);
}
export async function closeFinanceMonth(form:FormData){
  const {db,user}=await requireFinanceAccess(),month=periodOf(form);
  if(!month||form.get("confirmed")!=="on")done(form,"invalid");
  const {error}=await db.rpc("finance_close_month",{target_period:month+"-01",actor:user.id});
  done(form,error?"close":undefined);
}

export async function saveFixedExpense(form:FormData){
  const {db}=await requireFinanceAccess(),name=String(form.get("name")||"").trim(),amount=money(form.get("amount")),dueDay=Number(form.get("due_day")),start=String(form.get("start_period")||""),center=centerOf(form);
  if(name.length<2||name.length>120||!Number.isFinite(amount)||amount<=0||!Number.isInteger(dueDay)||dueDay<1||dueDay>31||!/^\d{4}-(0[1-9]|1[0-2])$/.test(start)||!validCenter(center))done(form,"invalid");
  const {error}=await db.rpc("finance_save_fixed_expense",{target_id:String(form.get("expense_id")||"")||null,expense_name:name,expense_amount:amount,payment_day:dueDay,first_period:start+"-01",target_center:center,enabled:form.get("active")==="on"});
  done(form,error?"fixed":undefined);
}
export async function changeFixedMonth(form:FormData){
  const {db}=await requireFinanceAccess(),id=String(form.get("obligation_id")||""),amount=money(form.get("amount")),due=String(form.get("due_date")||"");
  if(!id||!Number.isFinite(amount)||amount<0||!validDate(due)||due.slice(0,7)!==periodOf(form))done(form,"invalid");
  const {error}=await db.rpc("finance_update_fixed_month",{target_id:id,new_amount:amount,new_due_date:due});
  done(form,error?"save":undefined);
}
export async function confirmFixedPayment(form:FormData){
  const {db,user}=await requireFinanceAccess(),id=String(form.get("obligation_id")||""),day=String(form.get("paid_date")||"");
  if(!id||!validDate(day)||day>new Date().toLocaleDateString("en-CA",{timeZone:"America/Recife"}))done(form,"invalid");
  const {error}=await db.rpc("finance_confirm_fixed_payment",{target_id:id,payment_day:day,reference_text:String(form.get("reference")||"").trim().slice(0,160),actor:user.id});
  done(form,error?"payment":undefined);
}
export async function addCashTransfer(form:FormData){
  const {db,user}=await requireFinanceAccess(),day=String(form.get("entry_date")||""),center=centerOf(form),desc=String(form.get("description")||"").trim(),amount=money(form.get("amount"));
  if(!validDate(day)||day.slice(0,7)!==periodOf(form)||!validCenter(center)||desc.length<2||desc.length>300||!Number.isFinite(amount)||amount<=0)done(form,"invalid");
  const {error}=await db.rpc("finance_add_cash_transfer",{entry_day:day,source_center:center,entry_description:desc,entry_amount:amount,actor:user.id});
  done(form,error?"transfer":undefined);
}
export async function voidCashTransfer(form:FormData){
  const {db,user}=await requireFinanceAccess();
  const {error}=await db.rpc("finance_void_cash_transfer",{target_id:String(form.get("transfer_id")||""),actor:user.id});
  done(form,error?"transfer":undefined);
}


const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function savePayrollSettings(form:FormData){
  const {db,user}=await requireFinanceAccess();
  const id=String(form.get("person_id")||""),profile=String(form.get("profile_id")||"");
  const rates=Object.fromEntries(["mentor_rate","monitoring_rate","doubt_rate","interactive_rate","performance_rate"].map(k=>[k,money(form.get(k))]));
  if(!uuid(id)||(profile&&!uuid(profile))||Object.values(rates).some(v=>!Number.isFinite(v)||v<0||v>1000000))done(form,"invalid");
  const {error}=await db.rpc("finance_save_payroll_settings",{p_person:id,p_profile:profile||null,p_has_productivity:form.get("has_productivity")==="on",p_mentor:rates.mentor_rate,p_monitoring:rates.monitoring_rate,p_doubt:rates.doubt_rate,p_interactive:rates.interactive_rate,p_performance:rates.performance_rate,p_actor:user.id});
  done(form,error?"payrollSettings":undefined);
}
export async function approvePayroll(form:FormData){
  const {db,user}=await requireFinanceAccess(),id=String(form.get("person_id")||""),month=periodOf(form),variable=money(form.get("variable")),note=String(form.get("note")||"").trim();
  let expected:unknown;
  try{expected=JSON.parse(String(form.get("expected")||""));}catch{done(form,"invalid");}
  if(!uuid(id)||!month||!Number.isFinite(variable)||variable<0||variable>999999999||note.length>500||!expected||form.get("reviewed")!=="on")done(form,"invalid");
  const {error}=await db.rpc("finance_approve_payroll",{p_person:id,p_period:month+"-01",p_variable:variable,p_note:note,p_expected:expected,p_actor:user.id});
  done(form,error?"approval":undefined);
}
export async function reopenPayroll(form:FormData){
  const {db,user}=await requireFinanceAccess(),id=String(form.get("obligation_id")||"");
  if(!uuid(id))done(form,"invalid");
  const {error}=await db.rpc("finance_reopen_payroll",{p_obligation:id,p_actor:user.id});
  done(form,error?"approval":undefined);
}
