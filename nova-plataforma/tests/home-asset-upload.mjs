import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const cache=new Map();let user={id:'admin'},role=true,rpcError=null,storageError=null,uploads=[];
const db={rpc:async name=>{assert.equal(name,'is_admin');return {data:role,error:rpcError};},storage:{from(bucket){assert.equal(bucket,'platform-design');return {upload:async(path,file,options)=>{uploads.push({path,size:file.size,options});return {error:storageError};}};}}};
function compile(filename){
 if(cache.has(filename))return cache.get(filename);
 const module={exports:{}};cache.set(filename,module.exports);
 const code=ts.transpileModule(readFileSync(new URL('../src/'+filename,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const resolve=id=>{
  if(id==='server-only')return {};
  if(id==='next/server')return {NextResponse:{json:(body,init)=>Response.json(body,init)}};
  if(id==='@/lib/supabase/server')return {getRequestUser:async()=>user,createSupabaseServerClient:async()=>db};
  if(id.startsWith('@/lib/'))return compile(id.replace('@/lib/','lib/')+'.ts');
  if(id.startsWith('./'))return compile('lib/'+id.slice(2)+'.ts');
  return require(id);
 };
 new Function('require','module','exports',code)(resolve,module,module.exports);
 cache.set(filename,module.exports);return module.exports;
}
const {POST}=compile('app/api/admin/home-assets/route.ts');
const {sendHomeAsset}=compile('lib/home-asset-client.ts');
const {initialHome,newSection}=compile('lib/home-layout.ts');
const {createCanvas,createElement}=compile('lib/visual-canvas.ts');
const {encodeHomeDraft,decodeHomeDraft}=compile('lib/home-editor-draft.ts');
const png=new File([new Uint8Array([137,80,78,71,13,10,26,10])],'photo.png',{type:'image/png'});
const jpg=new File([new Uint8Array([255,216,255,0])],'photo.jpg',{type:'image/jpeg'});
const html=new File(['<html>bad</html>'],'fake.png',{type:'image/png'});
const oversize=new File([new Uint8Array(4*1024*1024+1)],'big.png');
function form(brand='redacao',file=png){const data=new FormData();data.set('brand',brand);data.set('image',file);return data;}
function req(data=form(),site='same-origin'){return new Request('https://www.redacaosa.com.br/api/admin/home-assets',{method:'POST',headers:{'sec-fetch-site':site},body:data});}
async function result(response,status){assert.equal(response.status,status);assert.equal(response.headers.get('location'),null,'upload must never redirect');assert.equal(response.headers.get('cache-control'),'no-store');return response.json();}
user=null;assert.match((await result(await POST(req()),401)).error,/sessão/i);assert.equal(uploads.length,0);
user={id:'student'};role=false;assert.match((await result(await POST(req()),403)).error,/administradores/i);assert.equal(uploads.length,0);
user={id:'admin'};role=true;rpcError={code:'TIMEOUT'};assert.match((await result(await POST(req()),503)).error,/permissão/i);rpcError=null;assert.equal(uploads.length,0);
assert.equal((await POST(req(form(),'cross-site'))).status,403);
assert.equal((await POST(req(form('invalid')))).status,400);
assert.equal((await POST(req(form('redacao',html)))).status,400);
assert.equal((await POST(req(form('redacao',oversize)))).status,413);
assert.equal(uploads.length,0);
let body=await result(await POST(req()),200);
assert.match(body.path,/^home\/redacao\/[a-f0-9-]+\.png$/);
assert.equal(uploads[0].options.contentType,'image/png');assert.equal(uploads[0].options.upsert,false);
body=await result(await POST(req(form('mentoria',jpg))),200);
assert.match(body.path,/^home\/mentoria\/[a-f0-9-]+\.jpg$/);
storageError={name:'StorageApiError'};assert.match((await result(await POST(req()),503)).error,/armazenamento/i);storageError=null;
let calls=0;
const mockedFetch=async(url,options)=>{calls++;assert.equal(url,'/api/admin/home-assets');assert.equal(options.redirect,'error');assert.equal(options.credentials,'same-origin');return POST(req(options.body));};
assert.match((await sendHomeAsset('redacao',png,mockedFetch)).path,/^home\/redacao\//);
user=null;assert.match((await sendHomeAsset('redacao',png,mockedFetch)).error,/sessão/i);
assert.match((await sendHomeAsset('redacao',oversize,mockedFetch)).error,/4 MB/);assert.equal(calls,2);
assert.match((await sendHomeAsset('redacao',png,async()=>{throw Error('redirect rejected');})).error,/preservada/);
assert.match((await sendHomeAsset('redacao',png,async()=>new Response('payload too large',{status:413}))).error,/4 MB/);
assert.ok((await sendHomeAsset('redacao',png,async()=>Response.json({path:'home/mentoria/00000000-0000-0000-0000-000000000000.png'}))).error);
const layout=initialHome('redacao',{}),base=JSON.stringify(layout),canvas=createCanvas(),el=createElement('image','image1');
el.image='home/redacao/00000000-0000-0000-0000-000000000000.png';el.opacity=42;el.href='https://';canvas.slides[0].elements=[el];
const draft={...layout,sections:[...layout.sections,newSection('canvas','new-canvas',{canvas,buttons:[{label:'A preencher',href:''}]})]};
const selection={selected:'new-canvas',slideId:canvas.slides[0].id,layerId:el.id,device:'mobile',theme:'dark'};
const decoded=decodeHomeDraft(encodeHomeDraft(base,draft,selection,true),'redacao');
assert.equal(decoded.base,base);assert.equal(decoded.automatic,true);assert.deepEqual(decoded.selection,selection);
const recovered=decoded.layout.sections.at(-1);assert.equal(recovered.canvas.slides[0].elements[0].image,el.image);assert.equal(recovered.canvas.slides[0].elements[0].opacity,42);assert.equal(recovered.canvas.slides[0].elements[0].href,'https://');assert.equal(recovered.buttons[0].label,'A preencher');
assert.throws(()=>compile('lib/home-layout.ts').normalizeHome(decoded.layout,'redacao',{},true),/links|HTTPS/);
assert.throws(()=>decodeHomeDraft('{"base":"test","layout":{}}','redacao'),/inválido/);
console.log('Uploads: no redirects, admin/storage guard, MIME and size limits, independent brand paths, errors, successful image and incomplete draft recovery passed.');
