import type { Metadata } from "next";
import "./globals.css";
import { createSupabaseServerClient } from "@/lib/supabase/server";
export const metadata: Metadata = {title:"AM | Plataforma de Redação",description:"Ambiente de cursos, redações e acompanhamento."};
export default async function RootLayout({children}:{children:React.ReactNode}) {
 let backgroundUrl:string|null=null;
 try {const supabase=await createSupabaseServerClient();const {data}=await supabase.from("platform_visual_settings").select("background_path").eq("id",true).maybeSingle();if(data?.background_path)backgroundUrl=supabase.storage.from("platform-visuals").getPublicUrl(data.background_path).data.publicUrl;} catch {}
 return <html lang="pt-BR"><body style={backgroundUrl?({"--am-background-image":`url("${backgroundUrl}")`} as React.CSSProperties):undefined}>{children}</body></html>;
}
