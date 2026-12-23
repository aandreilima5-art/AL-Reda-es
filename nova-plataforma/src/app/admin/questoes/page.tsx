import StaffQuestionBank from "@/components/question-bank/staff-page";
export const maxDuration=180;
export default function Page({searchParams}:{searchParams:Promise<{tab?:string;status?:string;q?:string;page?:string;student?:string}>}){return <StaffQuestionBank searchParams={searchParams} adminRoute/>}
