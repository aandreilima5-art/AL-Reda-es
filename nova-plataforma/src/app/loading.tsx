export default function Loading() {
  return (
    <main
      aria-label="Carregando página"
      aria-busy="true"
      className="min-h-screen bg-[#081d30] px-5 py-8 text-slate-100 sm:px-8"
    >
      <div className="mx-auto max-w-7xl animate-pulse space-y-6">
        <div className="h-10 w-56 rounded-xl bg-white/10" />
        <div className="rounded-3xl border border-white/10 bg-white/[.04] p-6 sm:p-9">
          <div className="h-3 w-36 rounded bg-white/10" />
          <div className="mt-5 h-9 max-w-md rounded-lg bg-white/10" />
          <div className="mt-4 h-4 max-w-xl rounded bg-white/[.07]" />
          <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="h-36 rounded-2xl border border-white/[.08] bg-white/[.035]" />
            ))}
          </div>
        </div>
      </div>
      <span className="sr-only">Carregando conteúdo…</span>
    </main>
  );
}
