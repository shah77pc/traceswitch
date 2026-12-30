import {mkdir,writeFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {createGzip} from 'node:zlib';
import {pipeline} from 'node:stream/promises';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

export const CONFIG=Object.freeze({seeds:[11,23,37,47,59,71,83,97,109,127],delays:[0,1,3,6],variants:['single','reset','attenuate','tagged','two-timescale','shuffled','frozen'],datasets:['context','quote'],trials:1200,reversalAt:600,window:100,featureCount:9,tau:3,fastTau:1.5,slowTau:6,learningRate:.045,weightBound:2,baseLatencyMs:8,pairTauMs:20});
export function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}
const clipped=(x,b)=>Math.max(-b,Math.min(b,x));
const zeros=n=>Array(n).fill(0);
const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
const choice=(u,n)=>Math.floor(u*n);

export function features(c,p){if(![0,1].includes(c)||![0,1].includes(p))throw Error('binary context/pattern required');return [1,+(p===0),+(p===1),+(c===0),+(c===1),+(c===0&&p===0),+(c===0&&p===1),+(c===1&&p===0),+(c===1&&p===1)];}

export function makeSchedule(seed,dataset='context',config=CONFIG){
 if(!config.datasets.includes(dataset))throw Error('unknown dataset');
 const random=rng((seed^0xa941e2b3^(dataset==='quote'?0x1234abcd:0))>>>0), actionRandom=rng(seed^0xb3c79173), tagRandom=rng(seed^0x519a22a7);
 let context=choice(random(),2), remain=0, out=[];
 for(let t=0;t<config.trials;t++){
   if(remain===0){if(t)context=1-context;remain=3+choice(random(),5);}remain--;
   const latent=choice(random(),2); let pattern=latent, quote=null;
   if(dataset==='quote'){
     // Invented normalized quotes; only the within-window direction is extracted.
     const origin=100+(random()-.5)*.2, step=(latent?1:-1)*(context===0?(.02+.02*random()):(.06+.04*random()));
     const mid=context===0?origin+step:origin-step*.35; // smooth versus an initial opposite tick
     quote=[origin,mid+(random()-.5)*.01,origin+2*step+(random()-.5)*.01].map(n=>+n.toFixed(5));
     pattern=+(quote[2]>quote[0]);
   }
   const reversal=t>=config.reversalAt&&context===0;
   const target=pattern^context^(reversal?1:0);
   out.push({t,context,pattern,quote,target,phase:t<config.reversalAt?'before':'after',features:features(context,pattern),actionU:[actionRandom(),actionRandom()],shuffledTag:choice(tagRandom(),2)});
 }
 return out;
}

export function actionFromSpikes(weights,x,u,config=CONFIG){
 // One spike at time zero for each active input feature; competing output cells
 // draw exponential first-spike times with rates set by current synaptic drive.
 const logits=weights.map(w=>w.reduce((s,z,i)=>s+z*x[i],0)/Math.sqrt(x.reduce((a,b)=>a+b,0)));
 const latency=logits.map((z,i)=>-Math.log(Math.max(1e-12,1-u[i]))*config.baseLatencyMs/Math.exp(clipped(z,8)));
 const action=latency[0]<=latency[1]?0:1;
 const eligibility=zeros(x.length*2);const pairFactor=Math.exp(-latency[action]/config.pairTauMs);
 x.forEach((val,i)=>{if(val>0)eligibility[action*x.length+i]=pairFactor*val;});
 return {action,latency,eligibility};
}

export class Learner {
 constructor(variant,initial,config=CONFIG){
  if(!config.variants.includes(variant))throw Error('unknown variant');
  this.variant=variant;this.config=config;this.weights=initial.map(w=>w.slice());this.size=config.featureCount*2;this.prev=null;
  const two=['tagged','shuffled','two-timescale'].includes(variant);
  this.bank=Array.from({length:two?2:1},()=>zeros(this.size));
  // Diagnostic-only shadow of contributions by origin context. It is not read
  // by the learning update and is excluded from algorithmic trace-state counts.
  this.shadow=this.bank.map(()=>[zeros(this.size),zeros(this.size)]);
 }
 step(context,e){
  const {variant,config}=this;
  for(let k=0;k<this.bank.length;k++){
   const tau=variant==='two-timescale'?(k?config.slowTau:config.fastTau):config.tau;
   let factor=Math.exp(-1/tau);
   if(this.prev!==null&&context!==this.prev){if(variant==='reset')factor=0;if(variant==='attenuate')factor*=.25;}
   for(let i=0;i<this.size;i++){this.bank[k][i]*=factor;this.shadow[k][0][i]*=factor;this.shadow[k][1][i]*=factor;}
  }
  let banks=['tagged','shuffled'].includes(variant)?[context]:this.bank.map((_,i)=>i);
  for(const k of banks)for(let i=0;i<this.size;i++){this.bank[k][i]+=e[i];this.shadow[k][context][i]+=e[i];}
  this.prev=context;
 }
 payout({originContext,reward,shuffledTag}){
  const {variant,config}=this;
  let indexes, factors;
  if(variant==='tagged'||variant==='shuffled'){indexes=[variant==='tagged'?originContext:shuffledTag];factors=[1];}
  else if(variant==='two-timescale'){indexes=[0,1];factors=[.5,.5];}
  else {indexes=[0];factors=[1];}
  let total=0,wrong=0;
  for(let i=0;i<this.size;i++){
   let value=0,bad=0;
   for(let j=0;j<indexes.length;j++){value+=factors[j]*this.bank[indexes[j]][i];bad+=factors[j]*this.shadow[indexes[j]][1-originContext][i];}
   total+=Math.abs(value);wrong+=Math.abs(bad);
   if(variant!=='frozen'){const a=Math.floor(i/config.featureCount),f=i%config.featureCount;this.weights[a][f]=clipped(this.weights[a][f]+config.learningRate*reward*value,config.weightBound);}
  }
  return {eligibleMass:total,wrongMass:wrong,leak:total>1e-12?wrong/total:null};
 }
}

export function runTrialSet({seed,delay,variant,dataset,config=CONFIG,schedule,emit}){
 if(!Number.isInteger(delay)||delay<0)throw Error('nonnegative integer delay required');
 const data=schedule??makeSchedule(seed,dataset,config), initialRandom=rng(seed^0x4cd14631);
 // All conditions start from identical weights and see identical exogenous
 // context/pattern/action-randomness streams. Their actions/rewards can diverge.
 const initial=Array.from({length:2},()=>Array.from({length:config.featureCount},()=>.1*(initialRandom()-.5)));
 const learner=new Learner(variant,initial,config), queue=new Map(), observations=[], payoutSamples=[];
 for(const trial of data){
   const {t,context,features:x}=trial;
   // Learner receives current features plus context, not target or future sequence.
   const {action,latency,eligibility}=actionFromSpikes(learner.weights,x,trial.actionU,config);
   learner.step(context,eligibility);
   const correct=action===trial.target, reward=correct?1:-1;
   queue.set(t+delay,{originTrial:t,originContext:context,reward,shuffledTag:trial.shuffledTag});
   const event=queue.get(t)??null;let payout=null;
   if(event){payout=learner.payout(event);queue.delete(t);payoutSamples.push({...payout,crossed:event.originContext!==context,originPhase:event.originTrial<config.reversalAt?'before':'after'});}
   const obs={t,context,pattern:trial.pattern,phase:trial.phase,action,target:trial.target,correct,winningLatencyMs:latency[action],quote:trial.quote};
   observations.push(obs);
   if(emit)emit({...obs,seed,delay,variant,dataset,deliveryOriginTrial:event?.originTrial??null,deliveryOriginContext:event?.originContext??null,deliveryReward:event?.reward??null,deliveryCrossed:event?event.originContext!==context:null,eligibleMass:payout?.eligibleMass??null,wrongMass:payout?.wrongMass??null,leak:payout?.leak??null});
 }
 // Delayed rewards after the final scheduled trial are deliberately not applied.
 // A completed run is defined at this fixed observation budget.
 const accuracy=items=>mean(items.map(e=>+e.correct));
 const beforeA=observations.filter(o=>o.phase==='before'&&o.context===0),beforeB=observations.filter(o=>o.phase==='before'&&o.context===1);
 const afterA=observations.filter(o=>o.phase==='after'&&o.context===0),afterB=observations.filter(o=>o.phase==='after'&&o.context===1);
 const window=config.window, preA=accuracy(beforeA.slice(-window)), preB=accuracy(beforeB.slice(-window)), postA=accuracy(afterA.slice(0,window)),postB=accuracy(afterB.slice(0,window)), finalA=accuracy(afterA.slice(-window)),finalB=accuracy(afterB.slice(-window));
 const crossing=payoutSamples.filter(e=>e.crossed), qualified=payoutSamples.filter(e=>e.leak!==null), cq=crossing.filter(e=>e.leak!==null);
 const rolling=Array.from({length:Math.floor(afterA.length/20)},(_,i)=>accuracy(afterA.slice(i*20,i*20+20)));
 const recovered=rolling.findIndex((a,i)=>i+1<rolling.length&&a>=.75&&rolling[i+1]>=.75);
 return {dataset,seed,delay,variant,preA,preB,postA,postB,finalA,finalB,retentionB:preB===null||postB===null?null:postB-preB,overall:accuracy(observations),allCount:observations.length,postACount:Math.min(window,afterA.length),postBCount:Math.min(window,afterB.length),recoveryA:recovered<0?null:(recovered+2)*20,delivered:payoutSamples.length,pending:queue.size,crossed:crossing.length,nonzeroDelivered:qualified.length,nonzeroCrossing:cq.length,zeroDelivered:payoutSamples.length-qualified.length,leakAll:mean(qualified.map(x=>x.leak)),leakCrossing:mean(cq.map(x=>x.leak)),meanEligible:mean(payoutSamples.map(x=>x.eligibleMass)),retainedFinalCrossing:mean(cq.filter(e=>e.originPhase==='after').map(e=>e.leak)),traceStates:learner.bank.length*learner.size};
}

const csvLine=(values)=>values.map(v=>v===null||v===undefined?'':String(v)).join(',')+'\n';
const trialKeys=['dataset','seed','delay','variant','t','context','pattern','phase','action','target','correct','winningLatencyMs','quote0','quote1','quote2','deliveryOriginTrial','deliveryOriginContext','deliveryReward','deliveryCrossed','eligibleMass','wrongMass','leak'];

export function aggregate(raw,config=CONFIG){
 const metric=['preA','preB','postA','postB','finalA','finalB','retentionB','overall','recoveryA','leakAll','leakCrossing','meanEligible','retainedFinalCrossing'];
 const out=[];
 for(const dataset of config.datasets)for(const delay of config.delays)for(const variant of config.variants){
  const rows=raw.filter(x=>x.dataset===dataset&&x.delay===delay&&x.variant===variant), single=raw.filter(x=>x.dataset===dataset&&x.delay===delay&&x.variant==='single');
  let v={dataset,delay,variant,seeds:rows.length};
  for(const k of metric)v[k]=mean(rows.map(x=>x[k]).filter(Number.isFinite));
  v.recoveryObserved=rows.filter(x=>Number.isFinite(x.recoveryA)).length;
  v.nonzeroCrossing=rows.reduce((a,b)=>a+b.nonzeroCrossing,0);v.crossed=rows.reduce((a,b)=>a+b.crossed,0);v.zeroDelivered=rows.reduce((a,b)=>a+b.zeroDelivered,0);v.delivered=rows.reduce((a,b)=>a+b.delivered,0);
  v.deltaPostAVsSingle=mean(rows.map(x=>x.postA-single.find(s=>s.seed===x.seed)?.postA).filter(Number.isFinite));
  v.deltaRetentionBVsSingle=mean(rows.map(x=>x.retentionB-single.find(s=>s.seed===x.seed)?.retentionB).filter(Number.isFinite));v.traceStates=rows[0]?.traceStates??null;
  out.push(v);
 }
 return out;
}

async function main([dest]) {
 if(!dest)throw Error('Usage: node traceswitch.mjs NEW_OUTPUT_DIR');
 await mkdir(dest,{recursive:false});
 const gzip=createGzip({level:6});const target=createWriteStream(path.join(dest,'trial-events.csv.gz'),{flags:'wx'});const pumping=pipeline(gzip,target);
 const raw=[];let buffer=csvLine(trialKeys);
 const flush=async()=>{if(buffer){const chunk=buffer;buffer='';if(!gzip.write(chunk))await once(gzip,'drain');}};
 for(const dataset of CONFIG.datasets)for(const seed of CONFIG.seeds){
  const schedule=makeSchedule(seed,dataset,CONFIG);
  for(const delay of CONFIG.delays)for(const variant of CONFIG.variants){
   raw.push(runTrialSet({seed,delay,variant,dataset,schedule,emit:o=>{
    buffer+=csvLine(trialKeys.map(k=>k==='quote0'?o.quote?.[0]:k==='quote1'?o.quote?.[1]:k==='quote2'?o.quote?.[2]:o[k]));
   }}));await flush();
  }
 }
 await flush();gzip.end();await pumping;
 const summary=aggregate(raw),keys=Object.keys(raw[0]);
 const json={schemaVersion:1,config:CONFIG,definitions:{primary:'First 100 context-A trials following reversal. Reversal changes A only; context B retention is post first 100 minus pre last 100.',leak:'L1 mass from wrong-context eligibility contributions divided by total positive mass at reward delivery, conditional on nonzero mass. Diagnostic shadows not used to update weights.',recovery:'First completion of two successive 20-A-trial bins at >=75%; null if no such two bins.',delay:'The same step current action is registered before reward due on that step is applied. 0 is immediate; final pending rewards are not applied.',quote:'Completely invented normalized quote windows; artificial target label A/B defined by script, no financial signal or return.'},raw,summary};
 await writeFile(path.join(dest,'seed-metrics.csv'),csvLine(keys)+raw.map(x=>csvLine(keys.map(k=>x[k]))).join(''),{flag:'wx'});
 await writeFile(path.join(dest,'results.json'),JSON.stringify(json,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({runs:raw.length,trials:raw.length*CONFIG.trials,variants:CONFIG.variants,seeds:CONFIG.seeds.length,delays:CONFIG.delays}));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
