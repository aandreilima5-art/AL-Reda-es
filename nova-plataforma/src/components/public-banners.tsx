import {assetUrl,safeHref,type Banner} from '@/lib/platform-design';
import type {BrandKind} from '@/lib/application-brand';

export default function PublicBanners({banners,brand,placement}:{banners:Banner[];brand:BrandKind;placement?:Banner["placement"]}){
 const items=banners.filter(b=>(b.brand===brand||b.brand==='both')&&(!placement||b.placement===placement)&&(b.display_mode!=='image_only'||assetUrl(b.image_path)));
 if(!items.length)return null;
 return <section aria-label="Destaques e aprovações" className="mx-auto max-w-7xl space-y-4 px-6 py-8 sm:py-12">
  {items.map(b=>{
   const image=assetUrl(b.image_path),href=safeHref(b.link_href);
   return <article key={b.id} className="rsa-work-panel overflow-hidden rounded-3xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] text-[var(--rsa-text)] shadow-sm">
    {b.display_mode==='image_only'&&image?
     <img src={image} alt={b.image_alt||b.title} className="block h-auto w-full" loading="lazy"/>:
     <div className={`grid items-center ${image?'md:grid-cols-[1.15fr_1fr]':''}`}>
      {image&&<div className="flex items-center justify-center bg-[var(--rsa-surface-2)]"><img src={image} alt={b.image_alt||b.title} className="max-h-[480px] w-full object-contain" loading="lazy"/></div>}
      <div className="p-6 sm:p-10"><h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{b.title}</h2>{b.body&&<p className="mt-3 whitespace-pre-line text-sm leading-7 text-[var(--rsa-muted)] sm:text-base">{b.body}</p>}{href&&b.link_label&&<a href={href} className="rsa-action mt-5 inline-flex rounded-xl px-5 py-3 font-semibold">{b.link_label}</a>}</div>
     </div>}
   </article>;
  })}
 </section>;
}
