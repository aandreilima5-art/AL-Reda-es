import type {BrandKind} from './application-brand';
import type {HomeLayout} from './home-layout';
import type {PlatformPalettes} from './platform-palette';
export type BrandConfig={home?:HomeLayout;palette?:PlatformPalettes;logo_light?:string;logo_dark?:string;favicon?:string;app_icon?:string;essay_evolution_thresholds?:number[];essay_mascot_images?:(string|null)[];hero_kicker?:string;hero_title?:string;hero_body?:string;hero_cta?:string;hero_cta_href?:string;show_features?:boolean;show_testimonials?:boolean;accent?:"default"|"violet"|"green";about_title?:string;about_body?:string;about_mission_title?:string;about_mission_body?:string;footer_text?:string;correction_business_days?:number;};
export type Design=Record<BrandKind,BrandConfig>;
export type BannerDisplayMode="image_text"|"image_only"|"full_width_carousel";
export type Banner={id:string;brand:BrandKind|'both';title:string;body:string;image_path:string|null;image_alt:string;display_mode:BannerDisplayMode;placement:"top"|"below_hero";link_label:string;link_href:string;sort_order:number;published:boolean;starts_on:string|null;ends_on:string|null;updated_at?:string;};
export const DEFAULT_DESIGN:Design={redacao:{},mentoria:{}};
export const heroDefaults={redacao:{hero_kicker:'Preparação para concursos',hero_title:'Sua redação pode ser o diferencial na aprovação.',hero_body:'Pratique com temas direcionados, receba correções detalhadas e acompanhe sua evolução para chegar mais preparado à prova.',hero_cta:'Começar agora',hero_cta_href:'/cadastro'},mentoria:{hero_kicker:'Mentoria • Estratégia • Evolução',hero_title:'Você não precisa estudar sem direção.',hero_body:'Uma jornada de acompanhamento para transformar objetivos em um plano de estudos possível, estratégico e consistente.',hero_cta:'Quero conhecer a mentoria',hero_cta_href:'/cadastro'}};
export function safeHref(value:string){if(!value)return '';if(/[\u0000-\u0020\u007f\\]/.test(value))return '';if(/^\/(?!\/)[^\\\r\n]*$/.test(value))return value;try{const url=new URL(value);if(url.protocol==='https:'&&!url.username&&!url.password)return url.href;}catch{}return '';}
export function assetUrl(path?:string|null){if(!path||!process.env.NEXT_PUBLIC_SUPABASE_URL||!/^[-a-zA-Z0-9_/]+\.(png|webp|jpg)$/.test(path))return undefined;return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/platform-design/${path}`;}

export function correctionBusinessDays(config:BrandConfig){const n=config.correction_business_days;return Number.isInteger(n)&&Number(n)>=1&&Number(n)<=30?Number(n):3;}
