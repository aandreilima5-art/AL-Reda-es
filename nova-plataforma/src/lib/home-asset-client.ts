import type {BrandKind} from './application-brand';

export type HomeAssetResult={path:string;error?:never}|{error:string;path?:never};
/** An upload is not a navigation or a publication. All failures remain in the editor. */
export async function sendHomeAsset(brand:BrandKind,file:File,request:typeof fetch=fetch):Promise<HomeAssetResult>{
 if(file.size===0)return {error:'Escolha uma imagem válida.'};
 if(file.size>4*1024*1024)return {error:'Use uma imagem de até 4 MB.'};
 const form=new FormData();form.set('brand',brand);form.set('image',file);
 try{
  const response=await request('/api/admin/home-assets',{method:'POST',body:form,credentials:'same-origin',redirect:'error',cache:'no-store'});
  const body=await response.json().catch(()=>null);
  if(response.ok&&typeof body?.path==='string'&&new RegExp('^home/'+brand+'/[a-f0-9-]{36}\\.(png|jpg|webp)$','i').test(body.path))return {path:body.path};
  if(typeof body?.error==='string')return {error:body.error};
  if(response.status===413)return {error:'Use uma imagem de até 4 MB.'};
  if(response.status===401||response.status===403)return {error:'Confira sua sessão ou permissão em outra aba. A edição permanece aqui.'};
  return {error:'Não foi possível enviar a imagem. Tente novamente sem sair do editor.'};
 }catch{return {error:'Não foi possível enviar a imagem. Confira a conexão e tente novamente; sua edição foi preservada.'};}
}
