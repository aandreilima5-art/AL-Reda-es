import {requirePartnerStudent} from "@/lib/partnerships/server";
import StudentEssayResultPage from "@/app/student/redacoes/[essayId]/page";
export default async function PartnerEssayResult(props:Parameters<typeof StudentEssayResultPage>[0]){await requirePartnerStudent();return <StudentEssayResultPage {...props}/>;}
