"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useFormStatus } from "react-dom";
import { BookOpen, CalendarDays, ChartNoAxesCombined, ChevronDown, ChevronsUpDown, ClipboardList, GraduationCap, House, LayoutList, LifeBuoy, LogIn, LogOut, Menu, MessageCircle, Moon, PanelLeftClose, PanelLeftOpen, PenLine, Settings, Sun, UserRoundPlus, UsersRound, Wallet, History, Bell, BriefcaseBusiness, Layers, ArrowLeftRight, X, type LucideIcon } from "lucide-react";
import { signOut } from "@/app/actions";
import WorkspaceBrand from "./workspace-brand";
import { activeNavHref, workspaceForPath, workspaceHome, type NavGroup, type NavIcon, type NavItem } from "@/lib/platform-navigation";

const icons:Record<NavIcon,LucideIcon>={
 home:House,book:BookOpen,questions:LayoutList,write:PenLine,calendar:CalendarDays,students:GraduationCap,people:UsersRound,study:GraduationCap,wallet:Wallet,chat:MessageCircle,bell:Bell,support:LifeBuoy,settings:Settings,"sign-in":LogIn,"user-plus":UserRoundPlus,history:History,chart:ChartNoAxesCombined,clipboard:ClipboardList,briefcase:BriefcaseBusiness,layers:Layers,
};
const roleNames:Record<string,string>={admin:"Administração",student:"Área do aluno",corrector:"Corretor de redações",instructor:"Instrutor",mentor:"Mentor",guest:"Visitante",partner_student:"Aluno da parceria",partner_staff:"Equipe da instituição",partner_manager:"Gestor da instituição",partner_teacher:"Professor da instituição"};
const countLabel=(n:number)=>n>99?"99+":String(n);
function Icon({name,size=18}:{name:NavIcon;size?:number}){const C=icons[name];return <C size={size} strokeWidth={1.8} aria-hidden/>;}
function LogoutButton({switchAccount=false}:{switchAccount?:boolean}){
 const {pending}=useFormStatus();const C=switchAccount?ArrowLeftRight:LogOut;
 return <button type="submit" disabled={pending} className={"rsa-nav-account-option"+(switchAccount?"":" rsa-nav-exit")}><C size={16} strokeWidth={1.8} aria-hidden/><span>{pending?"Saindo…":switchAccount?"Trocar conta":"Sair da conta"}</span></button>;
}
function AccountMenu({name,role,collapsed,accountOpen,onOpen,theme,onTheme,onNavigate}:{name:string;role:string;collapsed:boolean;accountOpen:boolean;onOpen:()=>void;theme:"light"|"dark";onTheme:(v:"light"|"dark")=>void;onNavigate:()=>void}){
 const initial=name.trim().split(/\s+/).slice(0,2).map(t=>t[0]?.toUpperCase()).join("")||"R";
 return <footer className="rsa-nav-footer">
  {collapsed?<button type="button" className="rsa-nav-rail-theme" onClick={()=>onTheme(theme==="light"?"dark":"light")} title={theme==="light"?"Modo escuro":"Modo claro"} aria-label={theme==="light"?"Ativar modo escuro":"Ativar modo claro"}>{theme==="light"?<Moon size={19} strokeWidth={1.8}/>:<Sun size={19} strokeWidth={1.8}/>}</button>:<div className="rsa-nav-theme-switch" role="group" aria-label="Tema da plataforma">
   <button type="button" onClick={()=>onTheme("light")} aria-pressed={theme==="light"}><Sun size={15} strokeWidth={1.8}/> Claro</button>
   <button type="button" onClick={()=>onTheme("dark")} aria-pressed={theme==="dark"}><Moon size={15} strokeWidth={1.8}/> Escuro</button>
  </div>}
  {role!=="guest"&&<div className="rsa-nav-account">
    {accountOpen&&!collapsed&&<div className="rsa-nav-account-menu">
      <Link href="/conta" className="rsa-nav-account-option" onClick={onNavigate}><Settings size={16} strokeWidth={1.8} aria-hidden/><span>Informações da conta</span></Link>
      <form action={signOut}><LogoutButton switchAccount/></form>
      <div className="rsa-nav-account-divider"/>
      <form action={signOut}><LogoutButton/></form>
    </div>}
    <button type="button" className="rsa-nav-account-trigger" aria-label="Opções da conta" aria-expanded={accountOpen&&!collapsed} title={collapsed?name:undefined} onClick={onOpen}>
      <span className="rsa-nav-avatar" aria-hidden>{initial}</span>{!collapsed&&<><span className="rsa-nav-account-text"><strong>{name}</strong><span>{roleNames[role]||"Área profissional"}</span></span><ChevronsUpDown size={15} strokeWidth={1.7} className="rsa-nav-account-chevron" aria-hidden/></>}
    </button>
  </div>}
 </footer>;
}
export default function PlatformSidebarClient({children,name,role,groups,homeAreas,accountKey}:{children:React.ReactNode;name:string;role:string;groups:NavGroup[];homeAreas:string[];accountKey?:string}){
 const pathname=usePathname();
 const [prefetchHref,setPrefetchHref]=useState<string|null>(null);
 const prefetchTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const stopPrefetch=()=>{if(prefetchTimer.current){clearTimeout(prefetchTimer.current);prefetchTimer.current=null;}};
 const intentPrefetch=(href:string)=>{stopPrefetch();if(href!==pathname)prefetchTimer.current=setTimeout(()=>setPrefetchHref(href),160);};
 useEffect(()=>()=>{if(prefetchTimer.current)clearTimeout(prefetchTimer.current);},[]);
 const activeHref=activeNavHref(groups,pathname);
 const [remembered,setRemembered]=useState<{key:string;home:string}|null>(null);
 const memoryKey=accountKey?"rsa-workspace-home:"+accountKey:null;
 const concreteHome=workspaceForPath(pathname,homeAreas);
 const brandHref=workspaceHome(pathname,role,homeAreas,remembered?.key===memoryKey?remembered.home:undefined);
 useEffect(()=>{
  if(!memoryKey){setRemembered(null);return;}
  try{
   if(concreteHome){sessionStorage.setItem(memoryKey,concreteHome);setRemembered({key:memoryKey,home:concreteHome});}
   else{const saved=sessionStorage.getItem(memoryKey);setRemembered(saved?{key:memoryKey,home:saved}:null);}
  }catch{if(concreteHome)setRemembered({key:memoryKey,home:concreteHome});}
 },[memoryKey,concreteHome,pathname]);
 const activeGroup=groups.find(g=>!g.direct&&g.items.some(i=>i.href===activeHref))?.id;
 const [expandedGroup,setExpandedGroup]=useState<string|undefined>(activeGroup);
 const [open,setOpen]=useState(false);
 const [collapsed,setCollapsed]=useState(false);
 const [accountOpen,setAccountOpen]=useState(false);
 const [theme,setTheme]=useState<"light"|"dark">("light");
 const mobileTrigger=useRef<HTMLButtonElement>(null);
 const drawerRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let next:"light"|"dark"="light";
  try{next=window.localStorage.getItem("rsa-theme")==="dark"?"dark":"light";}catch{}
  setTheme(next);document.documentElement.dataset.theme=next;
 },[]);
 useEffect(()=>{setExpandedGroup(activeGroup);setAccountOpen(false);setOpen(false);},[pathname,activeGroup]);
 useEffect(()=>{
  if(!open&&!accountOpen)return;
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==="Escape"){if(accountOpen)setAccountOpen(false);else{setOpen(false);mobileTrigger.current?.focus();}}
   if(event.key==="Tab"&&open&&drawerRef.current){
    const focusables=Array.from(drawerRef.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled])")).filter(e=>e.getClientRects().length>0);
    const first=focusables[0],last=focusables[focusables.length-1];
    if(first&&last){if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
   }
  };
  const onPointer=(event:PointerEvent)=>{if(accountOpen&&event.target instanceof Element&&!event.target.closest(".rsa-nav-account"))setAccountOpen(false);};
  document.addEventListener("keydown",onKey);document.addEventListener("pointerdown",onPointer);
  return()=>{document.removeEventListener("keydown",onKey);document.removeEventListener("pointerdown",onPointer)};
 },[open,accountOpen]);
 useEffect(()=>{
  if(!open)return;
  const original=document.body.style.overflow;document.body.style.overflow="hidden";
  drawerRef.current?.querySelector<HTMLElement>("button")?.focus();
  const mq=window.matchMedia("(min-width: 1024px)");
  const onResize=()=>{if(mq.matches&&pathname!=="/")setOpen(false);};
  mq.addEventListener("change",onResize);
  return()=>{document.body.style.overflow=original;mq.removeEventListener("change",onResize);};
 },[open,pathname]);
 const changeTheme=(next:"light"|"dark")=>{setTheme(next);document.documentElement.dataset.theme=next;try{window.localStorage.setItem("rsa-theme",next);}catch{}};
 const closeMenu=()=>{setOpen(false);setAccountOpen(false);};
 const homeRoute=pathname==="/";
 const publicRoute=["/login","/cadastro","/recuperar-senha","/redefinir-senha"].includes(pathname)||pathname.startsWith("/planos")||pathname.startsWith("/parceria/acesso/");
 const show=!publicRoute&&(homeRoute||["/parceria","/admin","/student","/corrector","/instructor","/mentor","/professor","/profissional","/acompanhamento-monitor","/conta","/atendimento","/mensagens","/notificacoes","/monitoria-interativa"].some(v=>pathname===v||pathname.startsWith(v+"/")));
 if(!show)return <>{children}</>;
 const navLink=(it:NavItem,rail:boolean,nested=false)=>(
  <Link key={it.href} href={it.href} prefetch={prefetchHref===it.href?null:false} onMouseEnter={()=>intentPrefetch(it.href)} onMouseLeave={stopPrefetch} onFocus={()=>intentPrefetch(it.href)} onBlur={stopPrefetch} onClick={closeMenu} aria-current={activeHref===it.href?"page":undefined} title={rail?it.label:undefined} aria-label={rail?it.label:undefined}
   className={"rsa-nav-row"+(nested?" rsa-nav-child":"")}>
   {nested?<span className="rsa-nav-child-dot" aria-hidden/>:it.icon?<Icon name={it.icon}/>:null}
   {!rail&&<span className="rsa-nav-label">{it.label}</span>}
   {!!it.count&&<span className="rsa-nav-badge" aria-label={it.count+" não lidas"}>{countLabel(it.count)}</span>}
  </Link>
 );
 const sidebar=(mobile=false)=>{
  const rail=!mobile&&collapsed;
  return <aside className={"rsa-sidebar rsa-nav-v2"+(rail?" rsa-nav-rail":"")}>
   <div className="rsa-nav-header">
    <WorkspaceBrand pathname={pathname} href={brandHref} roleLabel={roleNames[role]||"Área profissional"} rail={rail} onNavigate={closeMenu}/>
    {mobile?<button type="button" className="rsa-nav-icon-button rsa-nav-header-toggle" aria-label="Fechar menu" onClick={()=>{closeMenu();mobileTrigger.current?.focus();}}><X size={19}/></button>:<button type="button" className="rsa-nav-icon-button rsa-nav-header-toggle" onClick={()=>{setCollapsed(v=>!v);setAccountOpen(false);}} aria-label={rail?"Expandir barra lateral":"Recolher barra lateral"} aria-expanded={!rail} title={rail?"Expandir menu":"Recolher menu"}>{rail?<PanelLeftOpen size={18} strokeWidth={1.7}/>:<PanelLeftClose size={18} strokeWidth={1.7}/>}</button>}
   </div>
   <nav aria-label="Navegação da plataforma" className="rsa-nav-content">
    {groups.map(g=>{
     if(g.direct)return navLink(g.items[0],rail);
     const isOpen=expandedGroup===g.id&&!rail;const hasActive=g.items.some(it=>it.href===activeHref);const count=g.items.reduce((sum,it)=>sum+(it.count||0),0);
     return <div className="rsa-nav-group" key={g.id}>
       <button type="button" title={rail?g.title:undefined} className="rsa-nav-row rsa-nav-group-trigger" data-active={hasActive||undefined} aria-expanded={isOpen} aria-label={rail?g.title:undefined} aria-controls={(mobile?"mobile":"desktop")+"-group-"+g.id}
        onClick={()=>{if(rail){setCollapsed(false);setExpandedGroup(g.id);}else setExpandedGroup(v=>v===g.id?undefined:g.id);}}>
        <Icon name={g.icon}/>{!rail&&<span className="rsa-nav-label">{g.title}</span>}
        {!!count&&<span className="rsa-nav-badge" aria-label={count+" não lidas"}>{countLabel(count)}</span>}
        {!rail&&<ChevronDown size={15} strokeWidth={1.7} className="rsa-nav-chevron" data-open={isOpen||undefined} aria-hidden/>}
       </button>
       <div className="rsa-nav-children" id={(mobile?"mobile":"desktop")+"-group-"+g.id} hidden={!isOpen}>{isOpen&&g.items.map(it=>navLink(it,false,true))}</div>
     </div>
    })}
   </nav>
   <AccountMenu name={name} role={role} collapsed={rail} accountOpen={accountOpen} onOpen={()=>{if(rail){setCollapsed(false);setAccountOpen(true);}else setAccountOpen(v=>!v);}} theme={theme} onTheme={changeTheme} onNavigate={closeMenu}/>
  </aside>;
 };
 return <div className={"rsa-platform-shell rsa-shell-v2 min-h-screen"+(collapsed&&!homeRoute?" rsa-shell-collapsed":"")+(homeRoute?" rsa-shell-home":"")}>
  <div className={"rsa-sidebar-desktop"+(homeRoute?" rsa-home-sidebar-desktop":"")}>{sidebar()}</div>
  <div className={"rsa-mobile-topbar"+(homeRoute?" rsa-home-sidebar-trigger":"")}>
   <button ref={mobileTrigger} type="button" onClick={()=>{setOpen(true);setAccountOpen(false);}} aria-label="Abrir menu" aria-expanded={open} className="rsa-nav-icon-button rsa-nav-mobile-toggle"><Menu size={22} strokeWidth={1.8}/></button>
   <WorkspaceBrand pathname={pathname} href={brandHref} roleLabel={roleNames[role]||"Área profissional"} mobile onNavigate={closeMenu}/>
   <button type="button" onClick={()=>changeTheme(theme==="light"?"dark":"light")} className="rsa-nav-icon-button rsa-nav-mobile-theme" aria-label={theme==="light"?"Ativar modo escuro":"Ativar modo claro"}>{theme==="light"?<Moon size={19}/>:<Sun size={19}/>}</button>
  </div>
  {open&&<div className="rsa-mobile-overlay" onClick={()=>{closeMenu();mobileTrigger.current?.focus();}}>
   <div ref={drawerRef} className="rsa-mobile-sidebar-panel" role="dialog" aria-modal="true" aria-label="Menu da plataforma" onClick={e=>e.stopPropagation()}>{sidebar(true)}</div>
  </div>}
  <div className="rsa-sidebar-main">{children}</div>
 </div>;
}
