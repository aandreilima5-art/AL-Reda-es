import Link from "next/link";
import {createSupabaseAdminClient} from "@/lib/supabase/admin";
import {getRequestUser} from "@/lib/supabase/server";
import {UUID} from "@/lib/partnerships/server";
import {acceptInvite} from "../actions";
import {action,card} from "../../ui";
export default async function PartnerInvite({params,searchParams}:{params:Promise<{token:string}>;searchParams:Promise<{error?:string}>}){
 const {token}=await params;const q=await searchParams;const user=await getRequestUser();
 const db=createSupabaseAdminClient();
 const result=UUID.test(token)?await db.from("partner_invites").select("institution_id,role,expires_at,redeemed_at,revoked").eq("token",token).maybeSingle():{data:null};
 const invite=result.data;const valid=invite&&!invite.revoked&&!invite.redeemed_at&&new Date(invite.expires_at)>new Date();
 const {data:institution}=valid?await db.from("partner_institutions").select("name,logo_url").eq("id",invite.institution_id).single():{data:null};
 const next=encodeURIComponent("/parceria/convite/"+token);
 return <main className="mx-auto max-w-xl p-6 sm:py-16 text-[var(--rsa-text)]"><section className={card+" space-y-5"}>{institution?.logo_url&&<img referrerPolicy="no-referrer" alt="" src={institution.logo_url} className="h-20 w-20 object-contain"/>}<div data-rsa-page-title="cluster"><h1 className="text-2xl font-bold">{institution?.name||"Convite institucional"}</h1></div>{valid&&institution?<><p>Você foi convidado para o ambiente exclusivo de redação desta instituição, em parceria com a Redações S.A.</p>{q.error&&<p className="rounded-lg bg-red-100 p-3 text-red-800">Não foi possível aceitar o convite. Entre com o e-mail confirmado indicado pela instituição e utilize uma conta sem histórico comercial ou profissional.</p>}{user?<form action={acceptInvite}><input type="hidden" name="token" value={token}/><p className="mb-4 text-sm opacity-70">Conta atual: {user.email}</p><button className={action}>Aceitar convite e acessar portal</button></form>:<div className="flex flex-wrap gap-3"><Link className={action} href={"/cadastro?next="+next}>Criar conta institucional</Link><Link className="rounded-xl border border-[var(--rsa-line)] px-4 py-3 text-sm font-semibold" href={"/login?next="+next}>Já tenho conta</Link></div>}</>:<p>Este convite foi usado, expirou ou foi revogado. Solicite um novo link à instituição.</p>}</section></main>;
}
