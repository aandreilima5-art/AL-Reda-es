import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import MeetingButton from "@/components/pedagogy/meeting-button";
import BookingControls from "@/components/pedagogy/booking-controls";
import {redirect} from "next/navigation";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {requestPrivateLesson} from "./actions";

type Subject = { id: string; name: string };
type Teacher = { profile_id: string; full_name: string | null; bio: string | null; modalities: string[] | null };
type PrivateLessonRequest = {
  id: string;
  teacher_id: string;
  subject_id: string;
  status: string;
  teacher_message: string | null;
  requested_at: string | null;
  private_lesson_subjects: { name: string } | null;
};

export default async function StudentPrivateLessonsPage({searchParams}:{searchParams:Promise<{subject?:string;saved?:string;error?:string}>}) {
  const params = await searchParams;
  const s = await createSupabaseServerClient();
  const user=await getRequestUser();
  if (!user) redirect("/login");
  const p=await getRequestRoleProfile(user.id);
  if (p?.role !== "student") redirect("/");

  const {data:subjectData} = await s.from("private_lesson_subjects").select("id,name").eq("is_active", true).order("display_order").order("name");
  const subjects = (subjectData || []) as Subject[];
  const selected = subjects.find(x => x.id === params.subject);

  let teachers: Teacher[] = [];
  if (selected) {
    const {data} = await s.rpc("list_private_lesson_teachers", {target_subject_id:selected.id});
    teachers = (data || []) as Teacher[];
  }

  const {data:requestData} = await s.from("private_lesson_requests")
    .select("id,teacher_id,subject_id,status,teacher_message,requested_at,private_lesson_subjects(name)")
    .eq("student_id", user.id)
    .order("created_at", {ascending:false});
  const requests = (requestData || []) as unknown as PrivateLessonRequest[];

  const teacherNames = new Map(teachers.map(t => [t.profile_id, t.full_name || "Professor"]));
  const subjectNames = new Map(subjects.map(subject => [subject.id, subject.name]));

  return <main className="min-h-screen bg-[#f5f6f1] px-5 py-10 text-[#20382d]"><div className="mx-auto max-w-5xl"><Link href="/student" className="text-sm font-semibold text-[#26745a]">← Área do aluno</Link>
    <div data-rsa-page-title="cluster"><p className="mt-7 text-xs font-bold uppercase tracking-[.2em] text-[#668173]">Aulas particulares</p><h1 className="mt-2 text-3xl font-semibold text-[#173f33]">Encontre seu professor</h1><p className="mt-2 text-sm text-[#68756d]">Escolha uma matéria cadastrada e veja os professores disponíveis para ela.</p></div>
    {params.saved ? <p className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Solicitação enviada ao professor.</p> : null}
    {params.error ? <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">Não foi possível enviar. Confira os dados e tente novamente.</p> : null}
    <form method="get" className="mt-6 rounded-2xl border border-[#dce5dc] bg-white p-5"><label className="text-sm font-semibold text-[#174638]">Qual matéria você deseja estudar?</label><div className="mt-2 flex flex-wrap gap-3"><select name="subject" required defaultValue={selected?.id || ""} className="min-w-0 flex-1 rounded-xl border border-[#dce5dc] bg-white px-4 py-3 text-sm"><option value="" disabled>Selecione uma matéria</option>{subjects.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><button className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Buscar professores</button></div></form>
    {selected ? <section className="mt-6"><h2 className="text-xl font-semibold text-[#174638]">Professores de {selected.name}</h2>{teachers.length ? <div className="mt-4 grid gap-4 md:grid-cols-2">{teachers.map(t=><article key={t.profile_id} className="rounded-2xl border border-[#dce5dc] bg-white p-5"><h3 className="text-lg font-semibold text-[#174638]">{t.full_name || "Professor"}</h3><p className="mt-2 text-sm text-[#68756d]">{t.bio || "Professor habilitado para esta matéria."}</p><p className="mt-2 text-xs text-[#668173]">Modalidades: {(t.modalities || []).join(", ") || "A combinar"}</p><form action={requestPrivateLesson} className="mt-4"><input type="hidden" name="teacher_id" value={t.profile_id}/><input type="hidden" name="subject_id" value={selected.id}/><textarea name="message" maxLength={1000} placeholder="Conte brevemente o que você precisa estudar (opcional)" className="w-full rounded-xl border border-[#dce5dc] p-3 text-sm"/><label className="mt-3 block text-xs font-semibold">Sugestão de horário (opcional, horário de Recife)<input type="datetime-local" name="requested_time" className="mt-1 block w-full rounded-lg border p-2 text-sm"/></label><button className="mt-3 w-full rounded-xl bg-[#174638] px-4 py-3 text-sm font-semibold text-white">Solicitar aula com este professor</button></form></article>)}</div> : <p className="mt-3 rounded-xl border border-dashed border-[#cbd8cd] bg-white p-6 text-sm text-[#68756d]">Ainda não há professores associados a esta matéria.</p>}</section> : null}
    <section className="mt-10"><h2 className="text-xl font-semibold text-[#174638]">Minhas solicitações</h2><div className="mt-3 space-y-3">{requests.map(r=><article key={r.id} className="rounded-xl border border-[#dce5dc] bg-white p-4"><p className="font-semibold">{r.private_lesson_subjects?.name || subjectNames.get(r.subject_id) || "Aula"} · {teacherNames.get(r.teacher_id) || "Professor"}</p><p className="mt-1 text-sm text-[#68756d]">Status: {r.status==="pending" ? "Aguardando resposta" : r.status==="accepted" ? "Aceita" : r.status==="declined" ? "Recusada" : r.status}</p>{["accepted","scheduled"].includes(r.status)&&r.requested_at?<MeetingButton service="lesson" id={r.id}/>:null}{["pending","accepted","scheduled"].includes(r.status)&&(!r.requested_at||Date.parse(r.requested_at)>Date.now())?<BookingControls service="lesson" id={r.id} manual/>:null}{r.requested_at?<p className="mt-2 text-xs">Horário: {new Date(r.requested_at).toLocaleString("pt-BR",{timeZone:"America/Recife"})}</p>:null}{r.teacher_message ? <p className="mt-2 text-sm">Resposta: {r.teacher_message}</p> : null}</article>)}{!requests.length ? <p className="text-sm text-[#68756d]">Você ainda não fez solicitações.</p> : null}</div></section>
  </div></main>;
}
