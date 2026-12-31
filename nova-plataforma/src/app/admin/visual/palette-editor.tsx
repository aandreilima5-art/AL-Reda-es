"use client";
import {useState,useTransition,type CSSProperties} from "react";
import {CheckCircle2,AlertTriangle,Sun,Moon,RotateCcw,Eye,Save,Home,FileText,BarChart3,ChevronRight} from "lucide-react";
import {PALETTE_FIELDS,PALETTE_MODES,isHex,paletteChecks,improvePalette,type PaletteMode,type PaletteKey,type PlatformPalettes,type PlatformPalette} from "@/lib/platform-palette";
import {savePlatformPalette} from "./actions";

const groupClasses="rsa-work-panel rounded-2xl border border-[var(--rsa-line)] p-4 sm:p-5";
const groups=[["Página",PALETTE_FIELDS.slice(0,4)],["Cards e campos",PALETTE_FIELDS.slice(4,10)],["Ações e destaques",PALETTE_FIELDS.slice(10,14)],["Banco de questões",PALETTE_FIELDS.slice(14,15)],["Títulos das páginas",PALETTE_FIELDS.slice(15)]] as const;
function Preview({palette:p}:{palette:PlatformPalette}){
 const style=Object.fromEntries(PALETTE_FIELDS.map(([key])=>["--preview-"+key,isHex(p[key])?p[key]:"#808080"])) as CSSProperties;
 return <div className="rsa-palette-preview overflow-hidden rounded-2xl border" style={style}>
  <div className="rsa-preview-header flex items-center gap-2 border-b px-4 py-3"><span className="rsa-preview-monogram rounded-lg px-2 py-1 text-sm font-bold">S.A.</span><strong className="text-xs">Painel do aluno</strong><span className="ml-auto text-xs">Minha conta</span></div>
  <div className="grid grid-cols-[84px_1fr] sm:grid-cols-[114px_1fr]">
   <aside className="rsa-preview-nav flex flex-col gap-2 border-r p-2 text-[10px] sm:text-xs">
    <span className="rsa-preview-selected flex items-center gap-1 rounded-md p-2"><Home size={14}/> Painel</span>
    <span className="flex items-center gap-1 px-1 py-2"><FileText size={14}/> Redações</span>
    <span className="flex items-center gap-1 px-1 py-2"><BarChart3 size={14}/> Resultados</span>
   </aside>
   <div className="space-y-3 p-3 sm:p-4">
    <div className="rsa-preview-title-island rounded-xl border p-3 sm:p-4"><div className="text-lg font-bold tracking-tight">Olá, estudante!</div><div className="mt-1 text-xs leading-relaxed">Acompanhe sua evolução.</div></div>
    <div className="rsa-preview-highlight rounded-xl p-4"><div className="text-xs font-medium">Sua última nota</div><div className="mt-2 text-3xl font-bold">920</div><div className="mt-1 text-xs">+80 pontos de evolução</div></div>
    <div className="rsa-preview-card rounded-xl border p-3"><div className="font-bold text-sm">Minhas redações</div><div className="rsa-preview-card-muted mt-1 text-xs">2 correções disponíveis</div><div className="rsa-preview-inset mt-3 rounded-md border p-2 text-xs">Tema desta semana</div><div className="rsa-preview-button mt-3 flex items-center justify-center gap-1 rounded-md px-2 py-2 text-xs font-bold">Enviar redação <ChevronRight size={13}/></div><div className="rsa-preview-card-link mt-2 text-xs underline">Ver histórico</div></div>
    <div className="rsa-preview-card rounded-xl border p-3"><div className="font-bold text-xs">Minha constância</div><div className="mt-2 flex gap-1">{[0,20,40,70,100].map(v=><span key={v} className="h-4 w-4 rounded-[3px] border border-black/15" style={{background:v?"color-mix(in srgb, var(--preview-heatmap) "+v+"%, #fff)":"#fff"}}/>)}</div></div><div className="rsa-preview-link text-xs underline">Todos os resultados</div>
   </div>
  </div>
 </div>;
}
export default function PaletteEditor({initial,defaults,revision}:{initial:PlatformPalettes;defaults:PlatformPalettes;revision:string}){
 const [draft,setDraft]=useState<PlatformPalettes>(initial),[mode,setMode]=useState<PaletteMode>("light"),[notice,setNotice]=useState(""),[busy,startTransition]=useTransition();
 const palette=draft[mode],checks=paletteChecks(palette),allChecks=PALETTE_MODES.flatMap(m=>paletteChecks(draft[m]));
 const invalid=PALETTE_MODES.some(m=>PALETTE_FIELDS.some(([key])=>!isHex(draft[m][key])));
 const bad=invalid||allChecks.some(c=>c.ratio<4.5),dirty=JSON.stringify(draft)!==JSON.stringify(initial);
 function setColor(key:PaletteKey,value:string){setDraft(v=>({...v,[mode]:{...v[mode],[key]:value}}));setNotice("");}
 function reset(){setDraft(v=>({...v,[mode]:{...defaults[mode]}}));setNotice("Paleta padrão restaurada no rascunho. Publique para aplicar.");}
 function publish(){if(busy||bad)return;setNotice("");startTransition(async()=>{try{const r=await savePlatformPalette(draft,revision);if(r.error){setNotice(r.error);return;}window.location.assign("/admin/visual?publicado=1");}catch{setNotice("Falha de conexão. Suas cores permanecem no editor; tente novamente.");}});}
 return <div className="space-y-5">
  <div className="rsa-work-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3">
   <div role="group" aria-label="Tema em edição" className="flex gap-1 rounded-xl border border-[var(--rsa-line)] p-1">{PALETTE_MODES.map(m=><button key={m} type="button" aria-pressed={mode===m} onClick={()=>{setMode(m);setNotice("");}} className={(mode===m?"rsa-action ":"")+"inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold"}>{m==="light"?<Sun size={17}/>:<Moon size={17}/>} {m==="light"?"Modo claro":"Modo escuro"}</button>)}</div>
   <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={reset} className="flex items-center gap-2 rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-sm font-semibold"><RotateCcw size={15}/> Restaurar tema padrão</button><button type="button" onClick={publish} disabled={busy||bad||!dirty} className="rsa-action flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"><Save size={16}/>{busy?"Publicando...":"Publicar as duas paletas"}</button></div>
  </div>
  {notice&&<p role="status" className="rsa-work-panel rounded-xl border p-3 text-sm">{notice}</p>}
  <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.9fr)]">
   <div className="space-y-4">{groups.map(([label,fields])=><section key={label} className={groupClasses}><h2 className="mb-4 font-bold">{label}</h2><div className="grid gap-4 sm:grid-cols-2">{fields.map(([key,name])=><div key={mode+key}><label htmlFor={mode+"-"+key} className="mb-1.5 block text-sm font-semibold">{name}</label><div className="flex items-center gap-2"><input type="color" aria-label={"Escolher "+name} value={isHex(palette[key])?palette[key]:"#808080"} onChange={e=>setColor(key,e.target.value)} className="rsa-palette-swatch h-10 w-12 shrink-0 cursor-pointer p-1"/><input id={mode+"-"+key} value={palette[key]} onChange={e=>setColor(key,e.target.value)} spellCheck={false} maxLength={7} aria-invalid={!isHex(palette[key])} className="min-w-0 flex-1 px-3 py-2 font-mono text-sm" placeholder="#RRGGBB"/></div></div>)}</div></section>)}</div>
   <div className="space-y-4 lg:sticky lg:top-4">
    <section className={groupClasses}><div className="mb-3 flex items-center gap-2"><Eye size={17}/><h2 className="font-bold">Prévia em tempo real</h2></div><Preview palette={palette}/><p className="mt-3 text-xs text-[var(--rsa-muted)]">Os ajustes ficam no rascunho até publicar. Esta prévia representa os elementos da plataforma.</p></section>
    <section className={groupClasses}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Contraste de leitura</h2><button type="button" disabled={invalid} onClick={()=>{setDraft(v=>({...v,[mode]:improvePalette(v[mode])}));setNotice("Cores de texto ajustadas quando possível. Confira as combinações restantes.");}} className="rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-xs font-semibold disabled:opacity-50">Ajustar textos automaticamente</button></div>
     <div className="mt-3 space-y-2">{checks.map(c=><div key={c.label} className="flex items-center justify-between gap-3 text-xs"><span>{c.label}</span><span className={"inline-flex items-center gap-1 font-bold "+(c.ratio>=4.5?"text-[var(--rsa-success)]":"text-[var(--rsa-danger)]")}>{c.ratio>=4.5?<CheckCircle2 size={14}/>:<AlertTriangle size={14}/>} {c.ratio.toFixed(2)}:1</span></div>)}</div>
     <p className="mt-4 border-t border-[var(--rsa-line)] pt-3 text-xs text-[var(--rsa-muted)]">Mínimo de 4,5:1 para textos. {bad?"Alguma combinação nos dois temas precisa de ajuste antes da publicação.":"Todos os pares configurados nos dois temas atingem o mínimo."}</p>
    </section>
   </div>
  </div>
 </div>;
}
