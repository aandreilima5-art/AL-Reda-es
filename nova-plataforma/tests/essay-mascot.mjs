import assert from "node:assert/strict";
import {readFileSync,statSync} from "node:fs";
import sharp from "sharp";
import {essayAura,essayEvolution,auraThresholds,auraColors,DEFAULT_AURA_THRESHOLDS,DEFAULT_AURA_COLORS} from "../src/lib/essay-streak.ts";
assert.deepEqual([0,1,2,3,4,7,8,11,12,19,20,100].map(n=>essayAura(n,undefined,undefined).index),[0,0,1,1,2,2,3,3,4,4,5,5]);
assert.equal(essayAura(0,undefined,undefined).color,null);
assert.equal(essayAura(8,undefined,undefined).color,DEFAULT_AURA_COLORS[2]);
assert.equal(essayAura(3,[1,2,3,4,5],["#113344","#223355","#334466","#445577","#556688"]).color,"#334466");
assert.deepEqual(auraThresholds([1,1,3,4,5]),[...DEFAULT_AURA_THRESHOLDS]);
assert.deepEqual(auraColors(["not-a-color"]),[...DEFAULT_AURA_COLORS]);
assert.equal(essayEvolution(10,null).index,3);
for(let i=0;i<6;i++){
 const path=new URL("../public/mascotes/estagio-"+i+".webp",import.meta.url),meta=await sharp(readFileSync(path)).metadata();
 assert.equal(meta.width,320);assert.equal(meta.height,320);assert.equal(meta.hasAlpha,true);assert.ok(statSync(path).size<45000);
}
const dashboard=readFileSync(new URL("../src/app/student/dashboard-view.tsx",import.meta.url),"utf8");
assert.match(dashboard,/<EssayStreakCard data=\{props\.essayStreak\|\|null\} compact linked\/>/);
assert.match(dashboard,/data-rsa-page-title="student-welcome"/);
assert.match(dashboard,/rsa-student-welcome-grid/);
const streakCard=readFileSync(new URL("../src/components/essay-streak-card.tsx",import.meta.url),"utf8");
assert.match(streakCard,/data-rsa-page-title=\{compact\?"student-streak":undefined\}/);
assert.match(streakCard,/href="\/student\/redacoes"/);
const tiles=readFileSync(new URL("../src/styles/page-titles.css",import.meta.url),"utf8");
assert.match(tiles,/\.rsa-student-welcome-grid\s*\{[^}]*align-items:stretch/);
assert.match(tiles,/@container \(min-width:600px\)/);
assert.match(tiles,/\[data-rsa-page-title="student-streak"\]\s*\{[^}]*height:100%/);

const art=readFileSync(new URL("../src/components/essay-mascot.tsx",import.meta.url),"utf8");
const css=readFileSync(new URL("../src/components/essay-mascot.module.css",import.meta.url),"utf8");
assert.match(art,/IntersectionObserver/);assert.match(art,/visibilitychange/);
assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/mascot-blink/);
console.log("PASS: six transparent optimized stages, aura thresholds and colors, separate evolution, compact card, motion controls");
