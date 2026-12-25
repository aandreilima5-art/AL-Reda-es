import { getRequestUser } from "@/lib/supabase/server";
import PlatformSidebarClient from "@/components/platform-sidebar-client";
import { getWorkspaceContext } from "@/lib/workspace-context";
import {buildNavigation,workspaceHomes,type NavigationAccess} from "@/lib/platform-navigation";

export default async function PlatformSidebar({ children }: { children: React.ReactNode }) {
  const user=await getRequestUser();
  if(!user){
    const access:NavigationAccess={role:"guest",corrector:false,monitor:false,interactive:false,instructor:false,teacher:false,mentor:false,mentorship:false,support:false,unread:0};
    return <PlatformSidebarClient name="Visitante" role="guest" groups={buildNavigation(access)} homeAreas={workspaceHomes(access)}>{children}</PlatformSidebarClient>;
  }
  const access=await getWorkspaceContext(user.id);
  const name=access.name?.trim()||user.email?.split("@")[0]||"Minha conta";
  return <PlatformSidebarClient name={name} role={access.role} groups={buildNavigation(access)} homeAreas={workspaceHomes(access)} accountKey={user.id}>{children}</PlatformSidebarClient>;
}
