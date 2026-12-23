"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import {saveQuestionDiagnosticConfig} from "@/app/profissional/questoes/actions";
import {type DiagnosticConfig,field,action} from "@/lib/question-bank/types";
export default function DiagnosticSettings({config}:{config:DiagnosticConfig}){
 const [pending,start]=useTransition(),[message,setMessage]=useState(""),[ok,setOk]=useState(false);const router=useRouter();
 return <details className="rounded-xl border border-[var(--rsa-line)] p-3"><summary className="cursor-pointer text-sm font-semibold">Configurar critérios de direcionamento coletivo</summary><form className="mt-4 space-y-3" onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);setMessage("");start(async()=>{const r=await saveQuestionDiagnosticConfig(fd);setOk(!("error" in r));setMessage("error" in r?r.error:"Critérios salvos. Diagnósticos recalculados.");router.refresh();});}}>
 <div className="grid gap-3 sm:grid-cols-3"><label className="text-xs font-medium">Mínimo de alunos respondentes<input type="number" name="students" className={field+" mt-1"} required min={2} max={100000} defaultValue={config.min_students}/></label><label className="text-xs font-medium">Mínimo de alunos que erraram<input type="number" name="errors" className={field+" mt-1"} required min={1} max={100000} defaultValue={config.min_errors}/></label><label className="text-xs font-medium">Percentual máximo de acertos (%)<input type="number" name="accuracy" className={field+" mt-1"} required min={0} max={99} defaultValue={config.max_accuracy}/></label></div>
 <p className="text-xs text-[var(--rsa-muted)]">Ex.: 10 respondentes, 5 erros e até 60% de acertos. Os três critérios devem ser atendidos. Alertas coletivos são enviados uma vez por questão e por profissional.</p>
 <button className={action} disabled={pending}>{pending?"Salvando…":"Salvar critérios"}</button>{message&&<p role="status" className={"text-sm "+(ok?"text-[var(--rsa-success)]":"text-[var(--rsa-danger)]")}>{message}</p>}
 </form></details>;
}
