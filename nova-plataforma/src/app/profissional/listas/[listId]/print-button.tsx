"use client";
export default function PrintButton(){return <button className="rsa-action rounded-xl px-4 py-3 font-semibold print:hidden" onClick={()=>window.print()}>Imprimir / salvar PDF</button>}
