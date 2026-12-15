import { createSupabaseServerClient } from "@/lib/supabase/server";
import AccountMenu from "@/components/account-menu";

export default async function GlobalAccountMenu() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const fullName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
  const label = fullName ? fullName.split(/\\s+/)[0] : user.email?.split("@")[0] || "Minha conta";
  return <div className="fixed right-4 top-4 z-[100]"><AccountMenu compact label={label} fullName={fullName} email={user.email || ""} /></div>;
}
