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
function done(period:string,error?:string){revalidatePath(route);redirect(route+"?"+(period?"month="+encodeURIComponent(period)+"&":"")+(error?"error="+encodeURIComponent(error):"saved=1"));}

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
  const {db}=await requireFinanceAccess(),month=periodOf(form),name=String(form.get("name")||"").trim(),salary=money(form.get("salary")),share=money(form.get("share"));
  if(name.length<2||name.length>120||!Number.isFinite(salary)||salary<0||!Number.isFinite(share)||share<0||share>100)done(month,"invalid");
  const {error}=await db.rpc("finance_save_person",{person_id:String(form.get("person_id")||"")||null,person_name:name,salary,share,active:form.get("active")==="on"});
  done(month,error?"person":undefined);
}
export async function saveOpeningBalance(form:FormData){
  const {db}=await requireFinanceAccess(),month=periodOf(form),day=String(form.get("opening_date")||""),value=money(form.get("opening_balance"));
  if(!validDate(day)||day>new Date().toLocaleDateString("en-CA",{timeZone:"America/Recife"})||!Number.isFinite(value))done(month,"invalid");
  const {error}=await db.from("finance_settings").upsert({singleton:true,opening_date:day,opening_balance:value,updated_at:new Date().toISOString()},{onConflict:"singleton"});
  done(month,error?"save":undefined);
}
export async function generatePayroll(form:FormData){
  const {db,user}=await requireFinanceAccess(),month=periodOf(form);
  if(!month)done(month,"invalid");
  const {error}=await db.rpc("finance_generate_payroll",{target_period:month+"-01",actor:user.id});
  done(month,error?"payroll":undefined);
}
export async function changeMonthlySalary(form:FormData){
  const {db}=await requireFinanceAccess(),month=periodOf(form),id=String(form.get("obligation_id")||""),amount=money(form.get("amount"));
  if(!id||!Number.isFinite(amount)||amount<0)done(month,"invalid");
  const {error}=await db.rpc("finance_update_salary",{obligation_id:id,new_amount:amount});
  done(month,error?"save":undefined);
}
export async function confirmFinancePayment(form:FormData){
  const {db,user}=await requireFinanceAccess(),month=periodOf(form),id=String(form.get("obligation_id")||""),day=String(form.get("paid_date")||"");
  const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/Recife"});
  if(!id||!validDate(day)||day>today)done(month,"invalid");
  const paidAt=day===today?new Date().toISOString():new Date(day+"T12:00:00-03:00").toISOString();
  const {data,error}=await db.from("finance_monthly_obligations").update({paid_at:paidAt,paid_by:user.id,payment_reference:String(form.get("reference")||"").trim().slice(0,160)||null}).eq("id",id).is("paid_at",null).select("id").maybeSingle();
  done(month,error||!data?"payment":undefined);
}
export async function addCashEntry(form:FormData){
  const {db,user}=await requireFinanceAccess(),month=periodOf(form),day=String(form.get("entry_date")||""),dir=String(form.get("direction")||""),description=String(form.get("description")||"").trim(),amount=money(form.get("amount"));
  if(!validDate(day)||!["income","expense"].includes(dir)||description.length<2||description.length>300||!Number.isFinite(amount)||amount<=0)done(month,"invalid");
  const {error}=await db.rpc("finance_add_cash_entry",{entry_day:day,entry_direction:dir,entry_description:description,entry_amount:amount,actor:user.id});
  done(month,error?"entry":undefined);
}
export async function voidCashEntry(form:FormData){
  const {db,user}=await requireFinanceAccess(),month=periodOf(form);
  const {error}=await db.rpc("finance_void_cash_entry",{entry_id:String(form.get("entry_id")||""),actor:user.id});
  done(month,error?"entry":undefined);
}
export async function closeFinanceMonth(form:FormData){
  const {db,user}=await requireFinanceAccess(),month=periodOf(form);
  if(!month||form.get("confirmed")!=="on")done(month,"invalid");
  const {error}=await db.rpc("finance_close_month",{target_period:month+"-01",actor:user.id});
  done(month,error?"close":undefined);
}
