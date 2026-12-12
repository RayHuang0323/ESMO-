import { heroById } from "../../data/heroDatabase.js";

// 一般單場賽採四個回合。挑戰賽仍使用自己的離線選角契約。
function round(phase, act, teams) {
  return teams.map((team) => ({ phase, act, team }));
}
export const PRO_DRAFT = [
  ...round("首輪禁用", "ban", ["blue", "red", "blue", "red", "blue", "red"]),
  ...round("首輪選角", "pick", ["blue", "red", "red", "blue", "blue", "red"]),
  ...round("次輪禁用", "ban", ["red", "blue", "red", "blue"]),
  ...round("次輪選角", "pick", ["red", "blue", "blue", "red"]),
];
export const TURN_SECONDS = 30;

export function newDraft() {
  return { step: 0, bans: { blue: [], red: [] }, picks: { blue: [], red: [] }, history: [] };
}

export function applyDraftChoice(state, { step, team, act, heroId }) {
  const turn = PRO_DRAFT[state.step];
  if (!turn || step !== state.step || team !== turn.team || act !== turn.act) return state;
  const hero = heroById(heroId);
  if (!hero || hero.id !== heroId || state.history.some((entry) => entry.hero.id === heroId)) return state;
  const key = act === "ban" ? "bans" : "picks";
  return {
    ...state,
    step: step + 1,
    [key]: { ...state[key], [team]: [...state[key][team], hero] },
    history: [...state.history, { team, act, hero }],
  };
}
