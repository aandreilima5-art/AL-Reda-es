import {NextResponse} from 'next/server';
import {getEditorAdmin} from '@/lib/platform-design-admin';
import {DESIGN_IMAGE_MAX_BYTES,DesignUploadError,uploadDesignImage} from '@/lib/platform-design-upload';

export const runtime='nodejs';
const json=(body:{error:string}|{path:string},status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});

export async function POST(request:Request){
 // Cookie-authenticated mutation: accept browser requests from this origin only.
 const site=request.headers.get('sec-fetch-site');
 const origin=request.headers.get('origin');
 if(site?site!=='same-origin':!!origin&&origin!==new URL(request.url).origin)return json({error:'Origem de envio inválida.'},403);

 const admin=await getEditorAdmin();
 if(admin.status!==200)return json({error:admin.error},admin.status);
 try{
  const contentLength=Number(request.headers.get('content-length')||0);
  if(contentLength>DESIGN_IMAGE_MAX_BYTES+64*1024)return json({error:'Use imagens de até 4 MB.'},413);
  let form:FormData;
  try{form=await request.formData();}catch{return json({error:'Não foi possível ler a imagem enviada.'},400);}
  const brand=form.get('brand');
  if(brand!=='redacao'&&brand!=='mentoria')return json({error:'Marca inválida.'},400);
  const path=await uploadDesignImage(admin.db,form.get('image'),'home/'+brand);
  return path?json({path}):json({error:'Escolha uma imagem válida.'},400);
 }catch(error){
  if(error instanceof DesignUploadError)return json({error:error.message},error.status);
  console.warn('[home-assets] upload failed');
  return json({error:'Não foi possível enviar a imagem. Seu rascunho permanece no editor.'},503);
 }
}
