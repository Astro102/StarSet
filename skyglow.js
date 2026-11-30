/* StarSet — "What can I see tonight?" engine (window.SkyGlow).
   Light pollution from NASA's Black Marble 2016 night lights (built by tools/skyglow/build.py into
   tex/skyglow/sqm.png), then the Moon, twilight, haze near the horizon and clouds for tonight.
   Needs Astronomy Engine. Uses window.SKYDATA (sky-data.js) for stars and constellations when present.
   Not used: the Falchi light-pollution atlas (non-commercial licence). */
(function(){
'use strict';
const NATURAL=22.0, SCALE=50, K_EXT=0.3, D2R=Math.PI/180;
let grid=null, gw=0, gh=0, loading=null;

/* ---------- light pollution map ---------- */
function load(base){
  if(grid) return Promise.resolve(true);
  if(loading) return loading;
  loading=new Promise(res=>{
    const img=new Image(); img.decoding='async';
    img.onload=()=>{ try{ const c=document.createElement('canvas'); c.width=gw=img.naturalWidth; c.height=gh=img.naturalHeight;
      const x=c.getContext('2d',{willReadFrequently:true}); x.drawImage(img,0,0); const d=x.getImageData(0,0,gw,gh).data;
      grid=new Uint8Array(gw*gh); for(let i=0;i<grid.length;i++) grid[i]=d[i*4]; res(true); }catch(e){ res(false); } };
    img.onerror=()=>res(false);
    img.src=(base||'')+'tex/skyglow/sqm.png';
  });
  return loading;
}
function rawAt(lat,lon){
  if(!grid) return null;
  const y=(90-lat)/180*gh-.5, x=((lon+180)%360+360)%360/360*gw-.5;
  const y0=Math.floor(y), x0=Math.floor(x), fy=y-y0, fx=x-x0;
  const g=(yy,xx)=>grid[Math.min(gh-1,Math.max(0,yy))*gw+((xx%gw)+gw)%gw];
  return (g(y0,x0)*(1-fx)+g(y0,x0+1)*fx)*(1-fy)+(g(y0+1,x0)*(1-fx)+g(y0+1,x0+1)*fx)*fy;
}
const nelmFromSqm=s=>7.93-5*Math.log10(Math.pow(10,4.316-s/5)+1);
const sqmFromNelm=n=>{ n=Math.min(6.8,n); return 5*(4.316-Math.log10(Math.pow(10,(7.93-n)/5)-1)); };
function bortle(s){ const L=[21.99,21.89,21.69,20.49,19.50,18.94,18.38,17.80]; for(let i=0;i<L.length;i++) if(s>=L[i]) return i+1; return 9; }
const BORTLE=[null,
  {name:'Excellent dark site',hi:'एकदम अंधेरा आसमान',text:'The Milky Way casts shadows; thousands of stars.'},
  {name:'Truly dark site',hi:'बहुत अंधेरा',text:'The Milky Way looks like marble, full of detail.'},
  {name:'Rural sky',hi:'गाँव का आसमान',text:'Milky Way clear overhead; some glow near the horizon.'},
  {name:'Rural / suburban edge',hi:'गाँव और शहर के बीच',text:'Milky Way still visible but washed out low down.'},
  {name:'Suburban sky',hi:'कस्बे का आसमान',text:'Milky Way faint or only overhead; Andromeda hard.'},
  {name:'Bright suburban sky',hi:'उपनगर',text:'No Milky Way; the main constellation stars are easy.'},
  {name:'Suburban / city edge',hi:'शहर का किनारा',text:'Sky glows grey; only the brighter stars show.'},
  {name:'City sky',hi:'शहर का आसमान',text:'Sky glows orange-white; the main stars and planets only.'},
  {name:'Inner-city sky',hi:'शहर का बीच',text:'Only the Moon, planets and a few dozen bright stars.'}];
/* five picture choices (typical sky brightness for each) */
const PICKS=[{id:'city',name:'City centre',sqm:17.5},{id:'suburb',name:'Suburb',sqm:18.7},{id:'town',name:'Small town',sqm:19.9},{id:'village',name:'Village',sqm:21.0},{id:'dark',name:'Dark site',sqm:21.9}];

/* the user's own answer (Test my sky / picture choice), kept for places within 30 km */
function saved(lat,lon){ try{ const q=JSON.parse(localStorage.getItem('starset.skyq')||'null'); if(q&&isFinite(q.sqm)&&dist(q.lat,q.lon,lat,lon)<30) return q; }catch(e){} return null; }
function save(q){ try{ if(q) localStorage.setItem('starset.skyq',JSON.stringify(q)); else localStorage.removeItem('starset.skyq'); }catch(e){} }
function dist(a,b,c,d){ const x=Math.sin((c-a)*D2R/2)**2+Math.cos(a*D2R)*Math.cos(c*D2R)*Math.sin((d-b)*D2R/2)**2; return 12742*Math.asin(Math.sqrt(x)); }

/* sky quality for a place: {sqm, bortle, nelm, source:'map'|'test'|'pick'} */
function at(lat,lon){
  const q=saved(lat,lon);
  if(q) return {sqm:q.sqm,bortle:bortle(q.sqm),nelm:nelmFromSqm(q.sqm),source:q.mode||'test'};
  const r=rawAt(lat,lon); if(r==null) return null;
  const s=NATURAL-r/SCALE; return {sqm:s,bortle:bortle(s),nelm:nelmFromSqm(s),source:'map'};
}

/* ---------- tonight ---------- */
const airmass=alt=>{ const h=Math.max(alt,.5), s=Math.sin(h*D2R); return 1/(s+0.025*Math.exp(-11*s)); };
const ext=alt=>K_EXT*(airmass(alt)-1);
const DIRS=['N','NE','E','SE','S','SW','W','NW'];
const compass=az=>DIRS[Math.round(((az%360)+360)%360/45)%8];
/* naked-eye objects that are not single stars: the faintest-star limit at which most people notice them */
const DEEP=[
  {name:'Pleiades (Krittika)',ra:56.75,dec:24.12,need:3.4,find:'Pleiades',note:'a tiny cluster of 6–7 stars'},
  {name:'Orion Nebula',ra:83.82,dec:-5.39,need:4.8,find:'Orion Nebula',note:'a fuzzy star in Orion’s sword'},
  {name:'Omega Centauri',ra:201.70,dec:-47.48,need:4.8,find:'Centaurus',note:'a fuzzy round ball of stars'},
  {name:'Beehive cluster',ra:130.10,dec:19.67,need:5.3,find:'Praesepe',note:'a faint misty patch in Cancer'},
  {name:'Andromeda Galaxy',ra:10.68,dec:41.27,need:5.5,find:'Andromeda',note:'a faint smudge, 2.5 million light-years away'}];
const MW=[[266.4,-29.0],[305.6,40.3],[30,60],[190,-60],[110,-25],[283,-15]];   // bright parts of the Milky Way
const CONS=['Ori','UMa','UMi','Cas','Sco','Sgr','Leo','Cyg','Lyr','Aql','Tau','Gem','CMa','Cru','Peg','Boo'];
let consCache=null;
function constellations(){
  if(consCache) return consCache; const S=window.SKYDATA; if(!S) return consCache=[];
  const st=S.stars, out=[];
  for(const ab of CONS){ const L=S.lines[ab], meta=S.cons.find(c=>c[0]===ab); if(!L||!meta) continue;
    const pts=[]; for(const line of L) for(const p of line) if(!pts.some(q=>Math.abs(q[0]-p[0])<.05&&Math.abs(q[1]-p[1])<.05)) pts.push(p);
    const stars=pts.map(([ra,dec])=>{ let best=null,bd=.3; for(let i=0;i<st.length;i+=4){ if(Math.abs(st[i+1]-dec)>bd) continue; const dra=Math.abs(((st[i]-ra+540)%360)-180)*Math.cos(dec*D2R); const d=Math.hypot(dra,st[i+1]-dec); if(d<bd&&(!best||st[i+2]<best[2]+.5)){ bd=d; best=[st[i],st[i+1],st[i+2]]; } } return best||[ra,dec,4.5]; });
    out.push({ab,name:meta[1],hi:meta[2],stars}); }
  return consCache=out;
}
function brightStars(){ const S=window.SKYDATA; if(!S) return []; const seen=new Set(); return S.names.filter(n=>{ if(seen.has(n[3])) return false; seen.add(n[3]); return true; }).map(n=>({name:n[3],ra:n[0],dec:n[1],mag:n[2]})); }

function tonight(o){
  const A=window.Astronomy; if(!A) return null;
  const {lat,lon}=o, obs=new A.Observer(lat,lon,0), now=o.date?new Date(o.date):new Date();
  const sky=o.sky||at(lat,lon)||{sqm:19,bortle:6,nelm:nelmFromSqm(19),source:'none'};
  const sunAlt=d=>{ const e=A.Equator(A.Body.Sun,d,obs,true,true); return A.Horizon(d,obs,e.ra,e.dec,'normal').altitude; };
  /* the night: from now (or tonight's sunset) to the next sunrise */
  let start=now; if(sunAlt(now)>-6){ const ss=A.SearchRiseSet(A.Body.Sun,obs,-1,now,1.2); if(ss) start=ss.date; }
  const sr=A.SearchRiseSet(A.Body.Sun,obs,+1,start,1.2); let end=sr?sr.date:new Date(start.getTime()+12*36e5);
  if(end-start>16*36e5) end=new Date(start.getTime()+16*36e5);
  const STEP=15*6e4, steps=[];
  const base=Math.pow(10,-0.4*sky.sqm), LFULL=Math.pow(10,-0.4*18.8);
  for(let t=start.getTime(); t<=end.getTime(); t+=STEP){
    const d=new Date(t), sa=sunAlt(d);
    const me=A.Equator(A.Body.Moon,d,obs,true,true), mh=A.Horizon(d,obs,me.ra,me.dec,'normal');
    const mm=A.Illumination(A.Body.Moon,d).mag;
    let L=base;
    if(mh.altitude>-2) L+=LFULL*Math.pow(10,-0.4*(mm+12.7))*Math.min(1,(mh.altitude+2)/32);
    if(sa>-18) L+=Math.pow(10,-0.4*Math.max(5,NATURAL-(sa+18)*0.8));
    const s=-2.5*Math.log10(L);
    steps.push({t,d,sunAlt:sa,moonAlt:mh.altitude,moonAz:mh.azimuth,moonMag:mm,sqm:s,nelm:nelmFromSqm(s),lst:A.SiderealTime(d)+lon/15,cloud:null});
  }
  if(o.clouds&&o.clouds.length) for(const s of steps){ let b=null,bd=1e15; for(const c of o.clouds){ const dd=Math.abs(c.t-s.t); if(dd<bd){bd=dd;b=c;} } if(b&&bd<2*36e5) s.cloud=b.c; }
  const fixedAlt=(s,ra,dec)=>{ const H=(s.lst*15-ra)*D2R, la=lat*D2R, de=dec*D2R;
    const sinA=Math.sin(la)*Math.sin(de)+Math.cos(la)*Math.cos(de)*Math.cos(H), alt=Math.asin(sinA);
    const az=Math.atan2(-Math.cos(de)*Math.sin(H),Math.sin(de)*Math.cos(la)-Math.cos(de)*Math.sin(la)*Math.cos(H));
    return {alt:alt/D2R,az:((az/D2R)+360)%360}; };
  const CLOUDY=75;
  /* best time = the earliest moment that is nearly as good as the very best (kids sleep before 3 am) */
  const pick=L=>{ const top=Math.max(...L.map(r=>r.margin)), want=top>=1?Math.max(1,top-.6):top-.25; return L.find(r=>r.margin>=want)||L[0]; };
  /* rate one object over the night: margin = how much brighter than the faintest star you could see there */
  function rate(fn,mag,need){
    const all=[];
    for(const s of steps){ const p=fn(s), m=(need!=null?need:mag); if(p.alt<8) continue;
      all.push({t:s.t,alt:p.alt,az:p.az,margin:s.nelm-ext(p.alt)-m,cloud:s.cloud}); }
    if(!all.length) return {status:'down',best:null};
    const clear=all.filter(r=>!(r.cloud>=CLOUDY));
    const best=pick(all), bestClear=clear.length?pick(clear):null;
    const use=bestClear||best;
    const status=use.margin>=1?'easy':use.margin>=0?'try':'no';
    return {status:(!bestClear&&best.margin>=0)?'cloud':status,best:use};
  }
  const objs=[];
  /* Moon */
  { const up=steps.filter(s=>s.moonAlt>5), hi=up.length?Math.max(...up.map(s=>s.moonAlt)):0, f=up.find(s=>s.moonAlt>=Math.min(hi,30)&&!(s.cloud>=CLOUDY))||up.find(s=>s.moonAlt>=Math.min(hi,30));
    const best=f?{t:f.t,alt:f.moonAlt,az:f.moonAz,margin:9,cloud:f.cloud}:null;
    const ph=A.MoonPhase(now), ill=Math.round(A.Illumination(A.Body.Moon,now).phase_fraction*100);
    objs.push({kind:'moon',name:'Moon',find:'Moon',mag:Math.round(A.Illumination(A.Body.Moon,now).mag*10)/10,status:best?(best.cloud>=CLOUDY?'cloud':'easy'):'down',best,note:`${ill}% lit`,phase:ph}); }
  /* planets */
  for(const nm of ['Venus','Jupiter','Mars','Saturn','Mercury','Uranus']){
    const B=A.Body[nm]; const mag=A.Illumination(B,now).mag;
    const r=rate(s=>{ const e=A.Equator(B,s.d,obs,true,true), h=A.Horizon(s.d,obs,e.ra,e.dec,'normal'); return {alt:h.altitude,az:h.azimuth}; },mag);
    if(nm==='Mercury'&&r.best&&r.best.alt<12&&r.status==='easy') r.status='try';   // always low in twilight
    objs.push({kind:'planet',name:nm,find:nm,mag:Math.round(mag*10)/10,...r,note:nm==='Uranus'?'needs a really dark sky':'planet'}); }
  /* deep sky + Milky Way */
  for(const d of DEEP){ const r=rate(s=>fixedAlt(s,d.ra,d.dec),null,d.need); objs.push({kind:'deep',name:d.name,find:d.find,need:d.need,...r,note:d.note}); }
  { const r=rate(s=>{ let b={alt:-90,az:0}; for(const [ra,dec] of MW){ const p=fixedAlt(s,ra,dec); if(p.alt>b.alt) b=p; } return b; },null,6.0);
    objs.push({kind:'deep',name:'Milky Way',find:'Cygnus',need:6.0,...r,note:'our own galaxy, as a soft band of light'}); }
  /* bright stars */
  const stars=brightStars().map(st=>({kind:'star',name:st.name,find:st.name,mag:st.mag,...rate(s=>fixedAlt(s,st.ra,st.dec),st.mag)})).filter(x=>x.status!=='down');
  /* constellations: how many of the stick-figure stars show */
  const cons=constellations().map(c=>{
    const cand=[];
    for(const s of steps){ let up=0,shown=0,cx=0,cy=0,cz=0;
      for(const [ra,dec,mag] of c.stars){ const p=fixedAlt(s,ra,dec); if(p.alt>5){ up++; if(mag<=s.nelm-ext(p.alt)&&!(s.cloud>=CLOUDY)) shown++; } cx+=Math.cos(p.alt*D2R)*Math.cos(p.az*D2R); cy+=Math.cos(p.alt*D2R)*Math.sin(p.az*D2R); cz+=Math.sin(p.alt*D2R); }
      const alt=Math.atan2(cz,Math.hypot(cx,cy))/D2R; if(alt<12||up<c.stars.length*.7) continue;
      cand.push({t:s.t,alt,az:((Math.atan2(cy,cx)/D2R)+360)%360,shown,cloud:s.cloud}); }
    const mx=cand.length?Math.max(...cand.map(c=>c.shown)):0, best=cand.find(c=>c.shown>=Math.max(1,mx-1))||null;
    const total=c.stars.length; if(!best||!best.shown) return {kind:'cons',name:c.name,hi:c.hi,find:c.name,total,status:'down',best:null};
    const f=best.shown/total;
    return {kind:'cons',name:c.name,hi:c.hi,find:c.name,total,shown:best.shown,status:f>=.75?'easy':f>=.4?'try':'no',best};
  }).filter(c=>c.status!=='down');
  /* darkest hours: Sun below −18° and Moon down */
  const dark=steps.filter(s=>s.sunAlt<-18&&s.moonAlt<0);
  const lim=steps.length?Math.max(...steps.map(s=>s.nelm)):sky.nelm;
  return {sky,start,end,steps,objs,stars,cons,dark:dark.length?{from:dark[0].t,to:dark[dark.length-1].t+STEP}:null,bestLimit:lim};
}

/* clouds from Open-Meteo (free, no key, CC BY 4.0). Resolves to [] if it cannot load. */
function clouds(lat,lon){
  const u=`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&hourly=cloud_cover&forecast_days=2&timezone=GMT`;
  return Promise.race([
    fetch(u).then(r=>r.ok?r.json():null).then(j=>!j||!j.hourly?[]:j.hourly.time.map((t,i)=>({t:Date.parse(t+':00Z'),c:j.hourly.cloud_cover[i]})).filter(x=>isFinite(x.c))).catch(()=>[]),
    new Promise(r=>setTimeout(()=>r([]),6000))]);
}

/* "Test my sky": the Little Dipper (Ursa Minor). Magnitudes from the star catalogue (Hipparcos). */
const UMI=[{n:'Polaris',ra:37.95,dec:89.26},{n:'Kochab',ra:222.68,dec:74.16},{n:'Pherkad',ra:230.18,dec:71.83},{n:'Yildun',ra:263.05,dec:86.59},{n:'ε UMi',ra:251.49,dec:82.04},{n:'ζ UMi',ra:236.01,dec:77.79},{n:'η UMi',ra:244.38,dec:75.76}];
function littleDipper(){ const S=window.SKYDATA; return UMI.map(s=>{ let m=null; if(S){ const st=S.stars; let bd=.3; for(let i=0;i<st.length;i+=4){ const d=Math.hypot(Math.abs(((st[i]-s.ra+540)%360)-180)*Math.cos(s.dec*D2R),st[i+1]-s.dec); if(d<bd){ bd=d; m=st[i+2]; } } } return {...s,mag:m}; }); }
/* faintest star seen (magnitude) at altitude alt → sky brightness at the zenith */
function fromTest(mag,alt){ const n=mag==null?1.8:mag+ext(Math.max(alt,10))+0.2; return sqmFromNelm(n); }

window.SkyGlow={load,at,rawAt,bortle,BORTLE,PICKS,nelmFromSqm,sqmFromNelm,saved,save,dist,tonight,clouds,compass,ext,littleDipper,fromTest,NATURAL};
})();
