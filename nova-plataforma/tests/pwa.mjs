import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {pwaIconAsset,pwaIconUrl,pwaManifest} from '../src/lib/pwa.ts';

const redacao={app_icon:'redacao/app.png',favicon:'redacao/favicon.png'};
const mentoria={logo_dark:'mentoria/dark.webp'};
assert.equal(pwaIconAsset(redacao,mentoria),'redacao/app.png');
assert.equal(pwaIconAsset({},mentoria),'mentoria/dark.webp');
assert.equal(pwaIconAsset({app_icon:'https://untrusted.example/image.png'},mentoria),'mentoria/dark.webp');
assert.match(pwaIconUrl('180',{},mentoria),/180\.png\?v=mentoria%2Fdark\.webp$/);
const manifest=pwaManifest(redacao,mentoria);
assert.equal(manifest.display,'standalone');
assert.equal(manifest.start_url,'/abrir-app');
assert.equal(manifest.scope,'/');
assert.deepEqual(manifest.icons.map(i=>[i.sizes,i.purpose]),[['192x192','any'],['512x512','any'],['512x512','maskable']]);

const handlers={};
const self={location:{origin:'https://redacaosa.com.br'},addEventListener:(type,fn)=>{handlers[type]=fn}};
let offline=false;
vm.runInNewContext(readFileSync('public/sw.js','utf8'),{self,URL,Response,fetch:async()=>{if(offline)throw Error('offline');return new Response('online');}});
function intercepted(request){
 let response;
 handlers.fetch({request,respondWith:value=>{response=value}});
 return response;
}
const nav={url:'https://redacaosa.com.br/student',method:'GET',mode:'navigate'};
assert.equal(await (await intercepted(nav)).text(),'online');
offline=true;
const fallback=await intercepted(nav);
assert.equal(fallback.status,503);
assert.equal(fallback.headers.get('Cache-Control'),'no-store');
assert.match(await fallback.text(),/Você está sem conexão/);
assert.equal(intercepted({...nav,method:'POST'}),undefined);
assert.equal(intercepted({...nav,mode:'cors',url:'https://redacaosa.com.br/api/anything'}),undefined);
assert.equal(intercepted({...nav,url:'https://another.example'}),undefined);
assert.doesNotMatch(readFileSync('public/sw.js','utf8'),/caches\.(open|put|match)/);
const studentHome=readFileSync('src/app/student/dashboard-view.tsx','utf8');
assert.equal((studentHome.match(/<InstallApp\/>/g)||[]).length,1);
assert.match(studentHome,/<InstallApp\/>\s*<\/div>\s*<\/main>/);
console.log('PWA manifest, branding, safe service worker and student dashboard install placement passed');
