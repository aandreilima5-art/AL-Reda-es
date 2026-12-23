import StaffQuestionBank from "@/components/question-bank/staff-page";
export const maxDuration=180;
export default function Page({searchParams}:{searchParams:Promise<{tab?:string;status?:string;q?:string;page?:string;student?:string;mode?:string;question?:string;studentPage?:string}>}){return <StaffQuestionBank searchParams={searchParams} adminRoute/>}
