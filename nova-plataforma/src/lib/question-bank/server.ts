import "server-only";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {redirect} from "next/navigation";
import type {Catalog,Question} from "./types";
export async function questionClient(staff=false){
 const s=await createSupabaseServerClient();const {data:{user}}=await s.auth.getUser();if(!user)redirect("/login");
 const {data,error}=await s.rpc("qb_catalog");
 if(error||!data){const {data:p}=await s.from("profiles").select("role").eq("id",user.id).maybeSingle();if(p?.role==="account"||!p)redirect("/");throw new Error("Não foi possível carregar o banco de questões. Confira se a migration foi executada.");}
 const catalog=data as Catalog;if(staff&&!catalog.staff)redirect("/student/questoes");
 return {s,user,catalog};
}
export async function attachImages<T extends Pick<Question,"media_path">>(s:Awaited<ReturnType<typeof createSupabaseServerClient>>,rows:T[]):Promise<(T&{image_url:string|null})[]>{
 return Promise.all(rows.map(async row=>{const {data}=row.media_path?await s.storage.from("question-bank-images").createSignedUrl(row.media_path,3600):{data:null};return {...row,image_url:data?.signedUrl||null};}));
}
