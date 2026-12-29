'use client';

import {useEffect,useState} from 'react';
import {ChevronLeft,ChevronRight,Pause,Play} from 'lucide-react';

type Slide={id:string;url:string;alt:string};
export type CarouselOptions={maxHeight?:number;fit?:'contain'|'cover';interval?:number};
const control='flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-11 sm:w-11';

export default function BannerCarousel({slides,options}:{slides:Slide[];options?:CarouselOptions}){
 const [index,setIndex]=useState(0);
 const [paused,setPaused]=useState(false);
 const [hovered,setHovered]=useState(false);
 const [focused,setFocused]=useState(false);
 const [reducedMotion,setReducedMotion]=useState(false);
 const [visible,setVisible]=useState(true);
 const count=slides.length,active=count?index%count:0;
 useEffect(()=>{
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const update=()=>setReducedMotion(media.matches);
  update();media.addEventListener('change',update);
  const visibility=()=>setVisible(!document.hidden);
  visibility();document.addEventListener('visibilitychange',visibility);
  return()=>{media.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 useEffect(()=>{
  if(count<2||paused||hovered||focused||reducedMotion||!visible)return;
  const timer=window.setTimeout(()=>setIndex((active+1)%count),(options?.interval||6)*1000);
  return()=>window.clearTimeout(timer);
 },[active,count,paused,hovered,focused,reducedMotion,visible,options?.interval]);
 useEffect(()=>{
  if(count<2)return;
  const next=new Image();next.src=slides[(active+1)%count].url;
 },[active,count,slides]);
 if(!count)return null;
 return <section aria-label="Carrossel de destaques" aria-roledescription="carrossel" className="relative w-full overflow-hidden"
  onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)}
  onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
  <div role="group" aria-roledescription="slide" aria-label={`${active+1} de ${count}`}>
   <img src={slides[active].url} alt={slides[active].alt} className="block h-auto w-full" style={options?.maxHeight?{maxHeight:options.maxHeight,objectFit:options.fit||'contain'}:undefined} loading={active===0?'eager':'lazy'}/>
  </div>
  {count>1&&<>
   <button type="button" aria-label="Banner anterior" className={`absolute left-2 top-1/2 -translate-y-1/2 sm:left-5 ${control}`} onClick={()=>setIndex((active+count-1)%count)}><ChevronLeft size={21}/></button>
   <button type="button" aria-label="Próximo banner" className={`absolute right-2 top-1/2 -translate-y-1/2 sm:right-5 ${control}`} onClick={()=>setIndex((active+1)%count)}><ChevronRight size={21}/></button>
   <div className="absolute bottom-2 left-1/2 flex max-w-[80%] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-full bg-black/65 px-2 py-1 sm:bottom-4">
    {slides.map((slide,i)=><button key={slide.id} type="button" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-white" aria-label={`Ir para o banner ${i+1}`} aria-current={i===active?'true':undefined} onClick={()=>setIndex(i)}><span className={`h-2 rounded-full bg-white ${i===active?'w-4':'w-2 opacity-60'}`}/></button>)}
    {!reducedMotion&&<button type="button" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white focus-visible:outline-2 focus-visible:outline-white" aria-label={paused?'Retomar rotação automática':'Pausar rotação automática'} onClick={()=>setPaused(v=>!v)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>}
   </div>
  </>}
 </section>;
}
