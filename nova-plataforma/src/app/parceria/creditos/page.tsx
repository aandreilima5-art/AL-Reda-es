import Link from "next/link";
import {requirePartner} from "@/lib/partnerships/server";
import {redirect} from "next/navigation";
import {loadCredits} from "@/lib/partnerships/results";
import {Portal,Suspended,Metric,card} from "../ui";
export default async function Credits(){
 const ctx=await requirePartner();if(ctx.member.role!=="student")redirect("/parceria");if(!ctx.active)return <Suspended institution={ctx.institution}/>;
 const {essays,monitoring}=await loadCredits(ctx.db,[ctx.user.id]);
 const tx=[...essays.map(c=>({...c,type:"Correção"})),...monitoring.map(c=>({...c,type:"Monitoria"}))].sort((a,b)=>b.created_at.localeCompare(a.created_at));
 return <Portal institution={ctx.institution}><Link href="/parceria" className="text-sm text-[var(--rsa-link)]">← Meu painel</Link><div data-rsa-page-title="cluster"><h2 className="text-2xl font-bold">Meus créditos institucionais</h2></div><div className="grid grid-cols-2 gap-3"><Metric label="Correções disponíveis" value={essays.reduce((n,r)=>n+r.amount_delta,0)}/><Metric label="Monitorias disponíveis" value={monitoring.reduce((n,r)=>n+r.amount_delta,0)}/></div><section className={card}><h3 className="font-semibold">Movimentações</h3><p className="mt-2 text-sm opacity-70">Os créditos são liberados pela instituição. Uma correção por vídeo pode movimentar as duas carteiras.</p><div className="mt-4 divide-y divide-[var(--rsa-line)]">{tx.map((t,i)=><div key={i} className="flex items-center justify-between gap-3 py-3 text-sm"><div><strong>{t.type}</strong><p className="text-xs opacity-70">{new Date(t.created_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})} · {t.amount_delta>0?"Entrada ou estorno":"Utilização"}</p></div><strong className="tabular-nums">{t.amount_delta>0?"+":""}{t.amount_delta}</strong></div>)}</div>{!tx.length&&<p className="mt-4 text-sm opacity-70">Nenhuma movimentação registrada.</p>}</section></Portal>;
}
