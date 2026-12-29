import Link from "next/link";
import AccountMenu from "@/components/account-menu";
import MarketingIdentity from "./marketing-identity";
import { getRequestUser } from "@/lib/supabase/server";
import {HomeHeader} from "./home-composer";
import type {HomeLayout} from "@/lib/home-layout";
import {getWorkspaceContext} from "@/lib/workspace-context";

export default async function MarketingNav({ active,home }: { active: "redacao" | "mentoria" | "geral";home?:HomeLayout }) {
  const user=await getRequestUser();
  const fullName = typeof user?.user_metadata?.full_name === "string"
    ? user.user_metadata.full_name.trim()
    : "";
  const accountLabel = fullName ? fullName.split(/\s+/)[0] : user?.email?.split("@")[0] || "Minha conta";

  let platformHref = "/student";
  if (user) {
    const access=await getWorkspaceContext(user.id);
    const destinations: Record<string, string> = {
      admin: "/admin",
      instructor: "/instructor",
      student: "/student",
      corrector: "/corrector",
      mentor: "/mentor",
      account: "/planos",
    };
    platformHref = access.interactive && access.role !== "admin" ? "/profissional" : destinations[access.role] || "/student";
  }

  if(home&&active!=="geral")return <HomeHeader brand={active} nav={home.nav} platformHref={user?platformHref:undefined} account={user?<AccountMenu label={accountLabel} fullName={fullName} email={user.email||""}/>:undefined}/>;

  return (
    <header className="rsa-marketing-header sticky top-0 z-50 border-b px-3 py-3 text-white backdrop-blur-xl sm:px-4">
      <nav className="rsa-marketing-navigation mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-4">
        <MarketingIdentity active={active} generalHref={user?platformHref:"/mentoria"}/>
        <div className="hidden items-center gap-5 text-sm text-slate-300 md:flex">
          <Link href="/planos" className="rsa-nav-public-link hover:underline">Planos</Link>
          <Link href="/sobre-nos" className="hover:text-white">Sobre nós</Link>
          {user ? (
            <>
              <AccountMenu label={accountLabel} fullName={fullName} email={user.email || ""} />
              <Link href={platformHref} className="rounded-full bg-[#20d6a0] px-5 py-2.5 font-bold text-[#06283a] transition hover:bg-[#49e8b9]">Acessar plataforma <span aria-hidden="true">→</span></Link>
            </>
          ) : (
            <>
              <Link href="/login" className="hover:text-white">Entrar</Link>
              <Link href="/cadastro" className="rounded-full bg-[#20d6a0] px-5 py-2.5 font-bold text-[#06283a] transition hover:bg-[#49e8b9]">Começar grátis <span aria-hidden="true">→</span></Link>
            </>
          )}
        </div>
        {user ? (
          <div className="flex items-center gap-2 md:hidden">
            <AccountMenu compact label={accountLabel} fullName={fullName} email={user.email || ""} />
            <Link href={platformHref} className="rounded-full bg-[#20d6a0] px-3 py-2 text-xs font-bold text-[#06283a]">Acessar</Link>
          </div>
        ) : (
          <Link href="/login" className="rsa-public-secondary rounded-full border px-3 py-2 text-xs font-semibold text-white md:hidden">Entrar</Link>
        )}
      </nav>
    </header>
  );
}
