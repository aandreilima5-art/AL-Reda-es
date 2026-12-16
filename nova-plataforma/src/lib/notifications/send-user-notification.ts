import { createClient } from "@supabase/supabase-js";

type NotificationType = "course_publication" | "purchase_confirmed" | "essay_corrected" | "plan_expiring" | "admin_announcement";

export async function sendUserNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  href?: string | null;
}) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("[notifications] Supabase service credentials are missing.");
    return;
  }

  const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: preference, error: preferenceError } = await admin
    .from("notification_preferences").select("email_enabled,in_app_enabled")
    .eq("notification_type", input.type).maybeSingle();
  if (preferenceError) console.error("[notifications] Preference lookup failed:", preferenceError);

  const inAppEnabled = preference?.in_app_enabled ?? true;
  const emailEnabled = preference?.email_enabled ?? true;
  const { data: inserted, error: insertError } = await admin.from("user_notifications").insert({
    user_id: input.userId,
    notification_type: input.type,
    title: input.title,
    body: input.body,
    href: input.href || null,
    in_app_visible: inAppEnabled,
    email_status: emailEnabled ? "pending" : "disabled"
  }).select("id").single();

  if (insertError || !inserted) {
    console.error("[notifications] Could not save notification:", insertError);
    return;
  }
  if (!emailEnabled) return;

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    await admin.from("user_notifications").update({ email_status: "failed", email_error: "RESEND_API_KEY não configurada" }).eq("id", inserted.id);
    return;
  }

  try {
    const { data: authData, error: userError } = await admin.auth.admin.getUserById(input.userId);
    if (userError) throw userError;
    const email = authData.user?.email;
    if (!email) throw new Error("Usuário não possui e-mail cadastrado.");

    const safe = (value: string) => value.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] || c));
    const href = input.href ? `https://www.redacaosa.com.br${input.href.startsWith("/") ? input.href : `/${input.href}`}` : "https://www.redacaosa.com.br";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "Redações S.A. <avisos@redacaosa.com.br>",
        to: [email],
        subject: input.title,
        html: `<div style="font-family:Arial,sans-serif;color:#20382d;max-width:600px;margin:0 auto;padding:28px"><p style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#17634d">REDAÇÕES S.A.</p><h1 style="font-size:24px">${safe(input.title)}</h1><p style="line-height:1.6">${safe(input.body)}</p><a href="${href}" style="display:inline-block;background:#174638;color:#fff;text-decoration:none;padding:13px 20px;border-radius:8px;font-weight:bold">Acessar plataforma</a></div>`
      })
    });
    if (!response.ok) throw new Error(`Resend ${response.status}: ${(await response.text()).slice(0, 800)}`);
    await admin.from("user_notifications").update({ email_status: "sent", email_sent_at: new Date().toISOString(), email_error: null }).eq("id", inserted.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await admin.from("user_notifications").update({ email_status: "failed", email_error: message.slice(0, 1000) }).eq("id", inserted.id);
    console.error("[notifications] Email delivery failed:", error);
  }
}
