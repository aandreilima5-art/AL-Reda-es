"use client";

import { useState, type ReactNode } from "react";

export default function StudentCourseModule({
  title,
  description,
  count,
  initiallyOpen = false,
  children,
}: {
  title: string;
  description?: string | null;
  count: number;
  initiallyOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);

  return (
    <section className="rsa-course-module overflow-hidden rounded-xl border shadow-sm">
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-expanded={open}
        className="rsa-course-module-trigger flex min-h-[58px] w-full items-center gap-3 px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset"
      >
        <span aria-hidden="true" className="text-base leading-none">▤</span>
        <span className="min-w-0 flex-1 text-sm font-extrabold uppercase tracking-[.01em]">
          {title}
        </span>
        <span className="hidden text-xs sm:inline">{count} aula(s)</span>
        <span aria-hidden="true" className="ml-1 text-xs">{open ? "▾" : "▸"}</span>
      </button>

      {open ? (
        <div className="rsa-course-module-content border-t px-3 py-3 sm:px-4">
          {description ? <p className="mb-3 px-1 text-sm leading-6">{description}</p> : null}
          <div className="space-y-3">{children}</div>
        </div>
      ) : null}
    </section>
  );
}
