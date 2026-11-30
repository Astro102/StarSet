/* StarSet Festival Sky engine — works out festival dates from the real Sun and Moon (via panchang.js) and the
   sky events that go with them, for any city. Needs Astronomy Engine and panchang.js loaded first.
   Lunar months are amanta (new Moon to new Moon); a month is named from the Sun's sidereal rashi at the new Moon
   that starts it, and a month with no Sankranti in it is adhika (skipped for festivals).
   Dates can differ by a day from printed calendars, which follow their own local rules. */
(function(){
'use strict';
const A=window.Astronomy, P=window.Panchang;
if(!A||!P){ console.warn('festivals.js needs Astronomy Engine and panchang.js'); return; }
const D=864e5, mod=(x,m)=>((x%m)+m)%m;
const MONTHS=[['Chaitra','चैत्र'],['Vaishakha','वैशाख'],['Jyeshtha','ज्येष्ठ'],['Ashadha','आषाढ़'],['Shravana','श्रावण'],['Bhadrapada','भाद्रपद'],['Ashvin','आश्विन'],['Kartika','कार्तिक'],['Margashirsha','मार्गशीर्ष'],['Pausha','पौष'],['Magha','माघ'],['Phalguna','फाल्गुन']];
const TN=k=>{ const s=k<15; const n=k%15; return (n===14?(s?'Purnima':'Amavasya'):P.TITHI[n]); };
const PK=k=>k<15?'Shukla':'Krishna';

/* ---------- time-zone helpers ---------- */
function tzOff(date,tz){ const p={}; new Intl.DateTimeFormat('en-US',{timeZone:tz,hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'}).formatToParts(date).forEach(x=>p[x.type]=x.value);
  return Date.UTC(+p.year,+p.month-1,+p.day,+p.hour%24,+p.minute,+p.second)-Math.floor(date.getTime()/1000)*1000; }
function ymd(date,tz){ return new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'}).format(date); }
function dayStart(s,tz){ const [y,m,d]=s.split('-').map(Number); let g=Date.UTC(y,m-1,d); for(let i=0;i<2;i++) g=Date.UTC(y,m-1,d)-tzOff(new Date(g),tz); return new Date(g); }
const addDay=(s,n)=>{ const [y,m,d]=s.split('-').map(Number); const t=new Date(Date.UTC(y,m-1,d+n)); return t.toISOString().slice(0,10); };

/* ---------- sky events for one civil day at one place ---------- */
function riseSet(body,obs,dir,from){ const r=A.SearchRiseSet(body,obs,dir,A.MakeTime(from),1.2); return r?r.date:null; }
function dayEvents(day,loc){ const obs=new A.Observer(loc.lat,loc.lon,0), s=dayStart(day,loc.tz), e=new Date(s.getTime()+D);
  const inDay=d=>d&&d>=s&&d<e?d:null;
  const ev={ sunrise:inDay(riseSet('Sun',obs,+1,s)), sunset:inDay(riseSet('Sun',obs,-1,s)), moonrise:inDay(riseSet('Moon',obs,+1,s)), moonset:inDay(riseSet('Moon',obs,-1,s)) };
  if(ev.sunrise&&ev.sunset){ ev.noon=new Date((ev.sunrise.getTime()+ev.sunset.getTime())/2); ev.aparahna=new Date(ev.sunrise.getTime()+0.7*(ev.sunset-ev.sunrise)); }   // aparahna: the afternoon, 4th fifth of daytime
  if(ev.sunset){ const nr=riseSet('Sun',obs,+1,ev.sunset); if(nr) ev.midnight=new Date((ev.sunset.getTime()+nr.getTime())/2); ev.pradosh=new Date(ev.sunset.getTime()+48*60e3); }
  return ev; }
function altAz(body,t,obs){ const eq=A.Equator(body,A.MakeTime(t),obs,true,true); const h=A.Horizon(A.MakeTime(t),obs,eq.ra,eq.dec,'normal'); return {alt:h.altitude,az:h.azimuth}; }
const DIR=az=>['north','north-east','east','south-east','south','south-west','west','north-west'][Math.round(mod(az,360)/45)%8];

/* ---------- lunar months ---------- */
function sunRashi(d){ return Math.floor(mod(A.SunPosition(A.MakeTime(d)).elon-P.ayanamsa(d),360)/30); }
function months(from,count){ let nm=A.SearchMoonPhase(0,A.MakeTime(new Date(from.getTime()-33*D)),40); const out=[];
  for(let i=0;i<count;i++){ const nx=A.SearchMoonPhase(0,nm.AddDays(2),40); const r0=sunRashi(nm.date), r1=sunRashi(nx.date);
    out.push({start:nm.date,end:nx.date,index:(r0+1)%12,adhika:r0===r1}); nm=nx; } return out; }
function tithiSpan(m,k){ const st=k===0?m.start:A.SearchMoonPhase(k*12,A.MakeTime(m.start),32).date; const en=k===29?m.end:A.SearchMoonPhase((k+1)*12,A.MakeTime(m.start),32).date; return {start:st,end:en}; }
/* the civil day on which the tithi is "in force" at the festival's key moment (sunrise, sunset, moonrise…) */
function pickDay(span,rule,loc){ let d=addDay(ymd(span.start,loc.tz),-1); const last=addDay(ymd(span.end,loc.tz),1);
  for(;d<=last;d=addDay(d,1)){ const ev=dayEvents(d,loc), t=ev[rule]; if(t&&t>=span.start&&t<span.end) return {day:d,ev,at:t}; }
  /* kshaya tithi (it never covers that moment): keep the festival on the first day whose key moment comes after the tithi began */
  for(d=addDay(ymd(span.start,loc.tz),0);d<=last;d=addDay(d,1)){ const ev=dayEvents(d,loc), t=ev[rule]; if(t&&t>=span.start) return {day:d,ev,at:null}; }
  const d0=ymd(span.start,loc.tz); return {day:d0,ev:dayEvents(d0,loc),at:null}; }

/* ---------- crescent visibility (Yallop 1997 q-test, evaluated at the "best time" after sunset) ---------- */
function crescent(day,loc){ const obs=new A.Observer(loc.lat,loc.lon,0), ev=dayEvents(day,loc); if(!ev.sunset) return null;
  const ms=riseSet('Moon',obs,-1,new Date(ev.sunset.getTime()-3*3600e3));
  const nm=A.SearchMoonPhase(0,A.MakeTime(new Date(ev.sunset.getTime()-3*D)),4); const age=nm?(ev.sunset-nm.date)/3600e3:null;
  if(age!=null&&age<0) return {day,code:'F',sunset:ev.sunset,age,note:'The new Moon has not happened yet at sunset.'};
  if(!ms||ms<=ev.sunset) return {day,code:'F',sunset:ev.sunset,age,note:'The Moon sets before the Sun.'};
  const lag=(ms-ev.sunset)/60e3, tb=new Date(ev.sunset.getTime()+lag*4/9*60e3), T=A.MakeTime(tb);
  const rot=A.Rotation_EQJ_EQD(T), geo=v=>A.EquatorFromVector(A.RotateVector(rot,v));
  const me=geo(A.GeoMoon(T)), se=geo(A.GeoVector('Sun',T,true));
  const mh=A.Horizon(T,obs,me.ra,me.dec,null), sh=A.Horizon(T,obs,se.ra,se.dec,null);
  const arcv=mh.altitude-sh.altitude, arcl=A.AngleFromSun('Moon',T), dist=A.GeoMoon(T).Length()*149597870.7;
  const sd=Math.asin(1737.4/dist)*180/Math.PI*60, W=sd*(1-Math.cos(arcl*Math.PI/180));
  const q=(arcv-(11.8371-6.3226*W+0.7319*W*W-0.1018*W*W*W))/10;
  const code=q>0.216?'A':q>-0.014?'B':q>-0.160?'C':q>-0.232?'D':q>-0.293?'E':'F';
  return {day,code,q,age,lag,arcv,arcl,sunset:ev.sunset,best:tb,moonset:ms,az:altAz('Moon',tb,obs).az}; }
const CRES={A:'Easily visible to the naked eye',B:'Visible to the naked eye in a clear sky',C:'Hard: find it with binoculars first',D:'Only with binoculars or a telescope',E:'Not visible, even with a telescope',F:'Not visible'};

/* Hijri month starts from the Umm al-Qura calendar built into the browser (used only to know which new Moon to look at) */
function hijriStart(month,from){ let cal='islamic-umalqura'; try{ new Intl.DateTimeFormat('en-u-ca-'+cal,{month:'numeric'}).format(from); }catch(e){ cal='islamic-civil'; }
  const f=new Intl.DateTimeFormat('en-u-ca-'+cal,{month:'numeric',day:'numeric',timeZone:'UTC'});
  for(let i=-3;i<400;i++){ const t=new Date(Date.UTC(from.getUTCFullYear(),from.getUTCMonth(),from.getUTCDate()+i,12)); const p={}; f.formatToParts(t).forEach(x=>p[x.type]=x.value);
    if(+p.month===month&&+p.day===1&&t>=new Date(from.getTime()-2*D)) return t; } return null; }

/* ---------- the festivals ---------- */
const F=[
 {id:'sankranti',name:'Makar Sankranti',hi:'मकर संक्रांति',kind:'sun',tag:'sun'},
 {id:'shivaratri',name:'Maha Shivaratri',hi:'महाशिवरात्रि',month:10,k:28,rule:'midnight',tag:'moon'},
 {id:'holi',name:'Holi (Holika Dahan)',hi:'होलिका दहन',month:11,k:14,rule:'pradosh',tag:'moon'},
 {id:'ramnavami',name:'Ram Navami',hi:'राम नवमी',month:0,k:8,rule:'noon',tag:'sun'},
 {id:'buddha',name:'Buddha Purnima',hi:'बुद्ध पूर्णिमा',month:1,k:14,rule:'sunrise',tag:'moon'},
 {id:'guru',name:'Guru Purnima',hi:'गुरु पूर्णिमा',month:3,k:14,rule:'sunrise',tag:'moon'},
 {id:'rakhi',name:'Raksha Bandhan',hi:'रक्षा बंधन',month:4,k:14,rule:'sunrise',tag:'moon'},
 {id:'janmashtami',name:'Janmashtami',hi:'जन्माष्टमी',month:4,k:22,rule:'midnight',tag:'moon'},
 {id:'ganesh',name:'Ganesh Chaturthi',hi:'गणेश चतुर्थी',month:5,k:3,rule:'noon',tag:'moon'},
 {id:'navratri',name:'Navratri begins',hi:'नवरात्रि',month:6,k:0,rule:'sunrise',tag:'moon'},
 {id:'dussehra',name:'Dussehra',hi:'दशहरा',month:6,k:9,rule:'aparahna',tag:'moon'},
 {id:'sharad',name:'Sharad Purnima',hi:'शरद पूर्णिमा',month:6,k:14,rule:'midnight',tag:'moon'},
 {id:'karva',name:'Karva Chauth',hi:'करवा चौथ',month:6,k:18,rule:'moonrise',tag:'moon'},
 {id:'diwali',name:'Diwali (Lakshmi Puja)',hi:'दीपावली',month:6,k:29,rule:'pradosh',tag:'moon'},
 {id:'chhath',name:'Chhath Puja',hi:'छठ पूजा',month:7,k:5,rule:'sunset',tag:'sun'},
 {id:'gurunanak',name:'Guru Nanak Jayanti',hi:'गुरु नानक जयंती',month:7,k:14,rule:'sunrise',tag:'moon'},
 {id:'ramadan',name:'Ramadan begins',hi:'रमज़ान',kind:'hijri',hm:9,tag:'crescent'},
 {id:'eid',name:'Eid al-Fitr',hi:'ईद-उल-फ़ित्र',kind:'hijri',hm:10,tag:'crescent'}
];

function moonInfo(t){ const ph=A.MoonPhase(A.MakeTime(t)); return {phase:ph,lit:A.Illumination('Moon',A.MakeTime(t)).phase_fraction}; }

function build(f,from,loc,M){ const obs=new A.Observer(loc.lat,loc.lon,0);
  if(f.kind==='sun'){ const t=P.nextSankranti(9,from); if(!t) return null; let day=ymd(t,loc.tz), ev=dayEvents(day,loc);
    if(ev.sunset&&t>ev.sunset){ day=addDay(day,1); ev=dayEvents(day,loc); }   // a Sankranti after sunset is kept the next day
    return {...f,day,at:t,ev,sky:[['Sun enters sidereal Makara',t]],facts:{dayLen:ev.sunset&&ev.sunrise?(ev.sunset-ev.sunrise)/3600e3:null}}; }
  if(f.kind==='hijri'){ const h=hijriStart(f.hm,from); if(!h) return null;
    const nm=A.SearchMoonPhase(0,A.MakeTime(new Date(h.getTime()-4*D)),6); if(!nm) return null;
    let d0=ymd(nm.date,loc.tz); const e0=dayEvents(d0,loc); if(e0.sunset&&e0.sunset<nm.date) d0=addDay(d0,1);
    const ev1=crescent(d0,loc), ev2=crescent(addDay(d0,1),loc), ev3=crescent(addDay(d0,2),loc);
    const first=[ev1,ev2,ev3].find(c=>c&&(c.code==='A'||c.code==='B'))||ev3;
    const day=addDay(first.day,1);   // the month (and the festival) starts the day after the evening the crescent is seen
    return {...f,day,at:first.best||null,ev:dayEvents(day,loc),newMoon:nm.date,crescents:[ev1,ev2,ev3].filter(Boolean),sighting:first,ummAlQura:h}; }
  for(const m of M){ if(m.adhika||m.index!==f.month) continue;
    const span=tithiSpan(m,f.k); if(span.end<from) continue;
    const pk=pickDay(span,f.rule,loc); const ref=pk.at||pk.ev.sunset||span.start; const mi=moonInfo(ref);
    return {...f,day:pk.day,at:pk.at,ev:pk.ev,span,lunarMonth:MONTHS[m.index],tithi:`${PK(f.k)} ${TN(f.k)}`,moon:mi,
      moonriseDir:pk.ev.moonrise?DIR(altAz('Moon',pk.ev.moonrise,obs).az):null,
      sunsetDir:pk.ev.sunset?DIR(altAz('Sun',pk.ev.sunset,obs).az):null, sunriseDir:pk.ev.sunrise?DIR(altAz('Sun',pk.ev.sunrise,obs).az):null,
      noonAlt:pk.ev.noon?altAz('Sun',pk.ev.noon,obs).alt:null, next:f.id==='chhath'?dayEvents(addDay(pk.day,1),loc):null }; }
  return null; }

/* upcoming festivals for a place: each festival's next date (today included), sorted by date */
function upcoming(loc,from){ from=from||new Date(); const today=ymd(from,loc.tz); const M=months(from,16); const out=[];
  for(const f of F){ let r=null; try{ r=build(f,from,loc,M); if(r&&r.day<today) r=build(f,new Date(from.getTime()+20*D),loc,M); }catch(e){ console.warn(f.id,e); }
    if(r&&r.day>=today) out.push(r); }
  return out.sort((a,b)=>a.day<b.day?-1:a.day>b.day?1:0); }

function nextRS(body,loc,dir,from){ return riseSet(body,new A.Observer(loc.lat,loc.lon,0),dir,from); }
function where(body,t,loc){ return altAz(body,t,new A.Observer(loc.lat,loc.lon,0)); }
window.FestivalSky={upcoming,list:F,crescent,CRES,dayEvents,ymd,dayStart,addDay,months,MONTHS,DIR,nextRS,where,moonInfo};
})();
