"use client";
import {useEffect,useRef,type CSSProperties} from "react";
import styles from "./essay-mascot.module.css";

type Eye=[number,number,number,number];
const EYES:Eye[][]=[
 [[42.9,47,10.2,11.7],[55.7,46.8,9.3,11.7]],
 [[40.1,30.5,12.7,13.6],[61.2,30.2,10.5,12.9]],
 [[37.3,27.2,10.3,11.5],[55.3,27,7.6,9.8]],
 [[42.7,25.2,8.6,9.5],[56.1,25,7.9,9.1]],
 [[46.1,21.7,6.6,7.6],[56,22.2,4.4,6.4]],
 [[40.7,21.1,6,6.7],[51.3,21.2,5.6,6.5]]
];
const LID_COLORS=["#102627","#43aaa7","#47a9a3","#50a6ae","#58a88e","#4a9f9a"];
export default function EssayMascot({stage,src,custom,auraIndex,auraColor,motion,compact}:{stage:number;src:string;custom:boolean;auraIndex:number;auraColor:string|null;motion:boolean;compact:boolean}){
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=ref.current;if(!el||!motion)return;
  let visible=false;
  const sync=()=>{el.dataset.animating=String(visible&&!document.hidden);};
  const onVisibility=()=>sync();
  let observer:IntersectionObserver|undefined;
  if("IntersectionObserver" in window){
   observer=new IntersectionObserver(([entry])=>{visible=!!entry?.isIntersecting;sync();},{threshold:.01});
   observer.observe(el);
  }else{visible=true;sync();}
  document.addEventListener("visibilitychange",onVisibility);
  return()=>{observer?.disconnect();document.removeEventListener("visibilitychange",onVisibility);el.dataset.animating="false";};
 },[motion]);
 const vars={"--aura":auraColor||"transparent","--aura-strength":.38+auraIndex*.1,"--lid":LID_COLORS[stage]} as CSSProperties;
 return <div ref={ref} data-animating="false" className={styles.scene+" "+(compact?styles.compact:"")} style={vars} aria-hidden="true">
  {auraIndex>0&&<div className={styles.aura}><span className={styles.flame}/><span className={styles.core}/>{Array.from({length:auraIndex+1},(_,i)=><i key={i} className={styles.spark} style={{left:(12+i*76/auraIndex)+"%",top:(12+i*13%42)+"%",animationDelay:(i*.19)+"s"}}/>)}</div>}
  <div className={styles.art}>
   {/* The original transparent, stage-specific images are already optimized WebP. */}
   {/* eslint-disable-next-line @next/next/no-img-element */}
   <img src={src} width={320} height={320} alt="" className={styles.image} decoding="async" loading={compact?"eager":"lazy"}/>
   {!custom&&motion&&EYES[stage]?.map(([left,top,width,height],i)=><span key={i} className={styles.lid} style={{left:left+"%",top:top+"%",width:width+"%",height:height+"%"}}/>)}
  </div>
 </div>;
}
