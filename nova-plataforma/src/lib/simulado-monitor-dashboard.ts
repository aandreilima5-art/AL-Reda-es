export type MonitorBooking = {
  id: string;
  student_id: string;
  status: "scheduled" | "completed" | "cancelled";
  student_notes: string | null;
  monitor_feedback: string | null;
  score: number | null;
  simulado_path: string | null;
  corrected_file_path: string | null;
  created_at: string;
  profiles: { full_name: string | null } | { full_name: string | null }[] | null;
  accompaniment_availability_slots: { starts_at: string; ends_at: string } | { starts_at: string; ends_at: string }[] | null;
};

function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}
export const studentName = (b: MonitorBooking) => one(b.profiles)?.full_name || "Aluno";
export const bookingSlot = (b: MonitorBooking) => one(b.accompaniment_availability_slots);
export const bookingTime = (b: MonitorBooking) => new Date(bookingSlot(b)?.starts_at || b.created_at).getTime();
export function bookingGroup(b: MonitorBooking, now: number) {
  if (b.status === "completed") return "completed";
  if (b.status === "cancelled") return "cancelled";
  // A meeting underway is not overdue until its scheduled end.
  const end = bookingSlot(b)?.ends_at;
  return !end || new Date(end).getTime() <= now ? "pending" : "upcoming";
}
export function organizeBookings(bookings: MonitorBooking[], now: number) {
  const pending = bookings.filter(b => bookingGroup(b, now) === "pending").sort((a,b) => bookingTime(a) - bookingTime(b));
  const upcoming = bookings.filter(b => bookingGroup(b, now) === "upcoming").sort((a,b) => bookingTime(a) - bookingTime(b));
  const history = bookings.filter(b => b.status !== "scheduled").sort((a,b) => bookingTime(b) - bookingTime(a));
  return { pending, upcoming, history, completed: history.filter(b => b.status === "completed") };
}
const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();
export function matchesStudent(b: MonitorBooking, search: string) {
  return normalize(studentName(b)).includes(normalize(search));
}
export function bookingDate(b: MonitorBooking) {
  const slot = bookingSlot(b);
  if (!slot) return "Horário não informado";
  const date = new Date(slot.starts_at);
  const day = new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Recife",day:"2-digit",month:"short",year:"numeric"}).format(date);
  const hour = (value: string) => new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Recife",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date(value));
  return day + " · " + hour(slot.starts_at) + "–" + hour(slot.ends_at);
}
