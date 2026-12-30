import {requirePartnerStudent} from "@/lib/partnerships/server";
import StudentMonitoringPage from "@/app/student/monitoria/page";
export default async function PartnerMonitoring(props:Parameters<typeof StudentMonitoringPage>[0]){await requirePartnerStudent();return <StudentMonitoringPage {...props}/>;}
