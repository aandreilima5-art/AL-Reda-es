import type {Draft,Catalog} from "./types";
// RFC-style quoted cells (including escaped double quotes/newline), UTF-8 BOM,
// Excel's semicolon-separated export, and comma-separated CSV.
export function parseCsv(raw:string):string[][]{
 const text=raw.replace(/^\uFEFF/,"").replace(/\r\n/g,"\n");
 if(!text.trim())throw new Error("A planilha está vazia.");
 let quotes=false,commas=0,semis=0;
 for(const c of text){if(c==='"')quotes=!quotes;else if(!quotes){if(c==="\n")break;if(c===";")semis++;if(c===",")commas++;}}
 const delimiter=semis>commas?";":",";
 const rows:string[][]=[];let row:string[]=[],cell="",quoted=false;
 for(let i=0;i<text.length;i++){const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){cell+='"';i++;}else if(quoted){quoted=false;}else if(!cell){quoted=true;}else{cell+='"';}}
  else if(!quoted&&(c===delimiter||c==="\n")){row.push(cell.trim());cell="";if(c==="\n"){if(row.some(Boolean))rows.push(row);row=[];}}
  else cell+=c;
 }
 if(quoted)throw new Error("Há aspas não fechadas no CSV.");
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 return rows;
}
const key=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
export function csvDrafts(raw:string,catalog:Catalog,base:Pick<Draft,"subject_id"|"source_kind"|"source_reference"|"rights_note">):Draft[]{
 const [headers,...rows]=parseCsv(raw);const index=new Map(headers.map((h,i)=>[key(h),i]));
 if(!index.has("enunciado"))throw new Error("Use o modelo CSV. A coluna enunciado é obrigatória.");
 if(rows.length<1||rows.length>100)throw new Error("Envie entre 1 e 100 linhas de questões por arquivo.");
 return rows.map((r,n)=>{
  const get=(h:string)=>r[index.get(h)??-1]||"";
  const subjectName=get("disciplina"),subject=subjectName?catalog.subjects.find(s=>key(s.name)===key(subjectName)):catalog.subjects.find(s=>s.id===base.subject_id);
  if(!subject)throw new Error("Linha "+(n+2)+": disciplina não encontrada no catálogo. Confira o nome.");
  const topicName=get("assunto"),subtopic=get("subassunto");
  const topic=catalog.topics.find(t=>t.subject_id===subject.id&&key(t.name)===key(topicName)&&key(t.subtopic)===key(subtopic));
  const rawKind=key(get("tipo")),type=rawKind==="certo_errado"||rawKind==="true_false"||rawKind==="certo ou errado"?"true_false":rawKind==="discursiva"||rawKind==="discursive"?"discursive":"multiple";
  const difficultyMap:Record<string,Draft["difficulty"]>={facil:"easy",media:"medium",medio:"medium",dificil:"hard",easy:"easy",medium:"medium",hard:"hard"};
  const options=type==="true_false"?["Certo","Errado"]:type==="discursive"?[]:["a","b","c","d","e","f"].map(get).filter(Boolean);
  // Do not silently shift a letter when an intermediate alternative is omitted.
  if(type==="multiple"){const original=["a","b","c","d","e","f"].map(get);if(original.slice(0,options.length).some(x=>!x))throw new Error("Linha "+(n+2)+": não deixe alternativas intermediárias em branco.");}
  const answer=key(get("gabarito"));
  const idx=type==="discursive"||!answer||answer==="anulada"?null:type==="true_false"?(["c","certo","a"].includes(answer)?0:["e","errado","b"].includes(answer)?1:-1):/^[a-f]$/.test(answer)?answer.charCodeAt(0)-97:-1;
  if(idx!==null&&(idx<0||idx>=options.length))throw new Error("Linha "+(n+2)+": gabarito inválido.");
  const year=get("ano")?Number(get("ano")):null;
  if(year!==null&&(!Number.isInteger(year)||year<1900||year>2100))throw new Error("Linha "+(n+2)+": ano inválido.");
  return {...base,subject_id:subject.id,topic_id:topic?.id||null,topic_suggestion:topicName,subtopic_suggestion:subtopic,kind:type,difficulty:difficultyMap[key(get("dificuldade"))]||"unknown",stem:get("enunciado"),options,correct_index:idx,explanation:get("resolucao"),annulled:answer==="anulada"||["sim","true","1"].includes(key(get("anulada"))),board:get("banca"),exam_name:get("prova"),exam_year:year,requires_image:["sim","true","1"].includes(key(get("imagem_necessaria"))),media_path:null,source_reference:get("origem")||base.source_reference,rights_note:get("autorizacao")||base.rights_note};
 });
}
export const csvTemplate="disciplina;assunto;subassunto;tipo;dificuldade;enunciado;a;b;c;d;e;f;gabarito;resolucao;banca;prova;ano;anulada;imagem_necessaria;origem;autorizacao\r\nMatemática;Porcentagem;Descontos;multipla;media;Quanto é 20% de 100?;10;20;30;40;;;B;20% de 100 é 20.;;;;nao;nao;Autoria da equipe;\r\n";
