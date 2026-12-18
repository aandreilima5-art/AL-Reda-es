import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {saveMentorPublicProfile} from "../actions";

export default async function MentorPublicProfilePage(){
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(!user) redirect("/login");
 const [{data:profile},{data:access},{data:publicProfile}]=await Promise.all([
  supabase.from("profiles").select("role,full_name").eq("id",user.id).maybeSingle(),
  supabase.from("mentor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle(),
  supabase.from("mentor_public_profiles").select("*").eq("mentor_id",user.id).maybeSingle()
 ]);
 if(profile?.role!=="admin"&&profile?.role!=="mentor"&&access?.is_enabled!==true) redirect("/");
 const fields=[["display_name","Nome público","text"],["photo_url","Link da foto","url"],["headline","Apresentação curta","text"],["age","Idade","number"],["education","Formação","textarea"],["trajectory","Trajetória acadêmica e profissional","textarea"],["subjects","Áreas e disciplinas de interesse","textarea"],["teaching_style","Como é seu estilo de acompanhamento?","textarea"],["interests","Interesses pessoais","textarea"],["favorite_music","Músicas e artistas favoritos","textarea"],["hobbies","Hobbies e curiosidades","textarea"]] as const;
 return <main className="min-h-screen bg-[#f7f7f2] px-5 py-8 text-[#26383c]"><div className="mx-auto max-w-3xl"><Link href="/mentor" className="text-sm font-semibold text-[#376f7d]">← Voltar à área do mentor</Link><section className="mt-6 rounded-3xl border border-[#e0e6e1] bg-white p-6 shadow-sm sm:p-8"><p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Apresentação pública</p><h1 className="mt-2 text-3xl font-bold">Meu perfil de mentor</h1><p className="mt-2 text-sm text-[#718080]">Estas informações serão exibidas aos alunos que já tiveram o pagamento da mentoria confirmado e estão escolhendo um mentor.</p><form action={saveMentorPublicProfile} className="mt-6 grid gap-4">{fields.map(([name,label,type])=><label key={name} className="grid gap-1 text-sm font-semibold text-[#53645a]">{label}{type==="textarea"?<textarea name={name} rows={3} defaultValue={(publicProfile as any)?.[name]||""} className="rounded-xl border border-[#dce3df] px-3 py-3 text-sm font-normal"/>:<input name={name} type={type} min={type==="number"?18:undefined} max={type==="number"?100:undefined} defaultValue={(publicProfile as any)?.[name]??(name==="display_name"?profile?.full_name||"": "")} className="rounded-xl border border-[#dce3df] px-3 py-3 text-sm font-normal"/>}</label>)}<button className="mt-2 rounded-xl bg-[#376f7d] px-5 py-3 text-sm font-semibold text-white">Salvar meu perfil</button></form></section></div></main>;
}
