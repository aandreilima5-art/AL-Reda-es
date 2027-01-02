"use client";

import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {ArrowUpRight,BookOpen,Check,CheckCircle2,ChevronRight,Clock,ExternalLink,FileText,Layers,MessageCircle,Play,Send,Video,X} from "lucide-react";
import QuestionForm from "../../duvidas/question-form";

type RailLesson={id:string;title:string;kind:string;duration_seconds:number|null;href:string;done:boolean};
type QuestionSubject={id:string;name:string};
type Props={
 moduleTitle:string;lessons:RailLesson[];activeId:string;modulesHref:string;faqHref?:string;
 questionSubjects:QuestionSubject[];questionSubjectsError:boolean;initialSubject:string;lessonContext:string;
};
const muted="text-[var(--rsa-muted)]";
const iconFor=(kind:string)=>kind==="video"?Play:kind==="live"?Video:kind==="text"?FileText:ExternalLink;
const kindLabel:Record<string,string>={video:"Vídeo",text:"Texto",live:"Ao vivo",external:"Conteúdo externo"};

export default function CourseLessonSidebar({moduleTitle,lessons,activeId,modulesHref,faqHref,questionSubjects,questionSubjectsError,initialSubject,lessonContext}:Props){
 const done=lessons.filter(l=>l.done).length;
 const percent=lessons.length?Math.round(done/lessons.length*100):0;
 const activeIndex=lessons.findIndex(l=>l.id===activeId);
 const list=useRef<HTMLDivElement>(null),activeRow=useRef<HTMLAnchorElement>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 const [sent,setSent]=useState(false);
 const canAsk=questionSubjects.length>0&&!questionSubjectsError;
 // Keep the current lesson in view without scrolling the player or page.
 useEffect(()=>{
  const box=list.current,row=activeRow.current;
  if(!box||!row)return;
  const boxRect=box.getBoundingClientRect(),rowRect=row.getBoundingClientRect();
  if(rowRect.top<boxRect.top)box.scrollTop+=rowRect.top-boxRect.top-8;
  else if(rowRect.bottom>boxRect.bottom)box.scrollTop+=rowRect.bottom-boxRect.bottom+8;
 },[activeId]);
 return <aside className="rsa-lesson-sidebar min-w-0 space-y-3" aria-label="Navegação e suporte da aula">
  <section className="rsa-work-panel rsa-lesson-rail overflow-hidden rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)]" aria-labelledby="lesson-rail-title">
   <div className="rsa-lesson-rail-header space-y-3 p-4">
    <div className="flex items-center gap-3">
     <span className="rsa-lesson-rail-icon grid size-10 shrink-0 place-items-center rounded-xl"><BookOpen size={20} aria-hidden/></span>
     <div className="min-w-0 flex-1"><h2 id="lesson-rail-title" className="text-base font-bold leading-tight">Aulas do módulo</h2><p className={"mt-1 break-words text-xs leading-snug "+muted}>{moduleTitle}</p></div>
    </div>
    <div className="rsa-lesson-rail-progress rounded-xl p-3">
     <div className="flex items-center justify-between gap-3"><div className="min-w-0"><p className={"text-xs font-medium "+muted}>Progresso do módulo</p><p className="mt-1 text-sm font-bold tabular-nums">{done} de {lessons.length} concluídas</p></div><span className="text-xl font-bold tabular-nums">{percent}%</span></div>
     <div className="rsa-lesson-progress-track mt-2.5 h-1.5 overflow-hidden rounded-full" role="progressbar" aria-label="Progresso do módulo" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><div className="rsa-lesson-progress-fill h-full rounded-full" style={{width:percent+"%"}}/></div>
    </div>
   </div>
   <div className="flex items-center justify-between gap-2 px-4 pb-2 text-xs">
    <span className="font-semibold">Sequência de aulas</span>
    <span className={"tabular-nums "+muted}>{activeIndex>=0?activeIndex+1:0} de {lessons.length}</span>
   </div>
   <nav aria-label="Aulas do módulo"><div ref={list} className="rsa-lesson-rail-list space-y-2 px-3 pb-3">
    {lessons.map((lesson,i)=>{
     const active=lesson.id===activeId,Icon=lesson.done?CheckCircle2:iconFor(lesson.kind);
     return <Link key={lesson.id} href={lesson.href} ref={active?activeRow:undefined} prefetch={false} aria-current={active?"page":undefined} className={"rsa-lesson-rail-row flex min-w-0 items-center gap-2.5 rounded-xl border p-2.5 "+(active?"is-current":"")}>
      <span className="rsa-lesson-rail-row-icon grid size-9 shrink-0 place-items-center rounded-lg"><Icon size={17} aria-hidden/></span>
      <span className="min-w-0 flex-1">
       <span className={"flex flex-wrap items-center gap-x-1.5 text-[11px] font-semibold "+muted}><span>Aula {i+1}</span>{active&&<span className="rsa-lesson-current-label">· Aula atual</span>}</span>
       <span className="mt-1 block break-words text-sm font-semibold leading-snug">{lesson.title}</span>
       <span className={"mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] "+muted}><span>{kindLabel[lesson.kind]||"Aula"}</span>{!!lesson.duration_seconds&&lesson.duration_seconds>0&&<span className="inline-flex items-center gap-1"><Clock size={11}/>{Math.ceil(lesson.duration_seconds/60)} min</span>}{lesson.done?<span className="rsa-lesson-done-label inline-flex items-center gap-1 font-semibold"><Check size={12}/> Concluída</span>:!active?<span>Pendente</span>:null}</span>
      </span>
      <ChevronRight size={15} className="shrink-0 opacity-65" aria-hidden/>
     </Link>;
    })}
   </div></nav>
   <Link href={modulesHref} prefetch={false} className="rsa-lesson-rail-footer flex min-h-11 items-center gap-2 border-t border-[var(--rsa-line)] px-4 py-3 text-xs font-semibold"><Layers size={15}/> Ver todos os módulos <ChevronRight size={15} className="ml-auto"/></Link>
  </section>
  <section className="rsa-work-panel rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-4" aria-labelledby="lesson-support-title">
   <div className="flex items-center gap-2.5"><span className="rsa-lesson-rail-icon grid size-9 shrink-0 place-items-center rounded-xl"><MessageCircle size={18}/></span><div className="min-w-0"><h2 id="lesson-support-title" className="text-sm font-bold">Ficou com dúvida?</h2><p className={"mt-0.5 text-xs "+muted}>Pergunte ao monitor.</p></div></div>
   {sent&&<p role="status" className="rsa-lesson-done-label mt-3 flex items-start gap-1.5 text-xs font-semibold"><CheckCircle2 size={15} className="shrink-0"/> Dúvida enviada! Acompanhe a resposta em Minhas dúvidas.</p>}
   {canAsk?<button type="button" onClick={()=>{setSent(false);dialog.current?.showModal();}} className="rsa-action mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold"><Send size={14}/> Enviar dúvida sobre a aula</button>:<p className={"mt-3 text-xs "+muted}>{questionSubjectsError?"Não foi possível consultar os monitores.":"Nenhuma disciplina tem monitor disponível agora."}</p>}
   <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-semibold text-[var(--rsa-link)]"><Link href="/student/duvidas" className="inline-flex items-center gap-1 hover:underline">Minhas dúvidas <ArrowUpRight size={14}/></Link>{faqHref&&<Link href={faqHref} prefetch={false} className="hover:underline">Principais dúvidas</Link>}</div>
  </section>
  {canAsk&&<dialog ref={dialog} aria-labelledby="lesson-question-title" className="rsa-lesson-question-dialog m-auto max-h-[90dvh] w-[min(92vw,560px)] overflow-y-auto rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-5 text-[var(--rsa-card-text)] sm:p-6">
   <div className="flex items-center justify-between gap-3"><h2 id="lesson-question-title" className="text-lg font-bold">Dúvida sobre a aula</h2><button type="button" aria-label="Fechar formulário" className="rounded-lg p-2 hover:bg-[var(--rsa-surface-2)]" onClick={()=>dialog.current?.close()}><X size={20}/></button></div>
   <p className={"mt-2 whitespace-pre-wrap break-words text-xs leading-relaxed "+muted}>{lessonContext}</p>
   <QuestionForm subjects={questionSubjects} initialSubject={initialSubject} lessonContext={lessonContext} onSent={()=>{dialog.current?.close();setSent(true);}}/>
  </dialog>}
 </aside>;
}
