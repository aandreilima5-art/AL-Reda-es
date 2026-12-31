import type { Metadata,Viewport } from "next";
import "./globals.css";
import "../styles/theme-contrast.css";
import "../styles/platform-palette.css";
import "../styles/page-titles.css";
import "../styles/pwa.css";
import {PWA_COLOR,PWA_NAME,pwaIconUrl} from "@/lib/pwa";
import {PwaProvider} from "@/components/pwa-install";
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
  manifest:"/manifest.webmanifest",
  applicationName:PWA_NAME,
  appleWebApp:{capable:true,title:PWA_NAME,statusBarStyle:"default"},
  icons: {
    icon: "/logo-redacoes.svg",
    shortcut: "/logo-redacoes.svg",
    apple: "/app-icon/180.png",
  },
};

export const viewport:Viewport={width:"device-width",initialScale:1,viewportFit:"cover",themeColor:PWA_COLOR};
export async function generateMetadata():Promise<Metadata>{
 const {design}=await getPublicDesign(),icon=assetUrl(design.redacao.favicon)||"/logo-redacoes.svg";
 return {...metadata,icons:{icon,shortcut:icon,apple:[{url:pwaIconUrl("180",design.redacao,design.mentoria),sizes:"180x180",type:"image/png"}]}};
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const {design}=await getPublicDesign();
  return (
    <html lang="pt-BR" data-theme="light" data-accent={design.redacao.accent||"default"} suppressHydrationWarning>
      <head><style id="rsa-platform-palette">{paletteCss(design.redacao.palette,design.redacao.accent)}</style><script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem("rsa-theme");document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}})()` }} /></head>
      <body><DesignProvider design={design}><PwaProvider>
        <Suspense fallback={<Loading />}><PlatformSidebar>{children}</PlatformSidebar></Suspense>
        <Suspense fallback={null}><WhatsAppFloat /></Suspense>
      </PwaProvider></DesignProvider></body>
    </html>
  );
}
