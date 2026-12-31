import {assembleMatch} from '../matchAssembler.js';
import {sharedMatchAssemblerDeps} from '../matchAssemblerDeps.js';
import {V16} from './policies.js';
import {hasRoutes} from './creative.js';
import {CORE,PRODUCT} from './continuum.js';
import {VERSION} from './encounter.js';
import {DEPTH} from './depth.js';
import {rulesetById} from '../../../platform/contracts/matchRuleset.js';

// What a practice is built on. The old practice keeps its id and its label, because replays name them; the successor (moba-sim.v37) has its own.
const BASES={
  'career.v32p':{rulesetId:'practice.evo.v1',simVersion:'moba-sim.v36'},
  'career.v36':{rulesetId:'practice.evo.v2',simVersion:'moba-sim.v37'},
};
// The same match on the core of moba-sim.v36: the registered ruleset, nothing else changes.
export const onCoreV36=setup=>({...setup,ruleset:rulesetById('career.v36'),rulesetId:'career.v36'});

// Only accept a setup, never a live career engine, a persistence handle or a result callback.
export function createPractice(setup,version){
  const base=BASES[setup?.ruleset?.rulesetId];
  if((![VERSION,DEPTH,CORE,PRODUCT].includes(version)&&!hasRoutes(version))||!base||(base!==BASES['career.v32p']&&version!==V16))throw Error('練習規則版本不符');
  const copy=structuredClone(setup);
  const seats=['b','r'].flatMap(side=>[1,2,3,4,5].map(i=>side+i));
  const ids=seats.map(id=>copy.roster[id]?.heroId);
  if(!ids.every(Boolean)||new Set(ids).size!==10)throw Error('請選出十位不同的英雄');
  copy.ruleset = {
    ...copy.ruleset,
    ...base,
    layers: { ...copy.ruleset.layers, heroMechanics: 'evo.v1', ...(version===V16 ? {combatDecision:'v1'} : {}) },
  };
  copy.rulesetId = copy.ruleset.rulesetId;
  copy.heroMechanicsPolicy = version;
  if(version===VERSION||version===DEPTH)copy.heroMechanicsVersion=version;
  const match=assembleMatch(copy,sharedMatchAssemblerDeps());
  if(!match.ok)throw Error('無法組成練習戰局');
  const engine=match.engine;
  return {engine,run:engine._heroMechanics,rulesetId:copy.rulesetId};
}
