import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { processNotificationQueue } from "@/lib/notifications/delivery";
import { queuePaymentReminders } from "@/lib/notifications/payment-reminders";

export const maxDuration=60;
export async function GET(request:NextRequest) {
  const secret=process.env.CRON_SECRET;
  if(!secret||request.headers.get("authorization")!=="Bearer "+secret) return NextResponse.json({error:"Unauthorized"},{status:401});
  const db=createSupabaseAdminClient();
  const jobs=await Promise.allSettled([
    db.rpc("enqueue_dashboard_notices",{target_post:null,include_existing:false}).then(({data,error})=>{if(error)throw error;return data;}),
    db.rpc("enqueue_scheduled_student_notices").then(({data,error})=>{if(error)throw error;return data;}),
    db.rpc("enqueue_professional_appointment_reminders").then(({data,error})=>{if(error)throw error;return data;}),
    db.rpc("enqueue_individual_monitoring_reminders").then(({data,error})=>{if(error)throw error;return data;}),
    queuePaymentReminders()
  ]);
  jobs.forEach((job,i)=>{if(job.status==="rejected")console.error("[notifications] Scheduled job",i,job.reason);});
  const stats=await processNotificationQueue(undefined,60);
  return NextResponse.json({success:jobs.every(job=>job.status==="fulfilled"),jobs:jobs.map(job=>job.status==="fulfilled"?job.value:"failed"),stats},
    {status:jobs.every(job=>job.status==="fulfilled")?200:500});
}
