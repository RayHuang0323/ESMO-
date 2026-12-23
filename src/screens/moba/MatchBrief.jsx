import React from 'react';
import {heroById} from '../../data/heroDatabase.js';
import HeroPortrait from '../../ui/HeroPortrait.jsx';
import {toEngineTacticIdentity} from '../../platform/contracts/MobaTacticConfig.js';
import './matchBrief.css';

const positions=['top','jungle','mid','adc','support'];
const instructions={aggressive:'壓線',standard:'均衡',defensive:'守線',split:'分推',gank:'支援',invade:'入侵',farm:'發育',roam:'遊走',protect:'保排'};
export default function MatchBrief({roster,plan}){
  const {phaseEngage}=toEngineTacticIdentity(plan);
  return <details className="match-brief" open={!!roster}>
    <summary>五路部署　·　{plan.name}</summary>
    <div className="brief-phase">{phaseEngage.map((value,i)=><span key={i}>
      {['前期','中期','後期'][i]}　<b>{value>0?'主動接戰':value<0?'審慎接戰':'均衡接戰'}</b></span>)}</div>
    {roster&&<div className="brief-seats">{positions.map((role,i)=>{
      const seat=roster['b'+(i+1)];
      if(!seat)return null;
      const hero=heroById(seat.heroId);
      return <div key={role}>
        <HeroPortrait key={seat.heroId} heroId={seat.heroId} radius={5} size={46} alt={hero?.zh}
          fallback={<b>{hero?.zh?.[0]}</b>}/>
        <div><strong>{seat.lane}　{instructions[plan.lanePlan[role]]??'依戰術調整'}</strong>
        <small>{seat.player} · {hero?.zh}</small></div>
      </div>;
    })}</div>}
  </details>
}
