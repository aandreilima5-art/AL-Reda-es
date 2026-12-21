import {Download} from "lucide-react";

export default function EssayThemeDownloads({themeId,supportName,sheetName}:{themeId:string;supportName?:string|null;sheetName?:string|null}){
 if(!supportName&&!sheetName)return null;
 return <div className="mt-3 flex flex-wrap gap-2">
  {([["support",supportName,"Baixar textos de apoio"],["sheet",sheetName,"Baixar folha de redação"]] as const).map(([kind,name,label])=>name&&<a key={kind} href={"/api/essay-theme-files/"+themeId+"/"+kind} download={name} title={name} className="inline-flex items-center gap-2 rounded-lg border border-current/20 bg-[#20d6a0]/10 px-3 py-2 text-xs font-semibold hover:bg-[#20d6a0]/20"><Download size={16}/>{label} (PDF)</a>)}
 </div>;
}
