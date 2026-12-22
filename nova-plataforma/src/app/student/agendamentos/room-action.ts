"use server";
import {createSupabaseServerClient} from "@/lib/supabase/server";
export async function getBookingRoom(service:string,id:string):Promise<string|null>{
 const s=await createSupabaseServerClient();const {data:{user}}=await s.auth.getUser();if(!user)return null;
 if(!["essay","mentorship","simulado","lesson"].includes(service))return null;
 const {data,error}=await s.rpc("get_professional_booking_room",{target_service:service,target_booking:id});
 if(error||typeof data!=="string"||!/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(data))return null;
 return data;
}
