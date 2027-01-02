import {getRequestRoleProfile} from "@/lib/workspace-context";
import {notFound,redirect} from "next/navigation";
import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {groupCourseData,resolveCourseNavigation,resolveSection,type CourseSubject,type CourseModule,type CourseLesson,type CourseMaterial,type CourseLive,type CourseQuery} from "@/lib/courses/student-navigation";
import StudentCourseView from "./StudentCourseView";

export default async function StudentCoursePage({params,searchParams}:{params:Promise<{courseId:string}>;searchParams:Promise<CourseQuery>}){
 const {courseId}=await params,query=await searchParams;
 const supabase=await createSupabaseServerClient(),user=await getRequestUser();
 if(!user)redirect("/login");
 const profile=await getRequestRoleProfile(user.id);
 if(profile?.role!=="student")redirect("/");
 const now=new Date().toISOString();
 const {data:enrollment}=await supabase.from("course_enrollments").select("id,starts_at,ends_at")
  .eq("course_id",courseId).eq("student_id",user.id).eq("status","active")
  .lte("starts_at",now).or(`ends_at.is.null,ends_at.gt.${now}`).maybeSingle();
 if(!enrollment)notFound();
 const [{data:course,error:courseError},{data:subjectRows,error:subjectError},{data:moduleRows,error:moduleError}]=await Promise.all([
  supabase.from("courses").select("id,title,description,cover_path").eq("id",courseId).single(),
  supabase.from("course_subjects").select("id,title,area,description,color,sort_order").eq("course_id",courseId).eq("status","published").order("sort_order"),
  supabase.from("course_modules").select("id,title,description,sort_order,subject_id,content_category").eq("course_id",courseId).eq("status","published").or(`available_at.is.null,available_at.lte.${now}`).order("sort_order")
 ]);
 if(courseError||!course)notFound();
 const subjects=(subjectRows||[]) as CourseSubject[];
 const subjectIds=new Set(subjects.map(s=>s.id));
 const modules=((moduleRows||[]) as CourseModule[]).filter(m=>m.subject_id===null||subjectIds.has(m.subject_id));
 const moduleIds=modules.map(m=>m.id);
 const [{data:lessonRows,error:lessonError},{data:materialRows,error:materialError},{data:liveRows,error:liveError},{data:progressRows,error:progressError}]=await Promise.all([
  moduleIds.length?supabase.from("course_lessons").select("id,module_id,title,kind,duration_seconds,sort_order")
   .in("module_id",moduleIds).eq("status","published").or(`available_at.is.null,available_at.lte.${now}`).order("sort_order"):Promise.resolve({data:[],error:null}),
  supabase.from("course_materials").select("id,title,description,lesson_id,subject_id,storage_path,external_url,mime_type,file_size_bytes").eq("course_id",courseId).eq("status","published").order("created_at"),
  supabase.from("live_classes").select("id,title,description,lesson_id,subject_id,meeting_url,starts_at,ends_at").eq("course_id",courseId).eq("status","published").gte("starts_at",new Date(Date.now()-86400000).toISOString()).order("starts_at"),
  supabase.from("lesson_progress").select("lesson_id,completed_at").eq("student_id",user.id)
 ]);
 const lessons:CourseLesson[]=(lessonRows||[]).map(l=>({...l,description:null,content:null,external_url:null}));
 const materials=(materialRows||[]) as CourseMaterial[],live=(liveRows||[]) as CourseLive[];
 const completed=new Set((progressRows||[]).filter(row=>row.completed_at).map(row=>row.lesson_id));
 const data=groupCourseData(subjects,modules,lessons,materials,live);
 const navigation=resolveCourseNavigation(data,query);
 const scope=navigation.scope;
 const scopedModules=scope?data.modulesFor(scope,navigation.includeCommon):[];
 const scopedLessons=data.lessonsFor(scopedModules);
 const scopedMaterials=scope?data.resourcesFor(materials,scope,navigation.includeCommon):[];
 const scopedLive=scope?data.resourcesFor(live,scope,navigation.includeCommon):[];
 const section=resolveSection(scopedModules,scopedMaterials,scopedLive,query,scopedLessons);
 // Fetch the lesson body/player URL only for the actual, validated selection.
 let selectedError=false;
 let questionSubjects:{id:string;name:string}[]=[],questionSubjectsError=false;
 if(section.lesson){
  const [{data:detail,error},{data:questionRows,error:questionError}]=await Promise.all([supabase.from("course_lessons").select("description,content,external_url")
   .eq("id",section.lesson.id).eq("module_id",section.lesson.module_id).eq("status","published").or(`available_at.is.null,available_at.lte.${now}`).maybeSingle(),supabase.rpc("list_general_question_subjects")]);
  questionSubjects=(questionRows||[]) as {id:string;name:string}[];
  questionSubjectsError=!!questionError;
  if(error||!detail)selectedError=true;
  else section.lesson={...section.lesson,...detail};
 }
 // Only sign the files displayed in the selected view. The subject directory
 // and lesson lists do not need private storage links.
 const shownMaterials=section.lesson?scopedMaterials.filter(m=>m.lesson_id===section.lesson?.id):section.section==="materials"?scopedMaterials:[];
 const signedMaterials=await Promise.all(shownMaterials.map(async material=>{
  if(!material.storage_path)return {...material,signedUrl:null};
  const {data:signed}=await supabase.storage.from("course-materials").createSignedUrl(material.storage_path,3600);
  return {...material,signedUrl:signed?.signedUrl||null};
 }));
 const coverUrl=course.cover_path?supabase.storage.from("platform-visuals").getPublicUrl(course.cover_path).data.publicUrl:null;
 return <StudentCourseView course={{id:courseId,title:course.title,description:course.description,coverUrl}} data={data} navigation={navigation} section={section} scopedLessons={scopedLessons} materials={signedMaterials} live={scopedLive} completed={completed} errors={!!(subjectError||moduleError||lessonError||materialError||liveError||progressError||selectedError)} subjectsError={!!subjectError} questionSubjects={questionSubjects} questionSubjectsError={questionSubjectsError}/>;
}
