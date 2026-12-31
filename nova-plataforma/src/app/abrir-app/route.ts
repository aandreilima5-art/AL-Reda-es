import {getRequestUser} from "@/lib/supabase/server";
import {getPartnerMember} from "@/lib/partnerships/server";
import {getWorkspaceContext} from "@/lib/workspace-context";
import {workspaceHome,workspaceHomes} from "@/lib/platform-navigation";

export const dynamic="force-dynamic";
export async function GET(){
 const open=(path:string)=>new Response(null,{status:307,headers:{Location:path,"Cache-Control":"private, no-store"}});
 const user=await getRequestUser();
 if(!user)return open("/login?next=/abrir-app");
 if(await getPartnerMember(user.id))return open("/parceria");
 const profile=await getWorkspaceContext(user.id);
 if(!profile.hasProfile)return open("/login");
 if(profile.role==="account"&&!workspaceHomes(profile).length)return open("/planos");
 return open(workspaceHome("/abrir-app",profile.role,workspaceHomes(profile)));
}
