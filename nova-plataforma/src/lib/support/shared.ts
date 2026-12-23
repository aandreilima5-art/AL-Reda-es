export const SUPPORT_DEPARTMENTS=[
  {id:"commercial",label:"Comercial",description:"Planos, contratação e informações",message:"Olá! Gostaria de informações sobre os planos da Redações S.A."},
  {id:"student_support",label:"Suporte ao aluno",description:"Acesso, créditos e plataforma",message:"Olá! Preciso de suporte para utilizar a plataforma."},
  {id:"finance",label:"Financeiro",description:"Pagamentos e renovações",message:"Olá! Preciso de atendimento financeiro."},
  {id:"pedagogy",label:"Coordenação pedagógica",description:"Acompanhamento e serviços",message:"Olá! Preciso falar com a coordenação pedagógica."},
  {id:"administrative",label:"Administrativo",description:"Outras solicitações",message:"Olá! Gostaria de falar com o atendimento administrativo."}
] as const;
export type Department=typeof SUPPORT_DEPARTMENTS[number]["id"];
export const SUPPORT_STATUS={open:"Na fila",in_progress:"Em atendimento",waiting:"Aguardando",resolved:"Concluído"} as const;
export const SUPPORT_DEFAULT_NUMBER="5581993098893";
export function departmentLabel(department:string) {return SUPPORT_DEPARTMENTS.find(d=>d.id===department)?.label||department;}
export function normalizeBrazilianPhone(value:string) {
  const digits=value.replace(/\D/g,"").replace(/^0(?=[1-9])/,"");
  const international=digits.length===10||digits.length===11?"55"+digits:digits;
  return /^55[1-9][0-9][0-9]{8,9}$/.test(international)?international:null;
}
export function whatsappHref(number:string,message?:string) {
  const digits=normalizeBrazilianPhone(number);
  return digits?"https://wa.me/"+digits+(message?"?text="+encodeURIComponent(message):""):"/atendimento";
}
export function formatSupportDate(value:string){return new Date(value).toLocaleString("pt-BR",{timeZone:"America/Recife",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"});}
