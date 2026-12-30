import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const esc=x=>String(x??'—').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number.isFinite(x)?x.toFixed(3):'—';
const colors={single:'#88a9c6','two-timescale':'#c1a9ee',tag50:'#f4bb76',tag75:'#f5df7e',tag100:'#75e2bd',shuffled:'#f49cc0'};
const dashes={single:'4 5','two-timescale':'10 4 2 4',tag50:'4 3',tag75:'2 3',tag100:'',shuffled:'1 5'};
const specs=[['postA','Primary: first 80 post-reversal A',0,1,.5],['lateA','Secondary: last 80 post-reversal A',0,1,.5],['leakCross','Wrong-context trace mass at crossing',0,1,null],['tagAccuracy','Realized origin-tag accuracy',0,1,.5]];
export function chart(d){
 let body='<rect x="0" y="0" width="1280" height="1010" fill="#101b29"/><text x="26" y="44" font-size="31" font-weight="700">TraceSwitch / Noisy origin cues</text><text x="26" y="71" class="small">Fresh paired seeds • synthetic tasks • measured means</text>';
 d.config.variants.forEach((v,i)=>{const x=25+i*205;body+='<line x1="'+x+'" x2="'+(x+34)+'" y1="101" y2="101" stroke="'+colors[v]+'" stroke-width="3" stroke-dasharray="'+dashes[v]+'"/><text x="'+(x+42)+'" y="105" class="small">'+esc(v)+'</text>';});
 for(let ds=0;ds<d.config.datasets.length;ds++){
  const dataset=d.config.datasets[ds],dy=130+ds*425;
  body+='<text x="26" y="'+dy+'" font-size="18" font-weight="650">'+esc(dataset==='context'?'Binary cue reversal':'Synthetic quote labels')+'</text>';
  for(let k=0;k<specs.length;k++){
   const [key,label,lo,hi,guide]=specs[k],x=20+k*315,y=dy+15,w=305,h=345,l=42,t=45,pw=w-l-15,ph=h-t-45;
   const X=v=>x+l+pw*v/6,Y=v=>y+t+ph-(v-lo)/(hi-lo)*ph;
   body+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="10" fill="#18283a" stroke="#3a5065"/><text x="'+(x+10)+'" y="'+(y+19)+'" class="tiny">'+esc(label)+'</text>';
   for(let i=0;i<=4;i++){const val=i*.25,yy=Y(val);body+='<line x1="'+(x+l)+'" x2="'+(x+l+pw)+'" y1="'+yy+'" y2="'+yy+'" stroke="#40566b"/><text x="'+(x+l-5)+'" y="'+(yy+4)+'" text-anchor="end" class="small">'+val.toFixed(2)+'</text>';}
   if(guide!==null)body+='<line x1="'+(x+l)+'" x2="'+(x+l+pw)+'" y1="'+Y(guide)+'" y2="'+Y(guide)+'" stroke="#a5bfce" stroke-dasharray="4 5"/>';
   for(const z of d.config.delays)body+='<text class="small" x="'+X(z)+'" y="'+(y+h-23)+'" text-anchor="middle">'+z+'</text>';
   body+='<text class="small" x="'+(x+l+pw/2)+'" y="'+(y+h-5)+'" text-anchor="middle">Reward delay (trials)</text>';
   for(const v of d.config.variants){
    let seg=[];const emit=()=>{if(seg.length>1)body+='<polyline points="'+seg.map(r=>X(r.delay)+','+Y(r[key])).join(' ')+'" fill="none" stroke="'+colors[v]+'" stroke-width="'+(v==='tag100'?3:2)+'" stroke-dasharray="'+dashes[v]+'"/>';seg=[];};
    const a=d.summary.filter(r=>r.dataset===dataset&&r.variant===v).sort((a,b)=>a.delay-b.delay);
    for(const r of a){if(!Number.isFinite(r[key])){emit();continue;}seg.push(r);}emit();
    for(const r of a.filter(r=>Number.isFinite(r[key]))){const xx=X(r.delay),yy=Y(r[key]);body+='<circle cx="'+xx+'" cy="'+yy+'" r="3" fill="'+colors[v]+'" stroke="#132131"><title>'+esc(v+' '+r.delay+' '+label+' '+fmt(r[key]))+'</title></circle>';}
   }
  }
 }
 body+='<text x="26" y="981" class="small">Missing values are omitted. Delays of 0 have no context-crossing rewards. Untagged controls have no tag accuracy. All accuracy is on scripted labels.</text>';
 return '<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title desc" viewBox="0 0 1280 1010"><title id="title">Noisy origin cue measured synthetic results</title><desc id="desc">Four panels per task plot primary, secondary, leakage and realized tag accuracy by delay, with six methods. Complete values are in adjacent table.</desc><style>text{font-family:system-ui,sans-serif;fill:#eaf2f5}.small{font-size:12px;fill:#c1d1df}.tiny{font-size:12px;font-weight:700}</style>'+body+'</svg>';
}
export function html(d,svg){
 const headings=['Task','Delay','Variant','Seeds','Trace scalars','Pre A','Primary A','Late A','Retention B','Primary Δ single','Primary Δ two','Late Δ single','Late Δ two','Tag accuracy','Cross leakage'];
 const rows=d.summary.map(r=>[r.dataset,r.delay,r.variant,r.seeds,r.traceStates,...['preA','postA','lateA','retentionB','postADeltaVsSingle','postADeltaVsTwo','lateADeltaVsSingle','lateADeltaVsTwo','tagAccuracy','leakCross'].map(k=>fmt(r[k]))]);
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>TraceSwitch noisy origin</title><style>body{background:#101b29;color:#eaf2f5;font:16px/1.55 system-ui;margin:0}main{max-width:1280px;margin:auto;padding:clamp(12px,4vw,35px)}svg{width:100%;height:auto}figure{margin:0}p{max-width:85ch}.scroll{overflow:auto;border:1px solid #4c6075}.scroll:focus-visible{outline:3px solid #f5df7e}table{border-collapse:collapse;text-align:left;font-size:.85rem;font-variant-numeric:tabular-nums}th,td{padding:7px 10px;border-bottom:1px solid #3b5066;white-space:nowrap}caption{font-weight:700;text-align:left;padding:12px}</style><main><h1>TraceSwitch / Noisy origin cues</h1><p>Fresh-seed follow-up to a simplified event-level reward-modulated eligibility experiment. The quote example uses normalized synthetic observations and arbitrary binary labels; not market prediction or financial action.</p><figure>'+svg+'<figcaption>Means across eight paired seeds. No confidence claims. Missing values are not zero.</figcaption></figure><h2>Exact summary</h2><div class="scroll" tabindex="0" role="region" aria-label="Measured summary"><table><caption>All methods, delays and tasks</caption><thead><tr>'+headings.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></main></html>';
}
const [input,dest]=process.argv.slice(2);if(!input||!dest)throw Error('Usage: node report.mjs results.json OUTPUT_DIR');const d=JSON.parse(await readFile(input,'utf8'));if(d.schemaVersion!==1||!Array.isArray(d.summary))throw Error('Expected measured results');const s=chart(d);await writeFile(path.join(dest,'measured.svg'),s+'\n',{flag:'wx'});await writeFile(path.join(dest,'report.html'),html(d,s),{flag:'wx'});
