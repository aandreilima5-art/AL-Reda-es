import type {ReactNode} from "react";
import {savePartnership} from "./actions";
import type {Institution,ClassRow,PlanRow} from "@/lib/partnerships/server";
export const panel="rounded-2xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-5";
export const input="mt-1.5 w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2.5 text-sm";
export const button="rounded-lg bg-[#174638] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#205b49]";
export function Field({name,label,value,type="text",required=false,min,max,step,placeholder}:{name:string;label:string;value?:string|number|null;type?:string;required?:boolean;min?:number;max?:number;step?:string;placeholder?:string}){
 return <label className="block text-sm font-medium">{label}<input name={name} defaultValue={value??""} type={type} required={required} min={min} max={max} step={step} placeholder={placeholder} className={input}/></label>;
}
export function Select({name,label,value,options,optional=false}:{name:string;label:string;value?:string|null;options:{value:string;label:string}[];optional?:boolean}){
 return <label className="block text-sm font-medium">{label}<select name={name} defaultValue={value||""} required={!optional} className={input}><option value="">{optional?"Nenhum / todas":"Selecione"}</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>;
}
export function Check({name,label,value=false}:{name:string;label:string;value?:boolean}){return <label className="flex items-center gap-2 text-sm"><input name={name} type="checkbox" defaultChecked={value}/>{label}</label>;}
export function Area({name,label,value}:{name:string;label:string;value?:string|null}){return <label className="block text-sm font-medium">{label}<textarea name={name} defaultValue={value||""} rows={3} className={input}/></label>;}
export function Form({operation,institutionId,rowId,children,label="Salvar"}:{operation:string;institutionId?:string;rowId?:string;children:ReactNode;label?:string}){
 return <form action={savePartnership} className="space-y-4"><input type="hidden" name="operation" value={operation}/>{institutionId&&<input type="hidden" name="institution_id" value={institutionId}/>} {rowId&&<input type="hidden" name="row_id" value={rowId}/>}
 {children}<button className={button}>{label}</button></form>;
}
export function InstitutionForm({i}:{i?:Institution}){
 return <Form operation="institution" institutionId={i?.id} label={i?"Salvar instituição":"Cadastrar instituição"}>
 <div className="grid gap-4 sm:grid-cols-2">
 <Field name="name" label="Nome da instituição" value={i?.name} required/><Field name="slug" label="Identificador (sem espaços, ex. colegio-centro)" value={i?.slug} required/>
 <Select name="kind" label="Tipo" value={i?.kind||"school"} options={[{value:"school",label:"Escola"},{value:"mentorship",label:"Mentoria"},{value:"course",label:"Cursinho"},{value:"other",label:"Outra"}]}/>
 <Field name="contact_email" label="E-mail de contato" type="email" value={i?.contact_email}/>
 <div><Field name="logo_url" label="Logotipo (URL HTTPS)" type="url" value={i?.logo_url}/><label className="mt-2 block text-xs">Ou enviar imagem (PNG, JPG, WebP, até 4 MB)<input type="file" name="logo_image" accept="image/png,image/jpeg,image/webp" className={input}/></label></div><div><Field name="banner_url" label="Banner (URL HTTPS)" type="url" value={i?.banner_url}/><label className="mt-2 block text-xs">Ou enviar imagem (PNG, JPG, WebP, até 4 MB)<input name="banner_image" type="file" accept="image/png,image/jpeg,image/webp" className={input}/></label></div>
 <Field name="accent" label="Cor de destaque" type="color" value={i?.accent||"#174638"}/><Field name="welcome_title" label="Título do portal" value={i?.welcome_title}/>
 </div><Area name="welcome_text" label="Texto de boas-vindas" value={i?.welcome_text}/>
 <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
 <Field name="contract_start" label="Início do contrato" type="date" value={i?.contract_start}/><Field name="contract_end" label="Fim do contrato" type="date" value={i?.contract_end}/>
 <Select name="billing_mode" label="Modelo de cobrança" value={i?.billing_mode||"per_student"} options={[{value:"per_student",label:"Por aluno"},{value:"fixed",label:"Mensalidade fixa"},{value:"usage",label:"Por utilização (registro manual)"},{value:"individual",label:"Adesão individual (registro manual)"}]}/>
 <Field name="minimum_students" label="Mínimo de alunos" type="number" min={0} value={i?.minimum_students||0}/><Field name="maximum_students" label="Máximo de alunos (opcional)" type="number" min={1} value={i?.maximum_students}/>
 <Field name="fixed_monthly" label="Valor fixo mensal (R$)" type="number" min={0} step=".01" value={i?.fixed_monthly||0}/><Field name="coordination_fee" label="Coordenação (R$)" type="number" min={0} step=".01" value={i?.coordination_fee||0}/><Field name="due_day" label="Dia de vencimento" type="number" min={1} max={28} value={i?.due_day||5}/>
 <Field name="contract_reference" label="Referência do contrato" value={i?.contract_reference}/>
 </div><Area name="internal_notes" label="Observações internas — só administração" value={i?.internal_notes}/>
 <div className="grid gap-4 sm:grid-cols-3"><Select name="credit_mode" label="Distribuição de créditos" value={i?.credit_mode||"individual"} options={[{value:"individual",label:"Por aluno / plano"},{value:"pool",label:"Banco coletivo"}]}/><Field name="pool_essay_credits" label="Correções no banco/mês" type="number" min={0} value={i?.pool_essay_credits||0}/><Field name="pool_monitoring_credits" label="Das correções, por vídeo/mês" type="number" min={0} value={i?.pool_monitoring_credits||0}/></div>
 <Check name="auto_release" label="Liberar créditos individuais automaticamente a cada mês (somente no modo individual)" value={i?.auto_release}/>
 <Check name="share_feedback" label="Permitir pareceres publicados no portal de gestores/professores" value={i?.share_feedback??true}/>
 <Check name="allow_partner_themes" label="Gestor autorizado a cadastrar temas" value={i?.allow_partner_themes}/>
 <Check name="active" label="Instituição ativa (habilita o portal e liberação de créditos)" value={i?.active}/>
 </Form>;
}
export const classOptions=(rows:ClassRow[])=>rows.map(r=>({value:r.id,label:r.name+(r.active?"":" (inativa)")}));
export const planOptions=(rows:PlanRow[])=>rows.map(r=>({value:r.id,label:r.name+(r.active?"":" (inativo)")}));
export function PlanForm({institutionId,p}:{institutionId:string;p?:PlanRow}){return <Form operation="plan" institutionId={institutionId} rowId={p?.id}><div className="grid gap-4 sm:grid-cols-2"><Field name="name" label="Nome" required value={p?.name}/><Field name="price" label="Mensalidade por aluno (R$)" type="number" min={0} step=".01" required value={p?.price??0}/><Field name="essay_credits" label="Correções totais/mês" type="number" min={0} max={500} value={p?.essay_credits??2} required/><Field name="monitoring_credits" label="Das correções, quantas por vídeo" type="number" min={0} max={500} value={p?.monitoring_credits??0} required/></div><Area name="description" label="Descrição" value={p?.description}/><Check name="active" label="Plano ativo" value={p?.active??true}/></Form>;}
export function ClassForm({institutionId,c}:{institutionId:string;c?:ClassRow}){return <Form operation="class" institutionId={institutionId} rowId={c?.id}><div className="grid gap-4 sm:grid-cols-3"><Field name="name" label="Turma" value={c?.name} required/><Field name="period" label="Série / curso" value={c?.period}/><Field name="shift" label="Turno / grupo" value={c?.shift}/></div><Check name="active" label="Turma ativa" value={c?.active??true}/></Form>;}

export function AppearanceForm({i}:{i:Institution}){return <Form operation="appearance" institutionId={i.id} label="Salvar identidade visual"><div className="grid gap-4 sm:grid-cols-2"><div><Field name="logo_url" label="Logotipo (URL HTTPS)" type="url" value={i.logo_url}/><label className="mt-2 block text-xs">Ou enviar imagem (até 4 MB)<input name="logo_image" type="file" accept="image/png,image/jpeg,image/webp" className={input}/></label></div><div><Field name="banner_url" label="Banner (URL HTTPS)" type="url" value={i.banner_url}/><label className="mt-2 block text-xs">Ou enviar imagem (até 4 MB)<input name="banner_image" type="file" accept="image/png,image/jpeg,image/webp" className={input}/></label></div><Field name="accent" label="Cor de destaque" type="color" value={i.accent||"#174638"}/><Field name="contact_email" label="E-mail de suporte da instituição" type="email" value={i.contact_email}/><Field name="welcome_title" label="Título dos painéis" value={i.welcome_title}/></div><Area name="welcome_text" label="Texto de boas-vindas do portal" value={i.welcome_text}/></Form>;}
