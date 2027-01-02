import Link from "next/link";
import {ArrowLeft,ArrowRight,BookOpen,CalendarClock,Check,CheckCircle2,ChevronRight,Clock,ExternalLink,FileText,FolderOpen,Layers,Play,Video,NotebookPen,Calculator,FlaskConical,Globe,Languages,BookMarked} from "lucide-react";
import {courseHref,courseProgress,courseEmbed,matchQuestionSubject,safeCourseUrl,groupCourseData,resolveCourseNavigation,resolveSection,type CourseModule,type CourseLesson,type CourseMaterial,type CourseLive,type CourseSubject,type CourseSection} from "@/lib/courses/student-navigation";
import {markLessonCompleted} from "./actions";
import CourseLessonSidebar from "./CourseLessonSidebar";

type Course={id:string;title:string;description:string|null;coverUrl:string|null};
type SignedMaterial=CourseMaterial&{signedUrl:string|null};
type Props={course:Course;data:ReturnType<typeof groupCourseData>;navigation:ReturnType<typeof resolveCourseNavigation>;section:ReturnType<typeof resolveSection>;scopedLessons:CourseLesson[];materials:SignedMaterial[];live:CourseLive[];completed:Set<string>;errors:boolean;subjectsError:boolean;questionSubjects:{id:string;name:string}[];questionSubjectsError:boolean};
const panel="rsa-work-panel rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)]";
const action="rsa-action inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold";
const outline="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[var(--rsa-line)] px-3 py-2 text-sm font-semibold hover:bg-[var(--rsa-accent-soft)]";
const muted="text-[var(--rsa-muted)]";
const kinds:Record<string,string>={video:"Vídeo",text:"Texto",live:"Ao vivo",external:"Conteúdo externo"};
function SubjectIcon({subject,size=25}:{subject:CourseSubject;size?:number}){
 const value=(subject.title+" "+subject.area).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
 const Icon=/redacao|escrit/.test(value)?NotebookPen:/matemat|raciocinio/.test(value)?Calculator:/quimica|biologia|fisica|natureza/.test(value)?FlaskConical:/historia|geografia|humanas/.test(value)?Globe:/portugues|linguagem|ingles|espanhol/.test(value)?Languages:BookOpen;
 return <Icon size={size} aria-hidden/>;
}
function Progress({lessons,completed,compact=false}:{lessons:CourseLesson[];completed:Set<string>;compact?:boolean}){
 const p=courseProgress(lessons,completed);
 return <div className="min-w-0"><div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"><span className={"font-medium "+(compact?"text-xs":"text-sm")}>{p.done} de {p.total} {p.total===1?"aula concluída":"aulas concluídas"}</span><strong className="text-sm tabular-nums">{p.percent}%</strong></div><div role="progressbar" aria-label="Progresso das aulas" aria-valuenow={p.percent} aria-valuemin={0} aria-valuemax={100} className="mt-2 h-2 overflow-hidden rounded-full bg-current/15"><div className="h-full rounded-full bg-[var(--rsa-palette-heatmap,#39b982)]" style={{width:p.percent+"%"}}/></div></div>;
}
function Empty({children}:{children:React.ReactNode}){
 return <div className={panel+" flex items-start gap-3 p-5 text-sm "+muted}><BookOpen size={19} className="shrink-0"/><p>{children}</p></div>;
}
function LessonIcon({lesson,done}:{lesson:CourseLesson;done:boolean}){
 const Icon=done?CheckCircle2:lesson.kind==="video"?Play:lesson.kind==="live"?Video:lesson.kind==="text"?FileText:ExternalLink;
 return <span className={"flex size-10 shrink-0 items-center justify-center rounded-xl border border-[var(--rsa-line)] "+(done?"text-[var(--rsa-link)]":"bg-[var(--rsa-surface-2)]")}><Icon size={19} aria-hidden/></span>;
}
function LessonRow({lesson,href,done,active=false}:{lesson:CourseLesson;href:string;done:boolean;active?:boolean}){
 return <Link href={href} prefetch={false} aria-current={active?"page":undefined} className={"rsa-study-lesson-row flex min-w-0 items-center gap-3 px-3 py-3 transition sm:px-4 "+(active?"rsa-study-lesson-active":"")}><LessonIcon lesson={lesson} done={done}/><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold leading-snug">{lesson.title}</p><p className={"mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs "+muted}><span>{kinds[lesson.kind]||"Aula"}</span>{!!lesson.duration_seconds&&<span className="inline-flex items-center gap-1"><Clock size={12}/>{Math.ceil(lesson.duration_seconds/60)} min</span>}{done&&<span className="font-semibold">Concluída</span>}</p></div><ChevronRight size={17} className="shrink-0 opacity-70"/></Link>;
}
function LessonMedia({lesson}:{lesson:CourseLesson}){
 const url=safeCourseUrl(lesson.external_url),embed=courseEmbed(url);
 if(!url)return null;
 const directVideo=lesson.kind==="video"&&/\.(mp4|webm|ogv|mov)$/i.test(new URL(url).pathname);
 return <div className="overflow-hidden rounded-xl border border-[var(--rsa-line)]">
  {embed?<iframe key={lesson.id} src={embed} title={lesson.title} className="aspect-video w-full border-0 bg-black" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin"/>:directVideo?<video key={lesson.id} src={url} className="aspect-video w-full bg-black" controls preload="metadata" playsInline/>:null}
  <div className="flex flex-wrap items-center justify-between gap-2 p-3"><span className={"text-xs "+muted}>{embed||directVideo?"Se o conteúdo não carregar, abra o link original.":"Conteúdo hospedado externamente"}</span><a className={outline} href={url} target="_blank" rel="noreferrer">{embed||directVideo?"Abrir em nova aba":"Abrir conteúdo"} <ExternalLink size={15}/></a></div>
 </div>;
}
function Materials({materials,lessonLink,lessons,heading="Materiais de apoio"}:{materials:SignedMaterial[];lessonLink?:(l:CourseLesson)=>string;lessons?:CourseLesson[];heading?:string}){
 if(!materials.length)return null;
 const byLesson=new Map(lessons?.map(l=>[l.id,l])||[]);
 return <section className={panel+" overflow-hidden"}><div className="flex items-center gap-2 border-b border-[var(--rsa-line)] p-4 sm:p-5"><FolderOpen size={22}/><h2 className="text-lg font-bold">{heading}</h2><span className={"ml-auto text-xs "+muted}>{materials.length}</span></div>
 <div className="divide-y divide-[var(--rsa-line)]">{materials.map(m=>{
  const url=safeCourseUrl(m.signedUrl)||safeCourseUrl(m.external_url),lesson=m.lesson_id?byLesson.get(m.lesson_id):undefined;
  return <article key={m.id} className="flex flex-wrap items-start gap-3 p-4 sm:p-5"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--rsa-surface-2)]"><FileText size={20}/></span><div className="min-w-[120px] flex-1"><h3 className="break-words text-sm font-bold">{m.title}</h3>{m.description&&<p className={"mt-1 whitespace-pre-wrap break-words text-sm "+muted}>{m.description}</p>}{lesson&&lessonLink&&<Link className="mt-1 inline-block text-xs font-semibold text-[var(--rsa-link)] underline" href={lessonLink(lesson)} prefetch={false}>{lesson.title}</Link>}</div>{url?<a href={url} target="_blank" rel="noreferrer" className={outline+" shrink-0"}>Abrir material <ExternalLink size={15}/></a>:<p className={"text-xs "+muted}>Arquivo indisponível</p>}</article>;
 })}</div></section>;
}
function LiveClasses({live,lessonLink,lessons}:{live:CourseLive[];lessonLink?:(l:CourseLesson)=>string;lessons?:CourseLesson[]}){
 if(!live.length)return null;
 const byLesson=new Map(lessons?.map(l=>[l.id,l])||[]);
 return <section className={panel+" overflow-hidden"}><div className="flex items-center gap-2 border-b border-[var(--rsa-line)] p-4 sm:p-5"><CalendarClock size={22}/><h2 className="text-lg font-bold">Aulas ao vivo</h2></div>
 <div className="divide-y divide-[var(--rsa-line)]">{live.map(item=>{
  const url=safeCourseUrl(item.meeting_url),lesson=item.lesson_id?byLesson.get(item.lesson_id):undefined;
  return <article key={item.id} className="flex flex-wrap items-start gap-3 p-4 sm:p-5"><div className="min-w-[120px] flex-1"><h3 className="text-sm font-bold">{item.title}</h3><p className={"mt-1 flex items-center gap-1 text-xs "+muted}><CalendarClock size={14}/>{new Date(item.starts_at).toLocaleString("pt-BR",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Recife"})}</p>{item.description&&<p className={"mt-2 whitespace-pre-wrap text-sm "+muted}>{item.description}</p>}{lesson&&lessonLink&&<Link href={lessonLink(lesson)} prefetch={false} className="mt-1 inline-block text-xs font-semibold text-[var(--rsa-link)] underline">{lesson.title}</Link>}</div>{url?<a href={url} target="_blank" rel="noreferrer" className={action}>Entrar na aula <ExternalLink size={15}/></a>:<p className={"text-xs "+muted}>Link indisponível</p>}</article>;
 })}</div></section>;
}
export default function StudentCourseView({course,data,navigation,section,scopedLessons,materials,live,completed,errors,subjectsError,questionSubjects,questionSubjectsError}:Props){
 const {scope,subject,selection}=navigation;
 const root=courseHref(course.id);
 const title=selection||data.subjects.length===0?course.title:subject?.title||"Conteúdo geral";
 const description=selection||data.subjects.length===0?course.description:subject?.description;
 const allLessons=data.lessonsFor(data.modules);
 const headerLessons=selection?allLessons:scopedLessons;
 const href=(key?:CourseSection,opts?:{module?:string;lesson?:string})=>courseHref(course.id,scope,key,opts);
 const lessonLink=(lesson:CourseLesson)=>href(undefined,{lesson:lesson.id});
 const activeLesson=section.lesson;
 const sectionLessons=data.lessonsFor(section.sectionModules);
 const displayedModules=section.selectedModule?[section.selectedModule]:section.sectionModules;
 const displayedLessons=data.lessonsFor(displayedModules);
 const continueLesson=displayedLessons.find(l=>!completed.has(l.id))||displayedLessons[0];
 const activeIndex=activeLesson?sectionLessons.findIndex(l=>l.id===activeLesson.id):-1;
 const previous=activeIndex>0?sectionLessons[activeIndex-1]:undefined;
 const next=activeIndex>=0?sectionLessons[activeIndex+1]:undefined;
 const activeModule=section.lessonModule;
 return <main className="rsa-student-course min-h-screen"><div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-7 sm:py-8">
  <nav aria-label="Localização no curso" className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--rsa-muted)] sm:text-sm">
   <Link className="inline-flex items-center gap-1 text-[var(--rsa-link)] hover:underline" href="/student"><ArrowLeft size={15}/> Meus cursos</Link><ChevronRight size={14}/>{selection||data.subjects.length===0?<span>{course.title}</span>:<><Link className="text-[var(--rsa-link)] hover:underline" href={root} prefetch={false}>{course.title}</Link><ChevronRight size={14}/><span>{subject?.title||"Conteúdo geral"}</span></>}{activeLesson&&<><ChevronRight size={14}/><span className="break-words">{activeLesson.title}</span></>}
  </nav>
  <div data-rsa-page-title="course" className="rsa-study-header"><div className="flex min-w-0 flex-1 items-center gap-4">{selection&&course.coverUrl?<img src={course.coverUrl} alt="" className="hidden h-20 w-28 shrink-0 rounded-xl object-cover sm:block"/>:subject?<span className="grid size-12 shrink-0 place-items-center rounded-xl border border-current/25"><SubjectIcon subject={subject}/></span>:null}<div className="min-w-0"><h1>{title}</h1>{description&&<p className="mt-2 max-w-2xl break-words">{description}</p>}{!selection&&data.subjects.length>0&&<span className="mt-2 block text-xs opacity-90">{course.title}{subject?.area?" · "+subject.area:""}</span>}</div></div><div className="rsa-study-header-progress"><Progress lessons={headerLessons} completed={completed}/></div></div>
  {errors&&<p role="alert" className="rounded-xl border border-amber-500/60 p-3 text-sm">Algumas informações não puderam ser carregadas. Atualize a página e tente novamente.</p>}
  {subjectsError?<Empty>Não foi possível consultar as disciplinas.</Empty>:selection?<section aria-labelledby="choose-subjects"><div className="mb-4 flex items-center justify-between gap-3"><h2 id="choose-subjects" className="text-xl font-bold">Escolha uma matéria</h2><span className={"text-xs "+muted}>{data.subjects.length} disciplinas</span></div>
   <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{data.subjects.map(s=>{
    const modules=data.modulesFor(s.id),lessons=data.lessonsFor(modules);
    return <Link key={s.id} href={courseHref(course.id,s.id)} prefetch={false} className={panel+" rsa-course-subject-card group relative flex min-w-0 flex-col overflow-hidden p-5 transition"}><span aria-hidden className="absolute inset-x-0 top-0 h-1" style={{background:s.color}}/><div className="flex items-center justify-between gap-3"><span className="grid size-12 place-items-center rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface-2)]" style={{boxShadow:"inset 3px 0 "+s.color}}><SubjectIcon subject={s}/></span><ArrowRight size={20} className="opacity-70 transition group-hover:translate-x-0.5"/></div>{s.area&&<p className={"mt-4 text-xs "+muted}>{s.area}</p>}<h3 className="mt-2 break-words text-xl font-bold">{s.title}</h3>{s.description&&<p className={"mt-2 line-clamp-3 text-sm "+muted}>{s.description}</p>}<div className="mt-auto pt-5"><p className={"mb-3 text-xs "+muted}>{modules.length} {modules.length===1?"módulo":"módulos"}</p><Progress lessons={lessons} completed={completed} compact/><span className="mt-4 inline-flex items-center gap-1 text-sm font-bold text-[var(--rsa-link)]">Entrar na matéria <ChevronRight size={15}/></span></div></Link>;
   })}</div>
   {data.common&&<Link href={courseHref(course.id,"geral")} prefetch={false} className={panel+" mt-5 flex items-center gap-3 p-4 transition hover:border-[var(--rsa-link)]"}><Layers size={24}/><div className="min-w-0 flex-1"><h3 className="font-semibold">Conteúdo geral do curso</h3><p className={"mt-1 text-xs "+muted}>Aulas e materiais compartilhados, sem disciplina específica.</p></div><ChevronRight size={18}/></Link>}
  </section>:<>
   <div className="flex flex-wrap items-center justify-between gap-3">{data.subjects.length>1&&<Link href={root} prefetch={false} className={outline}><Layers size={17}/> Trocar matéria</Link>}<nav aria-label="Seções da matéria" className="rsa-study-tabs flex min-w-0 flex-wrap gap-2">{section.tabs.map(([key,label])=><Link href={href(key)} key={key} prefetch={false} aria-current={section.section===key?"page":undefined} className={section.section===key?action:outline}>{label}</Link>)}</nav></div>
   {activeLesson?<div className="rsa-lesson-workspace">
    <Link href={href(section.section,{module:activeModule?.id})} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-[var(--rsa-link)]" prefetch={false}><ArrowLeft size={16}/> Todas as aulas do módulo</Link>
    <div className="rsa-lesson-workspace-grid">
    <div className="min-w-0 space-y-4">
     <section className={panel+" space-y-4 p-4 sm:p-5"}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><p className={"text-xs font-semibold "+muted}>{activeModule?.title}</p><h2 className="mt-1 break-words text-xl font-bold sm:text-2xl">{activeLesson.title}</h2><p className={"mt-2 text-xs "+muted}>{kinds[activeLesson.kind]||"Aula"}{activeLesson.duration_seconds?" · "+Math.ceil(activeLesson.duration_seconds/60)+" min":""}</p></div>
       {completed.has(activeLesson.id)?<span className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--rsa-line)] px-3 py-2 text-sm font-semibold"><CheckCircle2 size={17}/> Concluída</span>:<form action={markLessonCompleted}><input type="hidden" name="course_id" value={course.id}/><input type="hidden" name="lesson_id" value={activeLesson.id}/><button className={action}><Check size={17}/> Marcar como concluída</button></form>}
      </div>
      <LessonMedia lesson={activeLesson}/>
      {activeLesson.description&&<p className={"whitespace-pre-wrap break-words text-sm leading-6 "+muted}>{activeLesson.description}</p>}
      {activeLesson.content&&<div className="whitespace-pre-wrap break-words border-t border-[var(--rsa-line)] pt-4 text-sm leading-7">{activeLesson.content}</div>}
      {!activeLesson.content&&!activeLesson.description&&!safeCourseUrl(activeLesson.external_url)&&<p className={"text-sm "+muted}>O conteúdo desta aula ainda não foi adicionado.</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--rsa-line)] pt-4">{previous?<Link href={lessonLink(previous)} prefetch={false} className={outline}><ArrowLeft size={16}/> Aula anterior</Link>:<span/>}{next?<Link href={lessonLink(next)} prefetch={false} className={action}>Próxima aula <ArrowRight size={16}/></Link>:<Link href={href(section.section)} prefetch={false} className={outline}>Voltar aos módulos <ArrowRight size={16}/></Link>}</div>
     </section>
     <Materials materials={materials}/>
     <LiveClasses live={live.filter(l=>l.lesson_id===activeLesson.id)}/>
    </div>
    <CourseLessonSidebar key={activeLesson.id} moduleTitle={activeModule?.title||"Aulas"} activeId={activeLesson.id} lessons={(activeModule?data.lessonsFor([activeModule]):[]).map(l=>({id:l.id,title:l.title,kind:l.kind,duration_seconds:l.duration_seconds,href:lessonLink(l),done:completed.has(l.id)}))} modulesHref={href(section.section)} faqHref={section.tabs.some(([key])=>key==="questions")?href("questions"):undefined} questionSubjects={questionSubjects} questionSubjectsError={questionSubjectsError} initialSubject={matchQuestionSubject(subject?.title,questionSubjects)} lessonContext={`Curso: ${course.title}\nAula: ${activeLesson.title}`}/>
    </div>
   </div>:<>
    {section.sectionModules.length>0&&<div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(190px,230px)_minmax(0,1fr)]">
     <aside className={panel+" min-w-0 p-3 xl:sticky xl:top-20"}><div className="flex items-center gap-2 px-2 pb-3"><BookMarked size={19}/><h2 className="text-base font-bold">Módulos</h2></div><nav aria-label="Módulos da matéria" className="flex flex-wrap gap-1.5 xl:flex-col"><Link prefetch={false} href={href(section.section)} aria-current={!section.selectedModule?"page":undefined} className={"rounded-lg px-3 py-2 text-sm font-semibold "+(!section.selectedModule?"rsa-action":"hover:bg-[var(--rsa-surface-2)]")}>Todos os módulos</Link>{section.sectionModules.map((m,i)=><Link prefetch={false} key={m.id} href={href(section.section,{module:m.id})} aria-current={section.selectedModule?.id===m.id?"page":undefined} className={"flex min-w-0 items-center gap-2 rounded-lg px-3 py-2 text-sm "+(section.selectedModule?.id===m.id?"rsa-action font-semibold":"hover:bg-[var(--rsa-surface-2)]")}><span className="tabular-nums opacity-80">{i+1}.</span><span className="min-w-0 break-words">{m.title}</span></Link>)}</nav></aside>
     <div className="min-w-0 space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold">{section.selectedModule?.title||"Aulas e conteúdos"}</h2><p className={"mt-1 text-xs "+muted}>{displayedLessons.length} {displayedLessons.length===1?"aula":"aulas"} {section.selectedModule?"neste módulo":"nesta seção"}</p></div>{continueLesson&&section.section==="lessons"&&<Link prefetch={false} href={lessonLink(continueLesson)} className={action}><Play size={16}/>{displayedLessons.some(l=>completed.has(l.id))?"Continuar estudos":"Começar aulas"}</Link>}</div>
      {displayedModules.map(m=>{const ls=data.lessonsFor([m]),index=section.sectionModules.indexOf(m);return <section key={m.id} className={panel+" overflow-hidden"}><div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--rsa-line)] p-4 sm:p-5"><div className="min-w-[140px] flex-1"><p className={"text-xs font-semibold "+muted}>Módulo {index+1}{m.subject_id===null&&subject?" · Conteúdo geral":""}</p><h3 className="mt-1 break-words text-base font-bold">{m.title}</h3>{m.description&&<p className={"mt-1 break-words text-sm "+muted}>{m.description}</p>}</div><div className="w-full max-w-48 sm:ml-auto"><Progress lessons={ls} completed={completed} compact/></div></div>{ls.length?<div className="divide-y divide-[var(--rsa-line)]">{ls.map(l=><LessonRow key={l.id} lesson={l} href={lessonLink(l)} done={completed.has(l.id)}/>)}</div>:<p className={"p-4 text-sm "+muted}>Nenhuma aula publicada neste módulo.</p>}</section>;})}
     </div>
    </div>}
    {section.section==="materials"&&<Materials materials={materials} lessons={scopedLessons} lessonLink={lessonLink} heading="Biblioteca de materiais"/>}
    {section.section==="live"&&<LiveClasses live={live} lessons={scopedLessons} lessonLink={lessonLink}/>}
    {!section.sectionModules.length&&!(section.section==="materials"&&materials.length)&&!(section.section==="live"&&live.length)&&<Empty>Ainda não há conteúdo publicado nesta seção.</Empty>}
   </>}
  </>}
 </div></main>;
}
