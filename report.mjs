import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=3)=>Number.isFinite(v)?v.toFixed(n):'—';
const colors={single:'#77d4ea',reset:'#f5b574',attenuate:'#f9d66c',tagged:'#76e8b7','two-timescale':'#c2a9f8',shuffled:'#f39ac0',frozen:'#9fafc4'};
const dash={single:'',reset:'7 4',attenuate:'2 3',tagged:'', 'two-timescale':'10 3 2 3',shuffled:'4 5',frozen:'1 6'};
const metrics=[{key:'postA',label:'First 100 A trials after reversal',lo:0,hi:1,zero:.5},{key:'retentionB',label:'B retention (post minus pre)',lo:-1,hi:1,zero:0},{key:'leakCrossing',label:'Wrong-context eligibility fraction*',lo:0,hi:1,zero:null}];
function panel(data,dataset,metric,x,y,w,h){
 const l=55,t=30,r=16,b=42,gx=x+l,gy=y+t,pw=w-l-r,ph=h-t-b;
 const X=d=>gx+pw*d/6,Y=v=>gy+ph-(v-metric.lo)/(metric.hi-metric.lo)*ph;
 let p='<g><rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="10" fill="#18283a" stroke="#30465b"/><text x="'+(x+13)+'" y="'+(y+19)+'" class="small title">'+esc(metric.label)+'</text>';
 for(let j=0;j<5;j++){const v=metric.lo+(metric.hi-metric.lo)*j/4,yy=Y(v);p+='<line x1="'+gx+'" x2="'+(gx+pw)+'" y1="'+yy+'" y2="'+yy+'" stroke="#3a5065"/><text x="'+(gx-8)+'" y="'+(yy+4)+'" text-anchor="end" class="small">'+fmt(v,2)+'</text>';}
 if(metric.zero!==null)p+='<line x1="'+gx+'" x2="'+(gx+pw)+'" y1="'+Y(metric.zero)+'" y2="'+Y(metric.zero)+'" stroke="#a0b2bd" stroke-dasharray="4 5"/>';
 for(const delay of data.config.delays)p+='<text x="'+X(delay)+'" y="'+(gy+ph+19)+'" text-anchor="middle" class="small">'+delay+'</text>';
 p+='<text x="'+(gx+pw/2)+'" y="'+(y+h-5)+'" text-anchor="middle" class="small">Reward delay (trials)</text>';
 for(const v of data.config.variants){
  // Frozen learning control does not modify weights; its hypothetical leak is not drawn.
  if(metric.key==='leakCrossing'&&v==='frozen')continue;
  const items=data.summary.filter(o=>o.dataset===dataset&&o.variant===v).sort((a,b)=>a.delay-b.delay);
  let segment=[];
  const emit=()=>{if(segment.length>1)p+='<polyline points="'+segment.map(q=>X(q.delay)+','+Y(q[metric.key])).join(' ')+'" fill="none" stroke="'+colors[v]+'" stroke-width="'+(v==='tagged'?3:2)+'" stroke-dasharray="'+dash[v]+'"/>';segment=[];};
  for(const o of items){if(!Number.isFinite(o[metric.key])){emit();continue;}segment.push(o);}
  emit();
  for(const o of items.filter(o=>Number.isFinite(o[metric.key]))){const xx=X(o.delay),yy=Y(o[metric.key]);p+='<circle cx="'+xx+'" cy="'+yy+'" r="'+(v==='tagged'?4:3)+'" fill="'+colors[v]+'" stroke="#132131"><title>'+esc(v+'; delay '+o.delay+'; '+metric.label+' '+fmt(o[metric.key],5))+'</title></circle>';}
 }
 return p+'</g>';
}
export function renderChart(data){
 const w=1280,h=856;
 let content='<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title desc" viewBox="0 0 '+w+' '+h+'"><title id="title">TraceSwitch: delayed credit and reversal</title><desc id="desc">Actual seed-mean synthetic results for all delays and methods, two datasets. Exact tables are in the accompanying HTML and JSON. Missing values are omitted. Accuracy and retention concern scripted labels only, not financial outcomes.</desc><style>text{font-family:system-ui,sans-serif;fill:#e7f2f4}.small{font-size:12px;fill:#c1d2e0}.title{font-weight:700;fill:#e7f2f4}</style><rect width="'+w+'" height="'+h+'" fill="#101b29"/><text x="28" y="48" font-size="32" font-weight="700">TraceSwitch</text><text x="28" y="76" font-size="16" fill="#99cfda">Measured synthetic delayed credit • ten paired seeds • no real financial data</text>';
 for(let i=0;i<data.config.variants.length;i++){const v=data.config.variants[i],x=28+i*170;content+='<line x1="'+x+'" y1="109" x2="'+(x+31)+'" y2="109" stroke="'+colors[v]+'" stroke-width="3" stroke-dasharray="'+dash[v]+'"/><text x="'+(x+40)+'" y="114" class="small">'+esc(v)+'</text>';}
 for(let row=0;row<2;row++){
  const dy=147+row*335,dataset=data.config.datasets[row];
  content+='<text x="28" y="'+dy+'" font-size="18" font-weight="700">'+esc(dataset==='context'?'Binary cue reversal':'Artificial quote-pattern labels')+'</text>';
  metrics.forEach((m,i)=>{content+=panel(data,dataset,m,26+i*416,dy+15,402,281);});
 }
 content+='<text x="28" y="815" class="small">* Fraction conditional on nonzero eligible mass at cross-context reward delivery; no crossing at delay 0. Frozen excluded from this diagnostic chart.</text><text x="28" y="839" class="small">Points are means across fixed seeds, not independent trial confidence estimates. Dotted guide denotes chance or zero change where applicable.</text></svg>';
 return content;
}
export function renderHtml(data,svg=renderChart(data)){
 const head=['Task','Delay','Variant','Seeds','Pre A','Pre B','Post A','Post B','Retention B','Final A','Final B','Post A Δ vs single','Leak across context*','Nonzero / all crossing','Zero mass payouts','Recovered seeds'];
 const rows=data.summary.map(r=>[r.dataset,r.delay,r.variant,r.seeds,fmt(r.preA),fmt(r.preB),fmt(r.postA),fmt(r.postB),fmt(r.retentionB),fmt(r.finalA),fmt(r.finalB),fmt(r.deltaPostAVsSingle),r.variant==='frozen'?'not updating':fmt(r.leakCrossing),r.nonzeroCrossing+' / '+r.crossed,r.zeroDelivered,r.recoveryObserved+' / '+r.seeds]);
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';base-uri \'none\'"><title>TraceSwitch synthetic results</title><style>body{margin:0;background:#101b29;color:#e9f2f5;font:16px/1.55 system-ui,sans-serif}main{max-width:1280px;margin:auto;padding:clamp(14px,4vw,40px)}figure{margin:20px 0}svg{display:block;width:100%;height:auto}h1{font-size:clamp(2em,5vw,3.5em)}p{max-width:86ch}aside{border-left:4px solid #e5bd77;padding:10px;background:#1b2b3d}.scroll{overflow:auto;max-width:100%;border:1px solid #41566d}.scroll:focus-visible{outline:3px solid #e5bd77}table{border-collapse:collapse;text-align:left;font-variant-numeric:tabular-nums;font-size:.87em}td,th{padding:7px 10px;white-space:nowrap;border-bottom:1px solid #35495d}th{color:#b8ccdc;background:#172536}caption{text-align:left;padding:10px;font-weight:700}li{margin:.4em 0}</style></head><body><main><h1>TraceSwitch</h1><p>Context-conditioned synaptic eligibility under delayed reinforcement and task reversal. A stochastic event-level toy model, not biological validation.</p><aside><strong>No real market data or recommendations.</strong> The quote example uses invented quote windows and a scripted binary label rule. Actions A/B are arbitrary outputs, not buy/sell trades.</aside><h2>Measured results</h2><figure>'+svg+'<figcaption>Seed-level means. Accuracy is fraction correct on the synthetic label task; missing values are not plotted as zero.</figcaption></figure><div class="scroll" tabindex="0" role="region" aria-label="Exact summary values"><table><caption>All method, task and delay summary values</caption><thead><tr>'+head.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><h2>How to interpret</h2><ul><li>All methods have the same weight architecture and starting weights. Tagged methods receive an additional reward-origin cue; state cost and that extra cue are disclosed.</li><li>Reward leakage is an explanatory trace-mass diagnostic, not a causal estimate of credit correctness; zero leakage for correctly tagged traces follows from construction.</li><li>Reversal changes A only; retention B compares post-reversal and pre-reversal accuracy on unchanged B. Chance is about one half for balanced binary pattern labels, not a financial baseline.</li><li>The quote task shares the synthetic task mechanism with different constructed windows. It is an illustrative transfer of task format, not evidence of market generalization.</li><li>All paired seed results and complete trial events are included separately. No biological fidelity, research priority, price prediction, profitability or production capability is claimed.</li></ul></main></body></html>';
}
async function main([input,dir]){if(!input||!dir)throw Error('Usage: node report.mjs results.json OUTPUT_DIR');const data=JSON.parse(await readFile(input,'utf8'));if(data.schemaVersion!==1||!Array.isArray(data.summary)||!Array.isArray(data.raw))throw Error('Expected actual experiment results');const svg=renderChart(data);await writeFile(path.join(dir,'measured.svg'),svg+'\n',{flag:'wx'});await writeFile(path.join(dir,'report.html'),renderHtml(data,svg),{flag:'wx'});}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1;});
