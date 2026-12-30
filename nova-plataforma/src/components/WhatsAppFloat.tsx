import {getRequestUser} from "@/lib/supabase/server";
import {getPartnerMember} from "@/lib/partnerships/server";
import { getSupportSettings } from "@/lib/support/server";
import WhatsAppContactMenu from "@/components/whatsapp-contact-menu";
export default async function WhatsAppFloat(){
  const user=await getRequestUser();
  if(user&&await getPartnerMember(user.id))return null;
  const {number,hours}=await getSupportSettings();
  return <WhatsAppContactMenu number={number} hours={hours}/>;
}
