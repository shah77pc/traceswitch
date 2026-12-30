import test from 'node:test';
import assert from 'node:assert/strict';
import {CONFIG,reportedTag,run,aggregate} from './noisy-origin.mjs';
import {CONFIG as BASE,makeSchedule,runTrialSet} from './frozen-core.mjs';
const c={...CONFIG,seeds:[137,149],trials:400,reversalAt:200,window:40};
test('tag accuracy injects only a reported origin bit; boundary cases and shuffled',()=>{
 assert.equal(reportedTag('tag50',0,.49,1),0);assert.equal(reportedTag('tag50',0,.50,0),1);
 assert.equal(reportedTag('tag75',1,.749,0),1);assert.equal(reportedTag('tag75',1,.75,1),0);
 assert.equal(reportedTag('tag100',1,.999,0),1);assert.equal(reportedTag('shuffled',1,.1,0),0);assert.equal(reportedTag('single',1,.1,0),null);
});
test('perfect routing reproduces exact frozen tagged actions and metrics',()=>{
 const a=[],b=[],params={dataset:'context',seed:137,delay:3};
 const schedule=makeSchedule(137,'context',c);
 const x=run({...params,variant:'tag100',config:c,schedule,emit:o=>a.push(o.action)});
 const y=runTrialSet({...params,variant:'tagged',config:{...c,variants:BASE.variants},schedule,emit:o=>b.push(o.action)});
 assert.deepEqual(a,b);assert.equal(x.postA,y.postA);assert.equal(x.lateA,y.finalA);assert.equal(x.leakCross,0);assert.equal(x.tagAccuracy,1);
});
test('matched state budget and primary window; all methods see same exogenous schedule',()=>{
 let schedules=[];
 for(const variant of c.variants){let seen=[];const x=run({dataset:'quote',seed:137,delay:6,variant,config:c,emit:o=>seen.push([o.context,o.pattern,o.quote0,o.quote1,o.quote2])});schedules.push(seen);assert.equal(x.traceStates,variant==='single'?18:36);assert.equal(x.postACount,40);assert.equal(x.lateACount,40);assert.equal(x.pending,6);assert.equal(x.delivered,394);}
 for(const s of schedules.slice(1))assert.deepEqual(s,schedules[0]);
});
test('delayed payout carries true origin only for diagnostics; tag correctness and leakage',()=>{
 const e=[];const x=run({dataset:'context',seed:137,delay:3,variant:'tag75',config:c,emit:o=>e.push(o)});
 assert.ok(x.tagAccuracy>.6&&x.tagAccuracy<.9);assert.ok(e.slice(0,3).every(o=>o.rewardOriginTrial===undefined));
 for(const o of e.slice(3)){const origin=e[o.t-3];assert.equal(o.rewardOriginTrial,origin.t);assert.equal(o.rewardOriginContext,origin.context);assert.equal(o.reward,origin.correct?1:-1);assert.equal(o.tagCorrect,o.reportedTag===o.rewardOriginContext);if(o.leak!==null)assert.ok(o.leak>=0&&o.leak<=1+1e-12);}
});
test('seed-level determinism and paired aggregation',()=>{
 const p={dataset:'context',seed:137,delay:1,variant:'tag75',config:c};assert.deepEqual(run(p),run(p));
 const rows=c.variants.flatMap(variant=>c.seeds.map(seed=>run({dataset:'context',seed,delay:1,variant,config:c})));
 const agg=aggregate(rows,{...c,datasets:['context'],delays:[1]});assert.equal(agg.length,6);assert.equal(agg.find(r=>r.variant==='single').postADeltaVsSingle,0);assert.equal(agg.find(r=>r.variant==='two-timescale').postADeltaVsTwo,0);
});
