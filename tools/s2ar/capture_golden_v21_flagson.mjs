#!/usr/bin/env node
// ============================================================================
//  tools/s2ar/capture_golden_v21_flagson.mjs — Sprint 2A Recovery §3.1（TD-61）：v21 旗標開啟模式的補驗 fixture 錄製工具
//
//  產出兩份**新** fixture（檔名固定；不覆寫任何現有檔；寫進 repo 外的資料夾，由主對話比對兩次錄製後再複製進 tools/fixtures/）：
//    · match_golden_v21a_flagson_v21.json：3a-B 登記的 40 個 binding 案在 career.v21 路徑重跑（案例與跑法見 goldenV21FlagsOn.mjs）
//    · career_golden_v21_r2.json：tools/fixtures/career_golden_v21.json 的 24 案在目前程式上重錄
//  舊 fixture（career_golden_v21.json、match_golden_v21a.json）與舊 gate 的 3/5 FAIL 一律保留：本工具只新增，不取代、不遮蓋。
//  只錄、不改 v21 Director 的任何行為（本工具不碰 src）。
//
//  執行（repo 根目錄）：
//    node tools/s2ar/capture_golden_v21_flagson.mjs --capture --out=<repo 外的新資料夾>              完整錄製（64 場，約 5 分鐘）
//    node tools/s2ar/capture_golden_v21_flagson.mjs --capture --out=<dir> --limit=1                  每組只錄前 N 案（試錄；complete:false，gate 一律拒收）
//         [--part=match|career]                                                                       只錄其中一份
//    node tools/s2ar/capture_golden_v21_flagson.mjs --compare=<dirA>,<dirB>                          比對兩次錄製（忽略 provenance.recordedAt）
//  完整錄製要求 src、tools/lib、tools/balance 沒有未提交變更，且登記的 moba-sim.v21 指紋＝EXPECT_V21_FINGERPRINT。
//  錄完之後：把兩份檔複製進 tools/fixtures/，並在 tools/check_career_golden_v21_r2.mjs 看得見地改 PINNED_*（gitHead／指紋／兩個內容雜湊）。
// ============================================================================
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const argOf = (k) => { const a = argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : null; };
const flag = (k) => argv.includes(`--${k}`);
const err = (s) => process.stderr.write(s + "\n");
const die = (s, code = 2) => { err(`FATAL: ${s}`); process.exit(code); };

//  契約 §3.1：出處釘住錄製時的 v21 指紋 620196cc…。登記值不是這個就拒錄（v21 語意變了 ⇒ 要另案、另經 Owner）。
const EXPECT_V21_FINGERPRINT = "620196ccea5a8249";

const L = await import("./goldenV21FlagsOn.mjs");

// ── --compare：兩次錄製逐位元相同（除了錄製時間）────────────────────────────────
if (argOf("compare")) {
  const [a, b] = argOf("compare").split(",").map((p) => path.resolve(p));
  if (!a || !b) die("usage: --compare=<dirA>,<dirB>");
  let bad = 0;
  for (const f of [L.MATCH_FILE, L.CAREER_FILE]) {
    const load = (d) => { const p = path.join(d, f); if (!fs.existsSync(p)) return null; const j = JSON.parse(fs.readFileSync(p, "utf8")); delete j.provenance?.recordedAt; delete j.wallSeconds; return j; };
    const x = load(a), y = load(b);
    if (!x || !y) { console.log(`MISSING  ${f}（${!x ? a : b}）`); bad++; continue; }
    const same = L.fixtureText(x) === L.fixtureText(y);
    if (!same) {
      const cmp = L.compareCases(x.cases, y.cases, f === L.MATCH_FILE ? L.MATCH_FIELDS : L.CAREER_FIELDS);
      console.log(`DIFFERENT ${f}：${cmp.problems.slice(0, 5).join(" | ") || "header differs"}`);
      bad++;
    } else console.log(`IDENTICAL ${f}（${x.cases.length} 案）`);
  }
  console.log(bad ? "compare：DIFFERENT" : "compare：IDENTICAL（兩次錄製決定性成立）");
  process.exit(bad ? 1 : 0);
}

// ── --capture ───────────────────────────────────────────────────────────────
if (!flag("capture")) die("usage: --capture --out=<repo 外資料夾> [--limit=N] [--part=match|career]  或  --compare=<dirA>,<dirB>");
const OUT = argOf("out") ? path.resolve(argOf("out")) : null;
if (!OUT) die("--out=<repo 外資料夾> is required");
if (L.insideRepo(OUT)) die(`--out must be outside the repo (${OUT})`);
const LIMIT = argOf("limit") != null ? Number(argOf("limit")) : null;
if (LIMIT != null && !(Number.isInteger(LIMIT) && LIMIT > 0)) die("--limit must be a positive integer");
const PART = argOf("part") ?? "all";
if (!["all", "match", "career"].includes(PART)) die("--part must be match|career");

const prov = L.provenance();
if (prov.fingerprint !== EXPECT_V21_FINGERPRINT) die(`registered moba-sim.v21 fingerprint is ${prov.fingerprint}, expected ${EXPECT_V21_FINGERPRINT}`);
const complete = LIMIT == null;
if (complete && (prov.srcDirty.length || prov.toolsLibDirty.length)) die(`full capture must run on committed code:\n${[...prov.srcDirty, ...prov.toolsLibDirty].join("\n")}`);

const matchAll = L.matchSpecs(), careerAll = L.careerSpecs();
if (matchAll.length !== 40) die(`expected 40 binding cases, got ${matchAll.length}`);
const byGroup = (g) => matchAll.filter((s) => s.group === g).length;
if (byGroup("binding-template") !== 24 || byGroup("binding-choice") !== 16) die(`expected 24 bind-template + 16 bind-choice, got ${byGroup("binding-template")} + ${byGroup("binding-choice")}`);
if (careerAll.length !== 24) die(`expected 24 career cases, got ${careerAll.length}`);
const take = (xs) => (LIMIT == null ? xs : xs.slice(0, LIMIT));

const targets = [...(PART !== "career" ? [L.MATCH_FILE] : []), ...(PART !== "match" ? [L.CAREER_FILE] : [])].map((f) => path.join(OUT, f));
const existing = targets.filter((p) => fs.existsSync(p));
if (existing.length) die(`refusing to overwrite (use a new --out folder):\n${existing.join("\n")}`);   // 開跑前就擋，不浪費一輪
fs.mkdirSync(OUT, { recursive: true });
const write = (file, fx) => {
  const p = path.join(OUT, file), text = L.fixtureText(fx);
  fs.writeFileSync(p, text, { flag: "wx" });      // 不覆寫：同一資料夾錄第二次 ⇒ 直接失敗
  console.log(`wrote ${p}  cases=${fx.cases.length}  complete=${fx.complete}  sha256=${L.sha256(text)}`);
};
const header = (schema, extra) => ({
  schema, rulesetId: L.RULESET, complete, limit: LIMIT,
  approval: "Owner (Sprint 2A Recovery 02_事前契約.md §3.1 / §9-5): add new fixtures for the v21 flags-on mode; old fixtures and the old gate's 3/5 FAIL (TD-61) stay open and are not replaced",
  provenance: prov, ...extra,
});
console.log(`capture v21 flags-on golden: gitHead=${prov.gitHead.slice(0, 8)} tree=${prov.gitTree.slice(0, 8)} v21=${prov.fingerprint} sim=${prov.simVersion} node=${prov.node} limit=${LIMIT ?? "none"} part=${PART}`);

const t0 = Date.now();
if (PART !== "career") {
  const specs = take(matchAll), cases = [];
  for (const [n, s] of specs.entries()) {
    const r = await L.recordMatch(s);
    cases.push(r);
    err(`  match ${n + 1}/${specs.length} ${s.id} ${r.winner} ${r.duration}s ${r.director}/${r.laneFrame}/${r.redKind} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  write(L.MATCH_FILE, header(L.MATCH_SCHEMA, {
    path: "careerLiveInputs({ seed, rulesetId: 'career.v21' }) -> blue opts.tacticPlanBinding = bind(templateId, choices) -> prepareLiveMatch -> runAndHash(dt 0.5, maxT 3600, every 20)",
    note: "career skeleton (mirroredRoster(seed), AI-team opponent, red = AI coach binding). params are copied from match_golden_v21a.json as case inputs; params.redTactic is not used on this path. Values are NOT comparable to match_golden_v21a.json and do not replace it.",
    sources: { caseIds: L.SRC.classification, params: L.SRC.v21a },
    counts: { total: matchAll.length, bindingTemplate: byGroup("binding-template"), bindingChoice: byGroup("binding-choice") },
    cases,
  }));
}
if (PART !== "match") {
  const specs = take(careerAll), cases = [];
  for (const [n, c] of specs.entries()) {
    const r = await L.recordCareer(c);
    cases.push(r);
    err(`  career ${n + 1}/${specs.length} ${c.id} ${r.layout} ${r.winner} ${r.duration}s ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  }
  write(L.CAREER_FILE, header(L.CAREER_SCHEMA, {
    path: "same as tools/check_career_golden_v21.mjs record(): careerLiveInputs({ seed, rulesetId: 'career.v21', choices }) -> prepareLiveMatch -> tick(0.5) until over or 3600s",
    note: "re-record of the 24 cases of tools/fixtures/career_golden_v21.json on the current tree; the old fixture and its 3/5 FAIL stay open (TD-61)",
    sources: { cases: L.SRC.careerOld },
    cases,
  }));
}
err(`done in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
