import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AM | Plataforma de Redação",
  description: "Ambiente de cursos, redações e acompanhamento."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
