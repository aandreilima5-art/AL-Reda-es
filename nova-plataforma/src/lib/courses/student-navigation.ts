// Navigation is derived only from published records available to the enrolled
// student. Legacy unclassified content must not become an artificial subject.
export const lessonCategories=[
 ["lessons","Aulas e gravações"],
 ["materials","Materiais"],
 ["questions","Principais dúvidas"],
 ["activities","Exercícios"],
 ["announcements","Avisos"],
 ["live","Aulas ao vivo"]
] as const;
export type CourseSection=typeof lessonCategories[number][0];
export type CourseSubject={id:string;title:string;area:string;description:string;color:string;sort_order:number};
export type CourseModule={id:string;subject_id:string|null;content_category:string;title:string;description:string|null;sort_order:number};
export type CourseLesson={id:string;module_id:string;title:string;description:string|null;kind:string;content:string|null;external_url:string|null;duration_seconds:number|null;sort_order:number};
export type ScopedResource={id:string;subject_id:string|null;lesson_id:string|null};
export type CourseMaterial=ScopedResource&{title:string;description:string|null;storage_path:string|null;external_url:string|null;mime_type:string|null;file_size_bytes:number|null};
export type CourseLive=ScopedResource&{title:string;description:string|null;meeting_url:string;starts_at:string;ends_at:string|null};
export type CourseQuery={disciplina?:string;secao?:string;modulo?:string;aula?:string};
export type Scope=string; // "geral" or a published subject id
const order=<T extends {sort_order:number;id:string}>(items:T[])=>[...items].sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id));
export function groupCourseData(subjects:CourseSubject[],modules:CourseModule[],lessons:CourseLesson[],materials:CourseMaterial[],live:CourseLive[]){
 const orderedSubjects=order(subjects),subjectIds=new Set(subjects.map(s=>s.id));
 const visibleModules=order(modules.filter(m=>m.subject_id===null||subjectIds.has(m.subject_id)));
 const byModule=new Map(visibleModules.map(m=>[m.id,m]));
 const visibleLessons=order(lessons.filter(l=>byModule.has(l.module_id)));
 const lessonById=new Map(visibleLessons.map(l=>[l.id,l]));
 // If a resource references a missing/unpublished lesson it belongs nowhere,
 // never silently fall back to a public/shared resource.
 const resourceScope=(r:ScopedResource):string|null|undefined=>{
  if(!r.lesson_id)return r.subject_id===null||subjectIds.has(r.subject_id)?r.subject_id:undefined;
  const lesson=lessonById.get(r.lesson_id);
  return lesson?byModule.get(lesson.module_id)?.subject_id:undefined;
 };
 const common=visibleModules.some(m=>m.subject_id===null)||materials.some(m=>resourceScope(m)===null)||live.some(m=>resourceScope(m)===null);
 const modulesFor=(scope:Scope,includeCommon=false)=>visibleModules.filter(m=>scope==="geral"?m.subject_id===null:m.subject_id===scope||(includeCommon&&m.subject_id===null));
 const lessonsFor=(ms:CourseModule[])=>ms.flatMap(m=>visibleLessons.filter(l=>l.module_id===m.id));
 const resourcesFor=<T extends ScopedResource>(rows:T[],scope:Scope,includeCommon=false)=>rows.filter(r=>{
   const s=resourceScope(r);return scope==="geral"?s===null:s===scope||(includeCommon&&s===null);
 });
 return {subjects:orderedSubjects,modules:visibleModules,lessons:visibleLessons,common,byModule,lessonById,resourceScope,modulesFor,lessonsFor,resourcesFor};
}
export function resolveCourseNavigation(data:ReturnType<typeof groupCourseData>,query:CourseQuery){
 const requested=data.subjects.find(s=>s.id===query.disciplina);
 // Support links directly to a published lesson, if no subject was specified.
 const directLesson=!query.disciplina&&query.aula?data.lessonById.get(query.aula):undefined;
 const directSubject=directLesson?data.byModule.get(directLesson.module_id)?.subject_id:undefined;
 let scope:Scope|null=null;
 if(requested)scope=requested.id;
 else if(query.disciplina==="geral"&&(data.common||data.subjects.length===0))scope="geral";
 else if(directLesson)scope=directSubject??"geral";
 else if(data.subjects.length===1)scope=data.subjects[0].id;
 else if(data.subjects.length===0)scope="geral";
 const includeCommon=scope!==null&&scope!=="geral"&&data.subjects.length===1;
 const subject=data.subjects.find(s=>s.id===scope);
 return {scope,subject,includeCommon,selection:scope===null};
}
export function resolveSection(modules:CourseModule[],materials:CourseMaterial[],live:CourseLive[],query:CourseQuery,lessons:CourseLesson[]){
 const lesson=lessons.find(l=>l.id===query.aula);
 const lessonModule=lesson?modules.find(m=>m.id===lesson.module_id):undefined;
 const has=(section:CourseSection)=>modules.some(m=>m.content_category===section)||(section==="materials"&&materials.length>0)||(section==="live"&&live.length>0);
 const available=lessonCategories.filter(([key])=>key==="lessons"||has(key));
 const requested=lessonCategories.find(([key])=>key===query.secao)?.[0];
 const category=lessonModule?lessonCategories.find(([k])=>k===lessonModule.content_category)?.[0]:undefined;
 const section=category||requested||(has("lessons")?"lessons":available.find(([key])=>has(key))?.[0])||"lessons";
 const tabs=lessonCategories.filter(([key])=>available.some(([k])=>k===key)||section===key);
 const sectionModules=modules.filter(m=>m.content_category===section);
 const selectedModule=sectionModules.find(m=>m.id===query.modulo);
 return {section,sectionModules,selectedModule,lesson,lessonModule,tabs};
}
export function courseHref(courseId:string,scope?:Scope|null,section?:CourseSection,options?:{module?:string;lesson?:string}){
 const q=new URLSearchParams();
 if(scope)q.set("disciplina",scope);
 if(section)q.set("secao",section);
 if(options?.module)q.set("modulo",options.module);
 if(options?.lesson)q.set("aula",options.lesson);
 return "/student/cursos/"+encodeURIComponent(courseId)+(q.size?"?"+q.toString():"");
}
export function courseProgress(lessons:CourseLesson[],completed:Set<string>){
 const done=lessons.filter(l=>completed.has(l.id)).length;
 return {done,total:lessons.length,percent:lessons.length?Math.round(done/lessons.length*100):0};
}
export function safeCourseUrl(raw:string|null|undefined){
 if(!raw)return null;
 try{const u=new URL(raw);return ["http:","https:"].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
// Embed only recognized, explicitly supplied education-video/document hosts.
// Other links remain external; do not fetch or proxy media.
export function courseEmbed(raw:string|null|undefined){
 const safe=safeCourseUrl(raw);if(!safe)return null;
 const url=new URL(safe),host=url.hostname.toLowerCase();
 const id=url.pathname.match(/\/d\/([a-zA-Z0-9_-]+)/)?.[1]||url.searchParams.get("id");
 if(host==="drive.google.com"&&id&&/^[a-zA-Z0-9_-]+$/.test(id))return "https://drive.google.com/file/d/"+id+"/preview";
 if(host==="docs.google.com"&&id&&/^[a-zA-Z0-9_-]+$/.test(id)){
  const type=url.pathname.split("/")[1];if(["document","spreadsheets","presentation","drawings"].includes(type))return "https://docs.google.com/"+type+"/d/"+id+"/preview";
 }
 if(["youtube.com","www.youtube.com","m.youtube.com","youtu.be","www.youtube-nocookie.com"].includes(host)){
  const video=host==="youtu.be"?url.pathname.split("/")[1]:url.searchParams.get("v")||url.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]+)/)?.[1];
  if(video&&/^[a-zA-Z0-9_-]{11}$/.test(video))return "https://www.youtube-nocookie.com/embed/"+video;
 }
 if(["vimeo.com","www.vimeo.com","player.vimeo.com"].includes(host)){
  const match=url.pathname.match(/^\/(?:video\/)?(\d+)(?:\/([a-zA-Z0-9]+))?\/?$/);
  if(match){const hash=match[2]||url.searchParams.get("h");return "https://player.vimeo.com/video/"+match[1]+(hash&&/^[a-zA-Z0-9]+$/.test(hash)?"?h="+hash:"");}
 }
 return null;
}

// Only preselect an available monitor discipline on an unambiguous name match.
export function matchQuestionSubject(title:string|undefined,subjects:{id:string;name:string}[]){
 const normalize=(value:string)=>value.normalize("NFD").replace(/\p{M}/gu,"").trim().toLowerCase().replace(/\s+/g," ");
 if(!title?.trim())return "";
 const matches=subjects.filter(s=>normalize(s.name)===normalize(title));
 return matches.length===1?matches[0].id:"";
}
