import {assetUrl,safeHref,type Banner} from '@/lib/platform-design';
import type {BrandKind} from '@/lib/application-brand';
import BannerCarousel,{type CarouselOptions} from './banner-carousel';

function StandardBanner({banner:b}:{banner:Banner}){
 const image=assetUrl(b.image_path),href=safeHref(b.link_href);
 return <article className="rsa-work-panel overflow-hidden rounded-3xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] text-[var(--rsa-text)] shadow-sm">
  {b.display_mode==='image_only'&&image?
   <img src={image} alt={b.image_alt||b.title} className="block h-auto w-full" loading="lazy"/>:
   <div className={`grid items-center ${image?'md:grid-cols-[1.15fr_1fr]':''}`}>
    {image&&<div className="flex items-center justify-center bg-[var(--rsa-surface-2)]"><img src={image} alt={b.image_alt||b.title} className="max-h-[480px] w-full object-contain" loading="lazy"/></div>}
    <div className="p-6 sm:p-10"><h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{b.title}</h2>{b.body&&<p className="mt-3 whitespace-pre-line text-sm leading-7 text-[var(--rsa-muted)] sm:text-base">{b.body}</p>}{href&&b.link_label&&<a href={href} className="rsa-action mt-5 inline-flex rounded-xl px-5 py-3 font-semibold">{b.link_label}</a>}</div>
   </div>}
 </article>;
}

export default function PublicBanners({banners,brand,placement,carouselOptions}:{banners:Banner[];brand:BrandKind;placement?:Banner["placement"];carouselOptions?:CarouselOptions}){
 const items=banners.filter(b=>(b.brand===brand||b.brand==='both')&&(!placement||b.placement===placement)&&(!['image_only','full_width_carousel'].includes(b.display_mode)||assetUrl(b.image_path)))
  .sort((a,b)=>a.sort_order-b.sort_order||a.id.localeCompare(b.id));
 if(!items.length)return null;
 // A carousel is shared by the full-width banners in its placement. It is inserted
 // at the first slide's order; ordinary cards can still appear before and after it.
 type Group={kind:'carousel'|'standard';items:Banner[]};
 const groups:Group[]=[];
 const carouselGroups=new Map<Banner['placement'],Group>();
 for(const b of items){
  if(b.display_mode==='full_width_carousel'){
   let group=carouselGroups.get(b.placement);
   if(!group){group={kind:'carousel',items:[]};carouselGroups.set(b.placement,group);groups.push(group);}
   group.items.push(b);
  }else{
   const last=groups.at(-1);
   if(last?.kind==='standard')last.items.push(b);
   else groups.push({kind:'standard',items:[b]});
  }
 }
 return <div aria-label="Destaques e aprovações" className="w-full">
  {groups.map(group=>group.kind==='carousel'?
   <BannerCarousel key={group.items[0].id} options={carouselOptions} slides={group.items.map(b=>({id:b.id,url:assetUrl(b.image_path)!,alt:b.image_alt||b.title}))}/>:
   <section key={group.items[0].id} aria-label="Banners" className="mx-auto max-w-7xl space-y-4 px-6 py-8 sm:py-12">{group.items.map(b=><StandardBanner key={b.id} banner={b}/>)}</section>
  )}
 </div>;
}
