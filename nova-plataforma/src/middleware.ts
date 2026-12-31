import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  // No session to refresh on a public request. Chunked Supabase cookies
  // use the same auth-token prefix and are recognized as well.
  if(!request.cookies.getAll().some(({name})=>/^sb-.*-auth-token(?:\.\d+)?$/.test(name)))return response;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      }
    }
  });

  // Refresh expired access tokens before Server Components and actions read the session.
  const {data}=await supabase.auth.getClaims();
  const userId=data?.claims?.sub;
  if(userId){
    const membership=await supabase.from("partner_members").select("user_id").eq("user_id",userId).maybeSingle();
    if(membership.error&&!["42P01","PGRST205"].includes(membership.error.code))return new NextResponse("Não foi possível verificar seu acesso. Tente novamente.",{status:503});
    if(membership.data){
      const path=request.nextUrl.pathname;
      const themeDownload=(request.method==="GET"||request.method==="HEAD")&&/^\/api\/essay-theme-files\/[0-9a-f-]{36}\/(support|sheet)$/.test(path);
      const allowed=themeDownload||path==="/parceria"||path.startsWith("/parceria/")||path==="/conta"||path.startsWith("/conta/")||path==="/login"||path==="/redefinir-senha"||path==="/recuperar-senha"||path.startsWith("/auth/");
      if(!allowed){
        if(request.method!=="GET"&&request.method!=="HEAD")return new NextResponse("Acesso exclusivamente institucional.",{status:403});
        const url=request.nextUrl.clone();url.pathname="/parceria";url.search="";
        const next=NextResponse.redirect(url);
        for(const cookie of response.cookies.getAll())next.cookies.set(cookie);
        return next;
      }
    }
  }
  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|pdfjs/|favicon.ico|manifest\\.webmanifest$|sw\\.js$|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"
  ]
};
