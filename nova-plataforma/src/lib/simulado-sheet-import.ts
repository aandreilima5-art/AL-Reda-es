export type SheetPosition = {number:number;annulled:boolean};

export function sheetPrompt(positions:SheetPosition[],alternatives:string) {
  return [
    "Transcreva as marcações do cartão-resposta ANEXADO, não resolva as questões e não use o gabarito oficial.",
    "Apenas leia o que o aluno marcou. Não invente ou complete respostas por suposição.",
    "Numeração original esperada: "+positions.map(p=>p.number).join(", ")+".",
    "Alternativas permitidas: "+[...alternatives].join(", ")+". Use '-' se o campo estiver claramente em branco. Use '?' se estiver ilegível, cortado, ambíguo ou com múltiplas marcações (não adivinhe).",
    "Questões oficialmente anuladas: "+(positions.filter(p=>p.annulled).map(p=>p.number).join(", ")||"nenhuma")+". Use 'X' somente nessas questões.",
    "Retorne exclusivamente um array JSON válido com exatamente "+positions.length+" objetos, um para cada número acima, sem Markdown ou explicações.",
    'Formato: [{"number":'+(positions[0]?.number??1)+',"answer":"?"}]. Preencha TODOS os números solicitados com a leitura real. Não inclua nomes nem dados pessoais.'
  ].join("\n");
}

export function parseSheetAnswers(raw:string,positions:SheetPosition[],alternatives:string):string[] {
  if(raw.length>100000)throw new Error("Resposta muito grande.");
  const input=raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"");
  let data:unknown;
  try{data=JSON.parse(input);}catch{throw new Error("JSON inválido. Copie somente o array de respostas fornecido pela IA.");}
  if(!Array.isArray(data)||data.length!==positions.length)throw new Error("A resposta deve conter exatamente "+positions.length+" questões, incluindo as anuladas.");
  const expected=new Map(positions.map(p=>[p.number,p]));
  const found=new Map<number,string>();
  for(const row of data){
    if(!row||typeof row!=="object"||!Number.isInteger(row.number)||!expected.has(row.number)||found.has(row.number))throw new Error("Numeração inexistente, repetida ou inválida. Confira a prova e o caderno.");
    if(typeof row.answer!=="string")throw new Error("Resposta ausente na questão "+row.number+".");
    const a=row.answer.trim().toUpperCase(),p=expected.get(row.number)!;
    if(![...alternatives,"-","?",...(p.annulled?["X"]:[])].includes(a))throw new Error("Alternativa inválida na questão "+row.number+".");
    found.set(row.number,p.annulled?"-":a);
  }
  return positions.map(p=>found.get(p.number)!);
}
