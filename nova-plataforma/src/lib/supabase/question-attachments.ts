import { createSupabaseServerClient } from "@/lib/supabase/server";
type QuestionFile={attachment_path?:string|null};
export async function signedQuestionAttachments(s:Awaited<ReturnType<typeof createSupabaseServerClient>>, questions:QuestionFile[]) {
  const paths=[...new Set(questions.map(q=>q.attachment_path).filter((p):p is string=>Boolean(p)))];
  const result=new Map<string,string>();
  if(!paths.length)return result;
  const {data}=await s.storage.from("student-general-questions").createSignedUrls(paths,600);
  for(const file of data||[])if(file.path&&file.signedUrl)result.set(file.path,file.signedUrl);
  return result;
}