import type { Metadata } from "next";
import "./globals.css";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import WhatsAppFloat from "@/components/WhatsAppFloat";
import GlobalAccountMenu from "@/components/global-account-menu";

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
  let backgroundUrl: string | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase
      .from("platform_visual_settings")
      .select("background_path")
      .eq("id", true)
      .maybeSingle();

    if (data?.background_path) {
      backgroundUrl = supabase.storage
        .from("platform-visuals")
        .getPublicUrl(data.background_path).data.publicUrl;
    }
  } catch {}

  return (
    <html lang="pt-BR">
      <body
        style={
          backgroundUrl
            ? ({ "--am-background-image": `url("${backgroundUrl}")` } as React.CSSProperties)
            : undefined
        }
      >
        {children}
        <GlobalAccountMenu />
        <WhatsAppFloat />
      </body>
    </html>
  );
}
