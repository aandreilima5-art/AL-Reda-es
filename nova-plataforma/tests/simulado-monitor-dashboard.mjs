import assert from "node:assert/strict";
import { bookingDate, bookingGroup, matchesStudent, organizeBookings } from "../src/lib/simulado-monitor-dashboard.ts";
const row = (id, status, start, end, name="João da Silva") => ({
  id, student_id: id, status, score:null, created_at:start, student_notes:null, monitor_feedback:null,
  simulado_path:null, corrected_file_path:null, profiles:{full_name:name},
  accompaniment_availability_slots:{starts_at:start,ends_at:end},
});
const now = Date.parse("2026-12-23T12:00:00Z");
const old = row("old","scheduled","2026-12-23T08:00:00Z","2026-12-23T08:30:00Z");
const ended = row("ended","scheduled","2026-12-23T11:30:00Z","2026-12-23T12:00:00Z");
const current = row("current","scheduled","2026-12-23T11:45:00Z","2026-12-23T12:15:00Z");
const future = row("future","scheduled","2026-12-23T15:00:00Z","2026-12-23T15:30:00Z");
const completed = row("completed","completed","2026-12-22T08:00:00Z","2026-12-22T08:30:00Z");
const cancelled = row("cancelled","cancelled","2026-12-23T08:00:00Z","2026-12-23T08:30:00Z");
const result = organizeBookings([future, cancelled, ended, completed,current,old],now);
assert.deepEqual(result.pending.map(b=>b.id),["old","ended"]);
assert.deepEqual(result.upcoming.map(b=>b.id),["current","future"]);
assert.deepEqual(result.history.map(b=>b.id),["cancelled","completed"]);
assert.deepEqual(result.completed.map(b=>b.id),["completed"]);
assert.equal(bookingGroup({...old,accompaniment_availability_slots:null},now),"pending");
assert.equal(matchesStudent(old," joao da "),true);
assert.equal(matchesStudent(old,"Maria"),false);
assert.equal(matchesStudent({...old,profiles:[{full_name:"Ana"}]},"ana"),true);
assert.match(bookingDate(future),/12:00–12:30/);
assert.equal(bookingDate({...old,accompaniment_availability_slots:null}),"Horário não informado");
console.log("Monitor dashboard: ordering, categories, exact-boundary handling, history, accent-insensitive search and Recife time passed.");
