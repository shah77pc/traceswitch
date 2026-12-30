import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,rng,features,makeSchedule,actionFromSpikes,Learner,runTrialSet,aggregate} from './traceswitch.mjs';
const small={...CONFIG,trials:400,reversalAt:200,window:40,seeds:[11,23],delays:[0,1,3,6]};
const init=()=>Array.from({length:2},()=>Array(CONFIG.featureCount).fill(0));
test('same seeds reproduce the exact exogenous schedule; target mapping reverses A only',()=>{
 const a=makeSchedule(11,'context',small),b=makeSchedule(11,'context',small);assert.deepEqual(a,b);
 for(const x of a)assert.equal(x.target,x.pattern^x.context^+(x.t>=small.reversalAt&&x.context===0));
 assert.equal(new Set(a.map(x=>x.context)).size,2);assert.ok(a.some(x=>x.t>=small.reversalAt&&x.context===0));
});
test('synthetic quote feature is direction from present window, no external prices',()=>{
 const a=makeSchedule(11,'quote',small);for(const t of a){assert.equal(t.pattern,+(t.quote[2]>t.quote[0]));assert.deepEqual(t.features,features(t.context,t.pattern));assert.ok(t.quote.every(x=>Number.isFinite(x)&&x>99&&x<101));}
});
test('stochastic first-spike action and local causal trace are deterministic from current inputs',()=>{
 const x=features(0,0),r=actionFromSpikes(init(),x,[.1,.9]);assert.equal(r.action,0);assert.equal(r.eligibility.length,18);assert.ok(r.eligibility.slice(0,9).every((v,i)=>x[i]?v>0:v===0));assert.ok(r.eligibility.slice(9).every(x=>x===0));
});
test('tagged reward picks origin context; shuffle selects wrong bank, reset loses old trace',()=>{
 const e=Array(18).fill(1), ev={originContext:0,reward:1,shuffledTag:1};
 for(const v of ['tagged','shuffled','reset','single','two-timescale','attenuate']){
  const l=new Learner(v,init());l.step(0,e);l.step(1,e);const p=l.payout(ev);
  if(v==='tagged')assert.equal(p.leak,0);
  if(v==='shuffled'||v==='reset')assert.equal(p.leak,1);
  if(v==='single'||v==='two-timescale'||v==='attenuate')assert.ok(p.leak>0&&p.leak<1);
 }
});
test('identical weight initialization and frozen control; all updates preserve configured bounds',()=>{
 const weights=init(),e=Array(18).fill(99),l=new Learner('frozen',weights);l.step(0,e);l.payout({originContext:0,reward:1,shuffledTag:0});assert.deepEqual(l.weights,weights);
 const g=new Learner('single',weights);for(let i=0;i<20;i++){g.step(0,e);g.payout({originContext:0,reward:1,shuffledTag:0});}assert.ok(g.weights.flat().every(x=>x<=2&&x>=-2));
});
test('delayed reward chronology is exact; no extra reward after final trial',()=>{
 const events=[];const out=runTrialSet({dataset:'context',seed:11,delay:6,variant:'single',config:small,emit:e=>events.push(e)});
 assert.equal(out.delivered,small.trials-6);assert.equal(out.pending,6);assert.ok(events.slice(0,6).every(e=>e.deliveryOriginTrial===null));
 for(let i=6;i<events.length;i++){const e=events[i],origin=events[i-6];assert.equal(e.deliveryOriginTrial,i-6);assert.equal(e.deliveryReward,origin.correct?1:-1);assert.equal(e.deliveryCrossed,e.context!==origin.context);assert.equal(e.deliveryOriginContext,origin.context);}
});
test('full seed-level runs deterministic, same event count, bounded metrics; aggregation pairs by seed',()=>{
 const params={dataset:'context',seed:11,delay:3,variant:'tagged',config:small};
 const a=runTrialSet(params),b=runTrialSet(params);assert.deepEqual(a,b);assert.equal(a.allCount,small.trials);assert.equal(a.traceStates,36);assert.ok(a.postA>=0&&a.postA<=1);assert.ok(a.leakCrossing===null||a.leakCrossing===0);
 const raw=['single','tagged'].flatMap(variant=>small.seeds.map(seed=>runTrialSet({dataset:'context',seed,delay:3,variant,config:small})));
 const summary=aggregate(raw,{...small,datasets:['context'],delays:[3],variants:['single','tagged']});
 assert.equal(summary[0].deltaPostAVsSingle,0);assert.equal(summary[1].seeds,2);
});
