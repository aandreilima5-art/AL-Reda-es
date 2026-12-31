export const WALLETS = [
  { key: "essay", label: "Correção de redação", table: "essay_credit_transactions" },
  { key: "monitoring", label: "Monitoria de redação", table: "monitoring_wallet_transactions" },
  { key: "mentorship", label: "Mentoria", table: "mentorship_credit_transactions" },
  { key: "privateLesson", label: "Aula particular", table: "private_lesson_wallet_transactions" },
  { key: "individual", label: "Monitoria individual", table: "individual_monitoring_wallet_transactions" },
  { key: "interactive", label: "Monitoria interativa", table: "interactive_monitoring_wallet_transactions" },
  { key: "accompaniment", label: "Correção de simulado", table: "accompaniment_wallet_transactions" },
  { key: "monitoringLimit", label: "Limite de agendamentos", table: "monitoring_credit_transactions" },
] as const;

export type WalletKey = (typeof WALLETS)[number]["key"];
export type Transaction = {
  id: string;
  student_id: string;
  transaction_type: string;
  amount_delta: number;
  description: string | null;
  created_at: string;
  wallet: WalletKey;
};
export type WalletSummary = { key: WalletKey; balance: number | null; bookings: number };
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function creditsHref(params: { q?: string; page?: number; student?: string; view?: string; wallet?: string } = {}) {
  const query = new URLSearchParams();
  if (params.q) query.set("q", params.q);
  if (params.page && params.page > 1) query.set("page", String(params.page));
  if (params.student) query.set("student", params.student);
  if (params.view === "history") query.set("view", "history");
  if (params.wallet) query.set("wallet", params.wallet);
  return "/admin/creditos" + (query.size ? "?" + query.toString() : "");
}
