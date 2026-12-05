#!/usr/bin/env node
// ============================================================================
//  tools/mfr/mfr_report.mjs — MOBA Modular Feature Recovery closing report (self-contained HTML, zh-TW). Adapted from tools/tdr/td_report.mjs @ 57994c3d.
//  Inputs: --input=<report_input.json> (hand-written: per-line verdicts, SHAs, gate tables, risks, Owner decisions, links) and the judge JSON it
//  names (formal F1). Every number on the page comes from those files; the page computes nothing new.
//  Chart: one row per gate = its 95% CI (2px line), point (8px dot, status colour + icon + label), the margin (dashed) and the null (thin).
//  Each row has its own scale (gates have different units ⇒ small multiples, never a shared axis). The table beside it carries every number.
//    node tools/mfr/mfr_report.mjs --input=<json> --out=<html>
// ============================================================================
import fs from "node:fs";

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const IN = JSON.parse(fs.readFileSync(arg("input"), "utf8"));
const J = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const f = (x, d = 3) => (Number.isFinite(x) ? x.toFixed(d) : "—");
const STATUS = {
  good: { c: "#0aac23", icon: "✔", label: "通過" },
  warn: { c: "#fbb315", icon: "▲", label: "未定" },
  bad: { c: "#dc3c3d", icon: "✖", label: "未通過" },
  na: { c: "#8a8a8a", icon: "—", label: "只報告" },
};
const GOOD = ["IMPROVED", "NI", "PASS", "GO", "ELIGIBLE", "DONE"], BAD = ["WORSE", "FAIL", "NO-GO", "NOT_ELIGIBLE"];
const NA = ["REPORT", "NOT_APPLICABLE", "NOT_RUN", "NO_DATA", "KNOWN_RED"];
const tone = (v) => (GOOD.includes(v) ? "good" : BAD.includes(v) ? "bad" : NA.includes(v) ? "na" : "warn");
const badge = (v, text = null) => { const s = STATUS[tone(v)]; return `<span class="badge" style="--c:${s.c}"><b aria-hidden="true">${s.icon}</b>${esc(text ?? v)}</span>`; };

/** one gate row: CI + point + thresholds, own scale */
function ciRow(g) {
  if (!Number.isFinite(g.point) || g.lo == null) return "";
  const G = g.gate ?? {};
  const refs = [g.lo, g.hi, g.point];
  const lines = [];
  if (G.kind === "improve") { lines.push({ v: G.null, k: "null", t: `無差異 ${G.null}` }); lines.push({ v: G.mmi, k: "margin", t: `門檻 ${G.mmi}` }); }
  else if (G.kind === "ni_lo" || G.kind === "ni_hi") { lines.push({ v: G.margin, k: "margin", t: `邊際 ${G.margin}` }); lines.push({ v: 0, k: "null", t: "無差異 0" }); }
  else if (G.kind === "ni_band") { lines.push({ v: G.lo, k: "margin", t: `${G.lo}` }); lines.push({ v: G.hi, k: "margin", t: `${G.hi}` }); lines.push({ v: G.center ?? 0, k: "null", t: `無差異 ${G.center ?? 0}` }); }
  else if (G.kind === "min") { lines.push({ v: G.point, k: "margin", t: `點 ≥ ${G.point}` }); lines.push({ v: G.lo, k: "margin", t: `下界 > ${G.lo}` }); }
  else if (G.kind === "report" && G.demoted == null) lines.push({ v: 0, k: "null", t: "0" });
  for (const l of lines) refs.push(l.v);
  let lo = Math.min(...refs), hi = Math.max(...refs); const pad = (hi - lo) * 0.12 || 0.1; lo -= pad; hi += pad;
  const W = 340, H = 36, X = (v) => 10 + ((v - lo) / (hi - lo)) * (W - 20);
  const s = STATUS[tone(g.verdict)];
  const tip = `${g.id}：點估計 ${f(g.point)}，95% CI [${f(g.lo)}, ${f(g.hi)}]，n=${g.n} seeds，${g.verdict}`;
  return `<svg class="ci" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(tip)}"><title>${esc(tip)}</title>
    ${lines.map((l) => `<line x1="${X(l.v)}" x2="${X(l.v)}" y1="4" y2="${H - 11}" class="${l.k}"/><text x="${X(l.v)}" y="${H - 1}" class="ref">${esc(l.t)}</text>`).join("")}
    <line x1="${X(g.lo)}" x2="${X(g.hi)}" y1="14" y2="14" class="bar"/>
    <circle cx="${X(g.point)}" cy="14" r="5" fill="${s.c}" stroke="#fff" stroke-width="2"/></svg>`;
}

function gateTable(res, ids, title) {
  const rows = ids.map((id) => res.gates.find((g) => g.id === id)).filter(Boolean);
  const vText = (g) => (g.gate?.demoted ? "只報告（事前降級）" : g.verdict === "REPORT" ? "只報告" : g.verdict);
  return `<h3>${esc(title)}</h3><div class="tbl"><table><thead><tr><th>Gate</th><th>比較</th><th>n seeds</th><th>點估計</th><th>95% CI</th><th>判定</th><th>圖（各列自己的刻度）</th><th>說明</th></tr></thead><tbody>
  ${rows.map((g) => `<tr><td><b>${esc(g.id)}</b></td><td>${esc(Array.isArray(g.arms) ? g.arms.join("→") : g.arms)}</td><td>${g.n ?? "—"}</td><td>${f(g.point)}</td><td>${g.lo == null ? "—" : `[${f(g.lo)}, ${f(g.hi)}]`}</td><td>${badge(g.gate?.demoted ? "REPORT" : g.verdict, vText(g))}</td><td>${ciRow(g)}</td><td>${esc(IN.gateNotes?.[g.id] ?? g.note ?? "")}</td></tr>`).join("")}
  </tbody></table></div>`;
}
const simpleTable = (head, rows) => `<div class="tbl"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;

const F1 = IN.judge?.f1 ? J(IN.judge.f1) : null;
const pct = (x) => (Number.isFinite(x) ? (x * 100).toFixed(1) + "%" : "—");
const k3Rows = F1 ? Object.entries(F1.k3 ?? {}).map(([hero, k]) => [esc(IN.heroNames?.[hero] ?? hero), String(k.casts), pct(k.cdReset), pct(k.cdResetR), pct(k.rWithin10), pct(k.negStatus), pct(k.diedWithin10), pct(k.revivedAgainWithin30)]) : [];

const html = `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>MOBA Modular Feature Recovery — 結案報告</title>
<style>
:root{--ink:#1d1d1f;--ink2:#5b5b60;--line:#e4e4e7;--bg:#f6f6f8;--card:#fff}
*{box-sizing:border-box}body{margin:0;font:15px/1.6 system-ui,"Noto Sans TC","Microsoft JhengHei",sans-serif;color:var(--ink);background:var(--bg)}
main{max-width:1180px;margin:0 auto;padding:28px 20px 60px}
h1{font-size:26px;margin:0 0 4px}h2{font-size:20px;margin:34px 0 10px;padding-top:8px;border-top:1px solid var(--line)}h3{font-size:16px;margin:20px 0 8px}
.sub{color:var(--ink2);margin:0 0 18px}
.hero{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin:18px 0}
.tile{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 16px;border-left:6px solid var(--c,#c9c9cf)}
.tile .k{color:var(--ink2);font-size:12.5px}.tile .v{font-size:22px;font-weight:800;margin-top:2px}.tile .d{font-size:12.5px;color:var(--ink2)}
.badge{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:700;padding:1px 8px;border-radius:99px;border:1.5px solid var(--c);color:var(--ink);white-space:nowrap}
.badge b{color:var(--c)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 18px;margin:10px 0}
.tbl{overflow-x:auto}table{border-collapse:collapse;width:100%;background:var(--card);font-size:13.5px}
th,td{border-bottom:1px solid var(--line);padding:7px 9px;text-align:left;vertical-align:middle}th{background:#fafafa;font-weight:700;color:var(--ink2);font-size:12.5px}
svg.ci .bar{stroke:#3a3a40;stroke-width:2;stroke-linecap:round}svg.ci .margin{stroke:#9a9aa0;stroke-dasharray:3 3;stroke-width:1}svg.ci .null{stroke:#c9c9cf;stroke-width:1}
svg.ci .ref{font-size:9px;fill:#6b6b70;text-anchor:middle}
code{background:#f0f0f3;padding:1px 5px;border-radius:4px;font-size:12.5px}.path{font-family:ui-monospace,Consolas,monospace;font-size:12.5px;word-break:break-all}
ul,ol{margin:6px 0 6px 20px;padding:0}li{margin:3px 0}
@media (max-width:640px){main{padding:18px 12px}.tile .v{font-size:19px}}
</style></head><body><main>
<h1>MOBA Modular Feature Recovery　結案報告</h1>
<p class="sub">${esc(IN.date)}・候選 <code>${esc(IN.sha.final)}</code>（F0 <code>${esc(IN.sha.f0)}</code>）・本機，未 push、未部署、正式旗標全部關閉</p>
<div class="hero">${(IN.lines ?? []).map((l) => { const s = STATUS[tone(l.verdict)]; return `<div class="tile" style="--c:${s.c}"><div class="k">${esc(l.k)}</div><div class="v" style="color:${s.c}">${s.icon} ${esc(l.verdictText ?? l.verdict)}</div><div class="d">${esc(l.d)}</div></div>`; }).join("")}</div>
<div class="card"><b>一句話：</b>${esc(IN.summary)}</div>

<h2>1. 玩家實際會看到的改善（旗標打開之後）</h2>
<ul>${(IN.improvements ?? []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>

${(IN.sections ?? []).map((sec) => `<h2>${esc(sec.title)}</h2>
${sec.intro ? `<div class="card">${esc(sec.intro)}</div>` : ""}
${F1 ? (sec.gateGroups ?? []).map((gg) => gateTable(F1, gg.ids, gg.title)).join("") : ""}
${sec.k3 && F1 ? `<h3>K3 設計輸入（只報告）</h3>${simpleTable(["英雄", "施放次數", "有冷卻被重置", "大招冷卻被重置", "復活後 10 秒內放大招", "復活當下仍有負面狀態", "10 秒內再陣亡", "30 秒內再被復活"], k3Rows)}` : ""}
${(sec.tables ?? []).map((t) => `<h3>${esc(t.title)}</h3>${simpleTable(t.head, t.rows.map((r) => r.map((c, i) => (t.badgeCol === i ? badge(c.v, c.t) : esc(c)))))}`).join("")}
${sec.after ? `<div class="card">${esc(sec.after)}</div>` : ""}`).join("")}

<h2>不得回歸（F2，只跑一次）</h2>
${simpleTable(["組", "Gate", "結果", "判定", "備註"], (IN.f2 ?? []).map((x) => [esc(x.group), esc(x.gate), esc(x.result), badge(x.verdict, x.verdictText), esc(x.note ?? "")]))}

<h2>風險與技術債</h2><ul>${(IN.risks ?? []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
<h2>需要 Owner 決定的事</h2><ol>${(IN.decisions ?? []).map((r) => `<li>${esc(r)}</li>`).join("")}</ol>
<h2>檔案與證據（完整路徑）</h2><ul>${(IN.links ?? []).map((l) => `<li>${esc(l.label)}：<span class="path">${esc(l.path)}</span></li>`).join("")}</ul>
</main></body></html>`;
fs.writeFileSync(arg("out"), html);
console.log(`mfr_report: wrote ${arg("out")} (${html.length} bytes)`);
