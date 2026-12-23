"use client";

import {useEffect,useMemo,useRef,useState,type CSSProperties,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {CheckCircle2,ChevronDown,FilePenLine,Save,Send} from "lucide-react";
import {createSupabaseBrowserClient} from "@/lib/supabase/client";
import {AUDIO_TYPES,audioMime,criterionColors,orderedCriteria,type DigitalFeedback,type DocumentSource,type Mark,type Rubric} from "@/lib/digital-essay";
import EssayDocumentViewer,{type Tool} from "@/components/essay-correction/document-viewer";
import AudioFeedback from "@/components/essay-correction/audio-feedback";
import {saveDigitalCorrection} from "../../actions";

type Props = {
 assignmentId:string;essayId:string;correctorId:string;models:Rubric[];preferredRubricId:string|null;
 text:string|null;fileUrl:string|null;initialRubricId:string|null;initialScores:Record<string,number|null>;
 initialScore:number|null;initialFeedback:string|null;initialDigital:DigitalFeedback|null;
 initialAudioPath:string|null;initialAudioUrl:string|null;legacyCorrectionUrl:string|null;
};
const FIELD="mt-1.5 block w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2.5 text-sm text-[var(--rsa-text)]";
const ACTION="rsa-digital-control rsa-action inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
const SECONDARY="rsa-digital-control inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
const LABEL="block text-xs font-semibold text-[var(--rsa-muted)]";

export default function CorrectionWorkspace(props:Props){
 const router=useRouter();const form=useRef<HTMLFormElement>(null);const submitting=useRef(false);
 const [rubricId,setRubricId]=useState(()=>props.initialRubricId?(props.models.some(m=>m.id===props.initialRubricId)?props.initialRubricId:""):[props.preferredRubricId,props.models[0]?.id].find(id=>id&&props.models.some(m=>m.id===id))||"");
 const rubric=props.models.find(m=>m.id===rubricId);
 const criteria=useMemo(()=>orderedCriteria(rubric?.rubric_criteria||[]),[rubric]);
 const colors=useMemo(()=>criterionColors(criteria),[criteria]);
 const labels=useMemo(()=>Object.fromEntries(criteria.map(c=>[c.id,c.title])),[criteria]);
 const [scores,setScores]=useState<Record<string,string>>(()=>Object.fromEntries(Object.entries(props.initialScores).map(([id,score])=>[id,score===null?"":String(score)])));
 const [notes,setNotes]=useState<Record<string,string>>(props.initialDigital?.criterionFeedback||{});
 const [feedback,setFeedback]=useState(props.initialFeedback||"");
 const priorSum=Object.values(props.initialScores).reduce<number>((s,v)=>s+(v??0),0);
 const [manualScore,setManualScore]=useState(props.initialScore!==null&&props.initialScore!==priorSum?String(props.initialScore):"");
 const [sourceKind,setSourceKind]=useState<"text"|"file">(()=>props.initialDigital?.source.kind==="file"?"file":props.initialDigital?.source.kind==="text"?"text":props.text?.trim()?"text":"file");
 const source=useMemo<DocumentSource|null>(()=>sourceKind==="text"&&props.text?{kind:"text",text:props.text}:sourceKind==="file"&&props.fileUrl?{kind:"file",url:props.fileUrl}:null,[sourceKind,props.text,props.fileUrl]);
 const [marks,setMarks]=useState<Mark[]>(props.initialDigital?.marks||[]);
 const [past,setPast]=useState<Mark[][]>([]);
 const [tool,setTool]=useState<Tool>("pen"),[activeCriterion,setActiveCriterion]=useState<string|null>(null);
 const [audioFile,setAudioFile]=useState<File|null>(null),[audioPath,setAudioPath]=useState(props.initialAudioPath),[audioUrl,setAudioUrl]=useState(props.initialAudioUrl);
 const [recording,setRecording]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState<{error?:boolean;text:string}|null>(null);
 const [dirty,setDirty]=useState(false);
 const [legacyFile,setLegacyFile]=useState<File|null>(null);
 const uploadedRef=useRef<{file:File;path:string}|null>(null);
 const allScores=criteria.length>0&&criteria.every(c=>scores[c.id]!==undefined&&scores[c.id]!=="");
 const sum=criteria.reduce((s,c)=>s+Number(scores[c.id]||0),0);
 const selectedName=props.models.find(m=>m.id===props.preferredRubricId)?.title;
 const validateScores=()=>criteria.every(c=>scores[c.id]===""||scores[c.id]===undefined||Number.isFinite(Number(scores[c.id]))&&Number(scores[c.id])>=0&&Number(scores[c.id])<=Number(c.max_score));
 useEffect(()=>{
  const before=(event:BeforeUnloadEvent)=>{if(dirty){event.preventDefault();event.returnValue="";}};
  window.addEventListener("beforeunload",before);return()=>window.removeEventListener("beforeunload",before);
 },[dirty]);
 function changeMarks(next:Mark[]){setPast(prev=>[...prev.slice(-24),marks]);setMarks(next);setDirty(true);setMessage(null);}
 function undo(){if(!past.length)return;setMarks(past[past.length-1]);setPast(prev=>prev.slice(0,-1));setDirty(true);}
 function changeModel(id:string){
  if(id===rubricId)return;
  const hasCompetency=marks.some(m=>m.criterionId)||Object.values(notes).some(x=>x.trim())||Object.values(scores).some(x=>x!=="");
  if(hasCompetency&&!window.confirm("Trocar o modelo remove as notas, os comentários por competência e as marcações vinculadas ao modelo anterior. As marcações gerais, o parecer e o áudio serão mantidos. Continuar?"))return;
  setRubricId(id);setScores({});setNotes({});setManualScore("");setMarks(prev=>prev.filter(m=>!m.criterionId));setPast([]);setActiveCriterion(null);setDirty(true);
 }
 function changeSource(kind:"text"|"file"){
  if(kind===sourceKind)return;
  if(marks.length&&!window.confirm("As marcações estão ligadas ao documento atual. Ao trocar o original, as marcações na folha serão removidas. Continuar?"))return;
  setSourceKind(kind);setMarks([]);setPast([]);setDirty(true);
 }
 function removeAudio(){
  if(uploadedRef.current&&uploadedRef.current.path!==audioPath){const path=uploadedRef.current.path;uploadedRef.current=null;void createSupabaseBrowserClient().storage.from("essay-correction-audio").remove([path]);}
  setAudioFile(null);setAudioPath(null);setAudioUrl(null);setDirty(true);
 }
 async function save(status:"draft"|"completed"){
  if(submitting.current||recording)return;
  setMessage(null);
  if(!rubric||!criteria.length){setMessage({error:true,text:"Selecione um modelo de correção com competências cadastradas."});return;}
  if(!validateScores()){setMessage({error:true,text:"Confira os limites das notas por competência."});return;}
  if(manualScore!==""&&(!Number.isFinite(Number(manualScore))||Number(manualScore)<0||Number(manualScore)>Number(rubric.max_score))){setMessage({error:true,text:"A nota final ultrapassa o limite do modelo."});return;}
  if(status==="completed"&&(!allScores||!feedback.trim())){setMessage({error:true,text:"Preencha todas as notas por competência e o parecer geral antes de concluir."});return;}
  if(status==="completed"&&!window.confirm("Publicar esta devolutiva para o aluno? As notas, marcações e o áudio ficarão disponíveis e a correção será concluída."))return;
  if(!source&&marks.length){setMessage({error:true,text:"O original não está disponível. Atualize a página antes de salvar as marcações."});return;}
  submitting.current=true;setBusy(true);
  try{
   let nextAudio=audioPath;
   if(audioFile){
    if(uploadedRef.current?.file===audioFile){nextAudio=uploadedRef.current.path;}
    else{
     const type=audioMime(audioFile.type),ext=AUDIO_TYPES[type];if(!ext)throw new Error("Formato de áudio não permitido.");
     const path=props.correctorId+"/"+props.assignmentId+"/"+crypto.randomUUID()+"."+ext;
     const supabase=createSupabaseBrowserClient();
     const {error}=await supabase.storage.from("essay-correction-audio").upload(path,audioFile,{contentType:type,upsert:false});
     if(error)throw new Error("Não foi possível enviar o áudio: "+error.message);
     if(uploadedRef.current&&uploadedRef.current.path!==audioPath)await supabase.storage.from("essay-correction-audio").remove([uploadedRef.current.path]);
     uploadedRef.current={file:audioFile,path};nextAudio=path;
    }
   }
   const data=new FormData();
   data.set("assignment_id",props.assignmentId);data.set("essay_id",props.essayId);data.set("status",status);
   data.set("rubric_id",rubricId);data.set("score",manualScore);data.set("general_feedback",feedback);
   for(const criterion of criteria)data.set("criterion_"+criterion.id,scores[criterion.id]||"");
   data.set("source_kind",sourceKind);
   data.set("digital_feedback",JSON.stringify({marks,criterionFeedback:notes}));
   data.set("audio_storage_path",nextAudio||"");
   if(legacyFile)data.set("correction_file",legacyFile);
   const result=await saveDigitalCorrection(data);
   if(!result.success)throw new Error(result.error||"Não foi possível salvar a correção.");
   // Load a fresh playback URL only after the database references the recording.
   if(audioFile&&nextAudio){
    try{const {data:signed}=await createSupabaseBrowserClient().storage.from("essay-correction-audio").createSignedUrl(nextAudio,3600);setAudioUrl(signed?.signedUrl||null);}catch{}
   }
   setAudioPath(nextAudio);setAudioFile(null);setLegacyFile(null);uploadedRef.current=null;setDirty(false);
   setMessage({text:status==="completed"?"Correção concluída e publicada.":"Rascunho salvo. Você pode continuar depois."});
   if(result.completed){router.push("/corrector?completed=1");router.refresh();}
  }catch(error){setMessage({error:true,text:error instanceof Error?error.message:"Não foi possível salvar. As alterações continuam nesta página."});}
  finally{submitting.current=false;setBusy(false);}
 }
 function onSubmit(e:FormEvent<HTMLFormElement>){e.preventDefault();const submitter=(e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;void save(submitter?.value==="completed"?"completed":"draft");}
 return <form ref={form} onSubmit={onSubmit} noValidate className="rsa-digital-workspace space-y-5">
  <div className="rsa-work-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3 sm:p-4">
   <div className="flex items-center gap-2 text-sm"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--rsa-accent-soft)] text-[var(--rsa-link)]"><FilePenLine size={17}/></span><div><p className="font-semibold">Correção digital</p><p className="text-xs text-[var(--rsa-muted)]">{dirty?"Alterações ainda não salvas":"Salve o rascunho ou publique a devolutiva."}</p></div></div>
   <div className="flex flex-wrap gap-2"><button type="submit" value="draft" disabled={busy||recording} className={SECONDARY}><Save size={16}/>{busy?"Salvando...":"Salvar rascunho"}</button><button type="submit" value="completed" disabled={busy||recording} className={ACTION}><Send size={16}/> Concluir e enviar</button></div>
   {message&&<p role={message.error?"alert":"status"} className={"w-full rounded-xl p-3 text-sm "+(message.error?"bg-red-50":"bg-green-50")}>{message.text}</p>}
  </div>
  <div className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(320px,365px)]">
   <section className="rsa-work-panel min-w-0 space-y-3 rounded-2xl border p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Folha da redação</h2>{props.text?.trim()&&props.fileUrl&&<div className="flex gap-1 rounded-lg border border-[var(--rsa-line)] p-1">{(["text","file"] as const).map(kind=><button disabled={busy} key={kind} type="button" onClick={()=>changeSource(kind)} aria-pressed={sourceKind===kind} className={"rounded-md px-3 py-1.5 text-xs font-semibold "+(sourceKind===kind?"rsa-action":"")}>{kind==="text"?"Texto digitado":"Arquivo enviado"}</button>)}</div>}</div>
    <div className="flex flex-wrap gap-1.5"><button type="button" disabled={busy} onClick={()=>setActiveCriterion(null)} aria-pressed={!activeCriterion} className={"rounded-lg border border-[var(--rsa-line)] px-3 py-2 text-xs font-semibold "+(!activeCriterion?"rsa-action":"")}><span className="mr-1.5 inline-block h-3 w-3 rounded-full align-middle" style={{background:"#4b5563"}}/>Geral</button>{criteria.map((c,i)=><button type="button" disabled={busy} key={c.id} onClick={()=>setActiveCriterion(c.id)} aria-pressed={activeCriterion===c.id} title={c.title} className={"rounded-lg border px-3 py-2 text-xs font-semibold "+(activeCriterion===c.id?"rsa-action border-transparent":"border-[var(--rsa-line)]")}><span className="mr-1.5 inline-block h-3 w-3 rounded-full align-middle ring-1 ring-white/60" style={{background:colors[c.id]}}/>C{i+1}</button>)}</div>
    {source?<EssayDocumentViewer key={sourceKind} source={source} marks={marks} colors={colors} labels={labels} criterionId={activeCriterion} tool={tool} onTool={setTool} onMarks={changeMarks} onUndo={undo} canUndo={past.length>0} disabled={busy}/>:<p className="rounded-xl bg-amber-50 p-4 text-sm">Documento indisponível. Atualize a página ou consulte o suporte.</p>}
   </section>
   <aside className="min-w-0 space-y-4">
    <section className="rsa-work-panel space-y-4 rounded-2xl border p-4">
     <label className={LABEL}>Modelo de correção<select value={rubricId} disabled={busy} onChange={e=>changeModel(e.target.value)} className={FIELD}><option value="">Selecionar modelo</option>{props.models.map(model=><option key={model.id} value={model.id}>{model.title} · {model.max_score} pts</option>)}</select></label>
     {props.initialRubricId&&!props.models.some(m=>m.id===props.initialRubricId)&&!rubricId&&<p className="rounded-lg bg-amber-50 p-2 text-xs">O modelo do rascunho foi desativado. Selecione outro para continuar.</p>}
     {selectedName&&<p className="text-xs text-[var(--rsa-muted)]">Preferência informada pelo aluno: <strong>{selectedName}</strong></p>}
     {rubric?.instructions&&<details className="rounded-xl border border-[var(--rsa-line)] p-3 text-xs"><summary className="cursor-pointer font-semibold">Orientações do modelo</summary><p className="mt-2 whitespace-pre-wrap">{rubric.instructions}</p></details>}
     {rubric&&<div className="rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface-2)] p-3"><p className="text-xs text-[var(--rsa-muted)]">Nota total {allScores?"":"parcial"}</p><p className="rsa-digital-total mt-1 flex items-baseline gap-1 text-3xl font-bold tabular-nums">{manualScore||Number(sum.toFixed(2)).toLocaleString("pt-BR")} <span className="text-sm font-normal text-[var(--rsa-muted)]">/ {Number(rubric.max_score).toLocaleString("pt-BR")}</span></p><p className="mt-1 text-xs text-[var(--rsa-muted)]">{criteria.filter(c=>scores[c.id]!==undefined&&scores[c.id]!=="").length} de {criteria.length} competências preenchidas</p></div>}
     <div className="space-y-2">{criteria.map((criterion,i)=><article key={criterion.id} className="rsa-digital-criterion rounded-xl border border-[var(--rsa-line)] p-3" style={{"--criterion-color":colors[criterion.id]} as CSSProperties}>
      <div className="flex items-start gap-2"><button type="button" disabled={busy} onClick={()=>{setActiveCriterion(criterion.id);setTool("pen");}} aria-pressed={activeCriterion===criterion.id} className="min-w-0 flex-1 text-left"><span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--rsa-muted)]"><span className="h-3 w-3 rounded-full" style={{backgroundColor:colors[criterion.id]}}/>Competência {i+1}</span><span className="mt-1 block text-sm font-semibold leading-snug">{criterion.title}</span></button><label className="w-[82px] shrink-0 text-right text-xs text-[var(--rsa-muted)]">/{criterion.max_score}<input aria-label={"Nota de "+criterion.title} type="number" inputMode="decimal" min="0" max={criterion.max_score} step=".01" value={scores[criterion.id]??""} onChange={e=>{setScores(prev=>({...prev,[criterion.id]:e.target.value}));setDirty(true);}} disabled={busy} className={FIELD+" text-right font-semibold px-2"}/></label></div>
      <details className="mt-2"><summary className="flex cursor-pointer items-center justify-between text-xs font-semibold text-[var(--rsa-link)]">Comentário da competência <ChevronDown size={15}/></summary>{criterion.description&&<p className="mt-2 text-xs text-[var(--rsa-muted)]">{criterion.description}</p>}<textarea aria-label={"Devolutiva de "+criterion.title} value={notes[criterion.id]||""} maxLength={4000} disabled={busy} rows={3} onChange={e=>{setNotes(prev=>({...prev,[criterion.id]:e.target.value}));setDirty(true);}} placeholder="Explique a nota e o que melhorar..." className={FIELD}/></details>
     </article>)}</div>
     {rubric&&<details className="text-xs"><summary className="cursor-pointer text-[var(--rsa-muted)]">Ajuste manual da nota total (opcional)</summary><input type="number" min="0" max={rubric.max_score} step=".01" aria-label="Nota total alternativa" value={manualScore} disabled={busy} onChange={e=>{setManualScore(e.target.value);setDirty(true);}} placeholder="Soma automática" className={FIELD}/></details>}
    </section>
    <section className="rsa-work-panel space-y-3 rounded-2xl border p-4">
     <label className="block font-semibold">Parecer geral<textarea rows={5} maxLength={20000} disabled={busy} value={feedback} onChange={e=>{setFeedback(e.target.value);setDirty(true);}} placeholder="Pontos positivos e orientações para a próxima redação..." className={FIELD}/></label>
     <AudioFeedback file={audioFile} existingUrl={audioUrl} disabled={busy} onRecording={setRecording} onFile={f=>{setAudioFile(f);setDirty(true);}} onRemove={removeAudio}/>
     <details className="border-t border-[var(--rsa-line)] pt-3 text-xs"><summary className="cursor-pointer font-semibold">Anexar arquivo corrigido adicional</summary><input type="file" aria-label="Arquivo corrigido adicional" accept=".pdf,.jpg,.jpeg,.png,.txt,.doc,.docx" disabled={busy} onChange={e=>{setLegacyFile(e.target.files?.[0]||null);setDirty(true);}} className={FIELD}/>{legacyFile&&<p className="mt-1 text-xs">{legacyFile.name}</p>}{props.legacyCorrectionUrl&&<a href={props.legacyCorrectionUrl} target="_blank" rel="noreferrer" className="mt-2 block font-semibold text-[var(--rsa-link)] underline">Abrir arquivo adicional salvo</a>}</details>
     <button type="submit" value="draft" disabled={busy||recording} className={SECONDARY+" w-full"}><Save size={16}/> Salvar rascunho</button><button type="submit" value="completed" disabled={busy||recording} className={ACTION+" w-full"}><CheckCircle2 size={17}/> Concluir correção</button>
     {message&&<p role={message.error?"alert":"status"} className={"rounded-lg p-2 text-xs "+(message.error?"bg-red-50":"bg-green-50")}>{message.text}</p>}
    </section>
   </aside>
  </div>
 </form>;
}
