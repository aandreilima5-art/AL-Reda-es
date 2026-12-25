export default function WorkspaceLoading() {
 return <main aria-label="Carregando página" aria-busy="true" className="min-h-screen px-4 py-7 sm:px-7" style={{background:"var(--rsa-bg)",color:"var(--rsa-text)"}}>
   <div className="mx-auto max-w-7xl space-y-5 motion-safe:animate-pulse">
    <div className="h-8 w-56 max-w-full rounded-lg bg-[var(--rsa-accent-soft)]"/>
    <div className="h-4 w-80 max-w-full rounded bg-[var(--rsa-accent-soft)]"/>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({length:3},(_,i)=><div key={i} className="h-32 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)]"/>)}</div>
    <div className="h-40 rounded-xl border border-[var(--rsa-line)] bg-[var(--rsa-surface)]"/>
   </div><span className="sr-only">Carregando conteúdo…</span>
 </main>;
}
