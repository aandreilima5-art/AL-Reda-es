import { createClient } from "@supabase/supabase-js";

type CourseNotice = {
  courseId: string;
  title: string;
  description?: string | null;
  kind: "aula" | "material" | "módulo" | "aula ao vivo";
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char] || char);
}

/** Creates in-app notices and sends email according to the admin's channel preferences. */
export async function sendCoursePublicationNotice(notice: CourseNotice) {
  const apiKey = process.env.RESEND_API_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !supabaseUrl) {
    console.error("[notifications] Missing SUPABASE_SERVICE_ROLE_KEY or NEXT_PUBLIC_SUPABASE_URL.");
    return;
  }

  try {
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const { data: preference } = await admin.from("notification_preferences")
      .select("email_enabled,in_app_enabled").eq("notification_type", "course_publication").maybeSingle();
    // Keep the existing publication emails working if the new migration has not yet been applied.
    const inAppEnabled = preference?.in_app_enabled ?? true;
    const emailEnabled = preference?.email_enabled ?? true;

    const now = new Date().toISOString();
    const { data: enrollments, error: enrollmentError } = await admin
      .from("course_enrollments").select("student_id").eq("course_id", notice.courseId)
      .eq("status", "active").lte("starts_at", now).or(`ends_at.is.null,ends_at.gt.${now}`);
    if (enrollmentError) throw enrollmentError;
    const studentIds = [...new Set((enrollments || []).map((row) => row.student_id).filter(Boolean))];
    if (!studentIds.length) return;

    const users: { id: string; email?: string }[] = [];
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw error;
      users.push(...data.users.map((user) => ({ id: user.id, email: user.email || undefined })));
      if (data.users.length < 1000) break;
    }
    const recipientSet = new Set(studentIds);
    const recipients = users.filter((user) => recipientSet.has(user.id));
    if (!recipients.length) return;

    const { data: course } = await admin.from("courses").select("title").eq("id", notice.courseId).maybeSingle();
    const courseTitle = course?.title || "seu curso";
    const title = `Novo conteúdo: ${notice.title}`;
    const body = `Um novo conteúdo (${notice.kind}) foi publicado em ${courseTitle}.${notice.description ? ` ${notice.description}` : ""}`;
    const notificationRows = recipients.map(user => ({
      user_id: user.id, notification_type: "course_publication", title, body,
      href: `/student/cursos/${notice.courseId}`,
      in_app_visible: inAppEnabled,
      email_status: emailEnabled ? "pending" : "disabled"
    }));

    let inserted: { id: string; user_id: string }[] = [];
    {
      const { data, error } = await admin.from("user_notifications").insert(notificationRows).select("id,user_id");
      if (error) console.error("[notifications] Could not register notification history:", error);
      else inserted = data || [];
    }

    if (!emailEnabled) return;
    if (!apiKey) {
      if (inserted.length) await admin.from("user_notifications").update({email_status:"failed",email_error:"RESEND_API_KEY não configurada"}).in("id",inserted.map(x=>x.id));
      console.error("[email] RESEND_API_KEY is missing.");
      return;
    }

    const safeTitle = escapeHtml(notice.title);
    const safeCourse = escapeHtml(courseTitle);
    const safeDescription = notice.description ? escapeHtml(notice.description) : "";
    const courseUrl = `https://www.redacaosa.com.br/student/cursos/${notice.courseId}`;
    const html = `
      <div style="font-family:Arial,sans-serif;color:#20382d;max-width:600px;margin:0 auto;padding:28px">
        <p style="font-size:12px;font-weight:bold;letter-spacing:2px;color:#17634d">REDAÇÕES S.A.</p>
        <h1 style="font-size:24px">Tem novidade no seu curso!</h1>
        <p>Um novo conteúdo foi publicado em <strong>${safeCourse}</strong>.</p>
        <div style="background:#f3f6f1;border-radius:12px;padding:18px;margin:22px 0">
          <p style="font-size:12px;color:#607267;text-transform:uppercase">${notice.kind}</p>
          <h2 style="font-size:19px;margin:6px 0">${safeTitle}</h2>
          ${safeDescription ? `<p style="color:#53645a;line-height:1.6">${safeDescription}</p>` : ""}
        </div>
        <a href="${courseUrl}" style="display:inline-block;background:#174638;color:#fff;text-decoration:none;padding:13px 20px;border-radius:8px;font-weight:bold">Acessar meu curso</a>
        <p style="font-size:12px;color:#78847c;margin-top:28px">Você recebeu este aviso porque possui matrícula ativa neste curso.</p>
      </div>`;

    const idsByUser = new Map(inserted.map(row => [row.user_id,row.id]));
    for (let index = 0; index < recipients.length; index += 50) {
      const batch = recipients.slice(index, index + 50);
      const withEmail = batch.filter(user => user.email);
      if (!withEmail.length) continue;
      try {
        const response = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: "Redações S.A. <avisos@redacaosa.com.br>",
            to: withEmail.map(user => user.email),
            subject: title,
            html
          })
        });
        if (!response.ok) throw new Error(`Resend ${response.status}: ${await response.text()}`);
        const sentAt = new Date().toISOString();
        const ids = withEmail.map(user => idsByUser.get(user.id)).filter(Boolean) as string[];
        if (ids.length) await admin.from("user_notifications").update({email_status:"sent",email_sent_at:sentAt,email_error:null}).in("id",ids);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const ids = withEmail.map(user => idsByUser.get(user.id)).filter(Boolean) as string[];
        if (ids.length) await admin.from("user_notifications").update({email_status:"failed",email_error:message.slice(0,1000)}).in("id",ids);
        console.error("[email] Course publication notice failed:", error);
      }
    }
  } catch (error) {
    console.error("[notifications] Could not process course publication notice:", error);
  }
}
