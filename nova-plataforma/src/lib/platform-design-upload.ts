import 'server-only';
import type {createSupabaseServerClient} from '@/lib/supabase/server';

export const DESIGN_IMAGE_MAX_BYTES=4*1024*1024;
export class DesignUploadError extends Error {
 constructor(message:string,public readonly status:400|413|503=400){super(message);this.name='DesignUploadError';}
}
export async function uploadDesignImage(db:Awaited<ReturnType<typeof createSupabaseServerClient>>,file:FormDataEntryValue|null,dir:string):Promise<string|undefined>{
 if(!(file instanceof File)||!file.size)return;
 if(file.size>DESIGN_IMAGE_MAX_BYTES)throw new DesignUploadError('Use imagens de até 4 MB.',413);
 const bytes=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const png=bytes.length>=8&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10;
 const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 const webp=String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 const ext=png?'png':jpg?'jpg':webp?'webp':null;
 if(!ext)throw new DesignUploadError('Envie uma imagem PNG, JPG ou WebP válida.');
 const path=dir+'/'+crypto.randomUUID()+'.'+ext;
 const {error}=await db.storage.from('platform-design').upload(path,file,{contentType:ext==='jpg'?'image/jpeg':'image/'+ext,cacheControl:'3600',upsert:false});
 if(error){console.warn('[design-upload] storage rejected image',error.name);throw new DesignUploadError('O armazenamento não aceitou a imagem. Confira a conexão e tente novamente. A edição foi preservada.',503);}
 return path;
}
