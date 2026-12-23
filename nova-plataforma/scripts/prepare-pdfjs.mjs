import { mkdir, copyFile, cp, readFile } from "node:fs/promises";
import { join } from "node:path";
// Serve PDF.js as a native browser ES module. Bundling its already-built legacy
// module into Next's client chunks can conflict with Webpack's export runtime.
const source=join(process.cwd(),"node_modules","pdfjs-dist");
const version=JSON.parse(await readFile(join(source,"package.json"),"utf8")).version;
const dest=join(process.cwd(),"public","pdfjs",version);
await mkdir(dest,{recursive:true});
for(const name of ["pdf.min.mjs","pdf.worker.min.mjs"]){
 await copyFile(join(source,"legacy","build",name),join(dest,name));
}
for(const dir of ["cmaps","standard_fonts","wasm"]){await cp(join(source,dir),join(dest,dir),{recursive:true,force:true});}
await copyFile(join(source,"LICENSE"),join(dest,"LICENSE"));
console.log("PDF.js browser assets ready:",version);
