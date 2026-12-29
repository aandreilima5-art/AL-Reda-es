'use client';

import {useState} from 'react';
import {assetUrl,type Banner,type BannerDisplayMode} from '@/lib/platform-design';
import {saveBanner} from './actions';
import ImagePicker from './image-picker';

const field='mt-1 block w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2.5 text-sm';
const button='rsa-action rounded-xl px-4 py-2.5 text-sm font-semibold';
const text=(name:string,label:string,value:string,max:number)=><label className="block text-sm font-semibold">{label}<input name={name} defaultValue={value} maxLength={max} className={field}/></label>;

export default function BannerForm({banner}:{banner?:Banner}){
 const [mode,setMode]=useState<BannerDisplayMode>(banner?.display_mode||'image_text');
 const imageOnly=mode!=='image_text';
 return <form action={saveBanner} className="space-y-4">
  <input type="hidden" name="id" value={banner?.id||''}/>
  <label className="block text-sm font-semibold">Formato do banner
   <select name="display_mode" value={mode} onChange={e=>setMode(e.target.value as BannerDisplayMode)} className={field}>
    <option value="image_text">Imagem + texto</option>
    <option value="image_only">Somente imagem (largura do card)</option>
    <option value="full_width_carousel">Carrossel · de ponta a ponta da página</option>
   </select>
   <span className="mt-1 block text-xs font-normal text-[var(--rsa-muted)]">{mode==='full_width_carousel'?'A imagem ocupa a página de ponta a ponta. Banners neste formato, na mesma página e posição, alternam automaticamente pela ordem definida. Use artes com a mesma proporção para manter a altura estável.':imageOnly?'A arte ocupa todo o card, sem título, texto ou botão. A proporção original é preservada, sem cortes.':'A imagem e as informações aparecem lado a lado em telas maiores.'}</span>
  </label>
  <div className="grid gap-3 sm:grid-cols-2">
   <label className="block text-sm font-semibold">{imageOnly?'Nome interno (opcional)':'Título'}<input name="title" required={!imageOnly} maxLength={160} defaultValue={banner?.title||''} className={field} placeholder="Ex.: Nossos aprovados"/></label>
   <label className="block text-sm font-semibold">Página<select name="brand" defaultValue={banner?.brand||'both'} className={field}><option value="both">Ambas</option><option value="redacao">Redações S.A.</option><option value="mentoria">Mentoria S.A.</option></select></label>
  </div>
  <label className="block text-sm font-semibold">Posição<select name="placement" className={field} defaultValue={banner?.placement||'below_hero'}><option value="top">Topo, antes da apresentação</option><option value="below_hero">Depois da apresentação</option></select></label>
  <div hidden={imageOnly}><label className="block text-sm font-semibold">Informações<textarea name="body" maxLength={1000} rows={3} defaultValue={banner?.body||''} className={field}/></label></div>
  <ImagePicker name="image" label="Foto ou arte do banner" current={assetUrl(banner?.image_path)} reset={false}/>
  {banner?.image_path&&!imageOnly&&<label className="flex items-center gap-2 text-xs"><input name="remove_image" type="checkbox"/> Remover imagem</label>}
  {text('image_alt','Descrição alternativa da imagem',banner?.image_alt||'',180)}
  <div hidden={imageOnly}><div className="grid gap-3 sm:grid-cols-2">{text('link_label','Texto do botão (opcional)',banner?.link_label||'',60)}{text('link_href','Link do botão (opcional)',banner?.link_href||'',500)}</div></div>
  <div className="grid gap-3 sm:grid-cols-2">
   <label className="text-sm font-semibold">Publicar a partir de<input className={field} name="starts_on" type="date" defaultValue={banner?.starts_on||''}/></label>
   <label className="text-sm font-semibold">Exibir até<input className={field} name="ends_on" type="date" defaultValue={banner?.ends_on||''}/></label>
   <label className="text-sm font-semibold">Ordem (menor primeiro)<input type="number" className={field} name="sort_order" min={0} max={9999} defaultValue={banner?.sort_order||0}/></label>
  </div>
  <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" name="published" defaultChecked={banner?.published||false}/> Publicar na página inicial</label>
  <p className="text-xs text-[var(--rsa-muted)]">Deixe desmarcado para salvar como rascunho. Use somente fotos e materiais autorizados para divulgação; arquivos enviados são públicos.</p>
  <button className={button}>Salvar banner</button>
 </form>;
}
