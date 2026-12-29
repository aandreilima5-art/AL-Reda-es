'use client';
import {useEffect,useRef,useState,type CSSProperties,type PointerEvent} from 'react';
import {ChevronLeft,ChevronRight,Pause,Play,Image as ImageIcon} from 'lucide-react';
import {assetUrl,safeHref} from '@/lib/platform-design';
import {DEVICES,DEVICE_WIDTH,clampGeometry,type CanvasElement,type CanvasSlide,type Device,type Geometry,type VisualCanvas} from '@/lib/visual-canvas';
export type CanvasEditing={device:Device;slideId:string;layerId:string;select:(id:string)=>void;change:(id:string,g:Geometry)=>void;chooseSlide:(id:string)=>void};
const fonts={inherit:'inherit',sans:'Arial, Helvetica, sans-serif',serif:'Georgia, serif',rounded:'Trebuchet MS, Arial, sans-serif'};
const css=(e:CanvasElement,index:number)=>{const style:Record<string,string|number>={zIndex:index+1,opacity:e.opacity/100,transform:'rotate('+e.rotation+'deg)',borderRadius:e.radius+'px',background:e.fill,color:e.color,border:e.borderWidth+'px solid '+e.borderColor,boxShadow:e.shadow?'0 8px 24px #0005':'none',fontFamily:fonts[e.font],fontWeight:e.weight,fontStyle:e.italic?'italic':'normal',lineHeight:e.lineHeight,letterSpacing:e.letterSpacing+'px',textAlign:e.align};for(const d of DEVICES){const g=e.geometry[d];for(const k of ['x','y','w','h'] as const)style['--'+d+'-'+k]=g[k]+'%';style['--'+d+'-font']=g.fontSize/DEVICE_WIDTH[d]*100+'cqw';style['--'+d+'-display']=g.hidden?'none':'flex';}return style as CSSProperties;};
function LayerBody({e,editing}:{e:CanvasElement;editing:boolean}){
 const src=assetUrl(e.image);const href=safeHref(e.href);
 const content=e.kind==='image'?(src?<img draggable={false} src={src} alt={e.alt} style={{width:'100%',height:'100%',objectFit:e.fit,objectPosition:e.focalX+'% '+e.focalY+'%'}} loading="lazy"/>:editing?<span className="rsa-canvas-placeholder"><ImageIcon size={20}/> Envie uma imagem</span>:null):e.kind==='shape'?null:e.kind==='heading'?<h2 className="rsa-canvas-text">{e.text}</h2>:<span className="rsa-canvas-text">{e.text}</span>;
 return !editing&&href?<a href={href} className="rsa-canvas-link" aria-label={e.kind==='image'||e.kind==='shape'?e.alt||e.name:undefined}>{content}</a>:content;
}
function CanvasStage({slide,canvas,editing}:{slide:CanvasSlide;canvas:VisualCanvas;editing?:CanvasEditing}){
 const stage=useRef<HTMLDivElement>(null),drag=useRef<{id:string;g:Geometry;x:number;y:number;width:number;height:number;resize:boolean;pointer:number}|null>(null);
 const [moving,setMoving]=useState(false);
 function start(ev:PointerEvent<HTMLDivElement|HTMLButtonElement>,el:CanvasElement,resize=false){if(!editing||ev.button!==0||!stage.current)return;ev.preventDefault();ev.stopPropagation();const box=stage.current.getBoundingClientRect();if(!box.width||!box.height)return;editing.select(el.id);drag.current={id:el.id,g:{...el.geometry[editing.device]},x:ev.clientX,y:ev.clientY,width:box.width,height:box.height,resize,pointer:ev.pointerId};stage.current.setPointerCapture(ev.pointerId);setMoving(true);}
 function move(ev:PointerEvent<HTMLDivElement>){const d=drag.current;if(!d||!editing||ev.pointerId!==d.pointer)return;const dx=(ev.clientX-d.x)/d.width*100,dy=(ev.clientY-d.y)/d.height*100;const snap=(n:number)=>ev.shiftKey?Math.round(n/5)*5:Math.round(n*10)/10;const next=d.resize?{...d.g,w:Math.min(100-d.g.x,Math.max(2,snap(d.g.w+dx))),h:Math.min(100-d.g.y,Math.max(2,snap(d.g.h+dy)))}:{...d.g,x:snap(d.g.x+dx),y:snap(d.g.y+dy)};editing.change(d.id,clampGeometry(next));}
 function end(){drag.current=null;setMoving(false);}
 const vars:Record<string,string>={background:slide.background};for(const d of DEVICES){vars['--'+d+'-ratio']=DEVICE_WIDTH[d]+' / '+canvas.heights[d];vars['--'+d+'-height']=canvas.heights[d]+'px';}
 const bg=assetUrl(slide.backgroundImage);
 return <div ref={stage} className="rsa-canvas-stage" data-device={editing?.device} data-editing={!!editing} data-moving={moving} style={vars as CSSProperties} onPointerMove={editing?move:undefined} onPointerUp={editing?end:undefined} onPointerCancel={editing?end:undefined} onLostPointerCapture={editing?end:undefined}>
 {bg&&<img src={bg} alt="" draggable={false} className="rsa-canvas-background" style={{objectFit:slide.backgroundFit,opacity:slide.backgroundOpacity/100}}/>}
 {slide.overlayOpacity>0&&<div className="rsa-canvas-overlay" style={{background:slide.overlay,opacity:slide.overlayOpacity/100}}/>}
 {slide.elements.map((e,i)=><div key={e.id} className="rsa-canvas-layer" data-selected={editing?.layerId===e.id} style={css(e,i)} onPointerDown={editing?ev=>start(ev,e):undefined} onClick={editing?ev=>{ev.stopPropagation();editing.select(e.id);}:undefined}>
  <LayerBody e={e} editing={!!editing}/>
  {editing?.layerId===e.id&&<button type="button" aria-label="Redimensionar elemento" className="rsa-canvas-resize" onPointerDown={ev=>start(ev,e,true)}/>}
 </div>)}
 {editing&&!slide.elements.length&&<div className="rsa-canvas-empty">Adicione um elemento para começar</div>}
 </div>;
}
export default function VisualCanvasView({canvas,carousel=false,editing}:{canvas:VisualCanvas;carousel?:boolean;editing?:CanvasEditing}){
 const [index,setIndex]=useState(0),[pause,setPause]=useState(false),[hover,setHover]=useState(false),[focus,setFocus]=useState(false),[reduce,setReduce]=useState(false),[visible,setVisible]=useState(true);
 const slides=carousel?canvas.slides:canvas.slides.slice(0,1),count=slides.length,active=editing?Math.max(0,slides.findIndex(s=>s.id===editing.slideId)):Math.min(index,count-1);
 useEffect(()=>{const m=window.matchMedia('(prefers-reduced-motion: reduce)');const update=()=>setReduce(m.matches);const visibility=()=>setVisible(!document.hidden);update();visibility();m.addEventListener('change',update);document.addEventListener('visibilitychange',visibility);return()=>{m.removeEventListener('change',update);document.removeEventListener('visibilitychange',visibility);};},[]);
 useEffect(()=>{if(editing||count<2||!canvas.autoplay||pause||hover||focus||reduce||!visible||(!canvas.loop&&active===count-1))return;const timer=window.setTimeout(()=>setIndex((active+1)%count),canvas.interval*1000);return()=>clearTimeout(timer);},[active,count,canvas.autoplay,canvas.interval,canvas.loop,editing,pause,hover,focus,reduce,visible]);
 if(!count)return null;
 const go=(next:number)=>{const n=canvas.loop?(next+count)%count:Math.max(0,Math.min(count-1,next));if(editing)editing.chooseSlide(slides[n].id);else setIndex(n);};
 return <div className="rsa-canvas-carousel" role={carousel?'region':undefined} aria-label={carousel?'Carrossel visual':undefined} onMouseEnter={()=>setHover(true)} onMouseLeave={()=>setHover(false)} onFocusCapture={()=>setFocus(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocus(false);}}>
 <div key={slides[active].id} className={!editing&&canvas.transition==='fade'?'rsa-canvas-fade':''} role={carousel?'group':undefined} aria-label={carousel?'Slide '+(active+1)+' de '+count:undefined}><CanvasStage slide={slides[active]} canvas={canvas} editing={editing}/></div>
 {carousel&&count>1&&(canvas.arrows||canvas.dots||canvas.autoplay)&&<div className="rsa-canvas-controls">
 {canvas.arrows&&<button type="button" disabled={!canvas.loop&&active===0} aria-label="Slide anterior" onClick={()=>go(active-1)}><ChevronLeft size={18}/></button>}
 {canvas.dots&&slides.map((s,i)=><button type="button" className="rsa-canvas-dot" key={s.id} aria-label={'Ir ao slide '+(i+1)} aria-current={i===active?'true':undefined} onClick={()=>go(i)}><span/></button>)}
 {canvas.autoplay&&!editing&&!reduce&&<button type="button" aria-label={pause?'Retomar carrossel':'Pausar carrossel'} onClick={()=>setPause(v=>!v)}>{pause?<Play size={16}/>:<Pause size={16}/>}</button>}
 {canvas.arrows&&<button type="button" disabled={!canvas.loop&&active===count-1} aria-label="Próximo slide" onClick={()=>go(active+1)}><ChevronRight size={18}/></button>}
 </div>}
 </div>;
}
