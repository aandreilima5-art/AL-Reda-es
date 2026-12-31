import { redirect } from "next/navigation";
export default function AdminRemunerationPage(){
  redirect("/admin/financeiro?tab=collaborators");
}
