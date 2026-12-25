"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Result={ok:boolean;message:string};
type Operation="request"|"cancel"|"approve"|"reject"|"duplicates";
export async function changeEssayCancellation(operation:Operation,id:string,reason:string,targets:string[]=[]):Promise<Result>{
  const supabase=await createSupabaseServerClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user)return {ok:false,message:"Entre novamente na plataforma."};
  if(reason.length>1000)return {ok:false,message:"O motivo pode ter até 1000 caracteres."};
  let result;
  switch(operation){
    case "request": result=await supabase.rpc("request_essay_cancellation",{target_essay_id:id,target_reason:reason});break;
    case "cancel": result=await supabase.rpc("corrector_cancel_essay",{target_essay_id:id,target_reason:reason});break;
    case "approve": case "reject": result=await supabase.rpc("admin_resolve_essay_cancellation",{target_request:id,approve:operation==="approve",target_reason:reason});break;
    case "duplicates": result=await supabase.rpc("admin_cancel_duplicate_essays",{keep_essay_id:id,target_essay_ids:targets,target_reason:reason});break;
    default:return {ok:false,message:"Operação inválida."};
  }
  if(operation==="cancel"&&result.error?.code==="PGRST202"){
    // Preserve the existing administrator flow until the new migration is applied.
    const {data:me}=await supabase.from("profiles").select("role").eq("id",user.id).maybeSingle();
    if(me?.role==="admin")result=await supabase.rpc("admin_cancel_essay",{target_essay_id:id,target_reason:reason});
  }
  if(result.error)return {ok:false,message:result.error.code==="PGRST202"?"A atualização de cancelamento direto precisa ser aplicada no banco de dados.":result.error.message};
  for(const path of ["/admin/redacoes","/admin/creditos","/corrector","/student","/student/redacoes","/student/historico","/student/planos-creditos"])revalidatePath(path);
  revalidatePath("/corrector/redacoes/[assignmentId]","page");
  revalidatePath("/student/redacoes/[essayId]","page");
  return {ok:true,message:operation==="request"?"Solicitação enviada. A redação aguarda aprovação administrativa; o crédito ainda não foi devolvido.":operation==="reject"?"Solicitação recusada. O envio voltou ao fluxo de correção.":Number(result.data)>0?`Cancelamento registrado. ${Number(result.data)} crédito(s) devolvido(s).`:"Cancelamento já registrado. Nenhum crédito adicional foi devolvido."};
}
