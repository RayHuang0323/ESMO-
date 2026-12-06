// rv2 (2026-12-06): MOBA browser flows for the Hero Revive v2 candidate, generated from the Foundation flows (same steps) like the MFR r2 generator.
// MFR F2 MOBA browser flows, generated from the Foundation flows (same steps) + v29 checks (adapted from the TDR generator).
//  moba-v30-desktop / moba-v30-390 : dist-v30 (isolated preview, mobaHeroReviveV30 on; B/D already released = on) ⇒ career.v30 / moba-sim.v30; AI coach; 團隊決策回顧
//  moba-prod-desktop: dist-prod (production build of this tree; v30 flag off) ⇒ career.v20, B/D on, no preview hook
import fs from "node:fs";
const SRC = "C:/Users/ifikn/esmo-measure/foundation-integration/final";
const OUT = "C:/Users/ifikn/esmo-measure/rv2/g0";
const WT = "D:/OneDrive/文件/GitHub/ESMO/.sprints/moba-hero-revive-v2";
const VARIANTS = [
  { name: "moba-v30-desktop", from: "moba-ui-desktop.mjs", port: 5653, v29: true },
  { name: "moba-v30-390", from: "moba-ui-390.mjs", port: 5653, v29: true },
  { name: "moba-prod-desktop", from: "moba-ui-desktop.mjs", port: 5676, v29: false, prod: true },
];
const once = (s, a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(`expected 1 × ${a.slice(0, 80)} found ${n}`); return s.replace(a, b); };
for (const v of VARIANTS) {
  let s = fs.readFileSync(`${SRC}/${v.from}`, "utf8");
  s = s.split("D:/OneDrive/文件/GitHub/ESMO/.sprints/moba-foundation-recovery/").join(WT + "/");
  s = once(s, `const root='C:/Users/ifikn/esmo-measure/foundation-integration/final/${v.from.replace(".mjs", "")}'`, `const root='${OUT}/${v.name}'`);
  s = once(s, "app='http://127.0.0.1:5675/ESMO-/'", `app='http://127.0.0.1:${v.port}/ESMO-/'`);
  s = once(s, "name:'Integrated normal MOBA match replay CS switch'", `name:'rv2 ${v.name}: tactic coach, MOBA match, post-match review, replay, CS switch'`);
  //  tactic screen (the button 「開始載入」 is its next action): the AI coach panel
  s = once(s, "await byText('開始載入');",
    "evidence.coach=await chrome.evaluate(`const p=document.querySelector('[data-testid=\"coach-advice\"]');if(!p)return null;p.scrollIntoView({block:'center'});const r=p.getBoundingClientRect();return {text:p.innerText.slice(0,1500),lines:[...p.querySelectorAll('[data-testid^=\"coach-advice-line-\"]')].map(n=>n.dataset.testid),picks:[...p.querySelectorAll('[data-testid^=\"coach-advice-pick-\"]')].map(n=>n.dataset.testid),w:r.width,overflow:p.scrollWidth>p.clientWidth+1,vw:innerWidth};`);" +
    (true /* B/D are released: coach + review must show on every variant */
      ? "ck('戰術頁「AI 教練」出現：至少 1 個推薦戰術、含免責句、沒有勝率字樣',!!evidence.coach&&evidence.coach.picks.length>0&&evidence.coach.lines.includes('coach-advice-line-disclaimer')&&!/勝率|%/.test(evidence.coach.text));ck('AI 教練面板不超出畫面寬度',!!evidence.coach&&!evidence.coach.overflow&&evidence.coach.w<=evidence.coach.vw);" +
        "if(evidence.coach&&evidence.coach.picks.length){const pick=evidence.coach.picks[evidence.coach.picks.length-1];await native('[data-testid=\"'+pick+'\"]');await sleep(400);evidence.coachPick={pick,selected:await chrome.evaluate(`const id=${JSON.stringify(pick.replace('coach-advice-pick-',''))};const c=document.querySelector('[data-tactic-card=\"'+id+'\"]');return c?getComputedStyle(c).borderColor:null;`)};}await shot('coach-advice');"
      : "ck('旗標關閉：戰術頁沒有 AI 教練面板',evidence.coach===null);") +
    "await byText('開始載入');");
  s = once(s, "await shot('integrated-moba-battle');",
    "await shot('integrated-moba-battle');" + (v.v29
      ? "evidence.live=await chrome.evaluate(`return window.__esmoC1?.liveState?.()||null;`);ck('隔離預覽的實際對局＝career.v30／moba-sim.v30',evidence.live?.rulesetId==='career.v30'&&evidence.live?.simVersion==='moba-sim.v30');"
      : "evidence.hook=await chrome.evaluate(`return typeof window.__esmoC1;`);ck('正式 build 沒有預覽 hook',evidence.hook==='undefined');"));
  s = once(s, "await shot('integrated-moba-result');",
    "await shot('integrated-moba-result');" +
    "evidence.review=await chrome.evaluate(`const p=document.querySelector('[data-testid=\"team-review\"]');const o=document.querySelector('[data-testid=\"tactic-exec-opponent\"]');if(!p)return {panel:null,opp:o?o.innerText:null};p.scrollIntoView({block:'center'});const r=p.getBoundingClientRect();return {panel:{text:p.innerText.slice(0,2000),rows:[...p.querySelectorAll('[data-testid^=\"team-review-row-\"]')].map(n=>n.dataset.testid),notes:[...p.querySelectorAll('[data-testid^=\"team-review-note-\"]')].map(n=>n.dataset.testid),w:r.width,overflow:p.scrollWidth>p.clientWidth+1,vw:innerWidth},opp:o?o.innerText:null};`);" +
    (true /* B/D are released: coach + review must show on every variant */
      ? "ck('賽後「團隊決策回顧」出現：7 列＋至少 1 則教練說明、沒有勝率字樣',!!evidence.review.panel&&evidence.review.panel.rows.length===7&&evidence.review.panel.notes.length>0&&!/勝率|%/.test(evidence.review.panel.text));ck('回顧面板不超出畫面寬度',!!evidence.review.panel&&!evidence.review.panel.overflow&&evidence.review.panel.w<=evidence.review.panel.vw);await shot('team-review');"
      : "ck('旗標關閉：沒有團隊決策回顧',evidence.review.panel===null);") +
    "ck('對手戰術不再一律顯示「標準（預設）」',evidence.review.opp==null||!/標準（預設）/.test(evidence.review.opp));");
  fs.writeFileSync(`${OUT}/${v.name}.mjs`, s);
  fs.mkdirSync(`${OUT}/${v.name}`, { recursive: true });
  console.log("wrote", v.name);
}
