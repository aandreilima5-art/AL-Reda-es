import type { Metadata } from "next";
import "./globals.css";
import "../styles/theme-contrast.css";
import "../styles/platform-palette.css";
import "../styles/page-titles.css";
import {paletteCss} from "@/lib/platform-palette";
import { Suspense } from "react";
import WhatsAppFloat from "@/components/WhatsAppFloat";
import PlatformSidebar from "@/components/platform-sidebar";
import {DesignProvider} from "@/components/design-provider";
import {getPublicDesign} from "@/lib/platform-design-server";
import {assetUrl} from "@/lib/platform-design";
import Loading from "./loading";

const metadata: Metadata = {
  title: "Redações S.A. | Plataforma de Ensino",
  description: "Cursos, redações, correções e acompanhamento em um só lugar.",
  icons: {
    icon: "/logo-redacoes.svg",
    shortcut: "/logo-redacoes.svg",
    apple: "/logo-redacoes.svg",
  },
};

export async function generateMetadata():Promise<Metadata>{const {design}=await getPublicDesign();const icon=assetUrl(design.redacao.favicon);return icon?{...metadata,icons:{icon,shortcut:icon,apple:icon}}:metadata;}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const {design}=await getPublicDesign();
  return (
    <html lang="pt-BR" data-theme="light" data-accent={design.redacao.accent||"default"} suppressHydrationWarning>
      <head><style id="rsa-platform-palette">{paletteCss(design.redacao.palette,design.redacao.accent)}</style><script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem("rsa-theme");document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}})()` }} /></head>
      <body><DesignProvider design={design}>
        <Suspense fallback={<Loading />}><PlatformSidebar>{children}</PlatformSidebar></Suspense>
        <Suspense fallback={null}><WhatsAppFloat /></Suspense>
      </DesignProvider></body>
    </html>
  );
}
