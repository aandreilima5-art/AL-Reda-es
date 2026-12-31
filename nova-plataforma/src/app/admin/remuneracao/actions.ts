"use server";
import { redirect } from "next/navigation";
export async function markCorrectorEarningPaid(_form: FormData){
  redirect("/admin/financeiro?tab=collaborators");
}
