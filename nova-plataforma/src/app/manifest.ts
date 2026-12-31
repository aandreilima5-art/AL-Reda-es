import type {MetadataRoute} from "next";
import {getPublicDesign} from "@/lib/platform-design-server";
import {pwaManifest} from "@/lib/pwa";
export const revalidate=30;
export default async function manifest():Promise<MetadataRoute.Manifest>{
 const {design}=await getPublicDesign();
 return pwaManifest(design.redacao,design.mentoria);
}
