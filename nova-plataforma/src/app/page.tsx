import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-16">
      <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#174638] text-xl font-semibold tracking-tight text-[#f3f1e9]">
        AM
      </div>
      <p className="mb-3 text-sm font-semibold uppercase tracking-[0.18em] text-[#547365]">
        Nova plataforma
      </p>
      <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-[#174638] sm:text-5xl">
        Um novo espaço para aprender, escrever e evoluir.
      </h1>
      <p className="mt-5 max-w-xl text-base leading-7 text-[#52615a]">
        A estrutura inicial está pronta. Em breve, este ambiente reunirá cursos,
        materiais, redações e acompanhamento em uma única conta.
      </p>
      <div className="mt-9 flex flex-wrap gap-3"><Link href="/login" className="rounded-xl bg-[#174638] px-5 py-3 text-sm font-semibold text-white">Entrar na plataforma</Link><Link href="/cadastro" className="rounded-xl border border-[#cbd8cd] bg-white px-5 py-3 text-sm font-semibold text-[#174638]">Criar conta de aluno</Link></div>
      <div className="mt-8 inline-flex w-fit items-center gap-2 rounded-full border border-[#d8ded5] bg-white/70 px-4 py-2 text-sm text-[#52615a]">
        <span className="h-2 w-2 rounded-full bg-[#a5b5a6]" />
        Ambiente em construção
      </div>
    </main>
  );
}
