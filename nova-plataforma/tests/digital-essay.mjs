import assert from "node:assert/strict";
import {validateDigitalFeedback,criterionColors,markDistance,pathForAudio,readDigitalFeedback,MAX_MARKS} from "../src/lib/digital-essay.ts";
const criteria=[{id:"c2",title:"Coerência",description:null,max_score:200,sort_order:2},{id:"c1",title:"Gramática",description:null,max_score:200,sort_order:1}];
const source={kind:"text",text:"Original preservado"};
const stroke={id:"stroke-1",page:1,criterionId:"c1",kind:"pen",points:[[.1,.1],[.2,.2]]};
const comment={id:"comment-1",page:2,criterionId:"c2",kind:"comment",point:[.4,.5],text:" Revisar argumento. "};
const data=validateDigitalFeedback(JSON.stringify({marks:[stroke,comment],criterionFeedback:{c2:" Ótimo. "},source:{kind:"text",text:"Não confiar neste texto"}}),criteria,source);
assert.deepEqual(data.source,source);
assert.equal(data.criterionFeedback.c2,"Ótimo.");
assert.equal(data.marks[1].text,"Revisar argumento.");
assert.notEqual(data.colors.c1,data.colors.c2);
assert.deepEqual(data.colors,criterionColors([...criteria].reverse()));
assert.equal(readDigitalFeedback(data).version,1);
assert.equal(readDigitalFeedback({version:2}),null);
assert.equal(markDistance(stroke,[.15,.15],1000,1000)<1e-6,true);
for (const altered of [
 {...stroke,criterionId:"not-authorized"},
 {...stroke,page:0},
 {...stroke,points:[[1.1,.5]]},
 {...comment,text:""},
])assert.throws(()=>validateDigitalFeedback(JSON.stringify({marks:[altered],criterionFeedback:{}}),criteria,source));
assert.throws(()=>validateDigitalFeedback(JSON.stringify({marks:[stroke,stroke],criterionFeedback:{}}),criteria,source));
assert.throws(()=>validateDigitalFeedback(JSON.stringify({marks:[],criterionFeedback:{notAuthorized:"test"}}),criteria,source));
assert.throws(()=>validateDigitalFeedback(JSON.stringify({marks:Array.from({length:MAX_MARKS+1},(_,i)=>({...stroke,id:String(i)})),criterionFeedback:{}}),criteria,source));
assert.equal(pathForAudio("a","b","a/b/12345678-1234-1234-1234-123456789abc.webm"),true);
assert.equal(pathForAudio("a","b","other/b/12345678-1234-1234-1234-123456789abc.webm"),false);
console.log("Digital essay unit tests: source snapshot, stable colors, validated marks, limits and audio scope passed.");
