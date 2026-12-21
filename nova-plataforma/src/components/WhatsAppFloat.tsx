import { getSupportSettings } from "@/lib/support/server";
import WhatsAppContactMenu from "@/components/whatsapp-contact-menu";
export default async function WhatsAppFloat(){
  const {number,hours}=await getSupportSettings();
  return <WhatsAppContactMenu number={number} hours={hours}/>;
}
