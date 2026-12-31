import type {BrandConfig} from "./platform-design";

export const PWA_NAME="Redações S.A.";
export const PWA_COLOR="#103442";
const assetPattern=/^[-a-zA-Z0-9_/]+\.(png|webp|jpg)$/;
export function pwaIconAsset(config:BrandConfig,mentoria:BrandConfig={}){
 return [config.app_icon,config.favicon,config.logo_dark,config.logo_light,mentoria.logo_dark,mentoria.logo_light].find((path):path is string=>typeof path==="string"&&assetPattern.test(path));
}
export function pwaIconUrl(size:"180"|"192"|"512"|"maskable-512",config:BrandConfig,mentoria:BrandConfig={}){
 const version=pwaIconAsset(config,mentoria)||"default-v1";
 return "/app-icon/"+size+".png?v="+encodeURIComponent(version);
}
export function pwaManifest(config:BrandConfig,mentoria:BrandConfig={}){
 return {
  id:"/",name:PWA_NAME,short_name:"Redações SA",
  description:"Redações S.A. e Mentoria S.A. — estudos, redações, questões, monitorias e acompanhamento.",
  lang:"pt-BR",start_url:"/abrir-app",scope:"/",display:"standalone" as const,
  theme_color:PWA_COLOR,background_color:PWA_COLOR,prefer_related_applications:false,
  icons:[
   {src:pwaIconUrl("192",config,mentoria),sizes:"192x192",type:"image/png",purpose:"any" as const},
   {src:pwaIconUrl("512",config,mentoria),sizes:"512x512",type:"image/png",purpose:"any" as const},
   {src:pwaIconUrl("maskable-512",config,mentoria),sizes:"512x512",type:"image/png",purpose:"maskable" as const},
  ],
 };
}
