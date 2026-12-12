import { genProspects, SCOUT_DAYS } from "../../data/recruitPool.js";
import { CS_FIT_ROLE_LABELS, CS_ROLE_BY_MOBA_ROLE, MOBA_ROLES, POSITION_PROFILE, STAT_DEF, bestPositions, csSuitabilityOf, personalityById, posFit, statZh } from "../../data/playerModel.js";
import { makeRecruitmentId } from "../contracts/recruitment.js";
import { clubCapabilitiesOf } from "../assets/clubCapabilities.js";
import { weeklySalaryOf } from "../economy/salary.js";
import { marketValueOf } from "../economy/marketValue.js";
import { CONTRACT } from "../progress/contract.js";
import { CAREER_STAGE_LABELS, STAGE_BANDS, careerStageOf } from "../progress/careerStage.js";
import { WAN } from "../economy/units.js";
import { scoutLevelOf } from "./scoutReport.js";
import { recruitPlayerId } from "./applyRecruitment.js";

const OBJECT = (x) => x && typeof x === "object" && !Array.isArray(x) ? x : {};
const records = (x) => Array.isArray(x) ? x.filter((v) => v && typeof v.key === "string") : [];
const keyPattern = /^recruit:(\d+):(\d+):v1$/;
const seedOk = (n) => Number.isSafeInteger(n) && n >= 7;
const rankOk = (n) => Number.isInteger(n) && n >= 0 && n <= 3;
const styles = { reflex: "快速反擊", accuracy: "精準輸出", apm: "高頻操作", positioning: "站位控制",
  mapAware: "視野掌控", tacticalIQ: "戰術配合", decision: "臨場指揮", adaptability: "機動應變",
  courage: "主動開戰", clutch: "關鍵收割", focus: "穩定輸出", resilience: "逆境防守",
  comms: "協同指揮", leadership: "團隊指揮", synergy: "協同支援" };

export function normalizeRecruitment(raw) {
  const signed = OBJECT(raw?.signed);
  if (!raw?.desk) return { signed };
  const d = raw.desk;
  return { signed, desk: {
    seed: seedOk(d.seed) ? d.seed : 7, rank: rankOk(d.rank) ? d.rank : null,
    lastPoolDay: Number.isSafeInteger(d.lastPoolDay) && d.lastPoolDay > 0 ? d.lastPoolDay : null,
    contacts: Object.fromEntries(Object.entries(OBJECT(d.contacts)).filter(([key, x]) =>
      keyPattern.test(key) && rankOk(x?.rank))),
    jobs: records(d.jobs).filter((x) => Number.isSafeInteger(x.dueDay) && [1, 2].includes(x.level)),
    reports: records(d.reports), history: records(d.history), offers: OBJECT(d.offers),
  } };
}

export function marketContext(state) {
  const capabilities = clubCapabilitiesOf(state);
  const desk = state.recruitment?.desk ?? { seed: 7, rank: null, contacts: {}, jobs: [], reports: [], history: [], offers: {} };
  const network = capabilities.sources.teamDevelopment.scoutDaysReduction;
  const rank = desk.rank ?? network;
  const pools = new Map();
  function pool(seed, networkRank) {
    const id = seed + "/" + networkRank;
    if (!pools.has(id)) pools.set(id, genProspects(seed, { scoutNetworkRank: networkRank }));
    return pools.get(id);
  }
  function find(key) {
    const match = keyPattern.exec(key);
    if (!match) return null;
    const seed = Number(match[1]), index = Number(match[2]);
    if (key !== makeRecruitmentId(seed, index)) return null;
    const sourceRank = desk.contacts[key]?.rank ?? (seed === desk.seed ? rank : null);
    if (sourceRank === null) return null;
    const prospect = pool(seed, sourceRank)[index];
    return prospect ? { key, seed, rank: sourceRank, prospect } : null;
  }
  return { desk, rank, network, find, active: () => pool(desk.seed, rank).map((p) => makeRecruitmentId(desk.seed, p.id)),
    daysReduction: capabilities.total.scoutDaysReduction };
}

export function roleFor(player, mode) {
  if (mode !== "cs") return player.role;
  const role = CS_ROLE_BY_MOBA_ROLE[player.role];
  return Object.values(CS_FIT_ROLE_LABELS).find((v) => v.toLowerCase() === role) ?? "未指定";
}
export const rolesFor = (mode) => MOBA_ROLES.map((role) => roleFor({ role }, mode));
const band = (value, level) => {
  if (level === 0) return [1, 99];
  if (level === 2) return [value, value];
  const low = Math.floor(value / 10) * 10;
  return [Math.max(1, low), Math.min(99, low + 9)];
};

export function intelOf(state, ref, mode, level) {
  const p = ref.prospect;
  const role = roleFor(p, mode);
  const pos = mode === "cs" ? Object.keys(CS_FIT_ROLE_LABELS).find((k) => CS_FIT_ROLE_LABELS[k] === role) : "MOBA" + role;
  const peers = (state.players ?? []).filter((v) => v.role === p.role && v.signedVia !== ref.key);
  const current = band(posFit(p, pos), level), potential = band(p.potential, level);
  const leader = Math.max(0, ...peers.map((v) => posFit(v, pos)));
  const fit = !peers.length ? "填補位置缺額" : !level ? "待偵查" : current[0] >= leader ? "競爭一隊席位"
    : current[1] >= leader - 6 ? "輪替人選" : "長期培養";
  const keys = [...(POSITION_PROFILE[pos]?.key ?? [])].sort((a, b) => p.stats[b] - p.stats[a]);
  const strength = level ? statZh(keys[0]) : "待偵查";
  const weakness = level === 2 ? statZh(keys.at(-1)) : "待深度偵查";
  const confidence = ["公開資料", "初步評估", "完整評估"][level];
  const risk = p.competing ? "有其他戰隊競逐" : level === 2 && p.stats.learning < 50 ? "成長速度偏慢"
    : level === 2 && p.growthSpace <= 12 ? "成長空間有限" : level === 2 ? "未發現明顯風險" : "尚待查證";
  return { current, potential, confidence, fit, strength, weakness, risk, mode, role,
    grade: !level ? "待偵查" : current[0] >= 60 ? "一隊競爭級" : current[0] >= 50 ? "輪替級" : "梯隊級",
    style: level === 2 ? styles[keys[0]] ?? strength : "待深度偵查" };
}

function completeReport(player, mode) {
  const rankings = bestPositions(player);
  const positions = mode === "cs" ? csSuitabilityOf(rankings)
    : rankings.mobaAll.map((item) => ({ ...item, label: item.pos.slice(4) }));
  return {
    personality: personalityById(player.personality)?.zh ?? "未記載",
    traits: [...player.traits],
    stats: STAT_DEF.map(({ key, zh }) => ({ key, label: zh, value: player.stats[key] })),
    positions: positions.map(({ label, fit }) => ({ label, fit })),
  };
}

export function prospectRow(state, ctx, ref, mode) {
  const { key, seed, prospect: p } = ref;
  const level = Math.max(0, Math.min(2, scoutLevelOf(p, seed, state.scouted ?? {})));
  const depth = level + 1;
  const wage = Math.round(weeklySalaryOf(p) * WAN);
  const fee = p.cost * WAN;
  // 完整偵查才以真實成熟度修正階段；公開資料只在正式年齡帶內分類。
  const stage = level === 2 ? careerStageOf(p) : STAGE_BANDS.find((b) => p.age < b.until).id;
  return { key, name: p.name, age: p.age, nationality: p.nationality, source: p.source, level,
    stage: CAREER_STAGE_LABELS[stage],
    ...intelOf(state, ref, mode, level), fee, wage,
    value: level === 2 ? Math.round(marketValueOf(p) * WAN) : null,
    details: level === 2 ? completeReport(p, mode) : null,
    watched: !!ctx.desk.contacts[key]?.watched, signed: !!state.recruitment?.signed?.[key]
      || (state.players ?? []).some((v) => v.signedVia === key || v.id === recruitPlayerId(seed, p.id)),
    scout: depth > 2 ? null : { level: depth, days: Math.max(1, SCOUT_DAYS[depth] - ctx.daysReduction), cost: depth * 5000 },
    job: ctx.desk.jobs.find((v) => v.key === key) ?? null, terms: { bonus: fee, wage, days: CONTRACT.renewDays },
    offer: ctx.desk.offers[key] ?? null };
}
