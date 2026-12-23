// Presentation copy. The engine catalogue still owns all targeting, timing and outcomes.
export const SPECIAL_CUES = Object.freeze({
  'yeiren:W': { shape: 'veil', title: '潛行', detail: '觀戰可見潛行中的輪廓。潛行提示隨有效狀態消失。', anchor: 'source' },
  'yueying:W': { shape: 'mark', title: '增傷標記', detail: '標記有效時可提高對該目標的傷害。', anchor: 'target' },
  'duskblade:Q': { shape: 'slashes', title: '分時連斬', detail: '斬擊分次結算；播放中的技能標籤不代表後續斬擊已命中。', anchor: 'target' },
  'fengbao:E': { shape: 'break', title: '解控・免控', detail: '清除限制狀態，接著短暫免疫控制並減傷。', anchor: 'target' },
  'zhanchang:R': { shape: 'transfer', title: '向隊友閃現', detail: '醫師向符合條件的隊友閃現。', anchor: 'source' },
  'shengguang:R': { shape: 'renew', title: '戰地復活', detail: '在時限與射程內復活陣亡隊友。', anchor: 'target' },
  'shiguang:E': { shape: 'time', title: '回返戰場', detail: '在時限與射程內復活陣亡隊友，原有技能冷卻繼續計時。', anchor: 'target' },
  'liuxing:Q': { shape: 'fork', title: '命中後分裂', detail: '投射物命中後可分裂傷及其他敵方目標。', anchor: 'target' },
  'tiankong:Q': { shape: 'wing', title: '突進擊飛', detail: '短距離突進並擊飛目標。擊飛落地前，控制狀態會持續顯示。', anchor: 'target' },
  'dadi2:Q': { shape: 'wall', title: '持續裂地', detail: '突進後沿行進方向留下持續傷害地帶。', anchor: 'zone' },
  'xueyue:Q': { shape: 'cut', title: '低血斬殺', detail: '目標生命低於技能門檻時觸發斬殺。', anchor: 'target' },
  'xuemai:W': { shape: 'pulse', title: '定點救援', detail: '治療受傷隊友。可從救援提示確認受術者。', anchor: 'target' },
});

const activeStatus = (snapshot, hero, key, caster, exactSource = false) =>
  snapshot.players.find(p => p.id === hero?.id)?.statusEffects?.find(s =>
    s.id === key && s.remaining > 0 && (exactSource ? s.sourceId === caster : !s.sourceId || s.sourceId === caster));

/** Allow a cue only for an ID that agrees with the recorded ability, source and roster. */
export function selectSpecialCast(fx, heroes) {
  const cue = SPECIAL_CUES[fx?.skillId];
  if (!cue || !Number.isFinite(fx.progress) || fx.progress < 0 || fx.progress >= 1) return null;
  const [heroId, slot] = fx.skillId.split(':');
  const source = heroes.find(h => h.id === fx.sourceId);
  if (!source || source.fogHidden || source.heroId !== heroId || fx.ability !== 'hero:'+slot) return null;
  const target = fx.targetId === source.id ? source : heroes.find(h => h.id === fx.targetId);
  // Hidden or missing opponents must never become position beacons.
  if ((fx.targetId && !target) || target?.fogHidden || (cue.anchor === 'target' && !target)) return null;
  return { cue, source, target, fx };
}

export function specialCuePhase(cast, zones, snapshot) {
  const {cue, source, target, fx} = cast;
  switch (cue.shape) {
    case 'veil':
      return activeStatus(snapshot, source, 'stealth', source.id, true) ? '隱匿中' : null;
    case 'mark':
      return activeStatus(snapshot, target, 'mark', source.id, true) ? '標記生效' : null;
    case 'break':
      return activeStatus(snapshot, target, 'control-immune', source.id) ? '免控中' : '施放';
    case 'wing':
      return activeStatus(snapshot, target, 'knockup', source.id) ? '擊飛中' : '施放';
    case 'wall':
      return zones.some(z => z.sourceId === source.id && z.skillId === fx.skillId && z.armed && z.remaining > 0) ? '裂地生效' : null;
    case 'renew':
    case 'time':
      // The existing Replay reader pins successful revivals to the original
      // event time, even if the nearest retained pose is still the dead pose.
      return snapshot.reviveMarks?.some(mark => mark.sourceId === source.id && mark.targetId === target.id
        && Math.abs(mark.at - (fx.eventAt ?? fx.at)) < .005)
        ? '回到戰場' : '復活施放';
    default:
      return '施放';
  }
}
