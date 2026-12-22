import Link from "next/link";
import {redirect} from "next/navigation";
import {createSupabaseServerClient} from "@/lib/supabase/server";
import {saveRoom} from "./actions";
const labels:Record<string,string>={essay:"Monitoria de redação",mentorship:"Encontros de mentoria",simulado:"Correção de simulados",lesson:"Aulas particulares"};
export default async function ProfessionalRooms({searchParams}:{searchParams:Promise<{saved?:string}>}){
 const s=await createSupabaseServerClient();const {data:{user}}=await s.auth.getUser();if(!user)redirect("/login");
 const [{data:services,error},{data:rooms}]=await Promise.all([s.rpc("professional_room_services"),s.from("professional_meeting_rooms").select("service,meeting_url").eq("professional_id",user.id)]);
 if(error||!services?.length)redirect("/profissional");
 const byService=new Map((rooms||[]).map(r=>[r.service,r.meeting_url]));
 const q=await searchParams;
 return <main className="min-h-screen bg-[var(--rsa-bg)] px-4 py-8 text-[var(--rsa-text)]"><div className="mx-auto max-w-3xl space-y-4"><Link href="/profissional" className="text-sm font-semibold underline">← Área profissional</Link><h1 className="text-3xl font-bold">Minhas salas virtuais</h1><p className="text-sm text-[var(--rsa-muted)]">Cole o link de uma reunião criada na sua conta educacional. Você poderá substituir o link sempre que desejar. Os alunos poderão entrar a partir de 10 minutos antes do horário agendado. Use salas separadas para evitar sobreposição de atendimentos e controle a admissão de participantes pelo Meet.</p><a href="https://meet.google.com/" target="_blank" rel="noreferrer" className="inline-block rounded-xl bg-[#7656a8] px-4 py-3 text-sm font-semibold text-white">Abrir Google Meet ↗</a>{q.saved&&<p role="status" className="rounded-xl bg-emerald-500/10 p-4 text-sm text-emerald-700">Sala atualizada.</p>}{services.map((service:string)=><form key={service} action={saveRoom} className="rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)] p-5"><input type="hidden" name="service" value={service}/><label className="font-semibold">{labels[service]}<input name="meeting_url" type="url" placeholder="https://meet.google.com/abc-defg-hij" defaultValue={byService.get(service)||""} className="mt-2 block w-full rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-bg)] p-3 text-sm"/></label><p className="mt-2 text-xs text-[var(--rsa-muted)]">Deixe em branco para remover a sala deste serviço.</p><button className="mt-3 rounded-lg bg-[#7656a8] px-4 py-2 text-sm font-semibold text-white">Salvar sala</button></form>)}</div></main>;
}
