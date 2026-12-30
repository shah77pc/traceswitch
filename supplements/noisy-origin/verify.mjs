import assert from 'node:assert/strict';
import {createReadStream} from 'node:fs';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
const dir=process.argv[2];if(!dir)throw Error('Usage: node verify.mjs result');
const d=JSON.parse(await readFile(path.join(dir,'results.json'),'utf8'));const rawMap=new Map(d.raw.map(r=>[[r.dataset,r.seed,r.delay,r.variant].join('/'),r]));
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
const near=(a,b)=>{if(a===null||b===null)assert.equal(a,b);else assert.ok(Math.abs(a-b)<1e-12);};
let keys=null,prior=null,state=null,total=0,runs=0;
function finish(){
 if(!state)return;const r=rawMap.get(prior);assert.ok(r);assert.equal(state.n,d.config.trials);assert.equal(state.cross,r.crossed);assert.equal(state.delivered,r.delivered);assert.equal(state.nonzeroCross,r.nonzeroCross);
 const a=mean(state.afterA.slice(0,d.config.window)),late=mean(state.afterA.slice(-d.config.window)),retain=mean(state.afterB.slice(0,d.config.window))-mean(state.beforeB.slice(-d.config.window));
 near(a,r.postA);near(late,r.lateA);near(retain,r.retentionB);near(mean(state.leak),r.leakCross);near(mean(state.tags),r.tagAccuracy);runs++;
}
for await(const line of createInterface({input:createReadStream(path.join(dir,'trial-events.csv.gz')).pipe(createGunzip()),crlfDelay:Infinity})){
 if(!keys){keys=line.split(',');continue;}const parts=line.split(',');assert.equal(parts.length,keys.length);const x=Object.fromEntries(keys.map((k,i)=>[k,parts[i]])),key=[x.dataset,x.seed,x.delay,x.variant].join('/');
 if(key!==prior){finish();prior=key;state={n:0,recent:new Map(),afterA:[],beforeB:[],afterB:[],cross:0,delivered:0,nonzeroCross:0,leak:[],tags:[]};}
 assert.equal(+x.t,state.n);assert.equal(x.phase,+x.t<d.config.reversalAt?'before':'after');assert.equal(x.correct,String(x.action===x.target));assert.equal(+x.target,(+x.pattern)^(+x.context)^+(+x.t>=d.config.reversalAt&&+x.context===0));
 if(x.dataset==='quote')assert.equal(+x.pattern,+(+x.quote2>+x.quote0));
 if(x.phase==='after'&&x.context==='0')state.afterA.push(+(x.correct==='true'));
 if(x.context==='1')state[x.phase==='after'?'afterB':'beforeB'].push(+(x.correct==='true'));
 if(x.rewardOriginTrial!==''){
  const origin=+x.rewardOriginTrial===+x.t?x:state.recent.get(+x.rewardOriginTrial);assert.ok(origin);assert.equal(+x.rewardOriginTrial,+x.t-(+x.delay));assert.equal(x.rewardOriginContext,origin.context);assert.equal(+x.reward,origin.correct==='true'?1:-1);assert.equal(x.crossed,String(origin.context!==x.context));state.delivered++;
  if(x.reportedTag!==''){assert.equal(x.tagCorrect,String(x.reportedTag===x.rewardOriginContext));state.tags.push(+(x.tagCorrect==='true'));if(x.variant==='tag100')assert.equal(x.tagCorrect,'true');}
  else assert.equal(x.tagCorrect,'');
  if(x.crossed==='true'){state.cross++;if(x.leak!==''){state.nonzeroCross++;state.leak.push(+x.leak);}}
 }
 state.recent.set(+x.t,{context:x.context,correct:x.correct});state.recent.delete(+x.t-Math.max(...d.config.delays));state.n++;total++;
}
finish();assert.equal(runs,d.raw.length);assert.equal(total,runs*d.config.trials);console.log(JSON.stringify({verifiedRuns:runs,verifiedRawTrialRows:total,checks:['reward chronology','true vs reported tag','scripted targets','quote direction','primary','late secondary','retention','cross-context leakage','realized tag accuracy']}));
