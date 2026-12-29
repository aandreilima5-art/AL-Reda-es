import VisualCanvasView,{type CanvasEditing} from './visual-canvas';
import type {CSSProperties,ReactNode} from 'react';
import Link from 'next/link';
import {assetUrl,safeHref,type Banner} from '@/lib/platform-design';
import {readableInk,type HomeLayout,type HomeSection,type HomeLink,type Palette} from '@/lib/home-layout';
import type {BrandKind} from '@/lib/application-brand';
import MarketingIdentity from './marketing-identity';
import PublicBanners from './public-banners';

export type HomeReview={id:string;student_name:string;course_name:string|null;feedback:string;score_label:string|null;photo_url:string|null};
function paletteStyles(prefix:string,p:Palette){return {
 ['--'+prefix+'-bg']:p.background,['--'+prefix+'-surface']:p.surface,['--'+prefix+'-accent']:p.accent,
 ['--'+prefix+'-ink']:readableInk(p.background),['--'+prefix+'-surface-ink']:readableInk(p.surface),['--'+prefix+'-accent-ink']:readableInk(p.accent)
};}
export function HomeFrame({layout,children,theme}:{layout:HomeLayout;children:ReactNode;theme?:'light'|'dark'}){
 const a=layout.appearance;const style={...paletteStyles('home-light',a.light),...paletteStyles('home-dark',a.dark),'--home-width':a.width+'px','--home-radius':a.radius+'px','--home-font':a.font==='serif'?'Georgia, serif':a.font==='rounded'?'Trebuchet MS, Arial, sans-serif':'Arial, Helvetica, sans-serif'} as CSSProperties;
 return <div className="rsa-home-composer" data-home-theme={theme} style={style}>{children}</div>;
}
function Buttons({links}:{links:HomeLink[]}){return <div className="home-builder-buttons">{links.filter(l=>l.label&&safeHref(l.href)).map((l,i)=><Link key={i} href={safeHref(l.href)} className={i?'home-builder-outline':'home-builder-button'}>{l.label} {i===0&&<span aria-hidden="true">→</span>}</Link>)}</div>;}
function TextContent({section:s}:{section:HomeSection}){const Tag=s.type==='hero'?'h1':'h2';return <div className="home-builder-copy">{s.kicker&&<p className="home-builder-kicker">{s.kicker}</p>}{s.title&&<Tag>{s.title}</Tag>}{s.body&&<p className="home-builder-body">{s.body}</p>}{s.buttons.length>0&&<Buttons links={s.buttons}/>}</div>;}
function Photo({path,alt,maxHeight=0,fit='contain'}:{path:string;alt:string;maxHeight?:number;fit?:'contain'|'cover'}){const src=assetUrl(path);return src?<img className="home-builder-photo" src={src} alt={alt} loading="lazy" style={{maxHeight:maxHeight||undefined,objectFit:fit}}/>:null;}
function Cards({s}:{s:HomeSection}){return <div className="home-builder-cards" style={{'--home-columns':s.columns} as CSSProperties}>{s.cards.map(c=><div className="home-builder-card" key={c.id}>{c.image&&<Photo path={c.image} alt={c.alt}/>}<div className="home-builder-card-copy">{c.title&&<h3>{c.title}</h3>}{c.body&&<p>{c.body}</p>}{c.link.label&&safeHref(c.link.href)&&<Link className="home-builder-card-link" href={safeHref(c.link.href)}>{c.link.label} →</Link>}</div></div>)}</div>;}
export function HomeHeader({brand,nav,account,platformHref,compact=false}:{brand:BrandKind;nav:HomeLayout['nav'];account?:ReactNode;platformHref?:string;compact?:boolean}){
 return <header className="home-builder-header" data-sticky={nav.sticky&&!compact}><div className="home-builder-nav">
  <MarketingIdentity active={brand} generalHref={platformHref||'/mentoria'}/>
  <div className="home-builder-nav-links">{nav.links.filter(l=>l.label&&safeHref(l.href)).map((l,i)=><Link key={i} href={safeHref(l.href)}>{l.label}</Link>)}</div>
  <div className="home-builder-account">{account||<Link className="home-builder-login" href="/login">{nav.loginLabel}</Link>}<Link href={platformHref||'/cadastro'} className="home-builder-button">{platformHref?nav.accessLabel:nav.signupLabel} <span aria-hidden="true">→</span></Link></div>
  {nav.links.length>0&&<details className="home-builder-mobile-links"><summary aria-label="Mais opções">Menu</summary><div>{nav.links.filter(l=>l.label&&safeHref(l.href)).map((l,i)=><Link key={i} href={safeHref(l.href)}>{l.label}</Link>)}</div></details>}
 </div></header>;
}
export function HomeContent({layout,brand,banners,reviews,editSection,editing}:{layout:HomeLayout;brand:BrandKind;banners:Banner[];reviews:HomeReview[];editSection?:string;editing?:CanvasEditing}){
 return <>{layout.sections.filter(s=>s.enabled).map(s=>{
  if((s.type==='canvas'||s.type==='carousel')&&s.canvas)return <section key={s.id} data-home-section={s.id} className="home-builder-section" data-tone={s.tone} data-space={s.spacing}><div className={s.width==='full'?'home-builder-full':'home-builder-inner'}><VisualCanvasView canvas={s.canvas} carousel={s.type==='carousel'} editing={editSection===s.id?editing:undefined}/></div></section>;
  if(s.type==='banners')return <section key={s.id} data-home-section={s.id} className="home-builder-section" data-tone={s.tone} data-space={s.spacing}><div className={s.width==='full'?'home-builder-full':'home-builder-inner'}><PublicBanners brand={brand} banners={banners} placement={s.placement} carouselOptions={{maxHeight:s.maxHeight,fit:s.fit,interval:s.interval}}/></div></section>;
  if(s.type==='testimonials'&&!reviews.length)return null;
  const media=!!assetUrl(s.image)||s.cards.length>0;
  const split=(s.type==='hero'||s.type==='split')&&media&&s.layout!=='center';
  if(s.type==='image'&&!assetUrl(s.image))return null;
  return <section key={s.id} data-home-section={s.id} className="home-builder-section" data-tone={s.tone} data-space={s.spacing} data-align={s.layout==='center'?'center':'left'}>
   <div className={s.width==='full'?'home-builder-full':'home-builder-inner'}>
    {s.type==='image'?<>{(s.title||s.kicker||s.body)&&<TextContent section={s}/>}<Photo path={s.image} alt={s.alt} maxHeight={s.maxHeight} fit={s.fit}/>{!s.title&&!s.body&&!s.kicker&&s.buttons.length>0&&<Buttons links={s.buttons}/>}</>:
    s.type==='hero'||s.type==='split'?<div className={split?'home-builder-split':'home-builder-stacked'} data-image-side={s.layout}><TextContent section={s}/>{media&&<div className="home-builder-media">{s.image?<Photo path={s.image} alt={s.alt} maxHeight={s.maxHeight} fit={s.fit}/>:<Cards s={{...s,columns:2}}/>}</div>}</div>:
    s.type==='cards'?<><TextContent section={s}/><Cards s={s}/></>:
    s.type==='faq'?<><TextContent section={s}/><div className="home-builder-faq">{s.cards.map(c=><details key={c.id}><summary>{c.title}</summary><p>{c.body}</p></details>)}</div></>:
    s.type==='testimonials'?<><TextContent section={s}/><div className="home-builder-cards" style={{'--home-columns':s.columns} as CSSProperties}>{reviews.map(r=><div className="home-builder-card" key={r.id}><div className="home-builder-card-copy"><div className="home-builder-review-person">{r.photo_url&&<img src={r.photo_url} alt="" loading="lazy"/>}<div><h3>{r.student_name}</h3>{r.course_name&&<p>{r.course_name}</p>}{r.score_label&&<strong>{r.score_label}</strong>}</div></div><blockquote>“{r.feedback}”</blockquote></div></div>)}</div></>:
    <TextContent section={s}/>}
   </div>
  </section>;
 })}{layout.footer.enabled&&<footer className="home-builder-footer"><div className="home-builder-inner"><p>{layout.footer.text&&<>© {new Date().getFullYear()} {layout.footer.text}</>}</p><div>{layout.footer.links.filter(l=>l.label&&safeHref(l.href)).map((l,i)=><Link key={i} href={safeHref(l.href)}>{l.label}</Link>)}</div></div></footer>}</>;
}
