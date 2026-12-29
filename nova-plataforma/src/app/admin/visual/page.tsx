import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { removeGlobalBackground, saveGlobalBackground } from "./actions";
export default async function AdminVisualPage({searchParams}:{searchParams:Promise<{saved?:string;removed?:string}>}) {
 const supabase=await createSupabaseServerClient(); const user=await getRequestUser(); if(!user) redirect("/login");
 const profile=await getRequestRoleProfile(user.id); if(profile?.role!=="admin") redirect("/");
 const {data}=await supabase.from("platform_visual_settings").select("background_path").eq("id",true).maybeSingle();
 const imageUrl=data?.background_path?supabase.storage.from("platform-visuals").getPublicUrl(data.background_path).data.publicUrl:null;
 const params=await searchParams;
 return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]"><header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5"><Link href="/admin" className="text-sm font-semibold text-[#174638]">← Painel administrativo</Link><Link href="/admin/cursos" className="text-sm text-[#547365]">Gerenciar capas dos cursos</Link></div></header>
 <div className="mx-auto max-w-5xl px-6 py-10"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#668173]">Personalização</p><Link href="/admin/personalizacao" className="mt-2 inline-block text-sm font-semibold underline">Abrir central de personalização, monogramas e banners →</Link><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Identidade visual</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#68756d]">Defina uma imagem de fundo geral para a plataforma. Ela ficará suave, com baixa opacidade, atrás do conteúdo.</p>
 {params.saved?<p className="mt-5 rounded-xl bg-[#e7f1e9] p-3 text-sm text-[#276044]">Imagem de fundo atualizada.</p>:null}{params.removed?<p className="mt-5 rounded-xl bg-[#e7f1e9] p-3 text-sm text-[#276044]">Imagem de fundo removida.</p>:null}
 <section className="mt-8 rounded-2xl border border-[#e1e7df] bg-white p-6 sm:p-8"><h2 className="text-lg font-semibold text-[#174638]">Fundo geral</h2>
 {imageUrl?<div className="mt-4 overflow-hidden rounded-xl border border-[#e1e7df]"><div className="relative h-56 bg-[#f5f6f1]"><img src={imageUrl} alt="Imagem de fundo atual" className="h-full w-full object-cover opacity-[0.13]"/><div className="absolute inset-0 flex items-center justify-center bg-white/50"><span className="rounded-lg bg-white/90 px-4 py-2 text-sm font-semibold text-[#174638]">Prévia com transparência</span></div></div></div>:<p className="mt-3 rounded-xl border border-dashed border-[#cbd8cd] p-6 text-sm text-[#68756d]">Nenhuma imagem configurada. O fundo padrão continuará ativo.</p>}
 <form action={saveGlobalBackground} className="mt-6 space-y-3"><label htmlFor="background" className="block text-sm font-medium text-[#34483d]">Enviar imagem (JPG, PNG ou WEBP; até 8 MB)</label><input id="background" name="background" type="file" accept="image/jpeg,image/png,image/webp" required className="block w-full rounded-xl border border-[#dce4dc] p-3 text-sm file:mr-4 file:rounded-lg file:border-0 file:bg-[#edf2ed] file:px-3 file:py-2 file:text-sm file:font-semibold file:text-[#174638]"/><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white hover:bg-[#205b49]">Salvar imagem de fundo</button></form>
 {imageUrl?<form action={removeGlobalBackground} className="mt-3"><button className="rounded-xl border border-[#cbd8cd] px-4 py-2.5 text-sm font-semibold text-[#53645a]">Remover imagem atual</button></form>:null}
 <p className="mt-5 text-xs leading-5 text-[#849087]">Texturas suaves, imagens abstratas ou fotografias com poucos detalhes funcionam melhor como fundo.</p></section></div></main>;
}
