export const PALETTE_MODES=["light","dark"] as const;
export type PaletteMode=typeof PALETTE_MODES[number];
export const PALETTE_FIELDS=[
 ["background","Fundo da plataforma"],["text","Texto principal da página"],["muted","Texto secundário da página"],["link","Links da página"],
 ["card","Fundo dos cards"],["cardText","Texto dos cards"],["cardMuted","Texto secundário dos cards"],["cardLink","Links dos cards"],["inset","Fundo de campos e blocos internos"],["border","Bordas e divisórias"],
 ["action","Botões e itens selecionados"],["actionText","Texto dos botões"],["highlight","Cards de destaque"],["highlightText","Texto dos destaques"],["heatmap","Cor da constância (heatmap)"],["pageTitle","Fundo da ilha de título"],["pageTitleText","Texto da ilha de título"]
] as const;
export type PaletteKey=typeof PALETTE_FIELDS[number][0];
export type PlatformPalette=Record<PaletteKey,string>;
export type PlatformPalettes=Record<PaletteMode,PlatformPalette>;
export const DEFAULT_PALETTES:PlatformPalettes={
 light:{background:"#f6f4ee",text:"#20383f",muted:"#4d6066",link:"#24576a",card:"#fffefa",cardText:"#20383f",cardMuted:"#4d6066",cardLink:"#24576a",inset:"#f1f0e9",border:"#a1b2b4",action:"#265b70",actionText:"#ffffff",highlight:"#153945",highlightText:"#ffffff",heatmap:"#a3f000",pageTitle:"#153945",pageTitleText:"#ffffff"},
 dark:{background:"#132232",text:"#edf4f7",muted:"#b9c9d2",link:"#a9daea",card:"#172936",cardText:"#edf4f7",cardMuted:"#b9c9d2",cardLink:"#a9daea",inset:"#1b3241",border:"#607887",action:"#32677c",actionText:"#ffffff",highlight:"#244a60",highlightText:"#ffffff",heatmap:"#a3f000",pageTitle:"#244a60",pageTitleText:"#ffffff"}
};
export function defaultPalettes(accent?:string):PlatformPalettes{
 const p={light:{...DEFAULT_PALETTES.light},dark:{...DEFAULT_PALETTES.dark}};
 if(accent==="violet"){p.light.action="#654395";p.dark.action="#7151a7";}
 if(accent==="green"){p.light.action="#23634d";p.dark.action="#286a55";}
 return p;
}
export const isHex=(v:unknown):v is string=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v);
function object(v:unknown):Record<string,unknown>{return typeof v==="object"&&v!==null&&!Array.isArray(v)?v as Record<string,unknown>:{};}
export function luminance(color:string){
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4));
 return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
}
export function contrast(a:string,b:string){if(!isHex(a)||!isHex(b))return 0;const l1=luminance(a),l2=luminance(b);return (Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);}
const checks=[
 ["Texto principal","text","background"],["Texto secundário","muted","background"],["Links da página","link","background"],
 ["Texto do card","cardText","card"],["Texto secundário do card","cardMuted","card"],["Links do card","cardLink","card"],
 ["Texto nos blocos internos","cardText","inset"],["Texto secundário nos blocos internos","cardMuted","inset"],["Links nos blocos internos","cardLink","inset"],
 ["Texto do botão","actionText","action"],["Texto do destaque","highlightText","highlight"],["Texto da ilha de título","pageTitleText","pageTitle"]
] as const;
export function paletteChecks(p:PlatformPalette){return checks.map(([label,foreground,background])=>({label,foreground,background,ratio:contrast(p[foreground],p[background])}));}
export function validatePalettes(raw:unknown):PlatformPalettes{
 const o=object(raw),out={} as PlatformPalettes;
 for(const mode of PALETTE_MODES){const r=object(o[mode]),p={} as PlatformPalette;
  for(const [key,label] of PALETTE_FIELDS){const val=r[key];if(!isHex(val))throw Error("Cor inválida: "+label+". Use #RRGGBB.");p[key]=val.toLowerCase();}
  const bad=paletteChecks(p).find(c=>c.ratio<4.5);
  if(bad)throw Error((mode==="light"?"Tema claro":"Tema escuro")+": "+bad.label+" tem contraste "+bad.ratio.toFixed(2)+":1. Ajuste para pelo menos 4,5:1.");
  out[mode]=p;
 }
 return out;
}
export function readPalettes(raw:unknown,accent?:string):PlatformPalettes{
 const fallback=defaultPalettes(accent),o=object(raw);
 for(const mode of PALETTE_MODES){const r=object(o[mode]),p={...fallback[mode]};for(const [key] of PALETTE_FIELDS){const v=r[key];if(isHex(v))p[key]=v.toLowerCase();}
  if(paletteChecks(p).every(c=>c.ratio>=4.5))fallback[mode]=p;
 }
 return fallback;
}
export function improvePalette(p:PlatformPalette):PlatformPalette{
 const out={...p};for(const [,key] of checks){const backgrounds=checks.filter(c=>c[1]===key).map(([, ,bg])=>out[bg]);if(backgrounds.every(b=>contrast(out[key],b)>=4.5))continue;
  const score=(v:string)=>Math.min(...backgrounds.map(b=>contrast(v,b)));
  out[key]=score("#000000")>=score("#ffffff")?"#000000":"#ffffff";
 }
 return out;
}
// Only validated hex literals can enter this style, never CSS supplied by a client.
export function paletteCss(raw:unknown,accent?:string){
 const p=readPalettes(raw,accent);
 return PALETTE_MODES.map(mode=>'html[data-theme="'+mode+'"]{'+PALETTE_FIELDS.map(([key])=>'--rsa-palette-'+key+':'+p[mode][key]+';').join("")+'}').join("\n");
}
