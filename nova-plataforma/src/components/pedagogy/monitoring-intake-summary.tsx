import {intakeKindLabel,type MonitoringIntake} from "@/lib/pedagogy/monitoring-intake";
export default function MonitoringIntakeSummary({intake}:{intake?:MonitoringIntake|null}){
 if(!intake?.topic)return <p className="mt-2 text-xs opacity-75">Tema não informado (agendamento anterior).</p>;
 return <div className="mt-3 space-y-2 rounded-xl border border-current/15 p-3 text-sm">
  <div className="flex flex-wrap items-center gap-2"><span className="rounded-full border border-current/15 px-2.5 py-1 text-xs font-semibold">{intakeKindLabel(intake.kind)}</span>{intake.has_pdf!==undefined&&<span className="text-xs opacity-75">{intake.has_pdf?"PDF anexado":"Sem PDF anexado"}</span>}</div>
  <div><p className="text-xs opacity-75">Tema informado</p><p className="font-semibold break-words">{intake.topic}</p></div>
  {intake.preferred_rubric_title&&<p className="text-xs"><strong>Modelo sugerido:</strong> {intake.preferred_rubric_title}</p>}
  {intake.goal&&<div><p className="text-xs opacity-75">Objetivo do atendimento</p><p className="whitespace-pre-wrap break-words">{intake.goal}</p></div>}
 </div>;
}
