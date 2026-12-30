export type BrandKind="mentoria"|"redacao";
export const APPLICATION_BRANDS={
 mentoria:{kind:"mentoria",name:"Mentoria S.A.",logoSrc:"/logo-mentoria.webp"},
 redacao:{kind:"redacao",name:"Redações S.A.",logoSrc:"/logo-redacoes.svg"},
} as const;
// The two identities use their own dedicated monograms.
export type ApplicationBrand=(typeof APPLICATION_BRANDS)[BrandKind];
const essayAreas=[
 "/parceria",
 "/admin/parcerias",
 "/corrector",
 "/student/redacoes",
 "/student/monitoria",
 "/admin/redacoes",
 "/admin/monitoria",
 "/admin/corretores",
 "/admin/temas",
 "/admin/modelos-correcao",
 "/planos/curso",
];
function isWithin(path:string,root:string){return path===root||path.startsWith(root+"/");}
export function applicationBrand(pathname:string,workspace?:string,service?:string|null):ApplicationBrand{
 const isEssayRecord=isWithin(pathname,"/profissional/aluno")&&(service==="essay"||(!service&&!!workspace&&isWithin(workspace,"/corrector")));
 // The public "/" landing page actually presents the writing service. The
 // logged-in home /student, /admin and professional selector are general areas.
 return pathname==="/"||essayAreas.some(root=>isWithin(pathname,root))||isEssayRecord?APPLICATION_BRANDS.redacao:APPLICATION_BRANDS.mentoria;
}
