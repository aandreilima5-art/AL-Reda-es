import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import { deleteTeamMember, moveTeamMember, saveTeamMember } from "./actions";

export default async function AdminTeamPage({ searchParams }: { searchParams: Promise<{ saved?: string; deleted?: string }> }) {
  const supabase = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const profile=await getRequestRoleProfile(user.id);
  if (profile?.role !== "admin") redirect("/");
  const { data: members, error } = await supabase.from("team_profiles").select("*").order("sort_order").order("created_at");
  if (error) throw new Error(error.message);
  const params = await searchParams;
  const photoUrl = (path: string | null) => path ? supabase.storage.from("team-profiles").getPublicUrl(path).data.publicUrl : null;

  const editor = (member?: any, index = 0) => <section key={member?.id || "new"} className="rounded-2xl border border-[#e1e7df] bg-white p-6">
    <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="font-semibold text-[#174638]">{member ? member.name : "Novo integrante"}</h2><p className="mt-1 text-xs text-[#718077]">{member ? "Edite os campos e salve sem precisar publicar uma nova versão do site." : "Cadastre outra pessoa para aparecer na página pública."}</p></div>{member ? <span className="text-xs text-[#879187]">Posição {index + 1}</span> : null}</div>
    {member && photoUrl(member.photo_path) ? <div className="mb-4 flex items-center gap-4"><img src={photoUrl(member.photo_path)!} alt={member.name} className="h-20 w-20 rounded-xl object-cover" style={{ objectPosition: member.photo_position_x + "% " + member.photo_position_y + "%" }}/><span className="text-xs text-[#718077]">Foto atual</span></div> : null}
    <form action={saveTeamMember} className="grid gap-4 md:grid-cols-2">
      {member ? <input type="hidden" name="id" value={member.id}/> : null}
      <label className="text-sm font-medium text-[#34483d]">Nome<input name="name" required maxLength={120} defaultValue={member?.name || ""} placeholder="Nome da pessoa" className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/></label>
      <label className="text-sm font-medium text-[#34483d]">Cargo / atribuições<input name="role_title" required maxLength={160} defaultValue={member?.role_title || ""} placeholder="Ex.: Coordenação pedagógica" className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/></label>
      <label className="text-sm font-medium text-[#34483d] md:col-span-2">Responsabilidades no projeto<textarea name="responsibilities" rows={2} maxLength={500} defaultValue={member?.responsibilities || ""} placeholder="Ex.: planejamento acadêmico, acompanhamento..." className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/></label>
      <label className="text-sm font-medium text-[#34483d] md:col-span-2">Trajetória e apresentação (aparece ao passar o mouse ou tocar no card)<textarea name="bio" rows={5} maxLength={5000} defaultValue={member?.bio || ""} placeholder="Conte a formação, experiências, motivação e contribuição desta pessoa..." className="mt-1 w-full rounded-xl border border-[#dce4dc] px-3 py-3 text-sm"/></label>
      <label className="text-sm font-medium text-[#34483d]">Foto (JPG, PNG ou WEBP; até 5 MB)<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full rounded-xl border border-[#dce4dc] p-2 text-xs"/></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium text-[#34483d]">Enquadramento horizontal<input type="range" name="photo_position_x" min="0" max="100" defaultValue={member?.photo_position_x ?? 50} className="mt-3 block w-full"/><span className="text-xs text-[#718077]">Esquerda ↔ direita</span></label>
        <label className="text-sm font-medium text-[#34483d]">Enquadramento vertical<input type="range" name="photo_position_y" min="0" max="100" defaultValue={member?.photo_position_y ?? 50} className="mt-3 block w-full"/><span className="text-xs text-[#718077]">Topo ↕ base</span></label>
      </div>
      <label className="flex items-center gap-2 text-sm text-[#34483d] md:col-span-2"><input type="checkbox" name="is_published" defaultChecked={member?.is_published ?? false}/> Publicar na página “Sobre nós”</label>
      <div className="flex flex-wrap gap-2 md:col-span-2"><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Salvar alterações</button></div>
    </form>
    {member ? <div className="mt-4 flex flex-wrap gap-2 border-t border-[#edf0eb] pt-4">
      <form action={moveTeamMember}><input type="hidden" name="id" value={member.id}/><input type="hidden" name="direction" value="up"/><button disabled={index === 0} className="rounded-lg border border-[#dce4dc] px-3 py-2 text-xs font-semibold disabled:opacity-30">↑ Subir</button></form>
      <form action={moveTeamMember}><input type="hidden" name="id" value={member.id}/><input type="hidden" name="direction" value="down"/><button disabled={index === (members?.length || 1) - 1} className="rounded-lg border border-[#dce4dc] px-3 py-2 text-xs font-semibold disabled:opacity-30">↓ Descer</button></form>
      <form action={deleteTeamMember}><input type="hidden" name="id" value={member.id}/><button className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700">Excluir integrante</button></form>
    </div> : null}
  </section>;

  return <main className="min-h-screen bg-[#f5f6f1] text-[#20382d]">
    <header className="border-b border-[#e1e7df] bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><Link href="/admin" className="text-sm font-semibold text-[#174638]">← Painel administrativo</Link><Link href="/sobre-nos" target="_blank" className="text-sm text-[#547365]">Visualizar página pública ↗</Link></div></header>
    <div className="mx-auto max-w-6xl space-y-8 px-6 py-10">
      <div data-rsa-page-title="group"><p className="text-xs font-semibold uppercase tracking-[.2em] text-[#668173]">Conteúdo institucional</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Nossa equipe</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-[#68756d]">Gerencie todos os perfis sem alterar o código ou publicar novamente o site. A posição da foto pode ser ajustada para enquadrar o rosto ou outro detalhe.</p></div>
      {params.saved ? <p className="rounded-xl bg-[#e7f1e9] p-3 text-sm text-[#276044]">Perfil salvo com sucesso.</p> : null}
      {params.deleted ? <p className="rounded-xl bg-[#e7f1e9] p-3 text-sm text-[#276044]">Integrante removido.</p> : null}
      <section className="grid gap-4 md:grid-cols-2">{(members || []).map((member: any, index: number) => editor(member, index))}{!members?.length ? <p className="rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Ainda não há integrantes cadastrados.</p> : null}</section>
      {editor()}
    </div>
  </main>;
}
