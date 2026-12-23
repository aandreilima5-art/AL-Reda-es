import {NextRequest,NextResponse} from "next/server";
import {createSupabaseServerClient} from "@/lib/supabase/server";

// Email deep links preserve the intended destination through sign-in.
export async function GET(request:NextRequest){
 const raw=request.nextUrl.searchParams.get("to")||"/notificacoes";
 const root=new URL(request.url);
 let target=new URL("/notificacoes",root);
 try{
  const parsed=new URL(raw,root);
  if(raw.startsWith("/")&&!raw.startsWith("//")&&!raw.includes("\\")&&parsed.origin===root.origin&&parsed.pathname!=="/notificacoes/abrir") target=parsed;
 }catch{}
 const supabase=await createSupabaseServerClient();
 const {data:{user}}=await supabase.auth.getUser();
 if(user)return NextResponse.redirect(target);
 const login=new URL("/login",root);
 login.searchParams.set("next",target.pathname+target.search+target.hash);
 return NextResponse.redirect(login);
}
