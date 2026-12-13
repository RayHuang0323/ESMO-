// 事件已由 presentation adapter 做過優先排序及冷卻。兩套分數不可直接比較。
export function nextSpectatorFocus(previous, candidate, dt, time) {
  if (!candidate) return null;
  if (!previous || time < previous.lastSeenAt) return { ...candidate, lastSeenAt: time };
  const changed = previous.key !== candidate.key;
  const expired = previous.eventUntil != null
    ? time >= previous.eventUntil
    : time - previous.lastSeenAt > 1.6;
  const hold = changed && !expired && candidate.eventUntil == null && candidate.score < previous.score + 16;
  const target = hold ? previous : candidate;
  const k = 1 - Math.pow(0.0008, Math.max(0, dt));
  return {
    ...target,
    x: previous.x + (target.x - previous.x) * k,
    y: previous.y + (target.y - previous.y) * k,
    lastSeenAt: hold ? previous.lastSeenAt : time,
  };
}

export function clipStart(frames,fi) {
  const row=frames[fi];
  let start=fi;
  while(start>0 && frames[start-1]?.rnd===row.rnd && frames[start-1].roundSec>=row.roundSec-3) {
    const previous=frames[start-1], current=frames[start];
    if (Number.isInteger(previous.fi) && Number.isInteger(current.fi) && previous.fi+1!==current.fi) break;
    start--;
  }
  return start;
}

export function spectatorClips(frames, highlights) {
  if (!Array.isArray(highlights)) return [];
  const clips = [];
  for (const item of highlights) {
    const fi = item?.fi;
    if (!Number.isInteger(fi) || fi < 0 || fi >= frames.length || typeof item.label !== 'string' || !item.label.trim()) continue;
    const row = frames[fi];
    if (!row || (row.fi != null && row.fi !== fi) || !Number.isFinite(row.roundSec) || !Number.isInteger(row.rnd)) continue;
    const start = clipStart(frames,fi);
    clips.push({ fi, start, round: row.rnd, sec: row.roundSec, label: item.label });
  }
  return clips.sort((a,b) => a.fi-b.fi);
}

// 只索引存在的回合，缺幀時不把第一筆殘存位置解讀成開局。
const isStart = row => row?.roundSec === 0 || row?.roundStart?.round === row?.rnd + 1;
export function replayRounds(frames, history) {
  const rounds = [];
  for (let fi=0;fi<frames.length;fi++) {
    const row=frames[fi];
    let item=rounds.at(-1);
    if (item?.rnd !== row.rnd) {
      const saved=history?.[row.rnd];
      const recap=saved?.round===row.rnd+1 ? saved : null;
      const opening=row.roundStart?.round===row.rnd+1 ? row.roundStart : recap;
      item={ rnd:row.rnd, fi, hasStart:isStart(row), opening, recap };
      rounds.push(item);
    }
    item.end=fi;
  }
  return rounds;
}

export function roundPlayerReview(round,player,library) {
  const recap=round?.recap;
  const stats=Array.isArray(recap?.roundStats) ? recap.roundStats.find(s=>s?.id===player.id) : null;
  const recorded=!!stats && [stats.k,stats.d,stats.a].every(Number.isFinite);
  // teamId 跨局不變。攻守和實際套用的開局戰術以當局的 side 讀取。
  const side=player.side;
  const id=round?.opening?.tacticBySide?.[side] ?? recap?.tacticBySide?.[side];
  const choices=side==='t'||side==='ct' ? library?.[side] : null;
  const opening=choices?.find(t=>t.id===id||t.name===id)?.name ?? null;
  return { opening, recorded, stats:recorded?stats:null };
}

const stageLabels = new Map([
  ['pick','尋找機會'],['control','區域控制'],['regroup','隊伍集合'],
  ['utility','協同準備'],['entry','進場'],
]);
const reasons = new Map([
  ['control-unconfirmed','尚未確認區域控制'],['support-wave-not-in-position','支援尚未到位'],
  ['round-time-pressure','回合時間緊迫'],['hold-reported-angle','已收到隊友情報'],
  ['await-information-or-opening','等待情報或機會'],['cover-before-entry','等待掩護'],
  ['utility-released','掩護已到位'],['bounded-utility-window','等待時間已到'],
  ['no-live-utility-holder','無可用掩護'],
]);

// 展開時才讀這回合的選手與事件。格子深淺代表存活位置樣本數。
export function roundTrace(frames, round, id, start = frames.findIndex(row => row.rnd === round)) {
  if (!Number.isInteger(round) || id == null || start < 0 || frames[start]?.rnd!==round) return null;
  const valid = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);
  const cells = new Map(), points = [], segments = [], moments = [], stages = [];
  const hasStart=isStart(frames[start]);
  let plan = [], planTime, last, previous;
  for (let i=start; frames[i]?.rnd === round; i++) {
    const row = frames[i];
    const player = row.players?.find(p => p.id === id);
    if (!player) { previous=null; continue; }
    for (const event of Array.isArray(row.events) ? row.events : []) {
      if (!Number.isFinite(row.roundSec)) continue;
      if (event?.type==='tactical-stage' && event.playerId===id && stageLabels.has(event.stage)) {
        stages.push({fi:i,sec:row.roundSec,label:stageLabels.get(event.stage),reason:reasons.get(event.reason)});
      }
      if (event?.type!=='kill') continue;
      const own = event.killerId === id;
      if (own || event.victimId === id) {
        moments.push({fi:i,sec:row.roundSec,label:own?'擊殺 '+(event.victim||''):'倒下'});
      }
    }
    last = player;
    const pos=player.pos;
    if (player.dead || !valid(pos)) { previous=null; continue; }
    if (hasStart && !plan.length && Array.isArray(player.routePoints) && player.routePoints.length>1 && player.routePoints.every(valid)) {
      plan=player.routePoints;
      planTime=row.roundSec;
    }
    if (!previous || (Number.isInteger(previous.fi) && Number.isInteger(row.fi) && previous.fi+1!==row.fi)) {
      segments.push([]);
    }
    previous=row;
    segments.at(-1).push(pos);
    points.push(pos);
    const x=Math.floor(pos.x/5)*5, y=Math.floor(pos.y/5)*5;
    const key=x+','+y;
    cells.set(key,{x,y,count:(cells.get(key)?.count||0)+1});
  }
  return { cells:[...cells.values()],plan,planTime,points,segments,moments,stages,last,hasStart };
}
