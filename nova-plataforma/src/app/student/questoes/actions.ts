"use server";
import {revalidatePath} from "next/cache";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {recifeToday,validMonth,type ActivityDay} from "@/lib/question-bank/heatmap";
import {questionClient} from "@/lib/question-bank/server";
import type {Feedback,Filters,Result} from "@/lib/question-bank/types";
const message=(e:unknown)=>e instanceof Error?e.message:"Não foi possível concluir. Tente novamente.";
export async function answerQuestion(id:string,response:string){
 try{const {s}=await questionClient();const {data,error}=await s.rpc("qb_answer",{p_id:id,p_response:response});if(error)throw new Error(error.message);return {feedback:data as Feedback};}catch(e){return {error:message(e)};}
}
export async function favoriteQuestion(id:string,favorite:boolean){
 try{const {s}=await questionClient();const {error}=await s.rpc("qb_favorite",{p_id:id,p_favorite:favorite});if(error)throw new Error(error.message);return {ok:true};}catch(e){return {error:message(e)};}
}
export async function startQuestionExam(exam:string|null,filters:Filters,count:number){
 try{const {s}=await questionClient();const {data,error}=await s.rpc("qb_start_run",{p_exam:exam,p_filters:filters,p_count:count});if(error)throw new Error(error.message);revalidatePath("/student/questoes");return {id:String(data)};}catch(e){return {error:message(e)};}
}
export async function finishQuestionExam(id:string,answers:Record<string,string>){
 try{const {s}=await questionClient();const {data,error}=await s.rpc("qb_finish_run",{p_id:id,p_answers:answers});if(error)throw new Error(error.message);revalidatePath("/student/questoes");revalidatePath("/mentor");return {result:data as Result};}catch(e){return {error:message(e)};}
}

export async function reportQuestion(id:string,reason:string,description:string){
 try{const {s}=await questionClient();const {data,error}=await s.rpc("qb_report_question",{p_question:id,p_reason:reason,p_description:description});if(error)throw new Error(error.message);revalidatePath("/admin/questoes");revalidatePath("/profissional/questoes");revalidatePath("/monitoria-interativa");return {ok:true,duplicate:!!data?.duplicate};}catch(e){return {error:message(e)};}
}

// Only the authenticated account can request its own aggregate activity.
export async function loadQuestionHeatmap(month:string):Promise<{rows?:ActivityDay[];error?:string}>{
 if(!validMonth(month)||month>recifeToday().slice(0,7))return {error:"Mês inválido."};
 try{const s=await createSupabaseServerClient();const {data,error}=await s.rpc("qb_activity_month",{p_month:month+"-01"});if(error)return {error:"Não foi possível carregar sua atividade."};return {rows:(data||[]) as ActivityDay[]};}catch{return {error:"Não foi possível carregar sua atividade."};}
}
