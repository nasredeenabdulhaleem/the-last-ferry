// Scoring model of the route table in story/README.md ("Scores and endings").
// Plays millions of random games and shows that no single option, and no pair
// of options, rules out Morning. Run: node story/check/scoring-model.mjs
// Keep it in step with the table when a route changes.
const D = { n2:['warn','stove','nothing'], n3:['letter','wait','nothing'], n4:['protect','nothing'], n5:['photos','log','quiet'],
  n5key:[1,0], n6:['hide','warn','send'], n6led:[1,0], n7:['now','wait','trans'], n7kunle:[1,0], n7led:[1,0],
  n8:['record','watch','dream'], n9:['self','tell'], n9led:[1,0], bond:[1,0],
  s_risi:[1,0], s_couple:[1,0], s_nengi:[1,0], s_sunny:[1,0], s_wariso:[1,0], s_boma:[1,0],
  q_father:[1,0], q_gate:[1,0], q_wariso:[1,0], n11:['mend','other'] };
const keys = Object.keys(D);
function valid(c){ return c.s_risi+c.s_couple+c.s_nengi+c.s_sunny+c.s_wariso+c.s_boma<=3 && c.q_father+c.q_gate+c.q_wariso<=3; }
function end(c){
  let ev=0, pH=false,pW=false,pL=false, tR=false,tC=false,tG=false,tS=false,tD=false, job='op', hal='no', goes=false, shaken=false;
  const proof=()=> (ev>=1)+pH+pW+pL;
  if(c.n2=='warn') tR=true;
  if(c.n3!='nothing') tC=true; const left = c.n3=='nothing';
  if(c.n4=='protect') tG=true;
  if(c.n5=='photos'){ev=2;job='sacked';tG=true} if(c.n5=='log'){ev=1;tG=true} if(c.n5=='quiet') job='keys';
  if(c.n5key) tR=true;
  if(c.n6=='hide'){pH=true;hal='recalled'} if(c.n6=='warn') hal='town'; if(c.n6=='send'){hal='town'; ev=Math.min(2,ev+1)}
  if(c.n6led) pL=true;
  if(c.n7=='now'){tS=true;pH=true} if(c.n7=='trans') tS=true;
  if(c.n7kunle) tC=true; if(c.n7led) pL=true;
  if(c.n8=='record') pW=true; if(c.n8=='watch'){shaken=true; if(job=='sacked') job='op'}
  if(c.n7=='wait' && proof()>=2) tS=true;            // night 9 recap
  if(c.n9led) pL=true;
  if(c.n9=='self') tD=true; else if(c.bond) tD=true;
  // night 10
  if(left){pH=true; if(hal=='recalled') hal='returned'}
  if(c.s_risi) tR=true; if(c.s_couple) tC=true; if(c.s_nengi) tG=true; if(c.s_sunny) tS=true;
  if(c.s_wariso && shaken) pW=true; if(c.s_boma) ev=Math.min(2,ev+1);
  if((c.s_boma||c.s_nengi) && tG) goes=true;
  if(hal=='recalled' && proof()>=3) hal='returned';
  // night 11
  if(c.q_father) pL=true; if(c.q_gate && tG) goes=true; if(c.q_wariso && shaken) pW=true;
  if(hal=='recalled' && proof()>=3) hal='returned';
  if(c.n11=='mend') tD=true;
  const P=proof(), T=tR+tC+tG+tS+tD, gate = job!='sacked'||goes||hal=='town'||hal=='returned';
  return P>=3&&T>=3&&gate?'M':T>=3?'E':'T';
}
const opts=[]; for(const k of keys) for(const o of D[k]) opts.push([k,o]);
const idx=new Map(opts.map((o,i)=>[o.join('='),i]));
const n=opts.length, single=new Uint8Array(n), pair=new Uint8Array(n*n), count={M:0,E:0,T:0};
const tripleMiss=new Map();
let seed=7; const r=()=> (seed=(seed*1664525+1013904223)>>>0)/4294967296;
const N=4e6; let tot=0;
for(let i=0;i<N;i++){
  const c={}; for(const k of keys){const a=D[k]; c[k]=a[Math.floor(r()*a.length)];}
  if(!valid(c)) continue; tot++;
  const e=end(c); count[e]++;
  if(e=='M'){ const ids=keys.map(k=>idx.get(k+'='+c[k])); for(const a of ids){single[a]=1; for(const b of ids) pair[a*n+b]=1;} }
}
console.log('sampled valid play-throughs:',tot, 'Morning',(100*count.M/tot).toFixed(1)+'%','Everybody Out',(100*count.E/tot).toFixed(1)+'%','Three Seats',(100*count.T/tot).toFixed(1)+'%');
const bad1=opts.filter((o,i)=>!single[i]); console.log('single options with no Morning witness:',bad1.length, bad1.map(o=>o.join('=')).join(', '));
let bad2=[]; for(let a=0;a<n;a++)for(let b=a+1;b<n;b++){ if(opts[a][0]==opts[b][0]) continue; if(!pair[a*n+b]) bad2.push(opts[a].join('=')+' + '+opts[b].join('='));}
console.log('pairs of options with no Morning witness:',bad2.length, bad2.slice(0,20).join(' ; '));
// worst-case: all "primary" misses at once, catch-ups only
const worst={n2:'nothing',n3:'nothing',n4:'nothing',n5:'quiet',n5key:1,n6:'send',n6led:1,n7:'wait',n7kunle:1,n7led:0,n8:'dream',n9:'tell',n9led:0,bond:1,s_risi:0,s_couple:0,s_nengi:1,s_sunny:1,s_wariso:0,s_boma:0,q_father:0,q_gate:0,q_wariso:0,n11:'mend'};
console.log('every dawn choice "do nothing / safest", catch-ups taken ->',end(worst));
const lazy={n2:'nothing',n3:'nothing',n4:'nothing',n5:'quiet',n5key:0,n6:'hide',n6led:0,n7:'wait',n7kunle:0,n7led:0,n8:'dream',n9:'tell',n9led:0,bond:0,s_risi:0,s_couple:0,s_nengi:0,s_sunny:0,s_wariso:0,s_boma:0,q_father:0,q_gate:0,q_wariso:0,n11:'other'};
console.log('nothing done at all ->',end(lazy));
const greedy={n2:'warn',n3:'letter',n4:'protect',n5:'photos',n5key:0,n6:'hide',n6led:0,n7:'now',n7kunle:0,n7led:0,n8:'record',n9:'self',n9led:0,bond:0,s_risi:0,s_couple:0,s_nengi:0,s_sunny:0,s_wariso:0,s_boma:0,q_father:0,q_gate:0,q_wariso:0,n11:'other'};
console.log('proof-greedy (photos, hide, record), no catch-ups ->',end(greedy));
