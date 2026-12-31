import Link from "next/link";
import {redirect} from "next/navigation";
import {getEditorAdmin} from "@/lib/platform-design-admin";
import {defaultPalettes,readPalettes} from "@/lib/platform-palette";
import PaletteEditor from "./palette-editor";
export const dynamic="force-dynamic";
export default async function AdminVisualPage({searchParams}:{searchParams:Promise<{publicado?:string}>}){
 const params=await searchParams;
 const admin=await getEditorAdmin();if(admin.status===401)redirect("/login");if(admin.status===403)redirect("/");
 if(admin.status!==200)return <main className="mx-auto max-w-4xl p-8"><p role="alert">{admin.error}</p></main>;
 const {data,error}=await admin.db.from("platform_brand_content").select("config,updated_at").eq("brand","redacao").single();
 return <main className="mx-auto max-w-7xl space-y-6 px-4 py-7 sm:px-8">
  <header data-rsa-page-title="group" className="rsa-palette-editor-heading space-y-2 rounded-2xl p-5">
   <Link href="/admin/personalizacao" className="text-sm font-semibold text-[var(--rsa-link)]">← Personalização</Link>
   <h1 className="text-3xl font-bold tracking-tight">Cores e contraste da plataforma</h1>
   <p className="text-sm leading-6 text-[var(--rsa-muted)]">Uma identidade global para as áreas de aluno, professor, corretor, mentoria, administração e parcerias. Configure os dois modos de visualização sem editar cada página.</p>
  </header>
  {params.publicado&&<p role="status" className="rsa-work-panel rounded-xl border p-3 text-[var(--rsa-success)]">As cores foram publicadas nos dois modos da plataforma.</p>}
  {error||!data?<p role="alert" className="rounded-xl border p-4 text-[var(--rsa-danger)]">Não foi possível carregar a paleta publicada. Recarregue a página antes de editar.</p>:<PaletteEditor initial={readPalettes(data.config?.palette,data.config?.accent)} defaults={defaultPalettes()} revision={data.updated_at}/>}
  <p className="text-xs text-[var(--rsa-muted)]">As composições da página inicial mantêm suas próprias cores. Cores de alerta, acerto, erro e elementos pedagógicos continuam com significado próprio.</p>
 </main>;
}
