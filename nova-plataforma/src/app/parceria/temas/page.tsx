import {redirect} from "next/navigation";
import {requirePartner,getScopedClasses} from "@/lib/partnerships/server";
import {Portal,card,action} from "../ui";
import {saveTheme} from "./actions";
import {Field,Select,Area,Check,classOptions} from "@/app/admin/parcerias/ui";
export default async function PartnerThemes(){
 const ctx=await requirePartner();if(!ctx.active||ctx.member.role!=="manager"||!ctx.institution.allow_partner_themes)redirect("/parceria");
 const classes=await getScopedClasses(ctx);const {data,error}=await ctx.db.from("partner_themes").select("*").eq("institution_id",ctx.institution.id).order("created_at",{ascending:false});
 if(error)throw Error("Falha ao carregar temas.");
 return <Portal institution={ctx.institution}><div data-rsa-page-title="cluster"><h2 className="text-2xl font-semibold">Temas institucionais</h2></div>{[...(data||[]),null].map(t=><details key={t?.id||"new"} open={!t} className={card}><summary className="cursor-pointer font-semibold">{t?.title||"Novo tema"}</summary><form action={saveTheme} className="mt-4 space-y-3">{t&&<input type="hidden" name="theme_id" value={t.id}/>}<Field name="title" label="Título" required value={t?.title}/><Select name="kind" label="Tipo" value={t?.kind||"theme"} options={[{value:"theme",label:"Tema"},{value:"simulation",label:"Simulado institucional"}]}/><Area name="description" label="Instruções / texto de apoio" value={t?.description}/><Select name="class_id" label="Turma (opcional)" value={t?.class_id} optional options={classOptions(classes)}/><Field name="due_date" label="Prazo" type="date" value={t?.due_date}/><Check name="active" label="Publicado" value={t?.active??true}/><button className={action}>Salvar tema</button></form></details>)}</Portal>;
}
