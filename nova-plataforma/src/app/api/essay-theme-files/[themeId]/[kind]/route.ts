import {NextResponse} from "next/server";
import {getPartnerMember,requirePartnerStudent} from "@/lib/partnerships/server";
import {loadPartnerWeeklyTopics} from "@/lib/partnerships/weekly-topics";
import {createSupabaseServerClient} from "@/lib/supabase/server";

const headers={"Cache-Control":"private, no-store"};
export async function GET(_request:Request,{params}:{params:Promise<{themeId:string;kind:string}>}){
 const {themeId,kind}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(themeId)||!["support","sheet"].includes(kind))return new NextResponse("Arquivo não encontrado.",{status:404,headers});
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return new NextResponse("Entre na plataforma para baixar.",{status:401,headers});
 const member=await getPartnerMember(user.id);
 if(member){
  await requirePartnerStudent();
  const [weekly,own]=await Promise.all([loadPartnerWeeklyTopics(),supabase.from("essays").select("id").eq("student_id",user.id).eq("prompt_id",themeId).neq("status","draft").limit(1)]);
  if(!weekly.topics.some(t=>t.materials?.prompt_id===themeId)&&!own.data?.length)return new NextResponse("Arquivo não encontrado ou sem acesso.",{status:404,headers});
 }
 const {data:prompt}=await supabase.from("essay_prompts").select("course_id,support_pdf_path,support_pdf_name,answer_sheet_pdf_path,answer_sheet_pdf_name").eq("id",themeId).maybeSingle();
 if(member&&prompt?.course_id)return new NextResponse("Arquivo não encontrado ou sem acesso.",{status:404,headers});
 const path=kind==="support"?prompt?.support_pdf_path:prompt?.answer_sheet_pdf_path;
 const original=kind==="support"?prompt?.support_pdf_name:prompt?.answer_sheet_pdf_name;
 if(!path)return new NextResponse("Arquivo não encontrado ou sem acesso.",{status:404,headers});
 const name=(original|| (kind==="support"?"textos-de-apoio.pdf":"folha-de-redacao.pdf")).replace(/[\x00-\x1f\x7f/\\]/g,"_");
 const {data,error}=await supabase.storage.from("essay-theme-pdfs").createSignedUrl(path,60,{download:name});
 if(error||!data?.signedUrl)return new NextResponse("Não foi possível baixar o PDF. Tente novamente.",{status:503,headers});
 return NextResponse.redirect(data.signedUrl,{status:302,headers});
}
