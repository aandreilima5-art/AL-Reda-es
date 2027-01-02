import Link from "next/link";
import {getPublicDesign} from "@/lib/platform-design-server";
import {assetUrl} from "@/lib/platform-design";
import {essayEvolution,essayAura,type EssayStreak} from "@/lib/essay-streak";
import EssayMascot from "./essay-mascot";

export default async function EssayStreakCard({data,linked=false,compact=false}:{data:EssayStreak|null;linked?:boolean;compact?:boolean}){
 if(!data)return null;
 const {design}=await getPublicDesign(),config=design.redacao;
 const stage=essayEvolution(data.total,config.essay_evolution_thresholds);
 const aura=essayAura(data.streak,config.essay_aura_thresholds,config.essay_aura_colors);
 const custom=assetUrl(config.essay_mascot_images?.[stage.index]);
 const card=<div data-rsa-page-title={compact?"student-streak":undefined} className={compact?"rsa-student-streak-card":"flex h-full min-w-0 items-center rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] gap-3 p-3.5 sm:gap-5 sm:p-4"}>
  <EssayMascot stage={stage.index} src={custom||("/mascotes/estagio-"+stage.index+".webp")} custom={!!custom} auraIndex={aura.index} auraColor={aura.color} motion={config.essay_mascot_motion!==false} compact={compact}/>
  <div className={"min-w-0 flex-1 "+(compact?"rsa-student-streak-details":"")}>
   {!compact&&<p className="text-xs font-semibold text-[var(--rsa-muted)]">Ofensiva de redação</p>}
   <p className={"font-bold leading-tight text-[var(--rsa-text)] "+(compact?"rsa-student-streak-level":"mt-0.5 text-lg")}>Nível {stage.index+1} · {stage.name}</p>
   <p className={"mt-1 text-[var(--rsa-muted)] "+(compact?"text-[10px] leading-tight sm:text-xs":"text-xs")}><strong className="text-[var(--rsa-text)]">{data.total}</strong> {data.total===1?"redação":"redações"} · <strong className="text-[var(--rsa-text)]">{data.streak}</strong> {data.streak===1?"semana":"semanas"}{!compact&&" de ofensiva"}</p>
   {aura.index>0&&<p className={"mt-1 flex items-center gap-1 text-[10px] font-semibold text-[var(--rsa-muted)] "+(compact?"justify-start":"justify-center sm:justify-start")}><span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full" style={{backgroundColor:aura.color||undefined}}/>Aura {aura.index===5?"máxima":aura.name.toLowerCase()}</p>}
   <div className={"mt-1.5 h-1.5 overflow-hidden rounded-full "+(compact?"rsa-student-streak-progress":"bg-[var(--rsa-line)]")} role="progressbar" aria-valuenow={stage.progress} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso para próxima evolução"><div className="h-full rounded-full bg-[#32c66d]" style={{width:stage.progress+"%"}}/></div>
   <p className={"mt-1 text-[var(--rsa-muted)] "+(compact?"text-[10px] leading-tight":"text-xs")}>{stage.next?(compact?"Faltam "+stage.remaining:stage.remaining+" redação(ões) para evoluir"):compact?"Nível máximo":"Evolução máxima alcançada!"}{!compact&&(" · "+(data.this_week?"Meta da semana cumprida":"Envie uma redação nesta semana"))}</p>
  </div>
 </div>;
 return linked?<Link href="/student/redacoes" prefetch={false} className={compact?"rsa-student-streak-link block h-full min-w-0":"block min-w-0"} aria-label="Ver ofensiva e enviar redação">{card}</Link>:card;
}
