import {requirePartnerStudent} from "@/lib/partnerships/server";
import MonitoringFeedbackPage from "@/app/student/redacoes/monitoria/[bookingId]/page";
export default async function PartnerVideoFeedback(props:Parameters<typeof MonitoringFeedbackPage>[0]){await requirePartnerStudent();return <MonitoringFeedbackPage {...props}/>;}
