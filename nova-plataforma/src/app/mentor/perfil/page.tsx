import Link from "next/link";
import {redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {saveMentorPublicProfile} from "../actions";

export default async function MentorPublicProfilePage(){
 const supabase=await createSupabaseServerClient();
 const user=await getRequestUser();
 if(!user) redirect("/login");
 const [{data:profile},{data:access},{data:publicProfile}]=await Promise.all([
  supabase.from("profiles").select("role,full_name").eq("id",user.id).maybeSingle(),
  supabase.from("mentor_profiles").select("is_enabled").eq("profile_id",user.id).maybeSingle(),
  supabase.from("mentor_public_profiles").select("*").eq("mentor_id",user.id).maybeSingle()
 ]);
 if(profile?.role!=="admin"&&profile?.role!=="mentor"&&access?.is_enabled!==true) redirect("/");
 const fields=[["display_name","Nome público","text"],["headline","Apresentação curta","text"],["age","Idade","number"],["education","Formação","textarea"],["trajectory","Trajetória acadêmica e profissional","textarea"],["subjects","Áreas e disciplinas de interesse","textarea"],["teaching_style","Como é seu estilo de acompanhamento?","textarea"],["interests","Interesses pessoais","textarea"],["favorite_music","Músicas e artistas favoritos","textarea"],["hobbies","Hobbies e curiosidades","textarea"]] as const;
 return <main className="min-h-screen bg-[#f7f7f2] px-5 py-8 text-[#26383c]"><div className="mx-auto max-w-3xl"><Link href="/mentor" className="text-sm font-semibold text-[#376f7d]">← Voltar à área do mentor</Link><section className="mt-6 rounded-3xl border border-[#e0e6e1] bg-white p-6 shadow-sm sm:p-8"><div data-rsa-page-title="cluster"><p className="text-xs font-bold uppercase tracking-wider text-[#64818a]">Apresentação pública</p><h1 className="mt-2 text-3xl font-bold">Meu perfil de mentor</h1><p className="mt-2 text-sm text-[#718080]">Estas informações serão exibidas aos alunos que já tiveram o pagamento da mentoria confirmado e estão escolhendo um mentor.</p></div><form action={saveMentorPublicProfile} className="mt-6 grid gap-4"><div className="grid gap-2 rounded-xl border border-[#dce3df] p-4"><label className="text-sm font-semibold">Foto do perfil</label>{publicProfile?.photo_url?<img src={publicProfile.photo_url} alt="Foto atual" className="h-24 w-24 rounded-2xl object-cover"/>:null}<input aria-label="Selecionar foto do mentor" name="photo_file" type="file" accept="image/jpeg,image/png,image/webp" className="text-sm"/><p className="text-xs text-[#718080]">JPG, PNG ou WEBP, até 2 MB. Se não selecionar uma imagem nova, a foto atual será mantida.</p>{publicProfile?.photo_url?<label className="flex items-center gap-2 text-sm"><input name="remove_photo" type="checkbox" value="1"/>Remover foto atual</label>:null}</div>{fields.map(([name,label,type])=><label key={name} className="grid gap-1 text-sm font-semibold text-[#53645a]">{label}{type==="textarea"?<textarea name={name} rows={3} defaultValue={(publicProfile as any)?.[name]||""} className="rounded-xl border border-[#dce3df] px-3 py-3 text-sm font-normal"/>:<input name={name} type={type} min={type==="number"?18:undefined} max={type==="number"?100:undefined} defaultValue={(publicProfile as any)?.[name]??(name==="display_name"?profile?.full_name||"": "")} className="rounded-xl border border-[#dce3df] px-3 py-3 text-sm font-normal"/>}</label>)}<button className="mt-2 rounded-xl bg-[#376f7d] px-5 py-3 text-sm font-semibold text-white">Salvar meu perfil</button></form></section></div></main>;
}
