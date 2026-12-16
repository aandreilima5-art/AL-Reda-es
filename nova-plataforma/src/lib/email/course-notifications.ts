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

/**
 * Sends a publication notice only to currently active students enrolled in the course.
 * Email failures are logged but never roll back a successful content publication.
 */
export async function sendCoursePublicationNotice(notice: CourseNotice) {
  const apiKey = process.env.RESEND_API_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (!apiKey || !serviceKey || !supabaseUrl) {
    console.error("[email] Missing RESEND_API_KEY, SUPABASE_SERVICE_ROLE_KEY or NEXT_PUBLIC_SUPABASE_URL.");
    return;
  }

  try {
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });

    const { data: enrollments, error: enrollmentError } = await admin
      .from("course_enrollments")
      .select("student_id")
      .eq("course_id", notice.courseId)
      .eq("status", "active")
      .lte("starts_at", new Date().toISOString())
      .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`);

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
    const recipients = users
      .filter((user) => recipientSet.has(user.id) && user.email)
      .map((user) => user.email as string);
    if (!recipients.length) return;

    const courseResult = await admin.from("courses").select("title").eq("id", notice.courseId).maybeSingle();
    const courseTitle = courseResult.data?.title || "seu curso";
    const safeTitle = escapeHtml(notice.title);
    const safeCourse = escapeHtml(courseTitle);
    const safeDescription = notice.description ? escapeHtml(notice.description) : "";
    const courseUrl = `https://www.redacaosa.com.br/student/cursos/${notice.courseId}`;
    const subject = `Novo conteúdo disponível: ${notice.title}`;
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

    for (let index = 0; index < recipients.length; index += 50) {
      const batch = recipients.slice(index, index + 50);
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "Redações S.A. <avisos@redacaosa.com.br>",
          to: batch,
          subject,
          html
        })
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Resend ${response.status}: ${detail}`);
      }
    }
  } catch (error) {
    console.error("[email] Could not send course publication notice:", error);
  }
}
