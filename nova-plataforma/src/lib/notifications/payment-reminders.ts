import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

type AsaasPayment = { id: string; status: string; dueDate: string; value: number; subscription?: string; externalReference?: string; checkoutSession?: string };
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const uuidPattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

function localDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Recife", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function addDays(date: string, days: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
async function asaasGet(path: string) {
  const key = process.env.ASAAS_API_KEY;
  if (!key) throw new Error("ASAAS_API_KEY não configurada.");
  const base = process.env.ASAAS_ENVIRONMENT === "sandbox" ? "https://api-sandbox.asaas.com/v3" : "https://api.asaas.com/v3";
  const res = await fetch(base + path, { headers: { access_token: key, "User-Agent": "RedacoesSA/1.0" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("Asaas HTTP " + res.status);
  return res.json();
}

async function identifyStudent(p: AsaasPayment) {
  const db = createSupabaseAdminClient();
  // Exact provider IDs only. Never match by name, email, amount or due date.
  const { data: exact, error } = await db.from("billing_payments").select("student_id,status,product_title_snapshot").eq("provider", "asaas").eq("provider_payment_id", p.id).maybeSingle();
  if (error) throw error;
  if (exact) return exact.status === "pending" ? exact : null;
  if (p.subscription) {
    const { data, error } = await db.from("billing_subscriptions").select("student_id,status,product_title_snapshot").eq("provider", "asaas").eq("provider_subscription_id", p.subscription).maybeSingle();
    if (error) throw error;
    if (data) return ["active","pending","past_due"].includes(data.status) ? data : null;
  }
  let query = db.from("billing_payments").select("student_id,status,product_title_snapshot").eq("provider", "asaas");
  if (p.externalReference && uuidPattern.test(p.externalReference)) query = query.eq("id", p.externalReference);
  else if (p.checkoutSession) query = query.eq("asaas_checkout_id", p.checkoutSession);
  else return null;
  const { data, error: refError } = await query.maybeSingle();
  if (refError) throw refError;
  return data?.status === "pending" ? data : null;
}

export async function queuePaymentReminders() {
  const db = createSupabaseAdminClient();
  const today = localDate(), last = addDays(today,3);
  let queued = 0, unmatched = 0, scanned = 0;
  for (let offset=0; offset<10000; offset+=100) {
    const params = new URLSearchParams({ status:"PENDING", "dueDate[ge]":today, "dueDate[le]":last, limit:"100", offset:String(offset) });
    const page = await asaasGet("/payments?" + params.toString()) as { data?: AsaasPayment[]; hasMore?: boolean };
    if (!Array.isArray(page.data)) throw new Error("Resposta de cobranças do Asaas inválida.");
    for (const p of page.data) {
      if (p.status!=="PENDING" || !datePattern.test(p.dueDate) || p.dueDate<today || p.dueDate>last || !p.id || !Number.isFinite(Number(p.value))) continue;
      scanned++;
      const student=await identifyStudent(p);
      if (!student) { unmatched++; continue; }
      const dueToday = p.dueDate===today;
      const phase = dueToday ? "today" : "soon";
      const expires = (dueToday ? addDays(today,1) : p.dueDate) + "T03:00:00Z";
      const amount = Number(p.value).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
      const { error } = await db.rpc("enqueue_notification",{
        target_user:student.student_id,target_event:"payment_due:"+p.id+":"+p.dueDate+":"+phase,kind:"payment_due",
        notice_title:dueToday?"Sua cobrança vence hoje":"Pagamento próximo do vencimento",
        notice_body:"Sua cobrança de "+amount+" ("+(student.product_title_snapshot||"seu plano")+") vence em "+p.dueDate.split("-").reverse().join("/")+". Consulte a cobrança original do Asaas. Se já pagou, desconsidere este aviso.",
        notice_href:"/student/historico",expires_at:expires
      });
      if(error) throw error;
      queued++;
    }
    if (!page.hasMore) return {queued,unmatched,scanned};
    if (!page.data.length) throw new Error("Paginação de cobranças incompleta.");
  }
  throw new Error("Limite de paginação de cobranças atingido.");
}

export async function paymentReminderStillValid(eventKey:string,userId:string) {
  const [,id,due,phase]=eventKey.split(":");
  if (!id || !datePattern.test(due||"") || !["soon","today"].includes(phase)) return false;
  const payment=await asaasGet("/payments/"+encodeURIComponent(id)) as AsaasPayment;
  if (payment.status!=="PENDING" || payment.dueDate!==due) return false;
  const student=await identifyStudent(payment);
  return student?.student_id===userId;
}
