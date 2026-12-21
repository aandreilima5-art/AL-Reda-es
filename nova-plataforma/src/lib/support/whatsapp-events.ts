import { SUPPORT_DEPARTMENTS, type Department } from "./shared";
type ObjectMap = Record<string, unknown>;
const obj=(v:unknown):ObjectMap=>v && typeof v==="object" && !Array.isArray(v)?v as ObjectMap:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const str=(v:unknown):string=>typeof v==="string"?v:"";
const norm=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
const digits=(v:unknown)=>str(v).replace(/^\+/,"");
const labels:Record<string,string>={image:"Imagem",audio:"Áudio",video:"Vídeo",document:"Documento",sticker:"Figurinha",location:"Localização",contacts:"Contato",reaction:"Reação",unsupported:"Mensagem não compatível"};
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export function routeDepartment(message:string, buttonId=""):Department {
  const normalized=norm(message);
  const id=norm(buttonId);
  for (const [index,department] of SUPPORT_DEPARTMENTS.entries()) {
    if (id===department.id || id==="sector_"+department.id ||
        normalized===String(index+1) || normalized===norm(department.label) ||
        normalized===norm(department.message) ||
        normalized.startsWith("setor: "+norm(department.label)+" ") ||
        normalized.startsWith("setor: "+norm(department.label)+" -") ||
        normalized==="setor: "+norm(department.label)) return department.id;
  }
  return "administrative";
}
function time(value:unknown):string|null {
  const seconds=Number(value);if(!Number.isFinite(seconds)||seconds<=0||seconds>4_102_444_800)return null;
  return new Date(seconds*1000).toISOString();
}
export type Inbound = {
  phoneId:string;contact:string;name:string|null;department:Department;messageId:string;body:string;at:string;
  mediaId:string|null;mediaType:string|null;filename:string|null;echo:boolean;
};
export type Delivery={phoneId:string;entryId:string|null;messageId:string;status:string;at:string;errorCode:string|null};
export function parseWhatsAppEvents(payload:unknown,waba:string,phoneId:string) {
  const root=obj(payload);const inbound:Inbound[]=[];const deliveries:Delivery[]=[];let matched=false;
  if(root.object!=="whatsapp_business_account")return {inbound,deliveries,matched};
  for(const item of arr(root.entry)){
    const entry=obj(item);if(str(entry.id)!==waba)continue;
    for(const event of arr(entry.changes)){
      const change=obj(event),value=obj(change.value),metadata=obj(value.metadata);
      if(str(metadata.phone_number_id)!==phoneId || !["messages","smb_message_echoes"].includes(str(change.field)))continue;
      matched=true;
      const echo=change.field==="smb_message_echoes";
      const contacts=arr(value.contacts).map(obj);
      for(const item of arr(echo?value.message_echoes:value.messages)){
        const m=obj(item);const contact=digits(echo?m.to:m.from),messageId=str(m.id),at=time(m.timestamp);
        if(!/^[1-9][0-9]{9,14}$/.test(contact)||!messageId||messageId.length>256||!at)continue;
        const type=str(m.type),details=obj(m[type]);let body="",buttonId="",mediaId:string|null=null,mediaType:string|null=null,filename:string|null=null;
        if(type==="text")body=str(details.body);
        else if(type==="interactive"){
          const selected=obj(details.button_reply||details.list_reply);
          buttonId=str(selected.id);body=str(selected.title)||"Resposta interativa";
        }else if(type==="button"){buttonId=str(details.payload);body=str(details.text)||"Resposta de botão";}
        else if(["image","audio","video","document","sticker"].includes(type)){
          mediaId=/^[0-9]{5,40}$/.test(str(details.id))?str(details.id):null;
          mediaType=str(details.mime_type).slice(0,100)||type;
          filename=str(details.filename).slice(0,180)||null;
          body="["+labels[type]+"]"+(str(details.caption)?" "+str(details.caption):"");
        }else if(type==="location"){
          body="[Localização] "+[str(details.name),str(details.address),typeof details.latitude==="number"&&typeof details.longitude==="number"?details.latitude+", "+details.longitude:""].filter(Boolean).join(" · ");
        }else if(type==="reaction")body="[Reação] "+str(details.emoji);
        else body="["+(labels[type]||"Mensagem de tipo "+(type||"desconhecido"))+"]";
        const name=str(obj(contacts.find(c=>digits(c.wa_id)===contact)?.profile).name).trim().slice(0,120)||null;
        inbound.push({phoneId,contact,name,department:echo?"administrative":routeDepartment(body,buttonId),messageId,body:body.trim().slice(0,5000)||"[Mensagem sem texto]",at,mediaId,mediaType,filename,echo});
      }
      for(const item of arr(value.statuses)){
        const s=obj(item),status=str(s.status),messageId=str(s.id),at=time(s.timestamp);
        if(!["sent","delivered","read","failed"].includes(status)||!messageId||messageId.length>256||!at)continue;
        const opaque=str(s.biz_opaque_callback_data),error=obj(arr(s.errors)[0]);
        const code=typeof error.code==="number"?String(error.code):str(error.code);
        deliveries.push({phoneId,entryId:uuid.test(opaque)?opaque:null,messageId,status,at,errorCode:code.slice(0,80)||null});
      }
    }
  }
  // Older messages arrive first; current 24-hour window uses the maximum provider timestamp.
  return {inbound:inbound.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)),deliveries,matched};
}
