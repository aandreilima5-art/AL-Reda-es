import sharp from "sharp";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {getPublicDesign} from "@/lib/platform-design-server";
import {assetUrl} from "@/lib/platform-design";
import {PWA_COLOR,pwaIconAsset} from "@/lib/pwa";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const sizes:Record<string,{size:number;maskable:boolean}>={
 "180.png":{size:180,maskable:false},"192.png":{size:192,maskable:false},
 "512.png":{size:512,maskable:false},"maskable-512.png":{size:512,maskable:true},
};
const maxBytes=4*1024*1024;
const emergencySvg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#103442"/><path fill="#ffffff" d="M70 171 162 114 256 171 256 226 162 173 120 199 256 279 256 345 162 403 70 350 70 293 162 346 205 320 70 240zM274 171 366 114 442 159 442 354 389 385 389 296 327 333 327 420 274 451zM327 199 327 272 389 235 389 163z"/></svg>');
async function resize(source:Buffer,size:number,maskable:boolean){
 const content=Math.round(size*(maskable ? 0.70 : 0.94));
 const image=await sharp(source,{limitInputPixels:16777216}).rotate().resize(content,content,{fit:"contain",background:PWA_COLOR}).flatten({background:PWA_COLOR}).png().toBuffer();
 return sharp({create:{width:size,height:size,channels:3,background:PWA_COLOR}}).composite([{input:image,gravity:"centre"}]).png().toBuffer();
}
async function fallback(size:number,maskable:boolean){
 try{return await resize(await readFile(join(process.cwd(),"public","logo-redacoes.svg")),size,maskable);}
 catch{return resize(emergencySvg,size,maskable);}
}
export async function GET(_request:Request,{params}:{params:Promise<{size:string}>}){
 const key=(await params).size;const spec=Object.hasOwn(sizes,key)?sizes[key]:null;
 if(!spec)return new Response("Ícone não encontrado.",{status:404});
 const {size,maskable}=spec;
 const {design}=await getPublicDesign(),selectedAsset=pwaIconAsset(design.redacao,design.mentoria),url=assetUrl(selectedAsset);
 let body:Buffer|null=null;
 if(url){
  try{
   const response=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(5000),next:{revalidate:300}});
   if(response.ok&&Number(response.headers.get("content-length")||0)<=maxBytes){
    const bytes=Buffer.from(await response.arrayBuffer());
    if(bytes.length>0&&bytes.length<=maxBytes)body=await resize(bytes,size,maskable);
   }
  }catch{/* The public icon remains available when a custom asset is unavailable. */}
 }
 const customRendered=!!body;
 body=body||await fallback(size,maskable);
 // Custom URLs are versioned. Never cache a fallback for long when the
 // selected asset is temporarily unavailable. No auth/cookies are involved.
 return new Response(new Uint8Array(body),{headers:{
  "Content-Type":"image/png","Cache-Control":customRendered||!url?"public, max-age=300, stale-while-revalidate=300":"public, max-age=30",
  "X-Content-Type-Options":"nosniff",
 }});
}
