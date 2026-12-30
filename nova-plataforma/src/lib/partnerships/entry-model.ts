export function validPartnerSlug(slug:string){
 return slug.length<=100&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}
export function partnerEntryPath(slug:string){return "/parceria/acesso/"+encodeURIComponent(slug);}
export function partnerEntryPublished(i:{active:boolean;entry_enabled:boolean;contract_start:string|null;contract_end:string|null},today:string){
 return i.active&&i.entry_enabled&&(!i.contract_start||i.contract_start<=today)&&(!i.contract_end||i.contract_end>=today);
}
export function partnerEntryMembership(member:{active:boolean;institution_id:string}|null|undefined,institutionId:string){
 return !!member&&member.active===true&&member.institution_id===institutionId;
}
