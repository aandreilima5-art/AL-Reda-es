import type {Catalog,Draft} from "./types";

export type ZipQuestion={id:string;numero:number;disciplina:string;assunto:string;subassunto:string;dificuldade:string;enunciado:string;alternativas:Record<string,string>;gabarito:string;banca:string;prova:string;ano:number;origem:string;resolucao:string;imagem_apoio:string|null;habilidade?:string;conteudos_secundarios?:string[]};
const letters=["A","B","C","D","E"];
const limit=100*1024*1024;
const key=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase().replace(/\s+/g," ");
const text=(v:unknown,max:number,label:string)=>{
 if(typeof v!=="string"||!v.trim()||v.length>max)throw Error("Campo inválido: "+label+".");
 return v.trim();
};
// Known school disciplines can be initialized safely by an administrator.
const standardSubjects=[
 {name:"Geografia",area:"humanas"},{name:"História",area:"humanas"},{name:"Filosofia",area:"humanas"},{name:"Sociologia",area:"humanas"},
 {name:"Química",area:"natureza"},{name:"Biologia",area:"natureza"},{name:"Física",area:"natureza"},
 {name:"Matemática",area:"matematica"},{name:"Português",area:"portugues"}
] as const;
export function standardZipSubject(name:string){return standardSubjects.find(s=>key(s.name)===key(name));}
export function zipSubjectKey(name:string){return key(name);}
const utf8=new TextDecoder("utf-8",{fatal:true});
function crc32(b:Uint8Array){let c=0xffffffff;for(const v of b){c^=v;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
// Read only the central directory and the explicitly requested entries. No disk extraction.
export async function openQuestionZip(buffer:ArrayBuffer){
 if(buffer.byteLength>limit||buffer.byteLength<22)throw Error("Arquivo ZIP inválido ou acima de 100 MB.");
 const bytes=new Uint8Array(buffer),dv=new DataView(buffer);
 let end=-1;
 for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--){if(dv.getUint32(p,true)===0x06054b50&&p+22+dv.getUint16(p+20,true)===bytes.length){end=p;break;}}
 if(end<0)throw Error("Diretório ZIP não encontrado.");
 const count=dv.getUint16(end+10,true),size=dv.getUint32(end+12,true),start=dv.getUint32(end+16,true);
 if(dv.getUint16(end+4,true)||dv.getUint16(end+6,true)||dv.getUint16(end+8,true)!==count||!count||count>1000||start+size!==end)throw Error("ZIP dividido, ZIP64 ou estrutura inválida.");
 type Entry={offset:number;compressed:number;length:number;crc:number;method:number;flags:number};
 const entries=new Map<string,Entry>();let p=start,total=0;
 for(let i=0;i<count;i++){
  if(p+46>end||dv.getUint32(p,true)!==0x02014b50)throw Error("Diretório ZIP inválido.");
  const flags=dv.getUint16(p+8,true),method=dv.getUint16(p+10,true),crc=dv.getUint32(p+16,true),compressed=dv.getUint32(p+20,true),length=dv.getUint32(p+24,true),n=dv.getUint16(p+28,true),extra=dv.getUint16(p+30,true),comment=dv.getUint16(p+32,true),offset=dv.getUint32(p+42,true);
  if(p+46+n+extra+comment>end||!n||(flags&1)||![0,8].includes(method)||length>limit||(total+=length)>150*1024*1024)throw Error("ZIP inválido, criptografado ou muito grande.");
  const name=utf8.decode(bytes.subarray(p+46,p+46+n));p+=46+n+extra+comment;
  if(name.startsWith("/")||name.includes("\\")||name.split("/").includes("..")||entries.has(name))throw Error("Caminho inválido ou duplicado no ZIP.");
  entries.set(name,{offset,compressed,length,crc,method,flags});
 }
 if(p!==end)throw Error("Diretório ZIP inconsistente.");
 async function read(name:string,max:number):Promise<Uint8Array>{
  const e=entries.get(name);if(!e||e.length>max)throw Error("Arquivo ausente ou muito grande: "+name);
  const o=e.offset;
  if(o+30>start||dv.getUint32(o,true)!==0x04034b50||dv.getUint16(o+8,true)!==e.method||dv.getUint16(o+6,true)!==e.flags)throw Error("Entrada ZIP inválida.");
  const n=dv.getUint16(o+26,true),x=dv.getUint16(o+28,true),s=o+30+n+x;
  if(s+e.compressed>start||utf8.decode(bytes.subarray(o+30,o+30+n))!==name)throw Error("Entrada ZIP inconsistente.");
  const compressed=bytes.slice(s,s+e.compressed);
  let result:Uint8Array;
  if(e.method===0){result=compressed;}
  else{
   const reader=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
   result=new Uint8Array(e.length);let at=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;if(at+value.byteLength>result.length)throw Error("Tamanho descompactado inválido.");result.set(value,at);at+=value.byteLength;}if(at!==result.length)throw Error("Entrada truncada.");}
   finally{await reader.cancel().catch(()=>{});}
  }
  if(result.length!==e.length||crc32(result)!==e.crc)throw Error("Falha de integridade: "+name);
  return result;
 }
 const parsed:unknown=JSON.parse(utf8.decode(await read("questoes.json",4*1024*1024)));
 if((parsed as {formato_visual?:unknown})?.formato_visual!=="apoio-seletivo-v1")throw Error("Este ZIP usa imagens integrais antigas. Utilize um pacote de apoio seletivo (apoio-seletivo-v1), sem capturas completas da prova.");
 const raw=(parsed as {questoes?:unknown})?.questoes;
 if(!Array.isArray(raw)||raw.length<1||raw.length>100)throw Error("O pacote deve conter de 1 a 100 questões.");
 const ids=new Set<string>(),records:ZipQuestion[]=[];let excludedAnnulled=0;const officialAnnulled:number[]=[];
 for(const r of raw){
  if(!r||typeof r!=="object")throw Error("Questão inválida.");
  if(r.anulada===true||r.annulled===true||["true","sim","1","anulada","anulado"].includes(key(String(r.anulada??r.annulled??"")))||["x","anulada","anulado","anulacao","cancelada"].includes(key(String(r.gabarito??"")))){excludedAnnulled++;if(Number.isInteger(Number(r.numero))&&Number(r.numero)>0)officialAnnulled.push(Number(r.numero));continue;}
  const id=text(r.id,120,"identificador"),numero=Number(r.numero);
  if(ids.has(id)||!Number.isInteger(numero)||numero<=0)throw Error("Identificador duplicado ou número inválido: "+id);ids.add(id);
  const ano=Number(r.ano);if(!Number.isInteger(ano)||ano<1900||ano>2100)throw Error("Ano inválido: "+id);
  if(key(text(r.prova,160,"prova"))==="enem"){
   const m=/^ENEM-(\d{4})-D([12])-([A-Z]+)-(\d+)$/i.exec(id);
   const origin=key(text(r.origem,420,"origem"));
   if(!m||Number(m[1])!==ano||Number(m[4])!==numero||key(text(r.banca,140,"banca"))!=="inep"||!origin.includes(String(ano))||!new RegExp("\\b"+m[2]+"[oº°]?\\s*dia\\b").test(origin)||!origin.includes("caderno")||!origin.includes(key(m[3])))throw Error("Ano, dia, caderno, cor ou número divergente: "+id);
  }
  const gabarito=text(r.gabarito,1,"gabarito").toUpperCase();if(!letters.includes(gabarito))throw Error("Gabarito inválido: "+id);
  if(!r.alternativas||typeof r.alternativas!=="object")throw Error("Alternativas ausentes: "+id);
  const alternativas=Object.fromEntries(letters.map(a=>[a,text(r.alternativas[a],5000,"alternativa "+a)]));
  if(r.imagem_questao||r.imagem_enunciado)throw Error("O pacote contém captura integral ou de enunciado: "+id);
  const imagem_apoio=r.imagem_apoio===null?null:text(r.imagem_apoio,200,"imagem de apoio");
  if(imagem_apoio){if(!/^apoio\/[a-zA-Z0-9_-]+\.png$/.test(imagem_apoio))throw Error("Imagem fora da pasta apoio: "+id);
   const img=entries.get(imagem_apoio);if(!img||img.length<8||img.length>2097152)throw Error("Imagem de apoio ausente ou acima de 2 MB: "+id);}

  const dificuldade=key(text(r.dificuldade,20,"dificuldade"));if(!["facil","media","medio","dificil","easy","medium","hard"].includes(dificuldade))throw Error("Dificuldade inválida: "+id);
  records.push({id,numero,ano,gabarito,alternativas,imagem_apoio,dificuldade,disciplina:text(r.disciplina,140,"disciplina"),assunto:text(r.assunto,140,"assunto"),subassunto:text(r.subassunto,140,"subassunto"),enunciado:text(r.enunciado,16000,"enunciado"),resolucao:text(r.resolucao,15000,"resolução"),banca:text(r.banca,140,"banca"),prova:text(r.prova,160,"prova"),origem:text(r.origem,420,"origem"),habilidade:typeof r.habilidade==="string"?r.habilidade.slice(0,400):undefined,conteudos_secundarios:Array.isArray(r.conteudos_secundarios)?r.conteudos_secundarios.filter((x:unknown):x is string=>typeof x==="string").slice(0,10).map((x:string)=>x.slice(0,140)):undefined});
 }
 async function image(q:ZipQuestion){if(!q.imagem_apoio)throw Error("Questão sem imagem de apoio.");const b=await read(q.imagem_apoio,2097152);if(![137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v))throw Error("PNG inválido: "+q.id);return b;}
 // Verify every referenced PNG up front, before enabling the import.
 for(const r of records)if(r.imagem_apoio)await image(r);
 if(!records.length)throw Error("O pacote não contém questões válidas para o banco: "+excludedAnnulled+" anuladas excluídas.");
 return {records,image,excludedAnnulled,officialAnnulled,simulado:(parsed as {simulado?:{primeira_questao?:number;ultima_questao?:number;anuladas?:number[];idioma?:"common"|"en"|"es";titulo?:string}}).simulado};
}
export function zipDraft(q:ZipQuestion,catalog:Catalog,rights_note:string,source_kind:"authorized"|"licensed"):Draft{
 const subject=catalog.subjects.find(s=>key(s.name)===key(q.disciplina));
 if(!subject)throw Error("Disciplina não encontrada: "+q.disciplina+". Cadastre-a no catálogo antes de importar.");
 const topic=catalog.topics.find(t=>t.subject_id===subject.id&&key(t.name)===key(q.assunto)&&key(t.subtopic)===key(q.subassunto));
 const map:Record<string,Draft["difficulty"]>={facil:"easy",media:"medium",medio:"medium",dificil:"hard",easy:"easy",medium:"medium",hard:"hard"};
 const explanation=[q.resolucao,q.habilidade?"Habilidade pedagógica: "+q.habilidade:"",q.conteudos_secundarios?.length?"Conteúdos secundários: "+q.conteudos_secundarios.join("; "):""].filter(Boolean).join("\n\n");
 return {subject_id:subject.id,topic_id:topic?.id??null,topic_suggestion:q.assunto,subtopic_suggestion:q.subassunto,kind:"multiple",difficulty:map[q.dificuldade]??"unknown",stem:q.enunciado,options:letters.map(a=>q.alternativas[a]),correct_index:letters.indexOf(q.gabarito),explanation,annulled:false,board:q.banca,exam_name:q.prova,exam_year:q.ano,source_kind,source_reference:q.origem+" · "+q.id,rights_note,requires_image:!!q.imagem_apoio,media_path:null};
}
