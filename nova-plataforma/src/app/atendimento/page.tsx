import SupportWorkspace from "./support-ui";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string>>}){return <SupportWorkspace mode="customer" params={await searchParams}/>;}
