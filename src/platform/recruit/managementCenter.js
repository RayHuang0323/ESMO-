import { ROSTER_CAP } from "../../data/playerModel.js";
import { createRecruitmentTransaction } from "../contracts/recruitment.js";
import { applyRecruitmentToState } from "./applyRecruitment.js";
import { SALARY } from "../economy/economyConfig.js";
import { forecastWeeks } from "../economy/forecast.js";
import { teamWeeklySalary, weeklySalaryOf } from "../economy/salary.js";
import { deriveTime } from "../economy/timeline.js";
import { WAN } from "../economy/units.js";
import { CONTRACT, contractDaysOf, contractStatusOf, renewContract, renewCostOf } from "../progress/contract.js";
import { intelOf, marketContext, prospectRow, roleFor, rolesFor } from "./marketIntel.js";
import { normalizeRetention, recordScoutActivity, coordsOf } from "../retention/retentionState.js";
import { careerYearOf } from "../time/worldClock.js";

const dayOf = (s) => deriveTime(s.meta?.days).day;
const fundsOf = (s) => Number(s.finance?.funds) || 0;
const playerKey = (p) => "player:" + p.id;
const fail = (reason) => ({ nextState: null, ok: false, reason });
const noChange = () => ({ nextState: null, ok: true });
const live = (o) => o?.status === "ready" || o?.status === "counter";
const playerTerms = (p) => ({ bonus: Math.round(renewCostOf(p) * WAN),
  wage: Math.round(weeklySalaryOf(p) * WAN), days: CONTRACT.renewDays });

function salaryThrough(day, days, wage) {
  return (deriveTime(day + days).week - deriveTime(day).week) * wage;
}

export function contractCommitment(day, terms, remainingDays = 0) {
  if (!validTerms(terms)) return null;
  const days = remainingDays + terms.days;
  const payroll = salaryThrough(day, days, terms.wage);
  return { days, payroll, total: terms.bonus + payroll };
}

export function recruitmentCenterView(state, mode = "moba") {
  const ctx = marketContext(state);
  const desk = ctx.desk;
  const day = dayOf(state);
  const rows = new Map();
  function row(key) {
    if (!rows.has(key)) {
      const ref = ctx.find(key);
      rows.set(key, ref ? prospectRow(state, ctx, ref, mode) : null);
    }
    return rows.get(key);
  }
  const market = ctx.active().map(row);
  const contacts = Object.keys(desk.contacts).map(row).filter(Boolean);
  const players = state.players ?? [];
  const contracts = players.map((p) => {
    const terms = playerTerms(p), key = playerKey(p);
    const days = contractDaysOf(p);
    return { key, playerId: p.id, name: p.name, role: roleFor(p, mode), days,
      status: contractStatusOf(p), wage: terms.wage, terms, offer: desk.offers[key] ?? null,
      remainingPayroll: days == null ? null : salaryThrough(day, days, terms.wage) };
  });
  return { day, seed: desk.seed, nextPoolDay: Math.max(day, (desk.lastPoolDay ?? 0) + 1),
    budget: fundsOf(state), weeklyPayroll: Math.round(teamWeeklySalary(players).total * WAN),
    forecast: forecastWeeks(state),
    capacity: ROSTER_CAP, rosterSize: players.length, market, contacts, contracts, watchlist: contacts.filter((r) => r.watched),
    needs: rolesFor(mode).map((role) => ({ role, count: contracts.filter((c) => c.role === role).length })),
    jobs: desk.jobs, reports: desk.reports, history: desk.history, offers: Object.values(desk.offers) };
}

function event(desk, key, name, day, action, cost, reason, terms) {
  const item = { id: "rlog-" + ((desk.history[0]?.seq ?? 0) + 1), seq: (desk.history[0]?.seq ?? 0) + 1,
    key, name, day, action, cost, reason, ...(terms ? { terms } : {}) };
  return { ...desk, history: [item, ...desk.history] };
}

function charge(state, amount, id, label) {
  const week = deriveTime(state.meta?.days).week;
  const finance = state.finance;
  return { ...finance, funds: fundsOf(state) - amount, transactions: [
    { id, date: "第" + week + "週", week, type: "expense", cat: "recruit", label, amount: -amount, color: "#f97316" },
    ...(finance.transactions ?? []),
  ].slice(0, 60) };
}

function withDesk(state, desk, patch = {}) {
  return { nextState: { ...patch, recruitment: { ...(patch.recruitment ?? state.recruitment ?? { signed: {} }), desk } }, ok: true };
}

// 所有入口共用同一份談判狀態；休賽期離隊、續約或簽約也會關閉先前的報價。
export function recordContractEvent(state, key, name, action, cost, reason) {
  let desk = marketContext(state).desk;
  const offer = desk.offers[key];
  if (live(offer)) desk = { ...desk, offers: { ...desk.offers, [key]: {
    ...offer, status: "withdrawn", revision: offer.revision + 1, day: dayOf(state) } } };
  desk = event(desk, key, name, dayOf(state), action, cost, reason);
  return withDesk(state, desk).nextState.recruitment;
}

// 日曆已允許的單一步進才完成委託；比較的報告是當日已揭露的快照。
export function finishScoutDay(state, day) {
  if (!state.recruitment?.desk?.jobs?.some((j) => j.dueDay <= day)) return {};
  const ctx = marketContext(state);
  let desk = ctx.desk;
  const scouted = { ...state.scouted };
  let retention = normalizeRetention(state.retention);
  for (const job of ctx.desk.jobs.filter((j) => j.dueDay <= day)) {
    const ref = ctx.find(job.key);
    const known = scouted[job.key] ?? 0;
    if (ref && job.level > known) {
      const report = { key: ref.key, name: ref.prospect.name, day, level: job.level, ...intelOf(state, ref, job.mode, job.level) };
      scouted[ref.key] = Math.max(scouted[ref.key] ?? 0, job.level);
      retention = recordScoutActivity(retention, coordsOf({ day, days: day, week: deriveTime(day).week, year: careerYearOf(day).year }));
      desk = event({ ...desk, reports: [report, ...desk.reports] }, ref.key, report.name, day, "偵查回報", 0, report.fit);
    }
  }
  desk = { ...desk, jobs: desk.jobs.filter((j) => j.dueDay > day) };
  return { recruitment: { ...state.recruitment, desk }, scouted, retention };
}

function validTerms(t) {
  return t && Number.isSafeInteger(t.bonus) && t.bonus >= 0 && t.bonus <= 1e9
    && Number.isSafeInteger(t.wage) && t.wage >= SALARY.min * WAN && t.wage <= SALARY.max * WAN
    && t.wage % 1000 === 0 && CONTRACT.termOptions.includes(t.days);
}

// 短約可用簽約金補償；較高週薪可取代部分簽約金，仍須支付至少六成即期費用。
function reviewOffer(request, ask, salaryWeeks) {
  const termPremium = request.days === 180 ? 1.08 : request.days === 730 ? 0.97 : 1;
  const requiredBonus = (wage) => Math.ceil(Math.max(
    ask.bonus * 0.6, ask.bonus * termPremium + (ask.wage - wage) * salaryWeeks,
  ) / 1000) * 1000;
  const needed = requiredBonus(request.wage);
  if (request.bonus >= needed && request.wage >= ask.wage * 0.85) return { status: "ready", terms: request, reason: "雙方已就條款達成共識" };
  if (request.bonus < ask.bonus * 0.45 || request.wage < ask.wage * 0.65) return { status: "rejected", terms: request, reason: "保障與期望差距過大" };
  const counterWage = Math.max(ask.wage, request.wage);
  return { status: "counter", terms: { days: request.days, wage: counterWage, bonus: Math.max(requiredBonus(counterWage), request.bonus) },
    reason: "選手要求調整簽約保障" };
}

export function applyRecruitCommand(state, cmd = {}) {
  if (!cmd || typeof cmd !== "object") return fail("找不到交易指令");
  const ctx = marketContext(state);
  let desk = { ...ctx.desk, rank: ctx.rank };
  const day = dayOf(state);
  const mode = cmd.mode === "cs" ? "cs" : "moba";
  if (cmd.type === "nextPool") {
    if (cmd.seed !== desk.seed || cmd.day !== day) return fail("市場資訊已更新，請重新查看名單");
    if ((desk.lastPoolDay ?? 0) >= day) return fail("今日已更新市場名單");
    return withDesk(state, { ...desk, seed: desk.seed + 1, rank: ctx.network, lastPoolDay: day });
  }
  const key = cmd.key;
  const ref = typeof key === "string" ? ctx.find(key) : null;
  const player = (state.players ?? []).find((p) => playerKey(p) === key);
  if (!ref && !player) return fail("找不到這名選手");
  const row = ref && prospectRow(state, ctx, ref, mode);
  const name = ref?.prospect.name ?? player?.name;
  if (ref) desk.contacts = { ...desk.contacts, [key]: { ...desk.contacts[key], rank: ref.rank } };
  if (cmd.type === "watch" && ref) {
    if (typeof cmd.value !== "boolean") return fail("觀察名單操作無效");
    if (cmd.value === row.watched) return noChange();
    desk.contacts[key].watched = cmd.value;
    return withDesk(state, desk);
  }
  if (cmd.type === "scout" && ref) {
    if (row.signed || !row.scout || row.job || row.scout.level !== cmd.level) return fail("偵查進度已更新");
    const { level, days, cost } = row.scout;
    if (cost > fundsOf(state)) return fail("偵查經費不足");
    const job = { key, name, mode, level, startDay: day, dueDay: day + days, cost };
    desk = event({ ...desk, jobs: [...desk.jobs, job] }, key, name, day, "安排偵查", cost, level === 1 ? "初步評估" : "深度偵查");
    return withDesk(state, desk, { finance: charge(state, cost, "scout-" + key + "-" + level, "球探出勤 · " + name) });
  }
  const old = desk.offers[key];
  if (cmd.type === "accept" && (old?.status === "signed" || old?.status === "renewed")
    && cmd.revision === old.revision - 1) return noChange();
  if (cmd.revision !== (old?.revision ?? 0)) return fail("談判已更新，請檢視最新條款");
  const revision = cmd.revision + 1;
  const update = (offer) => ({ ...desk, offers: { ...desk.offers, [key]: { ...offer, key, name, revision, day } } });
  if (cmd.type === "withdraw" && live(old)) return withDesk(state, event(update({ ...old, status: "withdrawn" }),
    key, name, day, "撤回報價", 0, "戰隊撤回條款", old.terms));
  if (row?.signed) return fail("這名選手已簽約");
  if (player && Number.isFinite(Number(player.retirement?.intentYear))) return fail("選手已表達退役意向");
  if (cmd.type === "offer") {
    if (!validTerms(cmd.terms)) return fail("請確認簽約金、週薪與合約期限；週薪以一千元為單位");
    const request = { wage: cmd.terms.wage, bonus: cmd.terms.bonus, days: cmd.terms.days };
    const ask = row?.terms ?? playerTerms(player);
    // 續約週薪立即生效，降薪必須補足延長後所有尚未結算的週薪差額。
    const salaryWeeks = player && request.wage < ask.wage
      ? deriveTime(day + (contractDaysOf(player) ?? 0) + request.days).week - deriveTime(day).week
      : Math.min(26, Math.floor(request.days / 7));
    const response = reviewOffer(request, ask, salaryWeeks);
    desk = event(update({ status: response.status, terms: response.terms }), key, name, day,
      player ? "續約報價" : "提出報價", 0, "提出待遇與年限", request);
    desk = event(desk, key, name, day, { ready: "同意條款", counter: "選手反報價", rejected: "拒絕報價" }[response.status],
      0, response.reason, response.terms);
    return withDesk(state, desk);
  }
  if (cmd.type !== "accept" || !live(old) || !validTerms(old.terms)) return fail("沒有可確認的有效條款");
  const { bonus, wage, days } = old.terms;
  if (fundsOf(state) < bonus) return fail("資金不足，無法支付簽約金");
  let patch, id;
  if (ref) {
    const tx = createRecruitmentTransaction({ poolSeed: ref.seed, signedAt: deriveTime(day), prospect: ref.prospect });
    tx.costWan = bonus / WAN;
    const result = applyRecruitmentToState(state, tx);
    if (!result.nextState) return fail(result.receipt.reason === "roster_full" ? "名單已滿" : "簽約條件已變更");
    patch = result.nextState;
    id = result.receipt.playerId;
  } else {
    const renewed = renewContract(state, player.id, { days });
    if (!renewed.ok) return fail(renewed.reason);
    patch = { players: renewed.state.players, finance: charge(state, bonus, "renew-" + key + "-" + revision, "續約 · " + name) };
    id = player.id;
  }
  patch.players = patch.players.map((p) => p.id !== id ? p : { ...p,
    contract: player ? p.contract : days,
    ...(ref ? { nationality: ref.prospect.nationality, source: ref.prospect.source } : {}),
    employment: { weeklyWage: wage, signedDay: day, termDays: days, signingBonus: bonus } });
  desk = event(update({ ...old, status: player ? "renewed" : "signed" }), key, name, day,
    player ? "完成續約" : "完成簽約", bonus, "雙方確認條款", old.terms);
  return withDesk(state, desk, patch);
}

// 休賽期原有的一鍵簽約採用明示標價；兩步先在記憶體運算，任一步失敗都不留下半張報價。
export function defaultAgreement(state, key) {
  const ctx = marketContext(state);
  const player = (state.players ?? []).find((p) => playerKey(p) === key);
  const ref = ctx.find(key);
  if (!player && !ref) return fail("選手已不在目前名單");
  const previous = ctx.desk.offers[key];
  if (previous && !(player && previous.status === "renewed" && previous.day < dayOf(state)
    && ["expired", "expiring"].includes(contractStatusOf(player)))) {
    return fail("已有談判紀錄，請到合約室確認最新條款");
  }
  const terms = player ? playerTerms(player) : prospectRow(state, ctx, ref, "moba").terms;
  const revision = previous?.revision ?? 0;
  const offered = applyRecruitCommand(state, { type: "offer", key, terms, revision });
  if (!offered.ok || offered.nextState?.recruitment.desk.offers[key].status !== "ready") return fail(offered.reason ?? "雙方仍需協商");
  return applyRecruitCommand({ ...state, ...offered.nextState }, { type: "accept", key, revision: revision + 1 });
}
