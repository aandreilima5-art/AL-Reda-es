"use client";

import { useActionState, useState } from "react";
import DisclosureSection from "@/components/pedagogy/disclosure-section";
import { saveFeedbackForm, saveMeetingForm } from "./actions";

const field = "mt-1.5 w-full rounded-lg border border-[var(--rsa-line)] bg-[var(--rsa-surface)] px-3 py-2.5 text-sm text-[var(--rsa-text)]";
const submit = "rsa-action rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50";
type Result = { error?: string; success?: string };

function FormMessage({state}: {state: Result}) {
  return state.error ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm">{state.error}</p> :
    state.success ? <p role="status" className="rounded-lg bg-green-50 p-3 text-sm">{state.success}</p> : null;
}

export function FeedbackForm({id, score, feedback, correctedFile, correctedUrl, completed}: {
  id: string; score: number | null; feedback: string | null; correctedFile: boolean; correctedUrl: string | null; completed: boolean;
}) {
  const [state, action, pending] = useActionState<Result, FormData>(saveFeedbackForm, {});
  // Controlled fields retain the entered information on a failed server action.
  const [note, setNote] = useState(score === null ? "" : String(score));
  const [comment, setComment] = useState(feedback || "");
  const [status, setStatus] = useState(completed ? "completed" : "scheduled");
  return <DisclosureSection title={completed ? "Devolutiva registrada" : "Registrar devolutiva"} description={score !== null ? "Nota registrada: " + score + "/1000" : feedback ? "Há observações registradas" : "Nota, orientações e arquivo corrigido"} className="text-sm">
    <form action={action} className="grid gap-4">
      <input type="hidden" name="booking_id" value={id}/>
      <label className="text-sm font-medium">Nota do simulado (0 a 1000)
        <input type="number" name="score" min="0" max="1000" step="1" value={note} onChange={e=>setNote(e.target.value)} placeholder="Ex.: 780" className={field + " max-w-xs block"}/>
      </label>
      <label className="text-sm font-medium">Devolutiva ao aluno
        <textarea name="monitor_feedback" rows={4} maxLength={5000} value={comment} onChange={e=>setComment(e.target.value)} placeholder="Pontos de melhoria, análise e orientações..." className={field}/>
      </label>
      <div>
        <label className="block text-sm font-medium">Arquivo corrigido (opcional)
          <input name="corrected_file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className={field + " block text-xs"}/>
        </label>
        <p className="mt-1 text-xs text-[var(--rsa-muted)]">PDF, JPG, PNG ou WEBP · até 15 MB.</p>
        {correctedFile && <p className="mt-2 text-xs">{correctedUrl ? <a href={correctedUrl} target="_blank" rel="noreferrer" className="font-semibold text-[var(--rsa-link)] underline">Abrir arquivo corrigido atual</a> : "Arquivo corrigido já registrado."} O arquivo atual é mantido se não houver substituição.</p>}
      </div>
      <FormMessage state={state}/>
      <div className="flex flex-wrap items-end gap-3">
        {completed ? <input type="hidden" name="status" value="completed"/> : <label className="text-sm font-medium">Situação
          <select name="status" value={status} onChange={e=>setStatus(e.target.value)} className={field}>
            <option value="scheduled">Em andamento</option>
            <option value="completed">Concluído</option>
          </select>
        </label>}
        <button type="submit" disabled={pending} className={submit}>{pending ? "Salvando..." : "Salvar devolutiva"}</button>
      </div>
    </form>
  </DisclosureSection>;
}

export function MeetingForm({id, meeting, hasDefault}: {id: string; meeting: string; hasDefault: boolean}) {
  const [state, action, pending] = useActionState<Result, FormData>(saveMeetingForm, {});
  const [url, setUrl] = useState(meeting);
  return <DisclosureSection title="Link da consulta" description={meeting ? "Link individual configurado" : hasDefault ? "Usando sua sala padrão" : "Configure uma sala ou um link individual"} className="text-sm">
    <form action={action} className="space-y-3">
      <input type="hidden" name="booking_id" value={id}/>
      <label className="block text-sm font-medium">Link individual de chamada
        <input type="url" name="meeting_url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://meet.google.com/..." maxLength={1000} className={field}/>
      </label>
      <p className="text-xs text-[var(--rsa-muted)]">Deixe vazio para utilizar sua sala padrão, se configurada.</p>
      <FormMessage state={state}/>
      <button disabled={pending} className={submit}>{pending ? "Salvando..." : "Salvar link"}</button>
    </form>
  </DisclosureSection>;
}
