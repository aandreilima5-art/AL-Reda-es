'use server';
import {revalidatePath,revalidateTag} from 'next/cache';
import {redirect} from 'next/navigation';
import {createSupabaseServerClient,getRequestUser} from '@/lib/supabase/server';
import {safeHref,type BrandConfig,type Banner} from '@/lib/platform-design';
import {initialHome,normalizeHome} from '@/lib/home-layout';
import {getEditorAdmin} from '@/lib/platform-design-admin';
import {uploadDesignImage as upload} from '@/lib/platform-design-upload';
import {auraThresholds,auraColors} from '@/lib/essay-streak';
const root='/admin/personalizacao';
async function requireAdmin(){const user=await getRequestUser();if(!user)redirect('/login');const db=await createSupabaseServerClient();const {data}=await db.from('profiles').select('role').eq('id',user.id).single();if(data?.role!=='admin')redirect('/');return db;}
const str=(f:FormData,key:string,max:number)=>String(f.get(key)||'').trim().slice(0,max);
const uuid=(value:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
const fail=(message:string)=>redirect(root+'?erro='+encodeURIComponent(message));
function done(){revalidateTag('platform-public-design');revalidatePath('/manifest.webmanifest');revalidatePath('/','layout');redirect(root+'?saved=1');}
export async function saveBrand(form:FormData){
 const db=await requireAdmin(),brand=str(form,'brand',20);if(brand!=='redacao'&&brand!=='mentoria')fail('Marca inválida.');
 const {data,error}=await db.from('platform_brand_content').select('config,updated_at').eq('brand',brand).single();if(error||!data)fail('Não foi possível carregar a configuração.');
 const config:BrandConfig={...(data?.config||{})};const uploads:string[]=[];
 try{
  const href=str(form,'hero_cta_href',500);if(form.has('hero_title')&&href&&!safeHref(href))throw new Error('Use um link interno ou HTTPS.');
  for(const [key,max] of [['hero_kicker',100],['hero_title',180],['hero_body',1000],['hero_cta',60],['hero_cta_href',500],['footer_text',180],...(brand==='redacao'?([['about_title',180],['about_body',1000],['about_mission_title',180],['about_mission_body',1000]] as const):[])] as const){if(!form.has(key))continue;const value=str(form,key,max);if(value)config[key]=value;else delete config[key];}
  if(form.has('hero_title'))config.show_features=form.get('show_features')==='on';if(brand==='redacao'){if(form.has('hero_title'))config.show_testimonials=form.get('show_testimonials')==='on';const accent=form.get('accent');config.accent=accent==='violet'||accent==='green'?accent:'default';const days=Number(form.get('correction_business_days'));if(!Number.isInteger(days)||days<1||days>30)throw new Error('Prazo de correção: informe de 1 a 30 dias úteis.');config.correction_business_days=days;}
  for(const key of ['logo_light','logo_dark',...(brand==='redacao'?['favicon','app_icon']:[])] as ('logo_light'|'logo_dark'|'favicon'|'app_icon')[]){if(form.get('reset_'+key)==='on')delete config[key];const path=await upload(db,form.get(key),'brand/'+brand);if(path){config[key]=path;uploads.push(path);}}
   if(brand==='redacao'&&form.has('essay_evolution_1')){
   const levels=Array.from({length:5},(_,i)=>Number(form.get('essay_evolution_'+(i+1))));
   if(levels.some((n,i)=>!Number.isSafeInteger(n)||n<1||n>10000||(i>0&&n<=levels[i-1])))throw new Error('As evoluções precisam ter números de redações crescentes, de 1 a 10.000.');
   config.essay_evolution_thresholds=levels;
   const images=Array.from({length:6},(_,i)=>config.essay_mascot_images?.[i]||null);
   for(let i=0;i<6;i++){const key='essay_mascot_'+i;if(form.get('reset_'+key)==='on')images[i]=null;const path=await upload(db,form.get(key),'brand/redacao');if(path){images[i]=path;uploads.push(path);}}
   config.essay_mascot_images=images;
   if(form.has('essay_aura_1')){
    const weeks=Array.from({length:5},(_,i)=>Number(form.get('essay_aura_'+(i+1))));
    const colors=Array.from({length:5},(_,i)=>String(form.get('essay_aura_color_'+(i+1))||''));
    if(weeks.some((n,i)=>!Number.isSafeInteger(n)||n<1||n>520||(i>0&&n<=weeks[i-1])))throw new Error('As auras precisam ter metas crescentes, de 1 a 520 semanas.');
    if(colors.some(c=>!/^#[0-9a-f]{6}$/i.test(c)))throw new Error('Confira as cores das auras.');
    config.essay_aura_thresholds=auraThresholds(weeks);
    config.essay_aura_colors=auraColors(colors);
    config.essay_mascot_motion=form.get('essay_mascot_motion')==='on';
   }
  }
  const {data:brandSaved,error:saveError}=await db.from('platform_brand_content').update({config}).eq('brand',brand).eq('updated_at',data?.updated_at).select('brand').maybeSingle();if(saveError||!brandSaved)throw new Error('Não foi possível publicar a identidade.');
 }catch(e){if(uploads.length)await db.storage.from('platform-design').remove(uploads);fail(e instanceof Error?e.message:'Falha ao salvar.');}
 done();
}
export async function saveBanner(form:FormData){
 const db=await requireAdmin(),id=str(form,'id',40),brand=str(form,'brand',20);if((id&&!uuid(id))||!['redacao','mentoria','both'].includes(brand))fail('Banner inválido.');
 const mode=str(form,'display_mode',20)||'image_text';if(mode!=='image_text'&&mode!=='image_only'&&mode!=='full_width_carousel')fail('Formato de banner inválido.');
 const title=str(form,'title',160)||(mode!=='image_text'?'Banner de imagem':''),href=str(form,'link_href',500),label=str(form,'link_label',60),start=str(form,'starts_on',10),end=str(form,'ends_on',10),sort=Number(form.get('sort_order')||0);
 if(!title||!Number.isSafeInteger(sort)||sort<0||sort>9999||(href&&!safeHref(href))||!!href!==!!label||(start&&end&&start>end)||[start,end].some(date=>date&&!/^\d{4}-\d{2}-\d{2}$/.test(date)))fail('Confira título, link, ordem e período de publicação.');
 let old:string|null=null;if(id){const {data,error}=await db.from('platform_home_banners').select('image_path').eq('id',id).single();if(error||!data)fail('Banner não encontrado.');old=data?.image_path||null;}
 let path:string|undefined;try{
  path=await upload(db,form.get('image'),'banners');const imagePath=path||(form.get('remove_image')==='on'?null:old);if(mode!=='image_text'&&!imagePath)throw new Error('Escolha uma imagem para este formato de banner.');const fields={brand,title,display_mode:mode,placement:form.get('placement')==='top'?'top':'below_hero',body:str(form,'body',1000),image_alt:str(form,'image_alt',180),image_path:imagePath,link_label:label,link_href:href?safeHref(href):'',sort_order:sort,published:form.get('published')==='on',starts_on:start||null,ends_on:end||null};
  const {error}=id?await db.from('platform_home_banners').update(fields).eq('id',id):await db.from('platform_home_banners').insert(fields);if(error)throw new Error('Não foi possível salvar o banner.');
 }catch(e){if(path)await db.storage.from('platform-design').remove([path]);fail(e instanceof Error?e.message:'Falha ao salvar.');}
 done();
}
export async function deleteBanner(form:FormData){const db=await requireAdmin(),id=str(form,'id',40);if(!uuid(id))fail('Banner inválido.');const {error}=await db.from('platform_home_banners').delete().eq('id',id);if(error)fail('Não foi possível excluir.');done();}
export async function restoreDesign(form:FormData){const db=await requireAdmin(),id=str(form,'id',40);if(!uuid(id))fail('Versão inválida.');const {data,error}=await db.from('platform_design_history').select('entity,snapshot').eq('id',id).single();if(error||!data)fail('Versão não encontrada.');
 let result;if(data?.entity==='brand'){const snapshot=data.snapshot as {brand:string;config:BrandConfig};result=await db.from('platform_brand_content').upsert({brand:snapshot.brand,config:snapshot.config});}else{const b=data?.snapshot as Banner;result=await db.from('platform_home_banners').upsert({id:b.id,brand:b.brand,title:b.title,body:b.body,image_path:b.image_path,image_alt:b.image_alt,display_mode:b.display_mode||'image_text',placement:b.placement,link_label:b.link_label,link_href:b.link_href,sort_order:b.sort_order,published:false,starts_on:b.starts_on,ends_on:b.ends_on});}if(result.error)fail('Não foi possível recuperar a versão.');done();}

// Only the published home object is public; edits remain local in the editor until saved.
export async function saveHomeLayout(form:FormData){
 const admin=await getEditorAdmin();if(admin.status!==200)return {error:admin.error};
 const db=admin.db,brand=str(form,'brand',20);
 if(brand!=='redacao'&&brand!=='mentoria')return {error:'Marca inválida.'};
 const raw=form.get('layout');if(typeof raw!=='string'||raw.length>1500000)return {error:'Configuração inválida ou muito grande.'};
 const {data,error}=await db.from('platform_brand_content').select('config,updated_at').eq('brand',brand).single();
 if(error||!data)return {error:'Não foi possível carregar as configurações atuais.'};
 try{
  const config:BrandConfig={...(data.config||{})};
  const baseline=config.home?normalizeHome(config.home,brand,config):initialHome(brand,config);
  if(form.get('base')!==JSON.stringify(baseline))return {error:'A página publicada mudou desde que você abriu o editor. Salve o rascunho, recarregue a página e confira a versão atual.'};
  const home=normalizeHome(JSON.parse(raw),brand,config,true);
  const {data:saved,error:saveError}=await db.from('platform_brand_content').update({config:{...config,home}}).eq('brand',brand).eq('updated_at',data.updated_at).select('brand').maybeSingle();
  if(saveError||!saved)return {error:'Não foi possível publicar. Recarregue as configurações se outra edição estiver em andamento.'};
  revalidateTag('platform-public-design');revalidatePath('/','layout');
  return {home};
 }catch(e){return {error:e instanceof Error?e.message:'Não foi possível publicar a página.'};}
}
export async function uploadHomeAsset(form:FormData){
 const admin=await getEditorAdmin();if(admin.status!==200)return {error:admin.error};
 const db=admin.db,brand=str(form,'brand',20);
 if(brand!=='redacao'&&brand!=='mentoria')return {error:'Marca inválida.'};
 try{const path=await upload(db,form.get('image'),'home/'+brand);return path?{path}:{error:'Escolha uma imagem válida.'};}catch(e){return {error:e instanceof Error?e.message:'Falha ao enviar imagem.'};}
}
