"use client";
import {useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {uploadImportImage,saveZipQuestionChunk,ensureZipSubjects,syncOfficialZipExam} from "@/app/profissional/questoes/actions";
import {openQuestionZip,zipDraft,standardZipSubject,type ZipQuestion} from "@/lib/question-bank/zip-import";
import {type Catalog,type Draft,action,field,panel,secondary} from "@/lib/question-bank/types";
type Package=Awaited<ReturnType<typeof openQuestionZip>>;
type Progress={processed:number;saved:number;duplicates:number;updated:number;published:number};
const zero:Progress={processed:0,saved:0,duplicates:0,updated:0,published:0};
const errorText=(e:unknown)=>e instanceof Error?e.message:"Não foi possível concluir. Tente novamente.";
export default function ZipImporter({catalog}:{catalog:Catalog}){
 const router=useRouter();
 const [localCatalog,setLocalCatalog]=useState<Catalog>(catalog);
 const [pack,setPack]=useState<Package|null>(null),[fileName,setFileName]=useState(""),[rights,setRights]=useState(""),[kind,setKind]=useState<"authorized"|"licensed">("authorized"),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[progress,setProgress]=useState<Progress>(zero),[preview,setPreview]=useState<{id:string;url:string}|null>(null);
 const [repair,setRepair]=useState(true);
 const [sync,setSync]=useState(true),[synced,setSynced]=useState(false),[first,setFirst]=useState(""),[last,setLast]=useState(""),[annulled,setAnnulled]=useState(""),[title,setTitle]=useState(""),[language,setLanguage]=useState<"common"|"en"|"es">("common"),[officialConfirmed,setOfficialConfirmed]=useState(false);
 const prefix=pack?.records[0]?.id.match(/^(.+)-[0-9]+(?:-EN|-ES)?$/)?.[1]||"";
 const sameProof=!!prefix&&!!pack?.records.every(q=>q.id.match(/^(.+)-[0-9]+(?:-EN|-ES)?$/)?.[1]===prefix);
 const ann=annulled.trim()?annulled.trim().split(/[\s,;]+/).map(Number):[];
 const syncValid=!sync||(sameProof&&officialConfirmed&&!!title.trim()&&Number.isInteger(Number(first))&&Number(first)>0&&Number.isInteger(Number(last))&&Number(last)>=Number(first)&&Number(last)-Number(first)<300&&ann.every(n=>Number.isInteger(n)&&n>=Number(first)&&n<=Number(last)));
 const uploaded=useRef(new Map<string,string>()),current=useRef<Progress>(zero),lock=useRef(false),previewUrl=useRef<string|null>(null);
 const missing=pack?[...new Set(pack.records.filter(q=>{try{zipDraft(q,localCatalog,"Prévia","authorized");return false;}catch{return true;}}).map(q=>q.disciplina))]:[];
 const knownMissing=missing.filter(n=>!!standardZipSubject(n));
 const unknownMissing=missing.filter(n=>!standardZipSubject(n));
 const registerMissing=async()=>{
  if(lock.current||!knownMissing.length)return;
  lock.current=true;setBusy(true);setMessage("");
  try{const result=await ensureZipSubjects(knownMissing);if("error" in result)throw Error(result.error);setLocalCatalog(result.catalog);setMessage("Disciplinas cadastradas. Agora você pode importar e publicar o lote.");}
  catch(e){setMessage(errorText(e));}finally{lock.current=false;setBusy(false);}
 };
 const choose=async(file?:File)=>{
  if(!file||lock.current)return;
  lock.current=true;setBusy(true);setMessage("");setPack(null);setFileName(file.name);setProgress(zero);current.current=zero;uploaded.current.clear();setConfirmed(false);
  if(previewUrl.current){URL.revokeObjectURL(previewUrl.current);previewUrl.current=null;}setPreview(null);
  try{if(!file.name.toLowerCase().endsWith(".zip")||file.size>100*1024*1024)throw Error("Selecione um ZIP de até 100 MB.");const next=await openQuestionZip(await file.arrayBuffer());setPack(next);setSynced(false);setOfficialConfirmed(false);
  const row=next.records[0],meta=next.simulado;
  const hasEn=next.records.some(q=>q.disciplina.toLowerCase()==="inglês"),hasEs=next.records.some(q=>q.disciplina.toLowerCase()==="espanhol");
  const lang=meta?.idioma==="en"||meta?.idioma==="es"||meta?.idioma==="common"?meta.idioma:hasEs&&!hasEn?"es":hasEn?"en":"common";
  setLanguage(lang);const details=[row.origem.match(/[12]º dia/i)?.[0],row.origem.match(/caderno\s+\d+\s+\p{L}+/iu)?.[0],row.origem.match(/tipo\s+\d+/i)?.[0]].filter(Boolean).join(" · ");
  setTitle(typeof meta?.titulo==="string"?meta.titulo.slice(0,180):[row.banca,row.prova,row.ano,details].filter(Boolean).join(" · ").slice(0,160));
  setFirst(Number.isInteger(meta?.primeira_questao)?String(meta?.primeira_questao):"");setLast(Number.isInteger(meta?.ultima_questao)?String(meta?.ultima_questao):"");
  setAnnulled([...new Set([...(Array.isArray(meta?.anuladas)?meta.anuladas.filter(n=>Number.isInteger(n)):[]),...next.officialAnnulled])].join(", "));setSync(true);}
  catch(e){setMessage(errorText(e));}finally{lock.current=false;setBusy(false);}
 };
 const view=async(q:ZipQuestion)=>{
  if(!pack||lock.current||!q.imagem_apoio)return;try{const data=await pack.image(q);const url=URL.createObjectURL(new Blob([new Uint8Array(data)],{type:"image/png"}));if(previewUrl.current)URL.revokeObjectURL(previewUrl.current);previewUrl.current=url;setPreview({id:q.id,url});}catch(e){setMessage(errorText(e));}
 };
 const run=async()=>{
  if(!pack||lock.current||!confirmed||!rights.trim()||unknownMissing.length||!syncValid)return;
  lock.current=true;setBusy(true);setMessage("");
  try{
   let effectiveCatalog=localCatalog;
   if(knownMissing.length){const result=await ensureZipSubjects(knownMissing);if("error" in result)throw Error(result.error);effectiveCatalog=result.catalog;setLocalCatalog(effectiveCatalog);}
   const all=pack.records.map(q=>zipDraft(q,effectiveCatalog,rights.trim(),kind));
   for(let i=current.current.processed;i<all.length;i+=10){
    const rows:Draft[]=[];
    for(let j=i;j<Math.min(i+10,all.length);j++){
     const q=pack.records[j];let path=uploaded.current.get(q.id);
     if(q.imagem_apoio&&!path){
      const img=await pack.image(q),fd=new FormData();fd.set("image",new File([new Uint8Array(img)],q.id+".png",{type:"image/png"}));
      const result=await uploadImportImage(fd);if("error" in result)throw Error(q.id+": "+result.error);
      path=result.path;uploaded.current.set(q.id,path);
     }
     rows.push({...all[j],media_path:path??null});
    }
    const r=await saveZipQuestionChunk(rows,true,repair);if("error" in r)throw Error(r.error);
    current.current={processed:i+rows.length,saved:current.current.saved+r.saved,duplicates:current.current.duplicates+r.duplicates,updated:current.current.updated+r.updated,published:current.current.published+r.published};setProgress(current.current);
   }
   if(sync&&!synced){
    const suffix=language==="en"?" · Inglês":language==="es"?" · Espanhol":"";
    const integrated=await syncOfficialZipExam({prefix,title:title.trim().slice(0,180-suffix.length)+suffix,first:Number(first),last:Number(last),language,annulled:ann});
    if("error" in integrated)throw Error("Questões importadas; simulado ainda não integrado. "+integrated.error);
    setSynced(true);
   }
   setMessage(sync?"Lote publicado e prova integrada ao banco de simulados.":"Lote de questões publicado, sem registrar prova completa.");router.refresh();
  }catch(e){setMessage(errorText(e)+" Você pode retomar a partir da última etapa concluída.");}
  finally{lock.current=false;setBusy(false);}
 };
 if(!catalog.admin)return null;
 const complete=!!pack&&progress.processed===pack.records.length&&(!sync||synced);
 return <section className={panel+" space-y-4"}>
  <header><h2 className="font-semibold">Importar pacote de questões (ZIP)</h2><p className="text-sm text-[var(--rsa-muted)]">Envie o pacote preparado com questoes.json e imagens. Não usa IA nem exige chave de API. Até 100 questões por lote. Os registros válidos serão publicados diretamente.</p></header>
  <label className="block space-y-1 text-sm font-medium">Arquivo ZIP<input type="file" accept=".zip,application/zip" className={field} disabled={busy} onChange={e=>void choose(e.target.files?.[0])}/></label>
  {fileName&&<p className="text-xs text-[var(--rsa-muted)]">{fileName}</p>}
  {pack&&<>
   <p className="font-medium">{pack.records.length} questões validadas · {new Set(pack.records.map(q=>q.disciplina)).size} disciplinas · {pack.records.filter(q=>q.imagem_apoio).length} imagens de apoio{pack.excludedAnnulled>0?" · "+pack.excludedAnnulled+" anuladas excluídas":""}</p>
   {knownMissing.length>0&&<div className="rounded-lg border border-[var(--rsa-line)] p-3 text-sm space-y-2"><p>Disciplinas ainda não disponíveis: {knownMissing.join(", ")}. Serão cadastradas ou reativadas na área correta ao enviar o lote.</p><button type="button" className={secondary} disabled={busy} onClick={()=>void registerMissing()}>Cadastrar disciplinas agora</button></div>}
   {unknownMissing.length>0&&<p role="alert" className="text-sm text-[var(--rsa-danger)]">Cadastre estas disciplinas personalizadas no catálogo: {unknownMissing.join(", ")}.</p>}
   <p className="text-xs text-[var(--rsa-muted)]">Assuntos e subassuntos inexistentes serão cadastrados automaticamente. O aluno verá o enunciado e as alternativas em texto, com imagem apenas quando necessária.</p>
   <div className="max-h-96 overflow-auto divide-y divide-[var(--rsa-line)] rounded-lg border border-[var(--rsa-line)]">
    {pack.records.map(q=><details key={q.id} className="p-3 text-sm"><summary className="cursor-pointer">{q.numero}. {q.disciplina} · {q.subassunto} · Gabarito {q.gabarito}</summary><div className="mt-2 space-y-2"><p>{q.assunto} — {q.dificuldade}</p><p className="whitespace-pre-wrap">{q.enunciado}</p><ol className="space-y-1">{Object.entries(q.alternativas).map(([letter,value])=><li key={letter}>{letter}) {value}</li>)}</ol><p>{q.resolucao}</p>{q.imagem_apoio&&<button type="button" className={secondary} disabled={busy} onClick={()=>void view(q)}>Ver figura de apoio</button>}{preview?.id===q.id&&<img src={preview.url} alt={"Figura de apoio da questão "+q.numero} className="max-w-full rounded-lg"/>}</div></details>)}
   </div>
   <label className="block space-y-1 text-sm font-medium">Tipo de autorização<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)} disabled={busy||progress.processed>0} className={field}><option value="authorized">Reprodução autorizada</option><option value="licensed">Licença de uso</option></select></label>
   <label className="block space-y-1 text-sm font-medium">Referência da autorização ou licença<textarea value={rights} onChange={e=>setRights(e.target.value)} maxLength={2000} rows={2} disabled={busy||progress.processed>0} className={field} placeholder="Informe a autorização de uso do material."/></label>
   <label className="flex gap-2 text-sm items-start"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy||progress.processed>0}/><span>Confirmo a autorização de reprodução e a conferência do gabarito, dia e caderno da prova.</span></label>
   <label className="flex gap-2 text-sm items-start"><input type="checkbox" checked={repair} onChange={e=>setRepair(e.target.checked)} disabled={busy||progress.processed>0}/><span>Corrigir questões já cadastradas com a mesma referência, preservando aprovação, gabarito e histórico.</span></label>
   <div className="space-y-3 rounded-xl border border-[var(--rsa-line)] p-3">
    <label className="flex gap-2 text-sm font-medium"><input type="checkbox" checked={sync} disabled={busy||synced} onChange={e=>setSync(e.target.checked)}/>Integrar como prova completa no banco de simulados</label>
    {sync&&<><p className="text-xs text-[var(--rsa-muted)]">Informe a numeração original e os números oficialmente anulados. A publicação do simulado só ocorre quando todas as posições estão conferidas. Desmarque apenas se for um lote parcial sem prova completa.</p>
    {!sameProof&&<p role="alert" className="text-sm text-[var(--rsa-danger)]">O lote não tem identificador único de prova. Importe separadamente por caderno.</p>}
    <label className="block text-xs font-medium">Nome da prova<input className={field} value={title} maxLength={160} disabled={busy||synced} onChange={e=>{setTitle(e.target.value);setOfficialConfirmed(false);}}/></label>
    <div className="grid grid-cols-2 gap-2"><label className="text-xs">Primeiro número original<input className={field} type="number" min={1} max={1000} value={first} disabled={busy||synced} onChange={e=>{setFirst(e.target.value);setOfficialConfirmed(false);}}/></label><label className="text-xs">Último número original<input className={field} type="number" min={1} max={1000} value={last} disabled={busy||synced} onChange={e=>{setLast(e.target.value);setOfficialConfirmed(false);}}/></label></div>
    <label className="block text-xs font-medium">Versão de idioma<select className={field} value={language} disabled={busy||synced} onChange={e=>{setLanguage(e.target.value as typeof language);setOfficialConfirmed(false);}}><option value="common">Sem escolha de idioma</option><option value="en">Inglês</option><option value="es">Espanhol</option></select></label>
    <label className="block text-xs font-medium">Questões oficialmente anuladas (separadas por vírgula)<input className={field} placeholder="Ex.: 11, 16, 19" value={annulled} disabled={busy||synced} onChange={e=>{setAnnulled(e.target.value);setOfficialConfirmed(false);}}/></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={officialConfirmed} disabled={busy||synced} onChange={e=>setOfficialConfirmed(e.target.checked)}/>Confirmo a numeração integral, a versão de idioma e as anulações do gabarito definitivo.</label></>}
   </div>
   <button type="button" className={action} disabled={busy||complete||!!unknownMissing.length||!confirmed||!rights.trim()||!syncValid} onClick={()=>void run()}>{busy?"Processando…":complete?"Lote concluído":progress.processed?"Retomar importação e publicação":"Importar e publicar"}</button>
   {(busy||progress.processed>0)&&<div role="status" className="space-y-1"><progress value={progress.processed} max={pack.records.length} className="w-full"/><p className="text-sm">{progress.processed}/{pack.records.length} processadas · {progress.published} publicadas · {progress.saved} cadastradas · {progress.updated} corrigidas · {progress.duplicates} ignoradas</p></div>}
  </>}
  {message&&<p role="status" className="text-sm">{message}</p>}
 </section>;
}
