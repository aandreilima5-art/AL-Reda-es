"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  const {error}=await supabase.auth.signOut({scope:"local"});
  if(error)throw new Error("Não foi possível sair da conta. Tente novamente.");
  revalidatePath("/", "layout");
  redirect("/login");
}
