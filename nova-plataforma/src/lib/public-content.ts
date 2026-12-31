import "server-only";
import { unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";

function publicClient(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)throw new Error("Supabase não configurado.");
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}

// Public marketing content only. No session cookies or service-role key.
const cachedTestimonials=unstable_cache(async()=>{
 const db=publicClient();
 const {data,error}=await db.from("student_testimonials").select("id,student_name,course_name,feedback,score_label,photo_path")
   .eq("is_published",true).eq("show_home",true).order("sort_order").order("created_at",{ascending:false}).limit(6);
 if(error)throw error;
 return (data||[]).map(item=>({...item,photo_url:item.photo_path?db.storage.from("student-testimonials").getPublicUrl(item.photo_path).data.publicUrl:null}));
},["public-home-testimonials-v1"],{revalidate:120,tags:["public-testimonials"]});
export async function getPublicTestimonials(){try{return await cachedTestimonials();}catch{return [];}}

// Prices in the public catalog are short-lived and invalidated on edits.
// The checkout and payment actions always continue to read the live database.
async function readPublicCatalog(){
 const db=publicClient();
 const [courses,products,associations,options]=await Promise.all([
  db.from("courses").select("id,title,slug,description").eq("status","published").eq("is_listed",true).order("title"),
  db.from("billing_products").select("id,course_id,title,description,product_type,price,original_price,is_on_sale,essay_credits,monitoring_credits,mentorship_credits,accompaniment_credits,private_lesson_credits,interactive_monitoring_credits,individual_monitoring_credits,interval_unit,interval_count,display_location,featured_payment_option_code").eq("is_active",true).order("created_at",{ascending:false}),
  db.from("billing_product_courses").select("product_id,course_id"),
  db.from("billing_product_payment_options").select("id,product_id,code,title,price,original_price,is_on_sale,sale_price,monthly_mentorship_credits,installment_count").eq("is_active",true).order("display_order").order("created_at")
 ]);
 return {courses,products,associations,options};
}
const cachedCatalog=unstable_cache(async()=>{
 const data=await readPublicCatalog();
 if(Object.values(data).some(r=>r.error))throw new Error("Catálogo indisponível.");
 return data;
},["public-plan-catalog-v1"],{revalidate:30,tags:["public-plan-catalog"]});
export async function getPublicCatalog(){try{return await cachedCatalog();}catch{return await readPublicCatalog();}}
