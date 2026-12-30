import {CONFIG as BASE,rng,makeSchedule,actionFromSpikes,Learner} from './frozen-core.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {createGzip} from 'node:zlib';
import {pipeline} from 'node:stream/promises';
import {once} from 'node:events';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export const CONFIG=Object.freeze({...BASE,seeds:[137,149,163,179,191,211,223,239],trials:800,reversalAt:400,window:80,variants:['single','two-timescale','tag50','tag75','tag100','shuffled']});
const accuracyByVariant={tag50:.5,tag75:.75,tag100:1};
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const sample=(x)=>Number.isFinite(x);
const csv=a=>a.map(x=>x===null||x===undefined?'':String(x)).join(',')+'\n';
const fields=['dataset','seed','delay','variant','t','phase','context','pattern','action','target','correct','quote0','quote1','quote2','rewardOriginTrial','rewardOriginContext','reward','crossed','reportedTag','tagCorrect','eligibleMass','wrongMass','leak'];
export function reportedTag(variant,origin,u,randomBit){
 if(variant==='shuffled')return randomBit;
 if(Object.hasOwn(accuracyByVariant,variant))return u<accuracyByVariant[variant]?origin:1-origin;
 return null;
}
export function run({dataset,seed,delay,variant,config=CONFIG,schedule,emit}){
 if(!config.variants.includes(variant)||!config.delays.includes(delay))throw Error('unknown condition');
 const data=schedule??makeSchedule(seed,dataset,config),initRandom=rng(seed^0x4cd14631),noiseRandom=rng(seed^0xa9fd28f1),shuffleRandom=rng(seed^0x5c4301ed);
 const initial=Array.from({length:2},()=>Array.from({length:config.featureCount},()=>.1*(initRandom()-.5)));
 const routing=Object.hasOwn(accuracyByVariant,variant)||variant==='shuffled';
 // Reuse the frozen core's shuffled route, which reads reportedTag for choosing
 // a bank but continues to use true origin for diagnostics. No core code changes.
 const learner=new Learner(routing?'shuffled':variant,initial,config);
 const q=new Map(), observations=[], deliveries=[];
 for(const s of data){
  const {t,context}=s;
  const {action,eligibility}=actionFromSpikes(learner.weights,s.features,s.actionU,config);
  learner.step(context,eligibility);
  const correct=action===s.target,tag=reportedTag(variant,context,noiseRandom(),+(shuffleRandom()>=.5));
  q.set(t+delay,{originTrial:t,originContext:context,reward:correct?1:-1,reportedTag:tag});
  const e=q.get(t)??null;let payout=null;
  if(e){
   payout=learner.payout({originContext:e.originContext,reward:e.reward,shuffledTag:e.reportedTag});
   q.delete(t);
   deliveries.push({...payout,crossed:e.originContext!==context,tagCorrect:routing?e.reportedTag===e.originContext:null});
  }
  observations.push({context,phase:s.phase,correct});
  if(emit)emit({dataset,seed,delay,variant,t,phase:s.phase,context,pattern:s.pattern,action,target:s.target,correct,quote0:s.quote?.[0],quote1:s.quote?.[1],quote2:s.quote?.[2],rewardOriginTrial:e?.originTrial,rewardOriginContext:e?.originContext,reward:e?.reward,crossed:e?e.originContext!==context:null,reportedTag:e?.reportedTag,tagCorrect:e&&routing?e.reportedTag===e.originContext:null,eligibleMass:payout?.eligibleMass,wrongMass:payout?.wrongMass,leak:payout?.leak});
 }
 const window=config.window;
 const block=(c,p)=>observations.filter(o=>o.context===c&&o.phase===p);
 const acc=a=>avg(a.map(s=>+s.correct));
 const beforeA=block(0,'before'),afterA=block(0,'after'),beforeB=block(1,'before'),afterB=block(1,'after');
 const preA=acc(beforeA.slice(-window)),postA=acc(afterA.slice(0,window)),lateA=acc(afterA.slice(-window)),preB=acc(beforeB.slice(-window)),postB=acc(afterB.slice(0,window));
 const cross=deliveries.filter(e=>e.crossed),nonzero=deliveries.filter(e=>e.leak!==null),nc=cross.filter(e=>e.leak!==null);
 return {dataset,seed,delay,variant,preA,postA,lateA,preB,postB,retentionB:postB-preB,postACount:Math.min(window,afterA.length),lateACount:Math.min(window,afterA.length),postBCount:Math.min(window,afterB.length),tagAccuracy:routing?avg(deliveries.map(e=>+e.tagCorrect)):null,tagAccuracyCross:routing?avg(cross.map(e=>+e.tagCorrect)):null,leakCross:avg(nc.map(e=>e.leak)),leakAll:avg(nonzero.map(e=>e.leak)),crossed:cross.length,nonzeroCross:nc.length,zeroDelivered:deliveries.length-nonzero.length,delivered:deliveries.length,pending:q.size,traceStates:learner.bank.length*learner.size};
}
export function aggregate(rows,config=CONFIG){
 const out=[];
 for(const dataset of config.datasets)for(const delay of config.delays)for(const variant of config.variants){
  const q=rows.filter(x=>x.dataset===dataset&&x.delay===delay&&x.variant===variant);
  const single=rows.filter(x=>x.dataset===dataset&&x.delay===delay&&x.variant==='single');
  const two=rows.filter(x=>x.dataset===dataset&&x.delay===delay&&x.variant==='two-timescale');
  const o={dataset,delay,variant,seeds:q.length,traceStates:q[0]?.traceStates??null};
  for(const k of ['preA','postA','lateA','preB','postB','retentionB','tagAccuracy','tagAccuracyCross','leakCross','leakAll'])o[k]=avg(q.map(x=>x[k]).filter(sample));
  for(const k of ['postA','lateA','retentionB']){
   for(const [id,control]of [['Single',single],['Two',two]]){
    const diffs=q.map(x=>x[k]-control.find(e=>e.seed===x.seed)?.[k]).filter(sample);
    o[k+'DeltaVs'+id]=avg(diffs);o[k+'WinVs'+id]=diffs.filter(n=>n>1e-12).length;o[k+'TieVs'+id]=diffs.filter(n=>Math.abs(n)<=1e-12).length;
   }
  }
  o.crossed=q.reduce((a,x)=>a+x.crossed,0);o.nonzeroCross=q.reduce((a,x)=>a+x.nonzeroCross,0);o.zeroDelivered=q.reduce((a,x)=>a+x.zeroDelivered,0);
  out.push(o);
 }
 return out;
}
async function main([dest]){
 if(!dest)throw Error('Usage: node noisy-origin.mjs NEW_OUTPUT_DIR');
 await mkdir(dest,{recursive:false});const raw=[];const gzip=createGzip({level:6});const target=createWriteStream(path.join(dest,'trial-events.csv.gz'),{flags:'wx'});const pump=pipeline(gzip,target);
 let buffer=csv(fields);const flush=async()=>{if(buffer){const text=buffer;buffer='';if(!gzip.write(text))await once(gzip,'drain');}};
 for(const dataset of CONFIG.datasets)for(const seed of CONFIG.seeds){const schedule=makeSchedule(seed,dataset,CONFIG);for(const delay of CONFIG.delays)for(const variant of CONFIG.variants){raw.push(run({dataset,seed,delay,variant,schedule,emit:x=>{buffer+=csv(fields.map(k=>x[k]));}}));await flush();}}
 await flush();gzip.end();await pump;const summary=aggregate(raw),ks=Object.keys(raw[0]);
 const results={schemaVersion:1,config:CONFIG,definitions:{tagNoise:'Correct origin report with nominal probabilities .5/.75/1; otherwise flip binary cue. Shuffled uses independent seeded binary tag, independent of origin. Agent receives report only when reward arrives. True origin available only to environment/diagnostic.',primary:'First 80 A trials after reversal at trial 400. Late secondary last 80 A trials. Retention B first post 80 minus last pre 80 unchanged B. Same settings otherwise as frozen core.'},raw,summary};
 await writeFile(path.join(dest,'seed-metrics.csv'),csv(ks)+raw.map(x=>csv(ks.map(k=>x[k]))).join(''),{flag:'wx'});await writeFile(path.join(dest,'results.json'),JSON.stringify(results,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({runs:raw.length,trialRows:raw.length*CONFIG.trials}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
