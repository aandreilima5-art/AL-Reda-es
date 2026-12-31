import {createSupabaseServerClient,getRequestUser} from "@/lib/supabase/server";
import {redirect,notFound} from "next/navigation";
import Link from "next/link";
import PrintButton from "./print-button";
type Printable={title:string;subject:string;questions:{id:string;stem:string;options:string[];image_url?:string|null;requires_image:boolean;media_path:string|null}[]};
export default async function PrintList({params}:{params:Promise<{listId:string}>}){
 const {listId}=await params,s=await createSupabaseServerClient();if(!await getRequestUser())redirect("/login");
 const {data,error}=await s.rpc("exercise_list_print",{p_list:listId});if(error||!data)notFound();const list=data as Printable;
 const withImages=await Promise.all(list.questions.map(async q=>{const {data}=q.media_path?await s.storage.from("question-bank-images").createSignedUrl(q.media_path,3600):{data:null};return {...q,image_url:data?.signedUrl||null}}));
 return <main className="mx-auto max-w-4xl bg-white p-8 text-slate-900 print:max-w-none print:p-0"><div className="mb-6 flex justify-between gap-3 print:hidden"><Link href="/profissional/listas">← Listas</Link><PrintButton/></div><header className="border-b-2 border-[#174653] pb-4"><h1 data-rsa-page-title="cluster" className="text-2xl font-bold text-[#174653]">Mentoria S.A.</h1><h2 className="mt-2 text-xl font-bold">{list.title}</h2><p>{list.subject} · {list.questions.length} questões</p></header>{withImages.map((q,i)=><article key={q.id} className="mt-5 break-inside-avoid"><h3 className="font-bold">Questão {i+1}</h3><p className="whitespace-pre-wrap text-sm">{q.stem}</p>{q.image_url?<img src={q.image_url} alt="Imagem da questão" className="my-2 max-h-60 max-w-full object-contain"/>:q.requires_image&&<p className="text-xs font-semibold">Imagem necessária: consulte a versão digital da questão.</p>}{q.options?.map((o,j)=><p key={j} className="mt-1 text-sm">({String.fromCharCode(65+j)}) {o}</p>)}</article>)}</main>;
}
