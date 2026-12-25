import type { Metadata } from "next";
import "./globals.css";
import "../styles/theme-contrast.css";
import { Suspense } from "react";
import WhatsAppFloat from "@/components/WhatsAppFloat";
import PlatformSidebar from "@/components/platform-sidebar";
import Loading from "./loading";

export const metadata: Metadata = {
  title: "Redações S.A. | Plataforma de Ensino",
  description: "Cursos, redações, correções e acompanhamento em um só lugar.",
  icons: {
    icon: "/logo-redacoes.svg",
    shortcut: "/logo-redacoes.svg",
    apple: "/logo-redacoes.svg",
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" data-theme="light" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem("rsa-theme");document.documentElement.dataset.theme=t==="dark"?"dark":"light"}catch(e){document.documentElement.dataset.theme="light"}})()` }} /></head>
      <body>
        <Suspense fallback={<Loading />}><PlatformSidebar>{children}</PlatformSidebar></Suspense>
        <Suspense fallback={null}><WhatsAppFloat /></Suspense>
      </body>
    </html>
  );
}
