"use client";
import {useState,useTransition,useId} from "react";
import {useRouter} from "next/navigation";
import {CircleAlert,FileUp,Plus,Save,Trash2,Check,Archive,Search,Image as ImageIcon} from "lucide-react";
import {saveQuestion,previewQuestionImport,saveImportedQuestions,reviewQuestion,addQuestionTopic,createQuestionExam,searchPublishedQuestions} from "@/app/profissional/questoes/actions";
import {csvTemplate} from "@/lib/question-bank/csv";
import {type Catalog,type Draft,type Question,type Kind,type Difficulty,field,action,secondary,panel,kinds,difficulties,letter} from "@/lib/question-bank/types";

const emptyDraft=(catalog:Catalog):Draft=>({subject_id:catalog.subjects[0]?.id||"",topic_id:null,stem:"",kind:"multiple",options:["","","","",""],difficulty:"unknown",correct_index:null,explanation:"",annulled:false,board:"",exam_name:"",exam_year:null,source_kind:"original",source_reference:"",rights_note:"",requires_image:false,media_path:null,topic_suggestion:"",subtopic_suggestion:""});
const formatError=(msg:string)=> <p className="mt-3 rounded-lg border border-[var(--rsa-line)] p-3 text-sm text-[var(--rsa-danger)]" role="alert"><CircleAlert size={16} className="mr-1 inline"/>{msg}</p>;
const hint="text-xs text-[var(--rsa-muted)]";
const labelClass="block space-y-1 text-sm font-medium";
function normalize(d:Draft){
 const options=d.kind==="multiple"?d.options.map(o=>o.trim()):d.kind==="true_false"?["Certo","Errado"]:[];
 while(options.length&&options.at(-1)==="")options.pop();
 if(d.kind==="multiple"&&(options.length<2||options.some(o=>!o)))throw new Error("Preencha pelo menos duas alternativas, sem deixar campos intermediários vazios.");
 if(d.correct_index!==null&&d.kind!=="discursive"&&d.correct_index>=options.length)throw new Error("O gabarito deve corresponder a uma alternativa preenchida.");
 return {...d,stem:d.stem.trim(),options,correct_index:d.kind==="discursive"?null:d.correct_index};
}
function SourceFields({values,onChange}:{values:Pick<Draft,"source_kind"|"source_reference"|"rights_note">;onChange:(key:keyof Draft,value:any)=>void}){
 return <div className="grid gap-3 sm:grid-cols-2">
  <label className={labelClass}>Origem do material<select className={field} value={values.source_kind} onChange={e=>onChange("source_kind",e.target.value)}><option value="original">Autoria própria / equipe</option><option value="licensed">Licença de uso</option><option value="authorized">Reprodução autorizada</option></select></label>
  <label className={labelClass}>Referência da questão<input className={field} maxLength={600} value={values.source_reference} onChange={e=>onChange("source_reference",e.target.value)} placeholder="Autor, prova, ano ou link de origem" required/></label>
  {values.source_kind!=="original"&&<label className={labelClass+" sm:col-span-2"}>Autorização de reprodução<textarea className={field} rows={2} maxLength={2000} value={values.rights_note} onChange={e=>onChange("rights_note",e.target.value)} placeholder="Registre a licença ou autorização aplicável." required/></label>}
 </div>
}
export function DraftFields({catalog,row,setRow,compact=false}:{catalog:Catalog;row:Draft;setRow:(r:Draft)=>void;compact?:boolean}){
 const uid=useId();
 const set=(k:keyof Draft,v:any)=>setRow({...row,[k]:v});
 const changeKind=(kind:Kind)=>setRow({...row,kind,options:kind==="true_false"?["Certo","Errado"]:kind==="discursive"?[]:["","","","",""],correct_index:null});
 const opts=row.kind==="multiple"?Array.from({length:6},(_,i)=>row.options[i]||""):row.kind==="true_false"?["Certo","Errado"]:[];
 return <div className="space-y-4">
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
   <label className={labelClass}>Disciplina<select className={field} required value={row.subject_id} onChange={e=>setRow({...row,subject_id:e.target.value,topic_id:null})}><option value="">Selecione</option>{catalog.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <label className={labelClass}>Assunto / subassunto<select className={field} value={row.topic_id||""} onChange={e=>set("topic_id",e.target.value||null)}><option value="">Classificar na revisão</option>{catalog.topics.filter(t=>t.subject_id===row.subject_id).map(t=><option key={t.id} value={t.id}>{t.name}{t.subtopic?" · "+t.subtopic:""}</option>)}</select></label>
   <label className={labelClass}>Tipo<select className={field} value={row.kind} onChange={e=>changeKind(e.target.value as Kind)}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
   <label className={labelClass}>Dificuldade<select className={field} value={row.difficulty} onChange={e=>set("difficulty",e.target.value as Difficulty)}>{Object.entries(difficulties).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  </div>
  {(row.topic_suggestion||row.subtopic_suggestion)&&<p className={hint}>Classificação sugerida na importação: {row.topic_suggestion} {row.subtopic_suggestion&&" · "+row.subtopic_suggestion}. Confirme no seletor de assunto.</p>}
  <label className={labelClass}>Enunciado e texto de apoio<textarea className={field} required minLength={5} maxLength={16000} rows={compact?4:6} value={row.stem} onChange={e=>set("stem",e.target.value)} placeholder="Digite o enunciado completo e os textos de apoio necessários."/></label>
  {row.kind!=="discursive"&&<fieldset className="space-y-2"><legend className="mb-2 font-semibold text-sm">Alternativas e gabarito</legend>{row.kind==="true_false"?<div className="flex flex-wrap gap-2">{opts.map((o,i)=><label key={i} className="flex items-center gap-2 rounded-lg border border-[var(--rsa-line)] p-3 text-sm"><input type="radio" name={uid+"answer"} checked={row.correct_index===i} onChange={()=>set("correct_index",i)}/>{o}</label>)}</div>:opts.map((o,i)=><div key={i} className="flex gap-2 items-center"><label className="shrink-0 flex gap-2 items-center text-sm"><input type="radio" name={uid+"answer"} checked={row.correct_index===i} onChange={()=>set("correct_index",i)} aria-label={"Gabarito "+letter(i)}/><strong>{letter(i)}</strong></label><input aria-label={"Alternativa "+letter(i)} className={field} value={o} maxLength={5000} required={i<2} onChange={e=>{const next=[...opts];next[i]=e.target.value;set("options",next);}} placeholder={"Alternativa "+letter(i)+(i>=2?" (opcional)":"")}/></div>)}
  <button type="button" className="text-xs text-[var(--rsa-link)] underline" onClick={()=>set("correct_index",null)}>Limpar gabarito (revisão pendente)</button></fieldset>}
  <label className={labelClass}>{row.kind==="discursive"?"Resposta de referência e comentário":"Resolução comentada"}<textarea className={field} rows={3} maxLength={16000} value={row.explanation} onChange={e=>set("explanation",e.target.value)} placeholder="Explique o raciocínio ou registre a resposta de referência."/></label>
  <div className="grid gap-3 sm:grid-cols-3"><label className={labelClass}>Banca<input className={field} maxLength={140} value={row.board} onChange={e=>set("board",e.target.value)} placeholder="Opcional"/></label><label className={labelClass}>Prova / concurso<input className={field} maxLength={180} value={row.exam_name} onChange={e=>set("exam_name",e.target.value)} placeholder="Opcional"/></label><label className={labelClass}>Ano<input className={field} type="number" min={1900} max={2100} value={row.exam_year??""} onChange={e=>set("exam_year",e.target.value?Number(e.target.value):null)}/></label></div>
  <SourceFields values={row} onChange={set}/>
  <div className="flex flex-wrap items-center gap-4 text-sm"><label className="flex gap-2 items-center"><input type="checkbox" checked={row.annulled} onChange={e=>set("annulled",e.target.checked)}/> Questão anulada</label><label className="flex gap-2 items-center"><input type="checkbox" checked={row.requires_image} onChange={e=>set("requires_image",e.target.checked)}/> Questão depende de imagem ou gráfico</label></div>
 </div>;
}
export function QuestionEditor({catalog,initial,onSaved}:{catalog:Catalog;initial?:Draft;onSaved?:()=>void}){
 const [row,setRow]=useState<Draft>(()=>initial||emptyDraft(catalog));const [pending,start]=useTransition();const [msg,setMsg]=useState("");const [ok,setOk]=useState(false);const router=useRouter();
 return <form className="space-y-4" onSubmit={e=>{e.preventDefault();setMsg("");setOk(false);const fd=new FormData(e.currentTarget);try{fd.set("question",JSON.stringify(normalize(row)));}catch(err){setMsg((err as Error).message);return;}start(async()=>{const r=await saveQuestion(fd);if("error" in r){setMsg(r.error);return;}setOk(true);setMsg(r.duplicates?"Questão duplicada — não cadastrada.":"Questão enviada para revisão administrativa.");if(!initial&&!r.duplicates)setRow(emptyDraft(catalog));router.refresh();onSaved?.();});}}>
  <DraftFields catalog={catalog} row={row} setRow={setRow}/>
  <label className={labelClass}><span className="inline-flex items-center gap-2"><ImageIcon size={16}/> Imagem da questão (opcional, até 2 MB)</span><input name="image" type="file" accept="image/png,image/jpeg,image/webp" className={field}/></label>
  {row.image_url&&<img src={row.image_url} alt="Imagem anexada" className="max-h-48 rounded-lg object-contain"/>}
  <label className="flex items-start gap-2 text-sm"><input name="rights_confirm" type="checkbox" className="mt-1" required/>Confirmo que o material é próprio ou que sua reprodução foi autorizada.</label>
  <button className={action+" inline-flex items-center gap-2"} disabled={pending||!catalog.subjects.length}><Save size={16}/>{pending?"Salvando…":initial?"Salvar e reenviar para revisão":"Enviar para revisão"}</button>
  {msg&&(ok?<p role="status" className="text-sm text-[var(--rsa-success)]">{msg}</p>:formatError(msg))}
 </form>;
}
export function ImportQuestions({catalog,aiEnabled}:{catalog:Catalog;aiEnabled:boolean}){
 const [mode,setMode]=useState<"csv"|"pdf">("csv");const [rows,setRows]=useState<Draft[]>([]);const [warning,setWarning]=useState("");const [msg,setMsg]=useState("");const [ok,setOk]=useState(false);const [pending,start]=useTransition();
 const router=useRouter();
 const download=()=>{const url=URL.createObjectURL(new Blob(["\uFEFF"+csvTemplate],{type:"text/csv;charset=utf-8;"}));const a=document.createElement("a");a.href=url;a.download="modelo-banco-questoes.csv";a.click();URL.revokeObjectURL(url);};
 return <div className="space-y-5">
  <div className="flex flex-wrap gap-2"><button type="button" className={mode==="csv"?action:secondary} onClick={()=>{setMode("csv");setRows([]);setMsg("");}}>Planilha CSV</button><button type="button" className={mode==="pdf"?action:secondary} onClick={()=>{setMode("pdf");setRows([]);setMsg("");}}>PDF com IA</button></div>
  <form className={panel+" space-y-4"} onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);fd.set("mode",mode);setRows([]);setMsg("");setOk(false);start(async()=>{const r=await previewQuestionImport(fd);if("error" in r){setMsg(r.error);return;}setRows(r.rows||[]);setWarning(r.warning||"");});}}>
   <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{mode==="csv"?"Importar planilha":"Extrair questões de PDF"}</h2>{mode==="csv"&&<button className={secondary} type="button" onClick={download}>Baixar modelo CSV</button>}</div>
   <p className={hint}>{mode==="csv"?"Exporte a planilha em CSV UTF-8. Até 100 questões por lote. O cabeçalho do modelo é obrigatório.":"Até 25 questões por extração e 3,5 MB por PDF. A IA usa o texto e as páginas do material; confira a extração, inclusive questões com figuras."}</p>
   {mode==="pdf"&&!aiEnabled&&<p role="alert" className="text-sm text-[var(--rsa-warn)]">Extração por IA aguardando configuração da chave da API pela administração. A importação CSV já funciona.</p>}
   <label className={labelClass}>Disciplina padrão<select name="subject_id" className={field} required><option value="">Selecione</option>{catalog.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <label className={labelClass}>Tipo de origem<select name="source_kind" className={field}><option value="original">Material próprio</option><option value="licensed">Licenciado</option><option value="authorized">Autorizado</option></select></label>
   <label className={labelClass}>Referência do lote<input name="source_reference" className={field} required maxLength={600} placeholder="Prova, autor, ano ou referência"/></label>
   <label className={labelClass}>Licença ou autorização (quando não for material próprio)<textarea name="rights_note" className={field} rows={2} maxLength={2000}/></label>
   {mode==="pdf"&&<label className={labelClass}>Intervalo de questões (opcional)<input name="range" className={field} placeholder="Ex.: questões 1 a 25" maxLength={120}/></label>}
   <label className={labelClass}>Arquivo<input name="file" type="file" className={field} accept={mode==="csv"?".csv,text/csv":"application/pdf,.pdf"} required/></label>
   <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="rights_confirm" required className="mt-1"/>Confirmo que tenho autorização de uso e, para PDF com IA, de processamento do material pela API.</label>
   <button className={action+" inline-flex items-center gap-2"} disabled={pending||!catalog.subjects.length||(mode==="pdf"&&!aiEnabled)}><FileUp size={16}/>{pending?"Processando arquivo…":"Pré-visualizar questões"}</button>
  </form>
  {rows.length>0&&<section className={panel+" space-y-3"}><div className="flex flex-wrap gap-2 items-center justify-between"><div><h2 className="font-semibold">{rows.length} questões para revisão</h2><p className={hint}>{warning}</p></div><button type="button" className={action} disabled={pending} onClick={()=>{setMsg("");setOk(false);let clean:Draft[];try{clean=rows.map(normalize);}catch(e){setMsg((e as Error).message);return;}start(async()=>{const r=await saveImportedQuestions(clean);if("error" in r){setMsg(r.error);return;}setOk(true);setMsg(r.saved+" enviada(s) à revisão · "+r.duplicates+" duplicada(s) ignorada(s).");setRows([]);router.refresh();});}}>Enviar lote para revisão</button></div>
  {rows.map((row,i)=><details key={i} className="rounded-xl border border-[var(--rsa-line)] p-3"><summary className="cursor-pointer font-medium text-sm">{i+1}. {row.stem.slice(0,100)||"Enunciado não identificado"}{row.requires_image?" · imagem necessária":""}{row.correct_index===null&&row.kind!=="discursive"&&!row.annulled?" · sem gabarito":""}</summary><div className="mt-4"><DraftFields compact catalog={catalog} row={row} setRow={next=>setRows(prev=>prev.map((r,j)=>i===j?next:r))}/><button className={secondary+" mt-3 text-[var(--rsa-danger)]"} type="button" onClick={()=>setRows(prev=>prev.filter((_,j)=>i!==j))}><Trash2 size={14} className="inline mr-1"/>Remover do lote</button></div></details>)}</section>}
  {msg&&(ok?<p role="status" className="text-sm text-[var(--rsa-success)]">{msg}</p>:formatError(msg))}
 </div>;
}
export function ReviewControls({q,admin,canEdit,catalog}:{q:Draft&{id:string};admin:boolean;canEdit:boolean;catalog:Catalog}){
 const [editing,setEditing]=useState(false),[note,setNote]=useState(""),[msg,setMsg]=useState("");const [pending,start]=useTransition();const router=useRouter();
 const review=(decision:string)=>{if(decision==="archived"&&!confirm("Arquivar esta questão? Ela deixará de aparecer em novas listas e simulados."))return;setMsg("");start(async()=>{const r=await reviewQuestion(q.id,decision,note);if("error" in r){setMsg(r.error);return;}router.refresh();});};
 return <div className="mt-4 border-t border-[var(--rsa-line)] pt-3 space-y-3">
 {q.review_note&&<p className="text-sm">Motivo da revisão: {q.review_note}</p>}
 {canEdit&&["pending","rejected"].includes(q.status||"")&&<button type="button" className={secondary} onClick={()=>setEditing(v=>!v)}>{editing?"Fechar edição":"Editar questão"}</button>}
 {editing&&<QuestionEditor catalog={catalog} initial={q} onSaved={()=>setEditing(false)}/>}
 {admin&&<div className="space-y-2">{q.status==="pending"&&<><label className={labelClass}>Observação da revisão<textarea className={field} rows={2} value={note} maxLength={1000} onChange={e=>setNote(e.target.value)} placeholder="Obrigatória ao devolver uma questão"/></label><div className="flex flex-wrap gap-2"><button type="button" className={action} disabled={pending||editing} onClick={()=>review("published")}><Check size={16} className="inline mr-1"/>Aprovar e publicar</button><button type="button" className={secondary} disabled={pending||note.trim().length<3} onClick={()=>review("rejected")}>Devolver para ajuste</button></div></>}
 {q.status!=="archived"&&<button type="button" className={secondary+" text-[var(--rsa-danger)]"} disabled={pending} onClick={()=>review("archived")}><Archive size={16} className="inline mr-1"/>Arquivar</button>}</div>}
 {msg&&formatError(msg)}
 </div>;
}
export function TopicForm({catalog}:{catalog:Catalog}){
 const [msg,setMsg]=useState(""),[ok,setOk]=useState(false),[pending,start]=useTransition();const router=useRouter();
 return <form className={panel+" space-y-3"} onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);start(async()=>{const r=await addQuestionTopic(fd);setOk(!("error" in r));setMsg("error" in r?r.error:"Assunto cadastrado.");router.refresh();});}}><h2 className="font-semibold">Cadastrar assunto</h2><div className="grid gap-3 sm:grid-cols-3"><label className={labelClass}>Disciplina<select className={field} name="subject" required>{catalog.subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className={labelClass}>Assunto<input className={field} name="name" maxLength={140} required/></label><label className={labelClass}>Subassunto (opcional)<input className={field} name="subtopic" maxLength={140}/></label></div><button disabled={pending||!catalog.subjects.length} className={action}><Plus size={16} className="inline mr-1"/>Cadastrar</button>{msg&&(ok?<p className="text-sm text-[var(--rsa-success)]">{msg}</p>:formatError(msg))}</form>;
}
export function ExamBuilder({studentId,initial}:{studentId?:string;initial:Question[]}){
 const [rows,setRows]=useState<Question[]>(initial);const [selected,setSelected]=useState<Question[]>([]);const [search,setSearch]=useState("");const [savedSearch,setSavedSearch]=useState("");const [offset,setOffset]=useState(0);const [msg,setMsg]=useState("");const [ok,setOk]=useState(false);const [pending,start]=useTransition();const router=useRouter();
 const find=(p:number,query:string)=>start(async()=>{const r=await searchPublishedQuestions(query,p);if("error" in r){setMsg(r.error);return;}setRows(r.rows as Question[]);setOffset(p);setSavedSearch(query);});
 return <form className={panel+" space-y-4"} onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);setMsg("");start(async()=>{const r=await createQuestionExam(fd,selected.map(q=>q.id),studentId);setOk(!("error" in r));setMsg("error" in r?r.error:"Publicado com sucesso.");if(!("error" in r))setSelected([]);router.refresh();});}}>
 <h2 className="font-semibold">{studentId?"Criar lista para o mentorado":"Montar prova ou simulado oficial"}</h2>
 <label className={labelClass}>Título<input name="title" className={field} required maxLength={180} placeholder={studentId?"Ex.: Revisão de funções":"Ex.: Simulado preparatório de Matemática"}/></label>
 {studentId?<label className={labelClass}>Prazo (opcional)<input name="due" type="date" className={field}/></label>:<div className="grid gap-3 sm:grid-cols-3"><label className={labelClass}>Tipo<select name="kind" className={field}><option value="official">Simulado oficial</option><option value="previous">Prova anterior</option></select></label><label className={labelClass}>Banca<input name="board" className={field} maxLength={140}/></label><label className={labelClass}>Ano<input name="year" type="number" min={1900} max={2100} className={field}/></label></div>}
 <div className="flex items-center gap-2"><input aria-label="Buscar questão publicada" className={field} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar pelo enunciado" onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();find(0,search);}}}/><button type="button" className={secondary} onClick={()=>find(0,search)} disabled={pending}><Search size={18}/></button></div>
 <div className="max-h-80 overflow-y-auto rounded-lg border border-[var(--rsa-line)] divide-y divide-[var(--rsa-line)]">{rows.slice(0,20).map(q=><label key={q.id} className="flex items-start gap-2 p-3 text-sm cursor-pointer"><input type="checkbox" className="mt-1" checked={selected.some(x=>x.id===q.id)} onChange={e=>setSelected(prev=>e.target.checked?prev.length<200?[...prev,q]:prev:prev.filter(x=>x.id!==q.id))}/><span><strong>{q.stem.slice(0,180)}</strong><span className="block text-xs text-[var(--rsa-muted)]">{q.subject_name} · {q.topic_name||"Sem assunto"}</span></span></label>)}{!rows.length&&<p className="p-4 text-sm">Nenhuma questão publicada.</p>}</div>
 <div className="flex justify-between"><button type="button" disabled={!offset||pending} className={secondary} onClick={()=>find(Math.max(0,offset-20),savedSearch)}>Anterior</button><button type="button" disabled={rows.length<=20||pending} className={secondary} onClick={()=>find(offset+20,savedSearch)}>Próxima</button></div>
 <div className="rounded-lg border border-[var(--rsa-line)] p-3"><h3 className="font-semibold text-sm">{selected.length} questões selecionadas</h3>{selected.map((q,i)=><div key={q.id} className="flex items-center justify-between gap-2 border-b border-[var(--rsa-line)] py-2 text-sm"><span>{i+1}. {q.stem.slice(0,80)}</span><div className="flex gap-2"><button type="button" aria-label="Mover para cima" disabled={i===0} onClick={()=>setSelected(prev=>{const next=[...prev];[next[i-1],next[i]]=[next[i],next[i-1]];return next;})}>↑</button><button type="button" aria-label="Remover questão" onClick={()=>setSelected(prev=>prev.filter(x=>x.id!==q.id))}><Trash2 size={15}/></button></div></div>)}</div>
 <button className={action} disabled={!selected.length||pending}>{pending?"Publicando…":studentId?"Publicar lista para o aluno":"Publicar prova"}</button>{msg&&(ok?<p className="text-sm text-[var(--rsa-success)]">{msg}</p>:formatError(msg))}
 </form>;
}
