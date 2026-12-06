import { makeTerrain } from '../terrain.js';
const rng=s=>{let a=s>>>0;return()=>{a=(a+0x6d2b79f5)|0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296}};
for (const seed of [1,2,3,42,777,12345]) {
  const t0=performance.now(); const T=makeTerrain(8192,rng(seed*52361+7>>>0)); const ms=Math.round(performance.now()-t0);
  const N=T.N, seen=new Uint8Array(N*N), comps=[]; let landN=0, mnt=0, plain=0, forest=0;
  for(let s=0;s<N*N;s++){ if(T.h[s]>=0.36)landN++; if(T.h[s]>=0.72)mnt++; if(T.h[s]>=0.42&&T.h[s]<0.70)plain++;
    if(seen[s]||T.h[s]<0.36)continue; const l=[s];seen[s]=1; for(let q=0;q<l.length;q++){const i=l[q],x=i%N;for(const j of [x>0?i-1:-1,x<N-1?i+1:-1,i-N,i+N]) if(j>=0&&j<N*N&&!seen[j]&&T.h[j]>=0.36){seen[j]=1;l.push(j)}} comps.push(l.length);}
  comps.sort((a,b)=>b-a); const f=x=>(x/(N*N)*100).toFixed(1);
  console.log(seed,ms+'ms','land%',f(landN),'mount%',f(mnt),'plain%',f(plain),'comps',comps.length,'top',comps.slice(0,6).map(f).join(','),'cont',T.cs.length);
}
