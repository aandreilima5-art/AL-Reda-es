import 'server-only';
import {createSupabaseServerClient,getRequestUser} from '@/lib/supabase/server';

export type EditorAdminResult=
 | {db:Awaited<ReturnType<typeof createSupabaseServerClient>>;status:200}
 | {error:string;status:401|403|503};

// Check the same database role that protects the storage bucket and design table.
// This helper deliberately returns errors instead of redirecting in AJAX requests.
export async function getEditorAdmin():Promise<EditorAdminResult>{
 try{
  const user=await getRequestUser();
  if(!user)return {status:401,error:'Sua sessão não está disponível. Abra o login em outra aba e entre novamente; o rascunho ficará neste navegador.'};
  const db=await createSupabaseServerClient();
  const {data,error}=await db.rpc('is_admin');
  if(error){console.warn('[editor-admin] authorization check failed',error.code);return {status:503,error:'Não foi possível verificar sua permissão agora. Tente novamente sem sair do editor.'};}
  if(data!==true)return {status:403,error:'Somente administradores podem alterar a página. Confira sua conta; o rascunho não foi descartado.'};
  return {db,status:200};
 }catch{console.warn('[editor-admin] session verification unavailable');return {status:503,error:'Não foi possível verificar sua sessão. Tente novamente sem sair do editor.'};}
}
