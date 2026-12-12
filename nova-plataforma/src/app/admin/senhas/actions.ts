"use server";

import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
  if (profile?.role !== "admin") redirect("/");
}

export async function resetStudentPassword(formData: FormData) {
  await requireAdmin();

  const email = String(formData.get("email") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!email || !email.includes("@")) redirect("/admin/senhas?status=invalid_email");
  if (password.length < 8) redirect("/admin/senhas?status=weak_password");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) redirect("/admin/senhas?status=missing_config");

  const adminClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });

  let targetUser: { id: string } | null = null;
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("Admin password reset: listUsers failed", { name: error.name, status: error.status, message: error.message });
      redirect("/admin/senhas?status=lookup_error");
    }
    const match = data.users.find((candidate) => candidate.email?.toLowerCase() === email);
    if (match) { targetUser = { id: match.id }; break; }
    if (data.users.length < 1000) break;
  }

  if (!targetUser) redirect("/admin/senhas?status=user_not_found");

  const { error } = await adminClient.auth.admin.updateUserById(targetUser.id, { password });
  if (error) redirect("/admin/senhas?status=update_error");
  redirect("/admin/senhas?status=success");
}

