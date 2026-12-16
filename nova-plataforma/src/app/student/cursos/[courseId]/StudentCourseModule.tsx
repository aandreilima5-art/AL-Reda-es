"use client";

import { useState, type ReactNode } from "react";

export default function StudentCourseModule({
  title,
  description,
  count,
  number,
  initiallyOpen = false,
  children,
}: {
  title: string;
  description?: string | null;
  count: number;
  number: number;
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);

  return (
    <section className="overflow-hidden border border-[#39434a] bg-[#222528] shadow-[0_8px_24px_rgba(0,0,0,.16)]">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="flex min-h-[58px] w-full items-center gap-3 bg-[#202124] px-4 py-3 text-left text-white transition hover:bg-[#292c30] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#69c9ad]"
      >
        <span aria-hidden="true" className="text-base leading-none text-[#e4e8e9]">▤</span>
        <span className="min-w-0 flex-1 text-sm font-extrabold uppercase tracking-[.01em]">
          {title}
        </span>
        <span className="hidden text-xs text-[#aeb7bb] sm:inline">{count} aula(s)</span>
        <span aria-hidden="true" className="ml-1 text-xs text-[#d4dcde]">{open ? "▾" : "▸"}</span>
      </button>

      {open ? (
        <div className="border-t border-[#39434a] bg-[#292c2f] px-3 py-3 sm:px-4">
          {description ? <p className="mb-3 px-1 text-sm leading-6 text-[#c1c8ca]">{description}</p> : null}
          <div className="space-y-3">{children}</div>
        </div>
      ) : null}
    </section>
  );
}
