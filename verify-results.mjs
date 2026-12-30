import {createReadStream} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import assert from 'node:assert/strict';
import path from 'node:path';

const dest=process.argv[2];if(!dest)throw Error('Usage: node verify-results.mjs result');
const data=JSON.parse(await readFile(path.join(dest,'results.json'),'utf8'));
const {config}=data;const states=new Map();
const source=createReadStream(path.join(dest,'trial-events.csv.gz')).pipe(createGunzip());
let fields=null,n=0;
for await(const line of createInterface({input:source,crlfDelay:Infinity})){
 if(!fields){fields=line.split(',');continue;}
 const raw=line.split(',');assert.equal(raw.length,fields.length);const x=Object.fromEntries(fields.map((k,i)=>[k,raw[i]]));
 const key=[x.dataset,x.seed,x.delay,x.variant].join('/');let z=states.get(key);if(!z){z={n:0,recent:new Map(),aBefore:[],bBefore:[],aAfter:[],bAfter:[],crossLeak:[],crossed:0,delivered:0,zero:0};states.set(key,z);}
 assert.equal(+x.t,z.n);assert.equal(x.phase,+x.t<config.reversalAt?'before':'after');assert.equal(x.correct,String(x.action===x.target));assert.equal(+x.target,(+x.pattern)^(+x.context)^+(+x.t>=config.reversalAt&&+x.context===0));
 if(x.dataset==='quote')assert.equal(+x.pattern,+(Number(x.quote2)>Number(x.quote0)));
 const slot=(x.context==='0'?'a':'b')+(x.phase==='before'?'Before':'After');z[slot].push(+(x.correct==='true'));
 if(x.deliveryOriginTrial!==''){
  z.delivered++;const origin=z.recent.get(+x.deliveryOriginTrial)??(+x.deliveryOriginTrial===+x.t?x:null);assert.ok(origin);assert.equal(+x.deliveryOriginTrial,+x.t-Number(x.delay));assert.equal(x.deliveryOriginContext,origin.context);assert.equal(+x.deliveryReward,origin.correct==='true'?1:-1);assert.equal(x.deliveryCrossed,String(origin.context!==x.context));
  if(x.leak==='')z.zero++;else {assert.ok(+x.leak>=-1e-12&&+x.leak<=1+1e-12);if(x.variant==='tagged')assert.equal(+x.leak,0);}
  if(x.deliveryCrossed==='true'){z.crossed++;if(x.leak!=='')z.crossLeak.push(+x.leak);}
 }
 z.recent.set(+x.t,{context:x.context,correct:x.correct});z.recent.delete(+x.t-Math.max(...config.delays));z.n++;n++;
}
const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
const near=(a,b)=>{if(a===null||b===null)assert.equal(a,b);else assert.ok(Math.abs(a-b)<1e-12,'numeric mismatch');};
for(const r of data.raw){
 const z=states.get([r.dataset,r.seed,r.delay,r.variant].join('/'));assert.ok(z);assert.equal(z.n,config.trials);assert.equal(z.crossed,r.crossed);assert.equal(z.delivered,r.delivered);assert.equal(z.zero,r.zeroDelivered);
 near(mean(z.aAfter.slice(0,config.window)),r.postA);
 near(mean(z.bAfter.slice(0,config.window))-mean(z.bBefore.slice(-config.window)),r.retentionB);
 near(mean(z.aAfter.slice(-config.window)),r.finalA);
 near(mean(z.crossLeak),r.leakCrossing);
}
assert.equal(states.size,data.raw.length);assert.equal(n,data.raw.length*config.trials);
console.log(JSON.stringify({verifiedRuns:states.size,verifiedTrialRows:n,checks:['reward origin and timing','scripted target labels','synthetic quote direction','primary post-A accuracy','retention B','final A accuracy','cross-context eligibility leakage']}));
