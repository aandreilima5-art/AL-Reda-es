"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {useFormStatus} from "react-dom";
import { signOut } from "@/app/actions";

type Item = { label: string; href: string; icon: string };
type Group = { title: string; items: Item[] };

function AccountExit({label,collapsed,icon}:{label:string;collapsed:boolean;icon:string}){
 const {pending}=useFormStatus();
 return <button type="submit" disabled={pending} title={label} className="rsa-account-link w-full rounded-lg px-3 py-2 text-left text-sm disabled:opacity-60">{pending?"Saindo…":collapsed?icon:icon+" "+label}</button>;
}
export default function PlatformSidebarClient({ children, name, role, groups }: {
  children: React.ReactNode; name: string; role: string; groups: Group[];
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => {
    const saved = window.localStorage.getItem("rsa-theme");
    const next = saved === "light" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
  }, []);
  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("rsa-theme", next);
  };
  const homeRoute = pathname === "/";
  const publicRoute = ["/login", "/cadastro", "/recuperar-senha", "/redefinir-senha"].includes(pathname) || pathname.startsWith("/planos");
  const show = !publicRoute && (homeRoute || pathname.startsWith("/admin") || pathname.startsWith("/student") || pathname.startsWith("/corrector") || pathname.startsWith("/instructor") || pathname.startsWith("/mentor") || pathname.startsWith("/professor") || pathname.startsWith("/profissional") || pathname.startsWith("/acompanhamento-monitor") || pathname.startsWith("/conta") || pathname.startsWith("/atendimento") || pathname.startsWith("/mensagens") || pathname.startsWith("/notificacoes") || pathname.startsWith("/monitoria-interativa"));
  if (!show) return <>{children}</>;

  const sidebar = (
    <aside className={`rsa-sidebar h-full shrink-0 overflow-y-auto border-r p-5 ${collapsed ? "rsa-sidebar-collapsed" : ""}`}>
      <div className="mb-5 flex items-center justify-between gap-2">
        {!collapsed ? <span className="px-2 text-[10px] font-bold uppercase tracking-[.16em] text-slate-500">Menu</span> : <span className="sr-only">Menu</span>}
        <div className="flex items-center gap-1">
          <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "Ativar modo claro" : "Ativar modo escuro"} title={theme === "dark" ? "Modo claro" : "Modo escuro"} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-sm text-slate-300 transition hover:bg-white/10 hover:text-white">{theme === "dark" ? "☀" : "☾"}{!collapsed ? <span className="ml-2 text-xs">{theme === "dark" ? "Modo claro" : "Modo escuro"}</span> : null}</button>
          <button type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? "Expandir barra lateral" : "Recolher barra lateral"} aria-expanded={!collapsed} title={collapsed ? "Expandir menu" : "Recolher menu"} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-sm text-slate-300 transition hover:bg-white/10 hover:text-white">{collapsed ? "»" : "«"}</button>
        </div>
      </div>
      <Link href="/" prefetch={false} className="mb-8 flex items-center gap-3 px-2" onClick={() => setOpen(false)}>
        <img src="/logo-redacoes.svg" alt="" className="h-10 w-10 rounded-xl object-contain" />
        {!collapsed ? <span className="text-sm font-bold tracking-wide rsa-brand">REDAÇÕES S.A.</span> : null}
      </Link>
      <div className={`mb-6 rounded-xl border border-white/10 bg-white/[.04] px-3 py-3 ${collapsed ? "hidden" : ""}`}>
        <p className="text-[10px] font-semibold uppercase tracking-[.18em] text-slate-400">Ambiente atual</p>
        <p className="mt-1 text-sm font-semibold rsa-brand">{role === "admin" ? "Administração" : role === "student" ? "Área do aluno" : role === "corrector" ? "Correção de redações" : role === "instructor" ? "Área do instrutor" : role === "mentor" ? "Área do mentor" : "Área profissional"}</p>
        <p className="mt-1 truncate text-xs text-slate-400">{name}</p>
      </div>
      {role!=="guest"&&<div className="mb-5 space-y-1 border-b border-[var(--rsa-line)] pb-4">
        <Link href="/conta" onClick={()=>setOpen(false)} title="Informações da conta" className="rsa-account-link block rounded-lg px-3 py-2 text-sm">{collapsed?"⚙":"⚙ Informações da conta"}</Link>
        <form action={signOut}><AccountExit label="Trocar conta" collapsed={collapsed} icon="⇄"/></form>
        <form action={signOut}><AccountExit label="Sair da conta" collapsed={collapsed} icon="↪"/></form>
      </div>}
      <nav className="space-y-6">
        {groups.map(group => <section key={group.title}>
          {!collapsed ? <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[.18em] text-slate-500">{group.title}</p> : null}
          <div className="space-y-1">
            {group.items.map(item => {
              const active = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"));
              return <Link key={item.href} href={item.href} prefetch={false} onMouseEnter={() => router.prefetch(item.href)} onFocus={() => router.prefetch(item.href)} onClick={() => setOpen(false)}
                aria-current={active?"page":undefined} title={collapsed ? item.label : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition ${collapsed ? "justify-center" : ""} ${active ? "bg-[#477b91] text-white shadow-lg shadow-black/10" : "text-slate-300 hover:bg-white/[.07] hover:text-white"}`}>
                <span className="w-5 text-center text-base opacity-90">{item.icon}</span>{!collapsed ? <span>{item.label}</span> : null}
              </Link>;
            })}
          </div>
        </section>)}
      </nav>
    </aside>
  );

  return <div className={`rsa-platform-shell min-h-screen ${collapsed && !homeRoute ? "rsa-shell-collapsed" : ""}`}>
    <div className={`rsa-sidebar-desktop ${homeRoute ? "rsa-home-sidebar-desktop" : ""}`}>{sidebar}</div>
    <div className={`rsa-mobile-topbar ${homeRoute ? "rsa-home-sidebar-trigger" : ""}`}>
      <button type="button" onClick={() => setOpen(true)} aria-label="Abrir menu" aria-expanded={open} className="rounded-xl border border-white/15 px-3 py-2 text-white transition hover:bg-white/10">☰</button>
      <span className="text-sm font-bold tracking-wide rsa-brand">{homeRoute ? "MENU DA PLATAFORMA" : "REDAÇÕES S.A."}</span>
      <span className="w-10" />
    </div>
    {open ? <div className="rsa-mobile-overlay" onClick={() => setOpen(false)}>
      <div className="rsa-mobile-sidebar-panel h-full" onClick={e => e.stopPropagation()}>{sidebar}</div>
      <button type="button" aria-label="Fechar menu" onClick={() => setOpen(false)} className="absolute right-4 top-4 rounded-full bg-[#203b4c] px-3 py-2 text-white">✕</button>
    </div> : null}
    <div className="rsa-sidebar-main">{children}</div>
  </div>;
}
