import type { Metadata } from "next";
import "./globals.css";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import WhatsAppFloat from "@/components/WhatsAppFloat";
import PlatformSidebar from "@/components/platform-sidebar";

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
    <html lang="pt-BR">
      <body>
        <PlatformSidebar>{children}</PlatformSidebar>
        <WhatsAppFloat />
      </body>
    </html>
  );
}
