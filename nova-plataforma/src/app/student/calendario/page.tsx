import { getRequestRoleProfile } from "@/lib/workspace-context";
import Link from "next/link";
import {redirect} from "next/navigation";
import {ChevronLeft} from "lucide-react";
import { createSupabaseServerClient, getRequestUser } from "@/lib/supabase/server";
import {dateKey,isDay,isMonth,shiftMonth} from "@/lib/student-calendar/dates";
import {loadStudentCalendar} from "@/lib/student-calendar/load";
import CalendarView from "./calendar-view";
export const dynamic="force-dynamic";
export default async function StudentCalendar({searchParams}:{searchParams:Promise<{month?:string;day?:string}>}) {
 const s=await createSupabaseServerClient();
 const user=await getRequestUser();if(!user)redirect("/login");
 const p=await getRequestRoleProfile(user.id);if(p?.role!=="student")redirect("/");
 const params=await searchParams,today=dateKey();
 const month=isMonth(params.month)?params.month:today.slice(0,7);
 const initialDay=isDay(params.day)&&params.day.startsWith(month)?params.day:today.startsWith(month)?today:month+"-01";
 const data=await loadStudentCalendar(s,user.id,month+"-01",shiftMonth(month,1)+"-01");
 return <main className="min-h-screen bg-[#071827] px-4 py-8 text-slate-100 sm:px-8"><div className="mx-auto max-w-7xl"><Link href="/student" className="mb-5 inline-flex items-center gap-1 text-sm font-semibold text-[#69f0c4]"><ChevronLeft size={16}/>Área do aluno</Link><CalendarView key={month+initialDay} month={month} today={today} initialDay={initialDay} data={data}/></div></main>;
}
