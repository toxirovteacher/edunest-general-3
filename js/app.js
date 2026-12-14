
/* ===================== FEEL: sound, vibration and press feedback (26.11.2026) =====================
   One engine for the Multi-Level pages (index, mashq, grammar). Source: platform/feel.js + platform/feel.css;
   build.py puts both into each page (placeholder FEEL_JS / FEEL_CSS).
   - Sounds are synthesized once, in code (no sound files, nothing downloaded), kept as audio buffers and played
     through one output: instant, the same every time, never piling up (the same sound within 50 ms plays once).
   - Vibration: Android = navigator.vibrate; iPhone (iOS 18+) = the system tick of a hidden switch (only inside a tap).
   - Press: a pressed button or card shrinks by a few pixels and springs back. On touch it waits 70 ms, so scrolling
     a list does not press its cards. Web Animations only: the page's own CSS (transform, transition) stays untouched.
   - Settings on this device: <ns>snd (sounds) and <ns>hap (vibration); both on unless switched off.
   - quiet(): the page says when sounds must wait (an audio track is playing, a mock exam is running); vibration still works.
   - off: no feedback at all on that page (AI Writing / AI Speaking keep exactly their own behaviour).
   ============================================================================================== */
const FEEL=(()=>{
  const TAU=Math.PI*2,nav=navigator,root=document.documentElement;
  let ns='edunest_mlb:',quiet=()=>false,off=false,amb=false,on=false,ctx=null,out=null,idle=0,sw=null,hLast=0,pt='mouse',pr=null,cand=null,tm=0,sx=0,sy=0,prep=false;
  const P={snd:true,hap:true},BUF={},LAST={};
  const rd=k=>{try{return localStorage.getItem(ns+k)}catch(e){return null}};
  const wr=(k,v)=>{try{localStorage.setItem(ns+k,v)}catch(e){}};
  const load=()=>{P.snd=rd('snd')!=='0';P.hap=rd('hap')!=='0'};
  const mm=q=>!!(window.matchMedia&&matchMedia(q).matches);
  const VIB=typeof nav.vibrate==='function';
  const IOS=!VIB&&(/iPhone|iPad|iPod/.test(nav.userAgent)||(nav.platform==='MacIntel'&&nav.maxTouchPoints>1));
  const later=window.requestIdleCallback?f=>requestIdleCallback(f,{timeout:500}):f=>setTimeout(f,60);
  const quietly=p=>{if(p&&p.catch)p.catch(()=>{})};
  /* nothing plays or vibrates before the first real tap on this page: the browser blocks it anyway (vibrate logs an error, and a sound
     would wait and then play late, on that first tap), e.g. a mock exam whose time ran out finishing as the page opens */
  const tapped=()=>!nav.userActivation||nav.userActivation.hasBeenActive;

  /* ---------- synthesis (fixed noise seeds: every sound is identical each time) ---------- */
  const rng=s=>()=>((s=(s*1664525+1013904223)>>>0)/2147483648-1);
  // a struck note. parts: [frequency ratio, level, decay factor]; tau: decay time of the main partial (s);
  // att: attack (s); gl: [end ratio, glide time s] bends the pitch
  function note(d,sr,t0,f,vol,tau,parts,att,gl){
    att=att||.003;const i0=Math.round(t0*sr),A=Math.max(1,att*sr);
    if(gl){const n=Math.min(d.length,i0+Math.ceil((att+tau*7*Math.max(...parts.map(p=>p[2])))*sr));   // a bending pitch: phase step by step
      const ph=parts.map(()=>0),lv=parts.map(p=>f*p[0]<sr*.45?p[1]:0),k=parts.map(p=>Math.exp(-1/(tau*p[2]*sr)));
      for(let i=i0;i<n;i++){const j=i-i0,fm=f*Math.pow(gl[0],Math.min(1,j/(gl[1]*sr)));let s=0;
        for(let q=0;q<parts.length;q++){ph[q]+=TAU*fm*parts[q][0]/sr;s+=lv[q]*Math.sin(ph[q]);lv[q]*=k[q]}
        d[i]+=vol*s*(j<A?j/A:1)}return}
    for(const p of parts){if(f*p[0]>=sr*.45)continue;   // a steady pitch: the sine by recurrence (no Math.sin per sample), each partial only as long as it sounds
      const w=TAU*f*p[0]/sr,c=2*Math.cos(w),k=Math.exp(-1/(tau*p[2]*sr)),n=Math.min(d.length,i0+Math.ceil((att+tau*p[2]*7)*sr));let y0=0,y1=Math.sin(w),e=vol*p[1];
      for(let i=i0;i<n;i++){const j=i-i0;d[i]+=e*y1*(j<A?j/A:1);const y2=c*y1-y0;y0=y1;y1=y2;e*=k}}}
  // filtered noise: low-pass lp Hz (gliding to lp2), high-pass hp Hz; attack att, then decay tau
  function hiss(d,sr,t0,vol,att,tau,lp,hp,lp2,seed){
    const i0=Math.round(t0*sr),n=Math.min(d.length,i0+Math.ceil((att+tau*7)*sr)),r=rng(seed),ch=Math.exp(-TAU*hp/sr),A=Math.max(1,att*sr);
    let l=0,x1=0,y=0;
    for(let i=i0;i<n;i++){const j=i-i0,fc=lp2?lp*Math.pow(lp2/lp,Math.min(1,j/((att+tau)*sr))):lp;
      l+=(1-Math.exp(-TAU*fc/sr))*(r()-l);y=ch*(y+l-x1);x1=l;
      d[i]+=vol*y*(j<A?j/A:Math.exp(-(j-A)/(tau*sr)))}}
  // a little room: a few quiet echoes (ms, level)
  function room(d,sr,taps){const o=Float32Array.from(d);taps.forEach(([ms,g])=>{const k=Math.round(ms*sr/1000);for(let i=k;i<d.length;i++)o[i]+=g*d[i-k]});return o}
  // the same loudness for every sound (peak), and a 15 ms fade at the end
  function level(d,sr,peak){let m=0;for(let i=0;i<d.length;i++){const a=Math.abs(d[i]);if(a>m)m=a}
    const g=m?peak/m:0,f=Math.min(d.length,Math.round(.015*sr));for(let i=0;i<d.length;i++)d[i]*=g;for(let i=1;i<=f;i++)d[d.length-i]*=(i-1)/f;return d}
  const GLASS=[[1,1,1],[2.76,.16,.32],[5.4,.05,.18]],WOOD=[[1,1,1],[3.93,.12,.22],[9.4,.03,.1]],SOFT=[[1,1,1],[2,.45,.5],[3,.18,.3]];
  const C5=523.25,E5=659.26,G5=783.99,C6=1046.5,E6=1318.51,G6=1567.98,A6=1760;
  // name: [length s, peak, how it is made, room echoes]
  const SND={
    tick:[.05,.2,(d,r)=>{hiss(d,r,0,1,.0003,.0011,7500,1800,0,3);note(d,r,0,1850,.4,.006,[[1,1,1]],.0004)}],                      // a chip, a switch, zoom
    pop:[.15,.26,(d,r)=>note(d,r,0,520,1,.03,[[1,1,1],[2,.12,.5]],.0015,[1.75,.03])],                                            // something switched on
    open:[.6,.28,(d,r)=>{hiss(d,r,0,.25,.07,.05,600,300,5000,11);note(d,r,.045,C6,.75,.13,GLASS);note(d,r,.11,G6,.62,.19,GLASS)},[[67,.12]]],  // a section or sheet opens
    deny:[.42,.3,(d,r)=>{[[0,293.66],[.1,246.94]].forEach(([t,f],i)=>{hiss(d,r,t,.6,.001,.006,1200,90,0,17+i);note(d,r,t,f,1,.075,SOFT,.002,[.96,.06])})}],  // locked / not yet
    wrong:[.36,.26,(d,r)=>{hiss(d,r,0,.5,.001,.006,1100,90,0,19);note(d,r,0,277.18,1,.09,SOFT,.002,[.94,.08])}],                 // a wrong answer
    warn:[.4,.24,(d,r)=>{note(d,r,0,440,1,.07,SOFT,.004);note(d,r,.13,440,.85,.08,SOFT,.004)}],                                   // look again (empty answers)
    correct:[.55,.28,(d,r)=>{note(d,r,0,E6,.8,.11,GLASS,.002);note(d,r,.065,A6,.75,.2,GLASS,.002)},[[61,.1]]],                     // a right answer
    success:[1.1,.32,(d,r)=>{note(d,r,0,C6,.7,.19,GLASS);note(d,r,.075,E6,.62,.19,GLASS);note(d,r,.15,G6,.6,.4,GLASS);note(d,r,.15,G6*2,.05,.1,[[1,1,1]],.002)},[[61,.14],[113,.07]]],  // done well
    complete:[.8,.3,(d,r)=>{note(d,r,0,G5,.8,.2,WOOD);note(d,r,.1,C6,.8,.32,WOOD)},[[67,.1]]],                                    // finished (a calm result)
    celebrate:[2.3,.45,(d,r)=>{[C5,E5,G5,C6,E6,G6].forEach((f,i)=>note(d,r,i*.065,f,.5,.26,GLASS));                              // the whole journey / a gift / 100%
      [C5,E5,G5,C6].forEach(f=>{note(d,r,.4,f,.16,.75,[[1,1,1],[2,.15,.5]],.09);note(d,r,.4,f*1.003,.12,.75,[[1,1,1]],.09)});
      const q=rng(29),sp=[2093,2637.02,3135.96,4186.01];for(let k=0;k<7;k++)note(d,r,.46+k*.11+q()*.03,sp[k%4],.07,.06,[[1,1,1]],.001)},[[73,.24],[127,.16],[181,.1],[241,.06]]]
  };
  // vibration: Android pattern (ms); iPhone [ticks, gap ms] (everything else = 1 tick)
  const VIBP={tap:10,tick:8,pop:8,open:12,deny:[16,60,16,60,16],wrong:[20,60,20],warn:[24,110,24],correct:[10,60,16],success:[12,70,22],complete:[14,90,14],celebrate:[14,80,14,80,40]};
  const IOSP={deny:[3,70],wrong:[2,70],warn:[2,120],correct:[2,80],success:[2,90],complete:[2,120],celebrate:[3,110]};
  const LIGHT={tap:1,tick:1,pop:1};

  /* ---------- sound ---------- */
  function ac(){if(ctx)return ctx;const A=window.AudioContext||window.webkitAudioContext;if(!A)return null;
    try{if(amb&&nav.audioSession)nav.audioSession.type='ambient'}catch(e){}   // iPhone: mixes with the student's music, silent switch = silent
    try{ctx=new A({latencyHint:'interactive'})}catch(e){try{ctx=new A()}catch(e2){return null}}
    out=ctx.createGain();out.gain.value=.9;out.connect(ctx.destination);return ctx}
  function buf(k){if(BUF[k])return BUF[k];const s=SND[k];if(!s||!ctx)return null;const sr=ctx.sampleRate;
    let d=new Float32Array(Math.ceil(s[0]*sr));s[2](d,sr);if(s[3])d=room(d,sr,s[3]);level(d,sr,s[1]);
    const b=ctx.createBuffer(1,d.length,sr);b.getChannelData(0).set(d);return BUF[k]=b}
  function prepAll(){const k=Object.keys(SND).find(x=>!BUF[x]);if(!k||!ctx)return;buf(k);later(prepAll)}
  // called on every tap: phones only start audio inside a tap
  function wake(){if(off||!P.snd)return;const c=ac();if(!c)return;
    if(c.state!=='running'){quietly(c.resume());try{const s=c.createBufferSource();s.buffer=c.createBuffer(1,1,c.sampleRate);s.connect(c.destination);s.start(0)}catch(e){}}
    if(!prep){prep=true;later(prepAll)}}
  function sound(k){if(off||!P.snd||document.hidden||!SND[k]||!tapped())return;try{if(quiet())return}catch(e){}
    const c=ac();if(!c)return;const now=performance.now();if(now-(LAST[k]||0)<50)return;LAST[k]=now;
    if(c.state!=='running')quietly(c.resume());const b=buf(k);if(!b)return;
    try{const s=c.createBufferSource();s.buffer=b;s.connect(out);s.start()}catch(e){}
    clearTimeout(idle);idle=setTimeout(()=>{if(ctx&&ctx.state==='running')quietly(ctx.suspend())},15000)}   // let the phone's audio sleep when nothing plays

  /* ---------- vibration ---------- */
  function tickIOS(){try{if(!sw){sw=document.createElement('label');sw.setAttribute('aria-hidden','true');sw.style.display='none';
      sw.innerHTML='<input type="checkbox" switch tabindex="-1">';sw.addEventListener('click',e=>e.stopPropagation());document.head.appendChild(sw)}
    sw.click()}catch(e){}}
  function haptic(k){if(off||!P.hap||document.hidden||!tapped())return;const now=performance.now(),near=now-hLast<70;
    if(VIB){if(near&&LIGHT[k])return;hLast=now;try{nav.vibrate(VIBP[k]||10)}catch(e){}return}
    if(!IOS)return;const p=IOSP[k]||[1,0];if(near&&p[0]===1)return;
    hLast=now;for(let j=near?1:0;j<p[0];j++)j?setTimeout(tickIOS,j*p[1]):tickIOS()}   // near: the tap's own tick already counts as the first

  /* ---------- press ---------- */
  const PRESS='button,a[href],[role="button"],[role="tab"],[role="switch"],[data-go],[data-press],summary';
  function pressable(t){if(!t||!t.closest||(sw&&sw.contains(t)))return null;let el=t.closest(PRESS);
    if(!el)for(let e=t,i=0;e&&e!==document.body&&i<5;e=e.parentElement,i++)if(typeof e.onclick==='function'&&getComputedStyle(e).cursor==='pointer'){el=e;break}   // a card or the brand with its own click
    if(!el||el.disabled||el.getAttribute('aria-disabled')==='true'||el.closest('[data-nopress]'))return null;return el}
  const MINE=new WeakMap();   // element -> its running press/release animation (so a new press starts from the element's own CSS)
  const run=(el,a)=>{const o=MINE.get(el);if(o&&o!==a)try{o.cancel()}catch(e){}MINE.set(el,a);return a};
  function down(el){if(pr)up();const r=el.getBoundingClientRect();if(!r.width||!el.animate)return;run(el,null);
    const cs=getComputedStyle(el),soft=cs.display==='inline'||mm('(prefers-reduced-motion: reduce)'),t0=cs.transform==='none'?'':cs.transform+' ',s=+(1-Math.min(.05,5/Math.max(r.width,r.height))).toFixed(4);
    try{pr={el,soft,t0,s,a:run(el,soft?el.animate({opacity:[1,.6]},{duration:90,fill:'forwards'}):el.animate({transform:[t0+'scale(1)',t0+'scale('+s+')']},{duration:110,easing:'cubic-bezier(.2,.8,.3,1)',fill:'forwards'}))}}catch(e){pr=null}}
  function up(){const p=pr;if(!p)return;pr=null;
    const back=()=>{if(MINE.get(p.el)!==p.a)return;   // pressed again meanwhile: that press owns the element now
      try{run(p.el,p.soft?p.el.animate({opacity:[.6,1]},{duration:220,easing:'ease-out'}):p.el.animate({transform:[p.t0+'scale('+p.s+')',p.t0+'scale(1)']},{duration:420,easing:'cubic-bezier(.34,1.56,.64,1)'}))}catch(e){}};
    if(p.a.playState==='running'&&p.a.finished)p.a.finished.then(back,()=>{});else back()}   // a quick tap still shows the whole press
  function cancel(){clearTimeout(tm);cand=null;up()}

  function init(o){o=o||{};if(o.ns)ns=o.ns;if(o.quiet)quiet=o.quiet;amb=!!o.ambient;load();if(o.off)setOff(true);
    if(on)return;on=true;if(!off)root.classList.add('fx');
    const opt={capture:true,passive:true};
    addEventListener('pointerdown',e=>{pt=e.pointerType||'mouse';if(off||e.button>0)return;if(pt==='mouse')wake();
      const el=pressable(e.target);clearTimeout(tm);cand=el;if(!el)return;sx=e.clientX;sy=e.clientY;
      if(pt==='mouse')down(el);else tm=setTimeout(()=>{if(cand===el)down(el)},70)},opt);
    addEventListener('pointermove',e=>{if(cand&&pt!=='mouse'&&(Math.abs(e.clientX-sx)>10||Math.abs(e.clientY-sy)>10))cancel()},opt);
    addEventListener('pointerup',e=>{clearTimeout(tm);if(off)return;if(e.pointerType!=='mouse')wake();const el=cand;cand=null;if(!el)return;
      if(!pr&&e.pointerType!=='mouse')down(el);up()},opt);
    addEventListener('pointercancel',cancel,opt);
    addEventListener('scroll',()=>{if(cand&&pt!=='mouse')cancel()},opt);
    addEventListener('click',e=>{if(off||!e.isTrusted||e.detail===0||pt==='mouse')return;if(pressable(e.target))haptic('tap')},true);   // touch: a light tick on every tap
    addEventListener('change',e=>{const t=e.target;if(!off&&e.isTrusted&&t&&t.matches&&t.matches('input[type="checkbox"],input[type="radio"],select'))haptic('tick')},true);
    addEventListener('keydown',e=>{if(off||e.repeat||(e.key!=='Enter'&&e.key!==' '))return;wake();const el=pressable(e.target);if(el&&el===document.activeElement)down(el)},true);
    addEventListener('keyup',e=>{if(e.key==='Enter'||e.key===' ')up()},true);
    document.addEventListener('visibilitychange',()=>{if(document.hidden&&ctx&&ctx.state==='running')quietly(ctx.suspend())});
    addEventListener('storage',e=>{if(e.key===ns+'snd'||e.key===ns+'hap')load()})}
  function setOff(v){off=!!v;root.classList.toggle('fx',on&&!off);if(off){cancel();if(ctx&&ctx.state==='running')quietly(ctx.suspend())}}

  return {init,sound,haptic,
    play(k){sound(k);haptic(k)},
    get:k=>P[k],
    set(k,v){P[k]=!!v;wr(k,v?'1':'0');if(k==='snd'&&v)wake()},
    canHaptic:()=>(VIB&&nav.maxTouchPoints>0)||IOS,   // phones and tablets only
    off:setOff,
    _render:k=>{if(!ac())return null;return buf(k)},names:()=>Object.keys(SND)};
})();

/* =================== SETTINGS =================== */
const CLOUD_URL = "https://tuffyskazbkbezsghgtk.supabase.co/functions/v1/api-g3";
const BOOSTER_URL = "https://toxirovteacher.github.io/edunest-multilevel/booster.html";
const G3 = true;
const GROUPS = G3?["DOLPHINS","PENGUINS"]:["SHARKS","FARMERS","GUEST"];
const SITE_GROUPS = ["DOLPHINS","PENGUINS"];
const mineG=g=>G3?SITE_GROUPS.includes(String(g).toUpperCase()):!SITE_GROUPS.includes(String(g).toUpperCase());
const mineA=a=>{const gs=String(a.groups||"ALL").toUpperCase().split(/[,\s]+/).filter(Boolean);return gs.includes("ALL")?!G3:gs.some(mineG)};
const BOOSTER_TESTS = 30;
/* ================================================ */
const LOGO=new URL('img/logo.png',document.baseURI).href;
const PHOTO=new URL('img/photo.jpg',document.baseURI).href;
const ST=G3?"edunest_g3:":"edunest_mlb:";
function sha256(s){s=unescape(encodeURIComponent(s));function r(v,a){return(v>>>a)|(v<<(32-a))}
var mp=Math.pow,mw=mp(2,32),res='',words=[],abl=s.length*8,hash=[],k=[],pc=0,ic={},i,j;
for(var c=2;pc<64;c++){if(!ic[c]){for(i=0;i<313;i+=c)ic[i]=c;hash[pc]=(mp(c,.5)*mw)|0;k[pc++]=(mp(c,1/3)*mw)|0}}
s+='\x80';while(s.length%64-56)s+='\x00';
for(i=0;i<s.length;i++){j=s.charCodeAt(i);words[i>>2]|=j<<((3-i)%4)*8}
words[words.length]=((abl/mw)|0);words[words.length]=abl;
for(j=0;j<words.length;){var w=words.slice(j,j+=16),oh=hash;hash=hash.slice(0,8);
for(i=0;i<64;i++){var w15=w[i-15],w2=w[i-2],a=hash[0],e=hash[4];
var t1=hash[7]+(r(e,6)^r(e,11)^r(e,25))+((e&hash[5])^((~e)&hash[6]))+k[i]+(w[i]=(i<16)?w[i]:(w[i-16]+(r(w15,7)^r(w15,18)^(w15>>>3))+w[i-7]+(r(w2,17)^r(w2,19)^(w2>>>10)))|0);
var t2=(r(a,2)^r(a,13)^r(a,22))+((a&hash[1])^(a&hash[2])^(hash[1]&hash[2]));
hash=[(t1+t2)|0].concat(hash);hash[4]=(hash[4]+t1)|0}
for(i=0;i<8;i++)hash[i]=(hash[i]+oh[i])|0}
for(i=0;i<8;i++)for(j=3;j+1;j--){var b=(hash[i]>>(j*8))&255;res+=((b<16)?0:'')+b.toString(16)}return res}


const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function store(k,v){try{if(v===undefined)return localStorage.getItem(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){return null}}
function sstore(k,v){try{if(v===undefined)return sessionStorage.getItem(k);if(v===null)sessionStorage.removeItem(k);else sessionStorage.setItem(k,v)}catch(e){return null}}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('show'),2600)}
const cleanName=n=>String(n||'').replace(/[ʻʼ‘’`´]/g,"'").replace(/\s+/g,' ').trim();
const title=n=>cleanName(n).toLowerCase().split(' ').map(w=>w.charAt(0).toUpperCase()+w.slice(1)).join(' ');
const initials=n=>cleanName(n).split(' ').map(w=>w.replace(/[^A-Za-z]/g,'')[0]||'').join('').slice(0,2).toUpperCase();
const phone9=p=>{p=String(p||'').replace(/\D/g,'');if(p.length>9&&p.startsWith('998'))p=p.slice(3);return p.slice(-9)};
const phoneNice=p=>{p=phone9(p);return p.length===9?`+998 ${p.slice(0,2)} ${p.slice(2,5)} ${p.slice(5,7)} ${p.slice(7)}`:'—'};
const tel=p=>'tel:+998'+phone9(p);
const fmt=ms=>{const s=Math.round((ms||0)/1000),m=Math.floor(s/60);return m+':'+String(s%60).padStart(2,'0')};
const fmtLong=ms=>{const m=Math.round((ms||0)/60000);return m<60?m+' min':Math.floor(m/60)+' h '+(m%60)+' min'};
const ago=t=>{if(!t)return '—';const d=(Date.now()-t)/60000;if(d<2)return 'just now';if(d<60)return Math.round(d)+' min ago';if(d<1440)return Math.round(d/60)+' h ago';const n=Math.round(d/1440);return n===1?'yesterday':n+' days ago'};
let U=null, P=null, TD=null, ui={};

/* ---------- cloud ---------- */
async function cget(params,ms){const ctl=new AbortController();const t=setTimeout(()=>ctl.abort(),ms||15000);
  try{const r=await fetch(CLOUD_URL+'?'+new URLSearchParams(params),{signal:ctl.signal});return await r.json()}finally{clearTimeout(t)}}
async function cpost(body){const r=await fetch(CLOUD_URL,{method:'POST',body:JSON.stringify(body)});return await r.json()}

/* ---------- theme ---------- */
function setTheme(d){document.body.classList.toggle('dark',d);document.querySelectorAll('#themeToggle,#themeToggle2,#themeToggle3').forEach(b=>b.textContent=d?'☀️':'🌙');store(ST+'dark',d?'1':'0')}
setTheme(store(ST+'dark')==='1'||(store(ST+'dark')==null&&matchMedia('(prefers-color-scheme: dark)').matches));
document.querySelectorAll('#themeToggle,#themeToggle2,#themeToggle3').forEach(b=>b.onclick=()=>setTheme(!document.body.classList.contains('dark')));
document.querySelectorAll('img.lg').forEach(i=>i.src=LOGO);document.querySelectorAll('img.tph').forEach(i=>{i.addEventListener('error',()=>{if(i.src!==PHOTO)i.src=PHOTO});i.src='teacher.jpg'});
/* hero uses the full-resolution teacher.jpg; if that file is missing, fall back to the small built-in copy */
{const t=document.getElementById('tPhoto');if(t){const fb=()=>{if(t.src!==PHOTO)t.src=PHOTO};t.addEventListener('error',fb);if(t.complete&&!t.naturalWidth)fb()}}
$('#c1share').onclick=async()=>{const url=location.href.split('#')[0]+'#/c1';const d={title:'Listening 5.0 dan 7.5–8.0 ga: A\'zamjon Toxirovning usuli',text:'1.5 oyda Listening’ni 7.5–8.0 ga chiqargan 10 qadam',url};try{if(navigator.share){await navigator.share(d);return}await navigator.clipboard.writeText(url);toast('Havola nusxalandi')}catch(e){}};
document.querySelectorAll('[data-scroll]').forEach(a=>a.onclick=e=>{e.preventDefault();document.getElementById(a.dataset.scroll).scrollIntoView({behavior:'smooth'})});
/* results wall: Multi-Level / IELTS tabs (click, or left/right arrow keys) */
{const T=[...document.querySelectorAll('.nt-tab')];const sel=t=>T.forEach(x=>{const on=x===t;x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;document.getElementById(x.getAttribute('aria-controls')).hidden=!on});
  T.forEach((t,i)=>{t.onclick=()=>sel(t);t.onkeydown=e=>{const d=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0;if(!d)return;e.preventDefault();const n=T[(i+d+T.length)%T.length];sel(n);n.focus()}})}
/* teacher certificates (Multi-Level page): papers on a desk, a magnifier on hover, and a full-quality viewer */
{const S=document.getElementById('cfStage'),P=S?[...S.querySelectorAll('.cf-paper')]:[];
if(P.length){const T=[...document.querySelectorAll('.cf-tile')];
  const front=i=>{S.dataset.front=i;T.forEach(t=>t.classList.toggle('on',+t.dataset.doc===i))};
  [...P,...T].forEach(b=>{const i=+b.dataset.doc;b.addEventListener('pointerenter',()=>front(i));b.addEventListener('focus',()=>front(i))});
  if(matchMedia('(hover:hover) and (pointer:fine)').matches)P.forEach(p=>{const L=p.querySelector('.cf-lens'),Z=2.5;let bg=0;
    p.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;
      if(!bg){bg=1;const s=p.querySelector('img');L.style.backgroundImage=`url("${p.dataset.full}"),url("${s.currentSrc||s.src}")`}
      const x=e.offsetX,y=e.offsetY;L.style.backgroundSize=`${p.offsetWidth*Z}px ${p.offsetHeight*Z}px`;
      L.style.backgroundPosition=`${75-x*Z}px ${75-y*Z}px`;L.style.translate=`${x}px ${y}px`;p.classList.add('lz')});
    p.addEventListener('pointerleave',()=>p.classList.remove('lz'))});
  const ic=d=>`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const lb=document.createElement('div');lb.className='cf-lb';lb.hidden=true;lb.setAttribute('role','dialog');lb.setAttribute('aria-modal','true');lb.setAttribute('aria-labelledby','cfLbT');
  lb.innerHTML=`<div class="cf-lb-bar"><div class="cf-lb-ttl"><b id="cfLbT"></b><small></small></div><span class="cf-lb-hd" title="To‘liq sifatdagi nusxa">HD</span>`+
    `<button type="button" data-a="z" aria-label="Kattalashtirish" aria-pressed="false">${ic('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/><path class="cf-zv" d="M11 8v6"/>')}</button>`+
    `<button type="button" data-a="x" aria-label="Yopish">${ic('<path d="M6 6l12 12M18 6 6 18"/>')}</button></div>`+
    `<div class="cf-lb-view"><img class="cf-lb-img" width="960" height="1358" alt="" draggable="false"></div>`+
    `<div class="cf-lb-foot"><button type="button" data-a="p" aria-label="Oldingi hujjat">${ic('<path d="m15 6-6 6 6 6"/>')}</button>`+
    `<p><b class="cf-lb-n"></b><span class="cf-lb-cap"></span></p>`+
    `<button type="button" data-a="n" aria-label="Keyingi hujjat">${ic('<path d="m9 6 6 6-6 6"/>')}</button></div>`;
  document.body.appendChild(lb);
  const q=s=>lb.querySelector(s),img=q('.cf-lb-img'),view=q('.cf-lb-view'),hd=q('.cf-lb-hd'),zb=q('[data-a="z"]');let cur=0,back=null,tok=0,off=[],drag=null,moved=0,sx=null;
  const zoom=(z,fx,fy)=>{lb.classList.toggle('zoom',z);zb.setAttribute('aria-pressed',z);zb.setAttribute('aria-label',z?'Kichraytirish':'Kattalashtirish');
    if(z){view.scrollLeft=fx*img.offsetWidth-view.clientWidth/2;view.scrollTop=fy*img.offsetHeight-view.clientHeight/2}else view.scrollTop=view.scrollLeft=0};
  const show=i=>{cur=(i+P.length)%P.length;const p=P[cur],s=p.querySelector('img'),t=++tok;zoom(false);
    img.src=s.currentSrc||s.src;img.alt=p.dataset.alt;q('#cfLbT').textContent=p.dataset.title;q('.cf-lb-ttl small').textContent=p.dataset.sub;
    q('.cf-lb-n').textContent=(cur+1)+' / '+P.length;hd.classList.remove('on');
    const cap=q('.cf-lb-cap');cap.textContent='';if(p.dataset.no){const a=document.createElement('a');a.href=p.dataset.verify;a.target='_blank';a.rel='noopener';a.dataset.copy=p.dataset.no;
      a.textContent='sertifikat.uzbmb.uz saytida tekshirish ↗';cap.append('Raqam '+p.dataset.no+' · ',a)}else cap.textContent='Shaxsiy raqamlar yashirilgan · rasmni bosib kattalashtiring';
    const f=new Image();f.src=p.dataset.full;f.decode().then(()=>{if(t===tok){img.src=f.src;hd.classList.add('on')}}).catch(()=>{});front(cur)};
  const open=i=>{back=document.activeElement;show(i);lb.hidden=false;off=[...document.body.children].filter(c=>c!==lb&&!c.inert);off.forEach(c=>c.inert=true);
    document.documentElement.classList.add('cf-lock');requestAnimationFrame(()=>lb.classList.add('in'));q('[data-a="x"]').focus()};
  const close=()=>{lb.classList.remove('in');lb.hidden=true;off.forEach(c=>c.inert=false);off=[];document.documentElement.classList.remove('cf-lock');if(back&&back.focus)back.focus()};
  document.querySelectorAll('[data-doc]').forEach(b=>b.addEventListener('click',()=>open(+b.dataset.doc)));
  /* certificate number: the copy button copies it, and the verify link copies it too, ready to paste on the official site */
  document.addEventListener('click',e=>{const c=e.target.closest('[data-copy]');if(!c)return;const n=c.dataset.copy,b=c.classList.contains('cf-copy')?c:null;
    const ok=()=>{if(b){b.textContent='Nusxalandi ✓';clearTimeout(b._t);b._t=setTimeout(()=>b.textContent='Nusxa olish',2000)}},
      no=()=>{const k=b&&b.parentNode.querySelector('.cf-no');if(k){const r=document.createRange();r.selectNodeContents(k);const s=getSelection();s.removeAllRanges();s.addRange(r)}};
    try{navigator.clipboard.writeText(n).then(ok,no)}catch(_){no()}});
  lb.addEventListener('click',e=>{const a=e.target.closest('[data-a]');if(a){const k=a.dataset.a;if(k==='x')close();else if(k==='z')zoom(!lb.classList.contains('zoom'),.5,0);else show(cur+(k==='n'?1:-1))}
    else if(e.target===view)close()});
  img.addEventListener('click',e=>{if(moved){moved=0;return}const r=img.getBoundingClientRect();zoom(!lb.classList.contains('zoom'),(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)});
  view.addEventListener('pointerdown',e=>{moved=0;if(e.pointerType==='mouse'&&lb.classList.contains('zoom'))drag={x:e.clientX,y:e.clientY,l:view.scrollLeft,t:view.scrollTop}});
  addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>4)moved=1;view.scrollLeft=drag.l-dx;view.scrollTop=drag.t-dy});
  addEventListener('pointerup',()=>{drag=null});
  view.addEventListener('touchstart',e=>{sx=lb.classList.contains('zoom')||e.touches.length>1?null:[e.touches[0].clientX,e.touches[0].clientY]},{passive:true});
  view.addEventListener('touchend',e=>{if(!sx)return;const t=e.changedTouches[0],dx=t.clientX-sx[0],dy=t.clientY-sx[1];sx=null;if(Math.abs(dx)>50&&Math.abs(dx)>1.5*Math.abs(dy))show(cur+(dx<0?1:-1))},{passive:true});
  document.addEventListener('keydown',e=>{if(lb.hidden)return;
    if(e.key==='Escape'){e.preventDefault();close()}else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();show(cur+(e.key==='ArrowRight'?1:-1))}
    else if(e.key==='Tab'){const f=[...lb.querySelectorAll('button')],a=f[0],z=f[f.length-1],o=document.activeElement;
      if(!lb.contains(o)){e.preventDefault();a.focus()}else if(e.shiftKey&&o===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&o===z){e.preventDefault();a.focus()}}})}}

/* ---------- modal ---------- */
function modal(html,btns){closeModals();const bg=document.createElement('div');bg.className='modal-bg';
  bg.innerHTML=`<div class="card modal" role="dialog">${html}<div class="mbtns">${(btns||[]).map((b,i)=>`<button class="btn ${b.cls||'ghost'} big" data-i="${i}">${b.t}</button>`).join('')}</div></div>`;
  document.body.appendChild(bg);bg.onclick=e=>{if(e.target===bg)closeModals()};
  bg.querySelectorAll('[data-i]').forEach(x=>x.onclick=async()=>{const b=btns[+x.dataset.i];if(b.keep){x.disabled=true;let r;try{r=await b.f()}finally{x.disabled=false}if(r!==false)closeModals();return}closeModals();if(b.f)b.f()});}
function closeModals(){document.querySelectorAll('.modal-bg').forEach(m=>m.remove())}

/* ================= LOGIN ================= */
function showLogin(role){
  document.body.classList.remove('st-mode');
  $('#app').classList.add('hide');$('#landing').classList.add('hide');$('#c1page').classList.add('hide');$('#login').classList.remove('hide');$('#themeFloat').classList.remove('hide');
  role=role||ui.role||'student';ui.role=role;ui.lstep=null;
  const last=store(ST+'lastId');
  if(G3&&role==='guest')role=ui.role='student';
  $('#loginForm').innerHTML=`
    <a class="lback" href="#/">← Bosh sahifa</a>
    ${role==='teacher'?`<h2 class="lx-h">Ustoz paneli</h2><p class="lx-sub">Faqat ustoz uchun. Parolni hech kimga bermang.</p>`:`
    <h2 class="lx-h">${role==='guest'?'Mehmon sifatida kirish':'Hisobingizga kiring'}</h2>
    <p class="lx-sub">${role==='guest'?'Darsga endi kelgan bo‘lsangiz, ustoz aytgan kod bilan 3 kun foydalanasiz.':G3?'DOLPHINS yoki PENGUINS guruhidamisiz? Ustoz bergan ID bilan kiring.':'Telegram orqali yoki ID raqamingiz va parolingiz bilan.'}</p>
    ${G3?'':`<div class="lx-seg" role="tablist"><button role="tab" aria-selected="${role==='student'}" class="${role==='student'?'on':''}" data-r="student">O‘quvchi</button><button role="tab" aria-selected="${role==='guest'}" class="${role==='guest'?'on':''}" data-r="guest">Mehmon</button></div>`}`}
    ${role==='student'?`
      <div id="tgBox"></div>
      <div class="field"><label for="inId">ID raqamingiz</label><input id="inId" class="bigin" inputmode="numeric" autocomplete="username" placeholder="63001" value="${esc(last||'')}" enterkeyhint="next"></div>
      <div id="pinBox"></div>
      <button class="btn red big block" style="margin-top:18px" id="btnGo">Davom etish</button>
      <p class="lx-hint">${G3?'<b>Birinchi marta:</b> ID ni yozing, keyin o‘zingizga 4–8 xonali parol o‘ylab topasiz. <b>Qaytgan bo‘lsangiz:</b> Telegram orqali bir bosishda yoki ID va parolingiz bilan. Telegram faqat sizni tanish uchun: platforma ismingiz va guruhingizni ko‘radi, parol so‘ramaydi. Parolni unutsangiz yoki ID ni bilmasangiz, ustozga yozing.':'ID raqamingizni EDUNEST o‘quv markazidan bilib olasiz. Birinchi kirishda o‘zingizga 4–8 xonali parol o‘ylab topasiz.'}</p>
      ${G3?'<p class="lx-hint"><a href="#/namuna/5a">Guruhda emasmisiz? 5A namunaviy darsini kirishsiz sinab ko‘ring →</a></p>':''}`
    :role==='guest'?`
      <div class="field"><label for="inName">Ism va familiya</label><input id="inName" autocomplete="name" placeholder="Qo'zivoy Qo'chqorov" enterkeyhint="next"></div>
      <div class="field"><label for="inPhone">Telefon raqam</label>
        <div class="phonebox"><span>+998</span><input id="inPhone" inputmode="numeric" autocomplete="tel-national" placeholder="90 123 45 67" maxlength="14" enterkeyhint="next"></div></div>
      <div class="field"><label for="inCode">Mehmon kodi</label><input id="inCode" class="bigin" inputmode="numeric" autocomplete="off" placeholder="Ustozdan so‘rang" enterkeyhint="go"></div>
      <button class="btn red big block" style="margin-top:18px" id="btnGo">Kirish</button>
      <p class="lx-hint">Mehmon kodini ustoz darsda aytadi. +998 ni yozmang, faqat 9 ta raqam.</p>`
    :`
      <div class="field"><label for="inPass">Ustoz paroli</label><input id="inPass" type="password" autocomplete="current-password" enterkeyhint="go"></div>
      <button class="btn navy big block" style="margin-top:18px" id="btnGo">Ustoz paneliga kirish</button>`}
    <div id="loginMsg"></div>
    <div class="lx-alt">${role==='teacher'?'<button type="button" data-r="student">← O‘quvchi sifatida kirish</button>':'<a href="https://t.me/teachertx" target="_blank" rel="noopener">Kira olmayapsizmi? Ustozga yozing</a><button type="button" data-r="teacher">Ustoz kirishi</button>'}</div>`;
  document.querySelectorAll('#loginForm [data-r]').forEach(b=>b.onclick=()=>showLogin(b.dataset.r));
  const go_=role==='student'?studentLogin:role==='guest'?guestLogin:teacherLogin;
  $('#btnGo').onclick=go_;
  bindEnter(go_);
  if(role==='guest')$('#inPhone').oninput=e=>{let p=e.target.value.replace(/\D/g,'');if(p.startsWith('998')&&p.length>9)p=p.slice(3);p=p.slice(0,9);
    e.target.value=[p.slice(0,2),p.slice(2,5),p.slice(5,7),p.slice(7)].filter(Boolean).join(' ')};
  if(role==='student')tgOffer();
  if(role==='student')$('#inId').oninput=()=>{if(ui.lstep){ui.lstep=null;$('#pinBox').innerHTML='';$('#btnGo').textContent='Davom etish'}};
}
function bindEnter(go_){document.querySelectorAll('#loginForm input').forEach((i,k,all)=>i.onkeydown=e=>{if(e.key==='Enter'){if(all[k+1])all[k+1].focus();else go_()}})}
function busy(on,msg){const b=$('#btnGo');if(b)b.disabled=on;$('#loginMsg').innerHTML=on?`<div class="loading"><div class="spin"></div>${msg||'Yuklanmoqda…'}</div>`:''}
/* api v16 (01.12.2026, his student's report): the server answers error 'program' to a student of the other program; this says where to go */
const progMsg=()=>G3?'<p class="lerr">Bu — General English 3 platformasi. Siz Multi-Level o‘quvchisisiz: o‘z platformangizga kiring.</p><a class="btn red big block" href="https://toxirovteacher.github.io/edunest-multilevel/">Multi-Level platformasiga o‘tish</a>'
  :'<p class="lerr">Bu — Multi-Level platformasi. Siz General English 3 o‘quvchisisiz: o‘z platformangizga kiring.</p><a class="btn red big block" href="https://toxirovteacher.github.io/edunest-general-3/">General English 3 platformasiga o‘tish</a>';
const pinIn=(id,label)=>`<div class="field"><label for="${id}">${label}</label><input id="${id}" class="bigin pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="${id==='inPin'?'current-password':'new-password'}" placeholder="••••"></div>`;
async function studentLogin(){
  const q=$('#inId').value.trim();if(!q){$('#inId').focus();return}
  const body={action:'login',q,v:'ml',site:G3?'g3':'ml'};   /* v=ml: the server counts today as a day on the platform (General English 3 too, since 26.11.2026); site (api v16, 01.12.2026): which site this is, the server lets only its own program's students in */
  if(ui.lstep==='pin'){const p=$('#inPin').value.trim();if(!/^\d{4,8}$/.test(p)){toast('Parol 4–8 ta raqam');$('#inPin').focus();return}body.pin=p}
  if(ui.lstep==='setup'){const a=$('#inPin1').value.trim(),b=$('#inPin2').value.trim();
    if(!/^\d{4,8}$/.test(a)){toast('Parol 4–8 ta raqamdan iborat bo‘lsin');$('#inPin1').focus();return}
    if(a!==b){toast('Parollar bir xil emas');$('#inPin2').select();return}
    if(/^(\d)\1+$/.test(a)||'0123456789'.includes(a)||'9876543210'.includes(a)){toast('Bu parol juda oson. Boshqasini tanlang.');$('#inPin1').select();return}
    body.pin=a}
  busy(true);let j=null;try{j=await cpost(body)}catch(e){}
  busy(false);
  if(!j){toast('Internet yo‘q. Qayta urining.');return}
  if(j.ok){store(ST+'lastId',q);enter(j);return}
  if(j.error==='program'){$('#loginMsg').innerHTML=progMsg();$('#loginMsg').scrollIntoView({block:'center',behavior:'smooth'});return}   /* on a phone it sits under the button */
  if(j.error==='not found'){toast('Bu ID topilmadi. Ustozga murojaat qiling.');$('#inId').select();return}
  if(j.error==='locked'){$('#loginMsg').innerHTML='<p class="lerr">Ko‘p marta noto‘g‘ri parol kiritildi. 15 daqiqadan keyin urinib ko‘ring yoki ustozdan parolni yangilashni so‘rang.</p>';return}
  if(j.error==='setup'){ui.lstep='setup';$('#pinBox').innerHTML=`<div class="pinnote">Birinchi kirish. O‘zingizga 4–8 xonali raqamli parol o‘ylab toping va uni hech kimga aytmang.</div>${pinIn('inPin1','Yangi parol (4–8 raqam)')}${pinIn('inPin2','Parolni takrorlang')}`;$('#btnGo').textContent='Parolni saqlash va kirish';bindEnter(studentLogin);$('#inPin1').focus();return}
  if(j.error==='pin'){ui.lstep='pin';$('#pinBox').innerHTML=pinIn('inPin','Parol');$('#btnGo').textContent='Kirish';bindEnter(studentLogin);$('#inPin').focus();return}
  if(j.error==='badpin'){$('#inPin').value='';$('#inPin').focus();toast(`Parol noto‘g‘ri. Yana ${j.left} ta urinish qoldi.`);return}
  toast('Xatolik. Qayta urining.');
}
async function guestLogin(){
  const name=title($('#inName').value);const phone=phone9($('#inPhone').value);const code=$('#inCode').value.trim();
  if(name.split(' ').filter(w=>w.replace(/[^A-Za-z]/g,'').length>=2).length<2){toast('Ism va familiyani yozing');$('#inName').focus();return}
  if(phone.length!==9){toast('9 ta raqam yozing');$('#inPhone').focus();return}
  if(!code){toast('Mehmon kodini yozing');$('#inCode').focus();return}
  busy(true);let j=null;try{j=await cpost({action:'guest',name,phone,code})}catch(e){}
  busy(false);
  if(!j){toast('Internet yo‘q. Qayta urining.');return}
  if(!j.ok){toast(j.error==='code'?'Mehmon kodi noto‘g‘ri':'Ma’lumotlarni tekshiring');(j.error==='code'?$('#inCode'):$('#inName')).select();return}
  enter(j,true);
}
/* ---------- Telegram login ---------- */
const TGI='<svg class="tgi" viewBox="0 0 24 24" aria-hidden="true"><path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.4 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3z"/></svg>';
async function tgBot(){let b=sstore(ST+'tgbot');if(b!==null)return b;try{const j=await cget({action:'cfg'},8000);b=(j&&j.tgBot)||'';sstore(ST+'tgbot',b)}catch(e){b=''}return b}
async function tgOffer(){const bot=await tgBot();const box=$('#tgBox');if(!bot||!box)return;
  box.innerHTML=`<button class="btn tg big block" id="tgGo">${TGI}Telegram orqali kirish</button><div class="ordiv"><span>yoki ID va parol bilan</span></div>`;
  $('#tgGo').onclick=()=>tgFlow('login',box)}
const TGST={wait:'Telegram’da botni oching va <b>START</b> tugmasini bosing.',contact:'Botda <b>«📱 Raqamni yuborish»</b> tugmasini bosing.',
  nomatch:'Bu raqam ro‘yxatda topilmadi. ID va parolingiz bilan kiring, keyin profilingizda <b>«Telegram’ni ulash»</b> ni bosing.',
  taken:'Bu ID yoki Telegram boshqa akkauntga ulangan. Ustozga murojaat qiling.',askid:'Botga <b>EDUNEST ID raqamingizni</b> yozib yuboring.',haspin:'Bu ID uchun parol bor. Pastda ID va parol bilan kiring, keyin profilda <b>«Telegram’ni ulash»</b> ni bosing.',expired:'Vaqt tugadi. Tugmani qayta bosing.'};
async function tgFlow(mode,box){
  (ui.tgStop=true);box.innerHTML=`<div class="tgcard"><div class="loading"><div class="spin"></div>Tayyorlanmoqda…</div></div>`;
  let j=null;try{j=await cpost(mode==='link'?{action:'tgStart',mode,id:U.id,t:U.t,site:G3?'g3':''}:{action:'tgStart',mode,site:G3?'g3':''})}catch(e){}
  if(!j||!j.ok){box.innerHTML=`<p class="lerr">Telegram orqali ulanib bo‘lmadi. Keyinroq urinib ko‘ring.</p>`;return}
  const url=`https://t.me/${j.bot}?start=${j.nonce}`;
  box.innerHTML=`<div class="tgcard"><ol class="tgsteps"><li>Pastdagi tugma bilan botni oching</li><li><b>START</b> ni bosing</li><li>«Raqamni yuborish» ni bosing va shu sahifaga qayting</li></ol>
    <a class="btn tg big block" href="${url}" target="_blank" rel="noopener" id="tgOpen">${TGI}Botni ochish</a>
    <p class="tgstat" id="tgStat" aria-live="polite"><span class="dot"></span><span>${TGST.wait}</span></p></div>`;
  let n=0,busyP=false;const end=Date.now()+14*60e3;
  const poll=async()=>{if(busyP||!document.body.contains(box))return;if(Date.now()>end){(ui.tgStop=true);$('#tgStat').innerHTML=TGST.expired;return}
    busyP=true;let r=null;try{r=await cpost({action:'tgPoll',nonce:j.nonce})}catch(e){}busyP=false;if(!r||!document.body.contains(box))return;
    if(!r.ok){(ui.tgStop=true);if(r.error==='program')box.innerHTML='<div class="tgcard" id="tgStat">'+progMsg()+'</div>';else $('#tgStat').innerHTML=TGST.expired;return}
    if(r.st==='done'||r.student){(ui.tgStop=true);sfx('done');
      if(mode==='link'){closeModals();toast('Telegram ulandi'+(r.tgu?': '+r.tgu:''));lastFetch=0;P=null;route();return}
      store(ST+'lastId',r.uid);enter(r);return}
    const st=$('#tgStat');if(st)st.innerHTML=(['nomatch','taken','haspin'].includes(r.st)?'':'<span class="dot"></span>')+'<span>'+(TGST[r.st]||TGST.wait)+'</span>';
    if(['nomatch','taken','haspin'].includes(r.st))(ui.tgStop=true)};
  const fid=ui.tgId=(ui.tgId||0)+1;const loop=async()=>{while(document.body.contains(box)&&!ui.tgStop&&ui.tgId===fid&&Date.now()<end){await poll();if(ui.tgStop)break;await new Promise(r=>setTimeout(r,400))}};
  ui.tgStop=false;ui.tgT=0;loop();
}
function tgLinkModal(){modal(`<h3>Telegram’ni ulang</h3><p class="muted" style="margin:6px 0 12px">Shunda saytga parolsiz, Telegram orqali bir bosishda kirasiz.</p><div id="tgLinkBox"></div>`,[{t:'Yopish',f:()=>(ui.tgStop=true)}]);tgFlow('link',$('#tgLinkBox'))}
function keepKey(k){if(!k)return;store(ST+'k',k);store('edunest_booster_p1:code',String(k).toUpperCase())}
function dropKey(){store(ST+'k',null);store('edunest_booster_p1:code',null);store('edunest_booster_p1:session',null);store('edunest_booster_p1:back',null)}
function enter(j,isGuest){
  P=j;U={role:'student',id:j.uid,t:j.t,guest:j.student.type==='guest'};keepKey(j.k);
  store(ST+'session',JSON.stringify(U));store(ST+'p:'+j.uid,JSON.stringify(j));lastFetch=0;   /* load again at once, so today counts (Telegram login) */
  enterApp();go('#/me',true);
  if(isGuest){const days=Math.max(1,Math.round((+String(j.t).split('.')[0]-Date.now())/864e5));
    modal(`<div style="text-align:center"><div style="font-size:48px">👋</div><h3>Xush kelibsiz, ${esc(j.student.name.split(' ')[0])}!</h3>
    <p class="muted" style="margin-top:6px">Siz mehmon sifatida ${days} kun davomida materiallardan foydalana olasiz. Keyin yana ism, telefon va mehmon kodi bilan kirasiz.</p></div>`,[{t:'Tushunarli',cls:'red'}])}
}
async function teacherLogin(){
  const typed=$('#inPass').value.trim();if(!typed){$('#inPass').focus();return}
  busy(true);let j=null,pass=typed;
  try{j=await cpost({action:'tauth',key:typed});if(j&&!j.ok&&typed!==typed.toUpperCase()){pass=typed.toUpperCase();j=await cpost({action:'tauth',key:pass})}}catch(e){}
  busy(false);
  if(!j){toast('Internet yo‘q. Qayta urining.');return}
  if(!j.ok){toast('Parol noto‘g‘ri');$('#inPass').select();return}
  keepKey(j.k);U={role:'teacher',pass};sstore(ST+'t',pass);TD=null;enterApp();go('#/teacher',true);
}
function enterApp(){$('#login').classList.add('hide');$('#landing').classList.add('hide');$('#c1page').classList.add('hide');$('#themeFloat').classList.add('hide');$('#app').classList.remove('hide');
  $('#brandSub').textContent=U.role==='teacher'?'Ustoz paneli':(G3?'General English · Level 3':'Multi-Level');$('#homeBtn').classList.toggle('hide',U.role!=='teacher')}
function logout(silent){if(U&&U.role==='teacher')sstore(ST+'t',null);else{store(ST+'session',null);if(U)store(ST+'p:'+U.id,null)}dropKey();U=null;P=null;TD=null;
  history.replaceState(null,'','#/');if(silent)showLogin('student');else showLanding()}
$('#logoutBtn').onclick=()=>modal(`<h3>Hisobdan chiqasizmi?</h3>`,[{t:'Yo‘q'},{t:'Ha, chiqish',cls:'red',f:()=>logout()}]);
$('#homeBtn').onclick=()=>go(U&&U.role==='teacher'?'#/teacher/students':'#/me');
$('#brandHome').onclick=()=>$('#homeBtn').click();
$('#backBtn').onclick=()=>go(ui.parent||'#/');

addEventListener('scroll',()=>{const x=document.querySelector('.lp-bar');if(x)x.classList.toggle('stuck',scrollY>8)},{passive:true});
document.body.classList.toggle('g3',G3);
/* ---------- landing: 1-minute level check (own questions, nothing is sent) ---------- */
const QZ=[['My sister ___ in a bank since 2019.',['works','has worked','is working','worked'],1],
  ['If I ___ more free time, I would learn Japanese.',['have','will have','had','am having'],2],
  ['The report must ___ by Friday.',['finish','be finished','finished','be finishing'],1],
  ['She is used to ___ up early for work.',['get','got','getting','be getting'],2],
  ['The new rule had a strong ___ on prices.',['impact','affect','effort','reason'],0],
  ['I wish I ___ that to her. It really hurt her feelings.',['didn’t say','hadn’t said','wouldn’t say','don’t say'],1],
  ['Hardly ___ the station when the train left.',['we had reached','had we reached','we reached','did we reached'],1],
  ['The decision was made ___ the fact that costs were rising.',['despite of','in spite','in light of','because'],2]];
function renderQuiz(){const box=$('#lpQuiz');if(!box||G3||box.dataset.on)return;box.dataset.on=1;let i=0,ok=0;
  const draw=()=>{if(i>=QZ.length){const lv=ok>=7?'C1':ok>=5?'B2':ok>=3?'B1':'A2';
      box.innerHTML=`<div class="qz-res"><small>Taxminiy darajangiz</small><b>${lv}</b><p>${ok}/${QZ.length} to‘g‘ri. Bu faqat grammatika va so‘z bo‘yicha qisqa taxmin. To‘liq natija uchun Writing va Speaking’ni AI bilan tekshiring.</p>
        <div class="lp-actions"><a class="lp-btn" href="#/login">Platformaga kirish</a><button class="lp-btn lp-btn-line" id="qzAgain" type="button">Qayta</button></div></div>`;
      $('#qzAgain').onclick=()=>{i=0;ok=0;draw()};return}
    const q=QZ[i];box.innerHTML=`<div class="qz-top"><span>${i+1} / ${QZ.length}</span><span class="qz-dots">${QZ.map((_,k)=>`<i class="${k<i?'on':k===i?'cur':''}"></i>`).join('')}</span></div>
      <p class="qz-q">${esc(q[0]).replace('___','<u>&nbsp;&nbsp;&nbsp;&nbsp;</u>')}</p><div class="qz-opts">${q[1].map((o,k)=>`<button type="button" data-k="${k}">${esc(o)}</button>`).join('')}</div>`;
    box.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const k=+b.dataset.k;if(k===q[2])ok++;
      box.querySelectorAll('[data-k]').forEach(x=>{x.disabled=true;if(+x.dataset.k===q[2])x.classList.add('ok');else if(x===b)x.classList.add('no')});
      setTimeout(()=>{i++;draw()},650)})};draw()}
function lpMenu(){const b=$('#lpMenu'),n=$('#lpNav');if(!b||b.dataset.on)return;b.dataset.on=1;
  const set=o=>{n.classList.toggle('open',o);b.setAttribute('aria-expanded',o)};
  b.onclick=()=>{const o=b.getAttribute('aria-expanded')!=='true';set(o);if(o){const a=n.querySelector('a:not(.ml)');if(a)a.focus()}};
  n.addEventListener('click',e=>{if(e.target.closest('a'))set(false)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&n.classList.contains('open')){set(false);b.focus()}})}
function showLanding(){lpMenu();document.title=G3?'EDUNEST · General English 3':'EDUNEST · Multi-Level';renderShow();renderQuiz();document.body.classList.remove('st-mode');$('#app').classList.add('hide');$('#login').classList.add('hide');$('#themeFloat').classList.add('hide');$('#landing').classList.remove('hide')}
/* V2 06.12.2026: the public 5A sample (js/lesson.js). It never calls the server and never saves a result */
function showNamuna(key){document.body.classList.remove('st-mode');['#app','#login','#landing','#c1page'].forEach(x=>$(x).classList.add('hide'));$('#themeFloat').classList.add('hide');
  $('#namuna').classList.remove('hide');const L=window.G3L&&G3L.LESSONS[key];document.title=(L?L.unit+' namunaviy dars':'Namunaviy dars')+' · EDUNEST General English 3';
  G3L.mount($('#namunaBox'),L?key:'5a',{mode:'public',after:()=>`<div class="ls-end"><p><b>Bu — namunaviy dars.</b> Guruh topshiriqlari, natijalar va km faqat DOLPHINS va PENGUINS o‘quvchilari uchun, ustoz bergan ID bilan.</p>
    <div class="ls-row"><a class="ls-btn" href="#/login">O‘quvchi sifatida kirish</a><a class="ls-btn line" href="#/" data-enroll>Darsga yozilish</a></div></div>`});
  const nb=$('#namuna');if(!nb.dataset.on){nb.dataset.on=1;nb.addEventListener('click',e=>{if(e.target.closest('[data-enroll]')){e.preventDefault();go('#/');setTimeout(()=>{const s=$('#lp-enroll');if(s)s.scrollIntoView()},80)}},true)}}
function showC1(){document.body.classList.remove('st-mode');['#app','#login','#landing'].forEach(x=>$(x).classList.add('hide'));$('#themeFloat').classList.add('hide');$('#c1page').classList.remove('hide');scrollTo(0,0);
  document.title='C1 Listening yo‘li · A\'zamjon Toxirov · EDUNEST'}
function renderShow(){const box=$('#lpShow');if(!box||box.dataset.done)return;box.dataset.done=1;
  const items=G3?[['u5a','5A · Fast forward','Comparatives, as … as va sonlar: dars va mashqlar'],['u5b','5B · Superlative cities?','Superlatives va shahar so‘zlari: dars va mashqlar'],['grammar','Past Simple, Would - Used to','Grammatika: dars, formula va mashqlar']]:[['lmock','Listening Mock Tests','16 ta to‘liq test: audio, natija va sertifikat'],['reading','Reading Mock Tests','7 ta to‘liq test: natija va sertifikat'],['booster','Reading Part 1 Booster','30 ta matn, har birida 5 xil mashq'],
    ['rp3','Reading Part 3 · Sarlavhalar','12 ta matn, tahlil va tarjima bilan'],['wr2','Writing namunalari','30 ta Part 1 savol va 60 ta Part 2 mavzu, C1 javoblar'],['vocab','Speaking iboralari','60 ta ibora: tarjima, misol va mashqlar']];
  box.innerHTML=items.map(([k,t,d],i)=>G3&&k==='u5a'?`<a class="lp-sc lp-sc-go" href="#/namuna/5a">${coverHTML(k,i,'<span class="tbadge">▶ Namunaviy dars · ochiq</span>')}<div class="lp-scb"><b>${t}</b><small>Qiyosiy sifat va as … as: qoida, ishlangan misol, 3 ta savol. Kirish shart emas.</small><span class="lp-sc-cta">5A namunaviy darsini sinash →</span></div></a>`
    :`<div class="lp-sc">${coverHTML(k,i,'<span class="tbadge">🔒 O‘quvchilar uchun</span>')}<div class="lp-scb"><b>${t}</b><small>${d}</small></div></div>`).join('');lpFx()}
/* landing motion: sections rise in as they scroll into view; band numbers count up once. Content stays visible without JS. */
function lpFx(){const L=$('#landing');if(!L||L.dataset.fx||!('IntersectionObserver' in window))return;L.dataset.fx=1;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const els=L.querySelectorAll('.lp-sec .lp-in>*,.lp-sc,.sk,.hx-band .lp-in>div');els.forEach(e=>e.classList.add('rv'));
  const io=new IntersectionObserver(es=>es.forEach(en=>{if(!en.isIntersecting)return;const e=en.target;io.unobserve(e);e.classList.add('in');
    const n=e.querySelector&&e.querySelector('b[data-n]');if(n){const to=+n.dataset.n,t0=performance.now();const f=t=>{const k=Math.min(1,(t-t0)/1100);n.textContent=Math.round(to*(1-Math.pow(1-k,3)));if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)}}),{rootMargin:'0px 0px -8% 0px'});
  els.forEach(e=>io.observe(e));stkFx()}
/* stacking cards: the card underneath shrinks a little as the next one slides over it (the pile itself is CSS sticky) */
function stkFx(){const S=$('#lpStack');if(!S||G3||S.dataset.fx)return;S.dataset.fx=1;const C=[...S.children];let q=0;
  /* sticky top per card: normally 92px + 14px per card (phones 76 + 10); if a card is taller than the screen,
     top goes up (even negative) so its bottom edge is reached before the next card covers it */
  const T=()=>{const m=innerWidth<=860,H=innerHeight;C.forEach((c,i)=>{const h=c.offsetHeight;if(!h)return;
    const v=Math.min((m?76:92)+i*(m?10:14),H-h-12)+'px';if(c.style.top!==v)c.style.top=v})};
  const f=()=>{q=0;T();for(let i=0;i<C.length-1;i++){if(!C[i].offsetHeight)continue;const a=C[i].getBoundingClientRect(),b=C[i+1].getBoundingClientRect();
    C[i].style.setProperty('--k',Math.max(0,Math.min(1,1-(b.top-a.top)/(C[i].offsetHeight||1))).toFixed(3))}};
  addEventListener('resize',T,{passive:true});if(window.ResizeObserver)new ResizeObserver(T).observe(S);T();
  addEventListener('scroll',()=>{if(!q&&!$('#landing').classList.contains('hide')){q=1;requestAnimationFrame(f)}},{passive:true});f()}
/* ================= ROUTER ================= */
function go(h,replace){if(location.hash===h){route();return}if(replace){history.replaceState(null,'',h);route()}else location.hash=h}
addEventListener('hashchange',route);
function setBack(parent,label){ui.parent=parent;const b=$('#backBtn');b.classList.toggle('hide',!parent);b.innerHTML=`<span class="ar">←</span>${label||'Orqaga'}`}
const view=()=>$('#view');
function route(){
  closeModals();scrollTo(0,0);$('#namuna').classList.add('hide');
  if(location.hash.startsWith('#/c1')&&!G3){showC1();return}
  if(G3&&location.hash.startsWith('#/namuna')){showNamuna(location.hash.split('/')[2]||'5a');return}   /* V2 06.12.2026: the public sample, signed in or not */
  if(!U){if(location.hash.startsWith('#/login'))showLogin();else showLanding();return}
  const h=location.hash.replace(/^#\/?/,'').split('/');
  if(U.role==='teacher'){
    if(h[0]==='teacher'&&h[1]==='s'&&h[2])teacherStudent(decodeURIComponent(h[2]));
    else teacherHome(h[1]||'students');
    return;
  }
  me(h[0]==='me'?h:['me']);
}

/* ================= COMMON ================= */
const BOOSTER_AID='booster';
const IC={
 map:'<svg viewBox="0 0 24 24"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/></svg>',
 cup:'<svg viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/><path d="M12 14v4M8 21h8M9 18h6"/></svg>',
 lock:'<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
 check:'<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7"/></svg>',
 sound:'<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
 mute:'<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="m17 9 5 6M22 9l-5 6"/></svg>',
 trophy:'<svg viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/><path d="M12 14v4M8 21h8M9 18h6"/></svg>'};
const icon=(k,c)=>`<span class="ic ${c||''}">${IC[k]}</span>`;

/* ---------- sound + vibration + press feedback: the FEEL engine (top of this script; source platform/feel.js) ----------
   sfx() keeps the old names used across this page: tap, open, lock, win, grand, done (+ the new correct / wrong / warn). */
FEEL.init({ns:ST,ambient:true});
/* 06.12.2026, from Multi-Level eb98cf3: an iPhone keeps this page's audio type for the whole tab and then refuses the microphone on
   the next page (AI Speaking). Leaving this page gives the tab its normal type back; the back button brings 'ambient' back. */
{let left=null;
 addEventListener('pagehide',()=>{try{const s=navigator.audioSession;if(s&&s.type!=='auto'){left=s.type;s.type='auto'}}catch(e){}});
 addEventListener('pageshow',e=>{const t=left;left=null;if(e.persisted&&t==='ambient')try{navigator.audioSession.type='ambient'}catch(x){}})}
const SFX={tap:'tick',open:'open',lock:'deny',win:'success',grand:'celebrate',done:'success'};
function sfx(k){FEEL.play(SFX[k]||k)}
function sndBtn(){const on=FEEL.get('snd');return `<button class="iconbtn sndb" id="sndBtn" aria-label="${on?'Ovozni o‘chirish':'Ovozni yoqish'}" aria-pressed="${on}">${on?IC.sound:IC.mute}</button>`}
function bindSnd(){const b=$('#sndBtn');if(b)b.onclick=()=>{const on=!FEEL.get('snd');FEEL.set('snd',on);b.outerHTML=sndBtn();bindSnd();if(on)FEEL.play('pop')}}

/* ---------- confetti ---------- */
function confetti(){if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const cv=document.createElement('canvas');cv.className='confetti';document.body.appendChild(cv);const W=cv.width=innerWidth*devicePixelRatio,H=cv.height=innerHeight*devicePixelRatio;const x=cv.getContext('2d');
  const cols=['#E3101F','#141B2D','#F5B700','#1FA35C','#FFFFFF'];const P=Array.from({length:120},()=>({x:W/2+(Math.random()-.5)*W*.2,y:H*.38,vx:(Math.random()-.5)*W*.022,vy:-Math.random()*H*.02-H*.006,s:(6+Math.random()*8)*devicePixelRatio,c:cols[Math.random()*cols.length|0],r:Math.random()*6,vr:(Math.random()-.5)*.3}));
  let f=0;(function tick(){x.clearRect(0,0,W,H);P.forEach(p=>{p.x+=p.vx;p.y+=p.vy;p.vy+=H*.0009;p.r+=p.vr;x.save();x.translate(p.x,p.y);x.rotate(p.r);x.fillStyle=p.c;x.fillRect(-p.s/2,-p.s/4,p.s,p.s/2);x.restore()});
    if(++f<110)requestAnimationFrame(tick);else cv.remove()})()}

/* ================= BOOSTER ================= */
function bstats(D){
  const tests=(D&&D.tests)||{};const res=[],kw=[];
  for(let i=1;i<=BOOSTER_TESTS;i++){const t=tests[i];if(t&&t.res)res.push([i,t.res]);if(t&&t.kwt&&t.res)kw.push(i)}
  const score=res.reduce((s,[,r])=>s+r.score,0),time=res.reduce((s,[,r])=>s+(r.time||0),0);
  const next=Array.from({length:BOOSTER_TESTS},(_,i)=>i+1).find(i=>!(tests[i]&&tests[i].kwt&&tests[i].res))||null;
  return{read:res.length,complete:kw.length,kw,score,max:res.length*6,acc:res.length?Math.round(score/(res.length*6)*100):null,time,res,next,updated:D&&D.updated,tests};
}
function boosterLink(p,test){
  const s=p.student;
  keepKey(p.k);return BOOSTER_URL+'#sso='+encodeURIComponent(JSON.stringify({id:p.uid||U.id,name:s.name,group:s.group,test:test||null,back:location.href.split('#')[0]+'#/me/a/'+BOOSTER_AID}));
}
const bxp=(p,score)=>((p.rules&&p.rules.base)||10)+((p.rules&&p.rules.perOk)||2)*score;


/* ---------- assignment banners ---------- */
const COVERS={
  booster:{k:'Reading · Part 1',w:'BOOSTER',c1:'#141B2D',c2:'#E3101F',art:'book',l:'Booster'},
  reading:{k:'Reading',w:'MOCK TEST',c1:'#0A2E3A',c2:'#178A8E',art:'lines',l:'Reading'},
  listening:{k:'Listening',w:'PART 2',c1:'#221640',c2:'#7B3FE4',art:'wave',l:'Listening'},
  lmock:{k:'Listening',w:'MOCK TEST',c1:'#1B1036',c2:'#E3101F',art:'wave',l:'Listening'},
  vocab:{k:'Vocabulary',w:'SO‘ZLAR',c1:'#3D2A00',c2:'#D99A00',art:'dots',l:'Lug‘at'},
  writing:{k:'Writing',w:'ESSAY',c1:'#0E3322',c2:'#1E9A56',art:'lines',l:'Writing'},
  speaking:{k:'Speaking',w:'GAPIR',c1:'#3A0E22',c2:'#D8336A',art:'wave',l:'Speaking'},
  u4a:{k:'Unit 4A · Level 3',w:'HOUSEWORK',c1:'#0B2A4A',c2:'#1C7ED6',art:'dots',l:'4A'},
  u4b:{k:'Unit 4B · Level 3',w:'SHOPPING',c1:'#3D2A00',c2:'#E8590C',art:'lines',l:'4B'},
  u4c:{k:'Unit 4C · Level 3',w:'WEEKENDS',c1:'#0E3322',c2:'#2B9A66',art:'wave',l:'4C'},
  rc34:{k:'Revise & Check',w:'UNITS 3–4',c1:'#2A1046',c2:'#9C36B5',art:'book',l:'R&C'},
  rc14:{k:'Revise & Check · Level 3',w:'UNITS 1–4',c1:'#10233F',c2:'#D9480F',art:'book',l:'R&C 1–4'},
  u5a:{k:'Unit 5A · Level 3',w:'FASTER',c1:'#3A0B12',c2:'#E3101F',art:'wave',l:'5A'},
  u5b:{k:'Unit 5B · Level 3',w:'CITIES',c1:'#1A1446',c2:'#7048E8',art:'lines',l:'5B'},
  u5c:{k:'Unit 5C · Level 3',w:'ENOUGH?',c1:'#0B3A3A',c2:'#12B886',art:'dots',l:'5C'},
  u1a:{k:'Unit 1A · Level 3',w:'ABOUT YOU',c1:'#2B0B3A',c2:'#AE3EC9',art:'dots',l:'1A'},
  u1b:{k:'Unit 1B · Level 3',w:'LOOKING GOOD',c1:'#3A1A00',c2:'#F08C00',art:'lines',l:'1B'},
  u1c:{k:'Unit 1C · Level 3',w:'REMAKES',c1:'#0B1F3A',c2:'#4263EB',art:'wave',l:'1C'},
  u2a:{k:'Unit 2A · Level 3',w:'LOST & FOUND',c1:'#3A0B24',c2:'#D6336C',art:'wave',l:'2A'},
  u2b:{k:'Unit 2B · Level 3',w:'TOP OF THE WORLD',c1:'#0B2E3A',c2:'#1098AD',art:'lines',l:'2B'},
  u2c:{k:'Unit 2C · Level 3',w:'OCTOBER EVENING',c1:'#1F1446',c2:'#5F3DC4',art:'dots',l:'2C'},
  u3a:{k:'Unit 3A · Level 3',w:'WAITING GAME',c1:'#2E2A00',c2:'#C99A06',art:'lines',l:'3A'},
  u3b:{k:'Unit 3B · Level 3',w:'CAN WE MEET?',c1:'#0E3322',c2:'#37B24D',art:'wave',l:'3B'},
  u3c:{k:'Unit 3C · Level 3',w:'WORD GAMES',c1:'#3A1208',c2:'#E8590C',art:'dots',l:'3C'},
  u6a:{k:'Unit 6A · Level 3',w:'OPTIMIST?',c1:'#3A1F00',c2:'#F76707',art:'wave',l:'6A'},
  u6b:{k:'Unit 6B · Level 3',w:'LOVE',c1:'#3A0B1C',c2:'#E64980',art:'lines',l:'6B'},
  u6c:{k:'Unit 6C · Level 3',w:'SWEET DREAMS',c1:'#141A46',c2:'#4C6EF5',art:'dots',l:'6C'},
  pe1:{k:'Practical English 1 · Level 3',w:'RECEPTION',c1:'#0B2A3A',c2:'#15AABF',art:'wave',l:'PE1'},
  pe2:{k:'Practical English 2 · Level 3',w:'RESTAURANT',c1:'#3A1A0B',c2:'#FD7E14',art:'lines',l:'PE2'},
  pe3:{k:'Practical English 3 · Level 3',w:'TAKE IT BACK',c1:'#0E3322',c2:'#40C057',art:'dots',l:'PE3'},
  rc12:{k:'Revise & Check',w:'UNITS 1–2',c1:'#10233F',c2:'#339AF0',art:'book',l:'R&C'},
  rc56:{k:'Revise & Check',w:'UNITS 5–6',c1:'#3A0B24',c2:'#F06595',art:'book',l:'R&C'},
  rp3:{k:'Reading · Part 3',w:'HEADINGS',c1:'#0A2E3A',c2:'#12A3A8',art:'lines',l:'Part 3'},
  rp2:{k:'Reading · Part 2',w:'MATCHING',c1:'#102A43',c2:'#2F80ED',art:'book',l:'Part 2'},
  wr1:{k:'Writing · Part 1',w:'EMAILS',c1:'#0E3322',c2:'#1E9A56',art:'lines',l:'Writing 1'},
  wr2:{k:'Writing · Part 2',w:'ESSAYS',c1:'#16351C',c2:'#58B83A',art:'book',l:'Writing 2'},
  ai:{k:'Writing',w:'AI CHECK',c1:'#1F1147',c2:'#6C4DF6',art:'dots',l:'AI'},
  grammar:{k:'Grammar',w:'GRAMMATIKA',c1:'#13254A',c2:'#3B6FE0',art:'book',l:'Grammar'}};
/* ---------- ready-made materials (files in this site) ---------- */
const LIB=[{"key":"rm1","title":"Reading · Full Mock Test 1","note":"35 savol · 60 daqiqa · bitta o‘tirishda, oxirida natija va sertifikat","cover":"reading","xp":75,"sec":"mock","steps":[{"t":"Reading Mock Test 1","l":"mashq.html#d=rm1&x=all"}]},{"key":"rm5","title":"Reading · Full Mock Test 5","note":"35 savol · 5 qism · 60 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"reading","xp":75,"sec":"mock","steps":[{"t":"Reading Mock Test 5","l":"mashq.html#d=rm5&x=all"}]},{"key":"rm12","title":"Reading · Full Mock Test 12","note":"35 savol · 60 daqiqa · har bir savolga o‘zbekcha tahlil va to‘liq tarjima","cover":"reading","xp":75,"sec":"mock","steps":[{"t":"Reading Mock Test 12","l":"mashq.html#d=rm12&x=all"}]},{"key":"rn1","title":"Reading · Notion Mock Test 1","note":"35 savol · 5 qism · 60 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"reading","xp":75,"sec":"mock","steps":[{"t":"Reading Notion Mock 1","l":"mashq.html#d=rn1&x=all"}]},{"key":"rn2","title":"Reading · Notion Mock Test 2","note":"35 savol · 5 qism · 60 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"reading","xp":75,"sec":"mock","steps":[{"t":"Reading Notion Mock 2","l":"mashq.html#d=rn2&x=all"}]},{"key":"rn3","title":"Reading · Notion Mock Test 3","note":"35 savol · 5 qism · 60 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"reading","xp":75,"sec":"mock","steps":[{"t":"Reading Notion Mock 3","l":"mashq.html#d=rn3&x=all"}]},{"key":"rn4","title":"Reading · Notion Mock Test 4","note":"35 savol · 5 qism · 60 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"reading","xp":75,"sec":"mock","steps":[{"t":"Reading Notion Mock 4","l":"mashq.html#d=rn4&x=all"}]},{"key":"lm01","title":"Listening · Mock Test 1","note":"35 savol · 6 qism · audio 45 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 1","l":"mashq.html#d=lm01&x=all"}]},{"key":"lm02","title":"Listening · Mock Test 2","note":"35 savol · 6 qism · audio 46 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 2","l":"mashq.html#d=lm02&x=all"}]},{"key":"lm03","title":"Listening · Mock Test 3","note":"35 savol · 6 qism · audio 43 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 3","l":"mashq.html#d=lm03&x=all"}]},{"key":"lm04","title":"Listening · Mock Test 4","note":"35 savol · 6 qism · audio 46 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 4","l":"mashq.html#d=lm04&x=all"}]},{"key":"lm05","title":"Listening · Mock Test 5","note":"35 savol · 6 qism · audio 43 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 5","l":"mashq.html#d=lm05&x=all"}]},{"key":"lm06","title":"Listening · Mock Test 6","note":"35 savol · 6 qism · audio 43 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 6","l":"mashq.html#d=lm06&x=all"}]},{"key":"lm07","title":"Listening · Mock Test 7","note":"35 savol · 6 qism · audio 43 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 7","l":"mashq.html#d=lm07&x=all"}]},{"key":"lm08","title":"Listening · Mock Test 8","note":"35 savol · 6 qism · audio 45 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 8","l":"mashq.html#d=lm08&x=all"}]},{"key":"lm09","title":"Listening · Mock Test 9","note":"35 savol · 6 qism · audio 44 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 9","l":"mashq.html#d=lm09&x=all"}]},{"key":"lm10","title":"Listening · Mock Test 10","note":"35 savol · 6 qism · audio 44 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mock Test 10","l":"mashq.html#d=lm10&x=all"}]},{"key":"nm1","title":"Listening · Notion Mock 1","note":"35 savol · 6 qism · audio 46 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Notion Mock 1","l":"mashq.html#d=nm1&x=all"}]},{"key":"nm2","title":"Listening · Notion Mock 2","note":"35 savol · 6 qism · audio 46 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Notion Mock 2","l":"mashq.html#d=nm2&x=all"}]},{"key":"nm3","title":"Listening · Notion Mock 3","note":"35 savol · 6 qism · audio 46 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Notion Mock 3","l":"mashq.html#d=nm3&x=all"}]},{"key":"nm4","title":"Listening · Notion Mock 4","note":"35 savol · 6 qism · audio 44 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Notion Mock 4","l":"mashq.html#d=nm4&x=all"}]},{"key":"ml1","title":"Listening · Mood Mock Test 1","note":"35 savol · 6 qism · audio 36 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mood Mock Test 1","l":"mashq.html#d=ml1&x=all"}]},{"key":"ml2","title":"Listening · Mood Mock Test 2","note":"35 savol · 6 qism · audio 33 daqiqa · bitta o‘tirishda, natija va sertifikat","cover":"lmock","xp":75,"sec":"mock","steps":[{"t":"Listening Mood Mock Test 2","l":"mashq.html#d=ml2&x=all"}]},{"key":"rp3","title":"Reading Part 3 · Sarlavhalar","note":"12 ta matn: sarlavha tanlash, tahlil va tarjima bilan","cover":"rp3","xp":15,"sec":"reading","steps":[{"t":"1. The End of Cash? (B1–B2)","l":"mashq.html#d=rp3&x=e1"},{"t":"2. The Second Life of Things (B1–B2)","l":"mashq.html#d=rp3&x=e2"},{"t":"3. The Future of Small Local Shops (B1–B2)","l":"mashq.html#d=rp3&x=e3"},{"t":"4. The Truth About Loyalty Cards (B1–B2)","l":"mashq.html#d=rp3&x=e4"},{"t":"5. Starting a Business from Your Bedroom (B1–B2)","l":"mashq.html#d=rp3&x=e5"},{"t":"6. The Changing World of Shopping (B1–B2)","l":"mashq.html#d=rp3&x=e6"},{"t":"7. The Hidden Science of Prices (B2–C1)","l":"mashq.html#d=rp3&x=e7"},{"t":"8. Living on Subscription (B2–C1)","l":"mashq.html#d=rp3&x=e8"},{"t":"9. The Changing World of Shopping (B2–C1)","l":"mashq.html#d=rp3&x=e9"},{"t":"10. Green Spaces (B2–C1)","l":"mashq.html#d=rp3&x=e10"},{"t":"11. Slow Travel: When Less Can Mean More","l":"mashq.html#d=rp3&x=e11"},{"t":"12. Beyond the Classroom: What School Really Teaches Us","l":"mashq.html#d=rp3&x=e12"}]},{"key":"rp2b1","title":"Reading Part 2 · B1 Pack 1","note":"7 ta mashq: 5 kishi va 8 ta matn, izohlar bilan","cover":"rp2","xp":10,"sec":"reading","steps":[{"t":"1. Department Stores","l":"mashq.html#d=rp2b1&x=e1"},{"t":"2. Art Courses","l":"mashq.html#d=rp2b1&x=e2"},{"t":"3. Film Studios","l":"mashq.html#d=rp2b1&x=e3"},{"t":"4. Reviews of Animated Films","l":"mashq.html#d=rp2b1&x=e4"},{"t":"5. Geography Websites","l":"mashq.html#d=rp2b1&x=e5"},{"t":"6. Beaches","l":"mashq.html#d=rp2b1&x=e6"},{"t":"7. Museums","l":"mashq.html#d=rp2b1&x=e7"}]},{"key":"voc1","title":"Lug‘at · Speaking iboralari","note":"60 ta ibora: tarjima, misollar, Speaking javoblari va 2 ta mashq","cover":"vocab","xp":10,"sec":"vocab","steps":[{"t":"Free Time: Collocations","l":"mashq.html#d=voc1&x=ft1"},{"t":"Free Time: Phrasal verbs","l":"mashq.html#d=voc1&x=ft2"},{"t":"Free Time: Mashq","l":"mashq.html#d=voc1&x=ftx"},{"t":"Character: Adjectives va Idioms","l":"mashq.html#d=voc1&x=cp1"},{"t":"Character: Collocations","l":"mashq.html#d=voc1&x=cp2"},{"t":"Work and Study: Collocations","l":"mashq.html#d=voc1&x=ws1"},{"t":"Work and Study: Phrasal verbs","l":"mashq.html#d=voc1&x=ws2"},{"t":"Work and Study: Mashq","l":"mashq.html#d=voc1&x=wsx"}]},{"key":"adj1","title":"Lug‘at · 100 Advanced Adjectives B2 - C1","note":"100 ta sifat: o‘zbekcha tarjima va sinonimlar (B2 va C1)","cover":"vocab","xp":10,"sec":"vocab","steps":[{"t":"B2 Adjectives · 1–25","l":"mashq.html#d=adj1&x=b1"},{"t":"B2 Adjectives · 26–50","l":"mashq.html#d=adj1&x=b2"},{"t":"C1 Adjectives · 51–75","l":"mashq.html#d=adj1&x=c1"},{"t":"C1 Adjectives · 76–100","l":"mashq.html#d=adj1&x=c2"}]},{"key":"wr1","title":"Writing Part 1 · 30 savol","note":"Har bir savolga 1.1 va 1.2 namuna javob (60 ta)","cover":"wr1","xp":5,"sec":"writing","steps":[{"t":"1. School Dormitory Rules","l":"mashq.html#d=wr1&x=q1"},{"t":"2. Earlier Study Room Closing","l":"mashq.html#d=wr1&x=q2"},{"t":"3. Cinema Screening and Ticket Changes","l":"mashq.html#d=wr1&x=q3"},{"t":"4. Museum Exhibition Space","l":"mashq.html#d=wr1&x=q4"},{"t":"5. Library Books and Computer Room","l":"mashq.html#d=wr1&x=q5"},{"t":"6. School Canteen Menu","l":"mashq.html#d=wr1&x=q6"},{"t":"7. Sports Club Booking Policy","l":"mashq.html#d=wr1&x=q7"},{"t":"8. Public Park Facilities","l":"mashq.html#d=wr1&x=q8"},{"t":"9. Language School Class Timetable","l":"mashq.html#d=wr1&x=q9"},{"t":"10. University Shuttle Service","l":"mashq.html#d=wr1&x=q10"},{"t":"11. Community Centre Weekend Activities","l":"mashq.html#d=wr1&x=q11"},{"t":"12. School Playground Redesign","l":"mashq.html#d=wr1&x=q12"},{"t":"13. Swimming Pool Timetable","l":"mashq.html#d=wr1&x=q13"},{"t":"14. Bookshop Reading Events","l":"mashq.html#d=wr1&x=q14"},{"t":"15. College Career Centre","l":"mashq.html#d=wr1&x=q15"},{"t":"16. Museum History Exhibition","l":"mashq.html#d=wr1&x=q16"},{"t":"17. School Mountain Trip","l":"mashq.html#d=wr1&x=q17"},{"t":"18. Cinema Film Festival","l":"mashq.html#d=wr1&x=q18"},{"t":"19. University Career Day","l":"mashq.html#d=wr1&x=q19"},{"t":"20. Community Sports Tournament","l":"mashq.html#d=wr1&x=q20"},{"t":"21. Library Author Workshop","l":"mashq.html#d=wr1&x=q21"},{"t":"22. Outdoor Music Evening","l":"mashq.html#d=wr1&x=q22"},{"t":"23. School Science Fair","l":"mashq.html#d=wr1&x=q23"},{"t":"24. Hotel Guest Experience","l":"mashq.html#d=wr1&x=q24"},{"t":"25. Restaurant Service Review","l":"mashq.html#d=wr1&x=q25"},{"t":"26. School Library Experience","l":"mashq.html#d=wr1&x=q26"},{"t":"27. Fitness Centre Facilities","l":"mashq.html#d=wr1&x=q27"},{"t":"28. Online Learning Platform","l":"mashq.html#d=wr1&x=q28"},{"t":"29. Local Bus Service","l":"mashq.html#d=wr1&x=q29"},{"t":"30. School Sports Day","l":"mashq.html#d=wr1&x=q30"}]},{"key":"wr2","title":"Writing Part 2 · 60 mavzu","note":"15 yo‘nalish, har bir savolga C1 namuna (180–200 so‘z)","cover":"wr2","xp":10,"sec":"writing","steps":[{"t":"1. Education","l":"mashq.html#d=wr2&x=t1"},{"t":"2. Technology","l":"mashq.html#d=wr2&x=t2"},{"t":"3. Environment","l":"mashq.html#d=wr2&x=t3"},{"t":"4. Transport & Cities","l":"mashq.html#d=wr2&x=t4"},{"t":"5. Health & Lifestyle","l":"mashq.html#d=wr2&x=t5"},{"t":"6. Society & Youth","l":"mashq.html#d=wr2&x=t6"},{"t":"7. Culture & Traditions","l":"mashq.html#d=wr2&x=t7"},{"t":"8. Business & Work","l":"mashq.html#d=wr2&x=t8"},{"t":"9. Global Issues","l":"mashq.html#d=wr2&x=t9"},{"t":"10. Art & Media","l":"mashq.html#d=wr2&x=t10"},{"t":"11. Family & Community","l":"mashq.html#d=wr2&x=t11"},{"t":"12. Animals & Nature","l":"mashq.html#d=wr2&x=t12"},{"t":"13. Tourism & Travel","l":"mashq.html#d=wr2&x=t13"},{"t":"14. Food & Consumption","l":"mashq.html#d=wr2&x=t14"},{"t":"15. Work & Future","l":"mashq.html#d=wr2&x=t15"}]},{"key":"wps1","title":"Writing Part 2 · Problem - Solution","note":"Shablon, namunalar va bitta yozish mashqi (180–200 so‘z)","cover":"wr2","xp":10,"sec":"writing","steps":[{"t":"Shablon va namunalar","l":"mashq.html#d=wps1&x=n1"},{"t":"Mashq: Air pollution","l":"mashq.html#d=wps1&x=w1"}]},{"key":"gr1","title":"Grammatika · Past Simple, Would - Used to","note":"Dars: qoida, formula, misollar va mini-testlar + 5 ta mashq (javob va tahlil bilan)","cover":"grammar","xp":10,"sec":"other","steps":[{"t":"Dars: Past Simple, Would - Used to","l":"grammar.html#d=gr1&x=n1"},{"t":"Mashq 1 · Past Simple: darak shakli","l":"grammar.html#d=gr1&x=m1"},{"t":"Mashq 2 · Past Simple: inkor va so‘roq","l":"grammar.html#d=gr1&x=m2"},{"t":"Mashq 3 · Used to","l":"grammar.html#d=gr1&x=m3"},{"t":"Mashq 4 · Would yoki used to?","l":"grammar.html#d=gr1&x=m4"},{"t":"Mashq 5 · Past Simple, would yoki used to?","l":"grammar.html#d=gr1&x=m5"}]},{"key":"gr2","title":"Grammatika · Future Simple","note":"Dars: qoida, formula va misollar + 5 ta mashq (javob va tahlil bilan)","cover":"grammar","xp":10,"sec":"other","steps":[{"t":"Dars: Future Simple","l":"grammar.html#d=gr2&x=n1"},{"t":"Mashq 1 · Future Simple: darak shakli","l":"grammar.html#d=gr2&x=m1"},{"t":"Mashq 2 · Future Simple: inkor va so‘roq","l":"grammar.html#d=gr2&x=m2"},{"t":"Mashq 3 · Future Simple: qaysi holat?","l":"grammar.html#d=gr2&x=m3"},{"t":"Mashq 4 · Will you, Shall I yoki Shall we?","l":"grammar.html#d=gr2&x=m4"},{"t":"Mashq 5 · Future Simple: gap tuzing","l":"grammar.html#d=gr2&x=m5"}]},{"key":"gr3","title":"Grammatika · Future Continuous","note":"Dars: qoida, formula va misollar + 4 ta mashq (javob va tahlil bilan)","cover":"grammar","xp":10,"sec":"other","steps":[{"t":"Dars: Future Continuous","l":"grammar.html#d=gr3&x=n1"},{"t":"Mashq 1 · Future Continuous: will be + Verb-ing","l":"grammar.html#d=gr3&x=m1"},{"t":"Mashq 2 · Future Continuous: to‘g‘ri shaklni tanlang","l":"grammar.html#d=gr3&x=m2"},{"t":"Mashq 3 · Future Continuous: Time Expressions","l":"grammar.html#d=gr3&x=m3"},{"t":"Mashq 4 · Future Continuous: gap tuzing","l":"grammar.html#d=gr3&x=m4"}]},{"key":"gr4","title":"Grammatika · Present Perfect Continuous","note":"Dars: qoida, formula va misollar + 4 ta mashq (javob va tahlil bilan)","cover":"grammar","xp":10,"sec":"other","steps":[{"t":"Dars: Present Perfect Continuous","l":"grammar.html#d=gr4&x=n1"},{"t":"Mashq 1 · Present Perfect Continuous: have / has + been + Verb-ing","l":"grammar.html#d=gr4&x=m1"},{"t":"Mashq 2 · For yoki since?","l":"grammar.html#d=gr4&x=m2"},{"t":"Mashq 3 · Present Perfect Continuous: to‘g‘ri shaklni tanlang","l":"grammar.html#d=gr4&x=m3"},{"t":"Mashq 4 · Present Perfect Continuous: gap tuzing","l":"grammar.html#d=gr4&x=m4"}]},{"key":"gr5","title":"Grammatika · Past Continuous","note":"Dars: qoida, formula va misollar + 6 ta mashq (javob va tahlil bilan)","cover":"grammar","xp":10,"sec":"other","steps":[{"t":"Dars: Past Continuous","l":"grammar.html#d=gr5&x=n1"},{"t":"Mashq 1 · Past Continuous: was / were + Verb ing","l":"grammar.html#d=gr5&x=m1"},{"t":"Mashq 2 · Past Continuous: inkor va so‘roq","l":"grammar.html#d=gr5&x=m2"},{"t":"Mashq 3 · When: Past Continuous + Past Simple (2-holat)","l":"grammar.html#d=gr5&x=m3"},{"t":"Mashq 4 · While: bir vaqtda davom etgan ish-harakatlar (3-holat)","l":"grammar.html#d=gr5&x=m4"},{"t":"Mashq 5 · Past Continuous: qaysi holat?","l":"grammar.html#d=gr5&x=m5"},{"t":"Mashq 6 · Past Continuous: gap tuzing","l":"grammar.html#d=gr5&x=m6"}]},{"key":"iv1","title":"Grammatika · Noto‘g‘ri fe’llar jadvali","note":"200 ta fe’l: 3 ta shakli va o‘zbekcha tarjimasi (A1–A2, B1, B2) + 8 ta mashq","cover":"grammar","xp":10,"sec":"other","steps":[{"t":"A1–A2 · 1–25","l":"mashq.html#d=iv1&x=s1"},{"t":"Mashq: A1–A2 · 1–25","l":"grammar.html#d=iv1x&x=m1"},{"t":"A1–A2 · 26–50","l":"mashq.html#d=iv1&x=s2"},{"t":"Mashq: A1–A2 · 26–50","l":"grammar.html#d=iv1x&x=m2"},{"t":"A1–A2 · 51–75","l":"mashq.html#d=iv1&x=s3"},{"t":"Mashq: A1–A2 · 51–75","l":"grammar.html#d=iv1x&x=m3"},{"t":"A1–A2 · 76–100","l":"mashq.html#d=iv1&x=s4"},{"t":"Mashq: A1–A2 · 76–100","l":"grammar.html#d=iv1x&x=m4"},{"t":"B1 · 101–125","l":"mashq.html#d=iv1&x=s5"},{"t":"Mashq: B1 · 101–125","l":"grammar.html#d=iv1x&x=m5"},{"t":"B1 · 126–150","l":"mashq.html#d=iv1&x=s6"},{"t":"Mashq: B1 · 126–150","l":"grammar.html#d=iv1x&x=m6"},{"t":"B2 · 151–175","l":"mashq.html#d=iv1&x=s7"},{"t":"Mashq: B2 · 151–175","l":"grammar.html#d=iv1x&x=m7"},{"t":"B2 · 176–200","l":"mashq.html#d=iv1&x=s8"},{"t":"Mashq: B2 · 176–200","l":"grammar.html#d=iv1x&x=m8"}]},{"key":"sp3a","title":"Speaking Part 3 · Space exploration","note":"Governments should stop spending money on space exploration: FOR / AGAINST, paraphrasing va javob tuzilmasi","cover":"speaking","xp":5,"sec":"other","steps":[{"t":"Governments should stop spending money on space exploration","l":"mashq.html#d=sp3a&x=n1"}]}];
const isSoon=a=>!!(a&&a.steps&&a.steps.length===1&&a.steps[0].l==='soon');   /* an old placeholder row (its only step is 'soon'): never shown to anyone */
const isExam=l=>/^mashq\.html#(?:.*&)?x=all(?:&|$)/.test(l||'');
const examDoc=l=>{const m=/^mashq\.html#(?:.*&)?d=([a-z0-9-]+)/.exec(l||'');return m?m[1]:''};
/* the start page of a material: mashq.html#d=<doc> (menu) or grammar.html#d=<doc> (topic page) */
const docHome=l=>{const m=/^(mashq|grammar)\.html#(?:.*&)?d=([a-z0-9-]+)/.exec(l||'');return m?m[1]+'.html#d='+m[2]:l};
function examRes(l){if(!isExam(l)||!U||!U.id)return null;try{const x=JSON.parse(store(ST+'mashq:'+U.id+':'+examDoc(l)+':exam')||'null');return (x&&x.r)||null}catch(e){return null}}
const resText=r=>r?`${r.ok}/${r.of} · ${r.ball} ball · ${r.lv||'B1 dan past'}`:'';
/* General English 3 (since 26.11.2026): sections are the book's units (from the banner: u5a → Unit 5), newest first, then revision and grammar */
const SECS=G3?[...[9,8,7,6,5,4,3,2,1].map(n=>['u'+n,'Unit '+n]),['rev','Takrorlash'],['grammar','Grammatika'],['other','Boshqa topshiriqlar']]
  :[['mock','Mock testlar'],['reading','Reading'],['listening','Listening'],['writing','Writing'],['vocab','Lug‘at'],['grammar','Grammatika'],['other','Boshqa topshiriqlar']];
const secOf=G3?t=>{const c=t.cover||'',m=/^u(\d)/.exec(c);return m?'u'+m[1]:/^rc/.test(c)?'rev':c==='grammar'?'grammar':'other'}
  :t=>t.steps.some(x=>isExam(x.l))?'mock':t.booster?'reading':({reading:'reading',rp3:'reading',rp2:'reading',listening:'listening',vocab:'vocab',wr1:'writing',wr2:'writing',writing:'writing',grammar:'grammar'}[t.cover]||'other');
function coverArt(a){
  if(a==='wave')return `<svg class="cart" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true">${Array.from({length:34},(_,i)=>{const h=8+Math.abs(Math.sin(i*.55)*Math.cos(i*.21))*62;return `<rect x="${i*6}" y="${40-h/2}" width="3" height="${h}" rx="1.5"/>`}).join('')}</svg>`;
  if(a==='lines')return `<svg class="cart cart-r" viewBox="0 0 200 80" preserveAspectRatio="xMaxYMid meet" aria-hidden="true"><rect x="70" y="4" width="110" height="74" rx="6" fill="none" stroke-width="3"/>${Array.from({length:7},(_,i)=>`<rect x="${i%3?90:84}" y="${14+i*9}" width="${60+((i*29)%30)}" height="3" rx="1.5"/>`).join('')}</svg>`;
  if(a==='dots')return `<svg class="cart" viewBox="0 0 200 80" preserveAspectRatio="none" aria-hidden="true">${Array.from({length:40},(_,i)=>`<circle cx="${(i%10)*20+10}" cy="${Math.floor(i/10)*20+10}" r="${2+(i*7)%5}"/>`).join('')}</svg>`;
  return `<svg class="cart" viewBox="0 0 200 80" preserveAspectRatio="xMaxYMid meet" aria-hidden="true"><path d="M110 18c22-8 44-8 66 0v52c-22-8-44-8-66 0zM110 18c-22-8-44-8-66 0v52c22-8 44-8 66 0z" fill="none" stroke-width="4"/><path d="M60 30h36M60 42h36M124 30h36M124 42h36" stroke-width="3"/></svg>`;
}
function coverHTML(key,i,extra){
  const c=COVERS[key]||{k:'Topshiriq',w:'MASHQ',c1:`hsl(${(i*53+200)%360} 45% 22%)`,c2:`hsl(${(i*53+230)%360} 60% 46%)`,art:'dots'};
  return `<div class="tcov" style="--c1:${c.c1};--c2:${c.c2}">${coverArt(c.art)}<span class="ck">${esc(c.k)}</span><b class="cw">${esc(c.w)}</b>${extra||''}</div>`;
}
/* ================= ASSIGNMENT MODEL (Booster + teacher maps) ================= */
function tracks(p){
  const st=bstats(p.booster);
  const b={aid:BOOSTER_AID,title:'Reading Part 1 Booster',sub:'30 ta matn, har birida A–E mashqlari',booster:true,cover:'booster',
    steps:Array.from({length:BOOSTER_TESTS},(_,i)=>{const t=st.tests[i+1];const done=!!(t&&t.kwt&&t.res);
      return{t:'Test '+(i+1),done,score:t&&t.res?t.res.score:null,xp:done?bxp(p,t.res.score):null,pack:Math.floor(i/10)+1}})};
  const own=(p.assignments||[]).filter(mineA).filter(a=>!isSoon(a)).map(a=>({aid:a.aid,title:a.title,sub:a.note||'',xpEach:a.xp,cover:a.cover||'',due:a.due||'',
    steps:a.steps.map((s,i)=>({t:s.t||('Bosqich '+(i+1)),l:s.l,done:((p.progress||{})[a.aid+':'+i])==='done',xp:a.xp,info:((p.info||{})[a.aid+':'+i])||''}))}));
  return (G3?own:[b,...own]).map(t=>{const d=t.steps.filter(s=>s.done).length;const cur=t.steps.findIndex(s=>!s.done);return{...t,done:d,total:t.steps.length,cur,finished:d===t.steps.length}});
}

/* ================= STUDENT ================= */
const STABS=[['home','Topshiriqlar',IC.map],['tahlil','Tahlil','<svg viewBox="0 0 24 24"><path d="M4 20v-8M10 20V5M16 20v-5M21.5 20h-19"/></svg>'],['liga','Reyting',IC.cup],['profil','Profil','<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>']];
const meQ=()=>({action:'me',id:U.id,t:U.t,v:'ml',site:G3?'g3':'ml'});   /* v=ml: the server counts today as a day on the platform (General English 3 too, since 26.11.2026); site: see studentLogin (api v16) */
let lastFetch=0;
async function me(h){
  if(h[1]==='b'&&h[2]){if(!P){try{P=JSON.parse(store(ST+'p:'+U.id)||'null')}catch(e){}}if(P&&!P.xp)P=null;
    if(!P){view().innerHTML='<div class="wrap"><div class="loading" style="margin-top:60px"><div class="spin"></div>Yuklanmoqda…</div></div>';
      try{const j=await cget(meQ());if(j&&j.ok){lastFetch=Date.now();P=qApply(j);keepKey(j.k);store(ST+'p:'+U.id,JSON.stringify(P))}}catch(e){}}
    if(!P){go('#/me',true);return}bxOpen(+h[2]);return}
  if(h[1]==='dars'){document.body.classList.add('st-mode');setBack('#/me','Topshiriqlar');ui.stab='dars';const k=window.G3L&&G3L.LESSONS[h[2]]?h[2]:'5a';
    if(!P){try{P=JSON.parse(store(ST+'p:'+U.id)||'null')}catch(e){}}
    view().innerHTML='<div class="wrap st anim"><div id="darsBox"></div></div>'+stNav('home');
    const nx=P?tracks(P).find(t=>!t.finished&&unitOf(t)===k):null;
    G3L.mount($('#darsBox'),k,{mode:'student',after:()=>nx?`<div class="ls-end"><p><b>Endi darslikdagi mashq:</b> ${esc(nx.title)} · ${nx.cur+1}-bosqich / ${nx.total}. U yerda natija ustozga yuboriladi.</p><div class="ls-row"><a class="ls-btn" href="#/me/a/${encodeURIComponent(nx.aid)}">Topshiriqqa o‘tish →</a></div></div>`
      :`<div class="ls-end"><div class="ls-row"><a class="ls-btn" href="#/me">Topshiriqlarga qaytish</a></div></div>`});return}
  if(h[1]==='a'&&h[3]==='done'&&h[4]!=null){ui.pendingDone={aid:decodeURIComponent(h[2]),i:+h[4]};history.replaceState(null,'','#/me/a/'+h[2]);h=h.slice(0,3)}
  const tab=h[1]==='liga'?'liga':h[1]==='profil'?'profil':h[1]==='tahlil'?'tahlil':h[1]==='a'&&h[2]?'map':'home';ui.stab=tab;ui.aid=h[2]&&decodeURIComponent(h[2]);
  ui.tlSkill=tab==='tahlil'?(h[2]||''):'';   /* 09.12.2026: #/me/tahlil/<skill> scrolls to that skill */
  document.body.classList.add('st-mode');setBack(tab==='map'?'#/me':null,'Topshiriqlar');
  if(!P){try{P=JSON.parse(store(ST+'p:'+U.id)||'null')}catch(e){}}
  if(P&&!P.xp)P=null;
  if(P)drawMe();else view().innerHTML='<div class="wrap"><div class="loading" style="margin-top:60px"><div class="spin"></div>Yuklanmoqda…</div></div>';
  if(Date.now()-lastFetch<15000&&P)return;
  try{const j=await cget(meQ());lastFetch=Date.now();
    if(j&&j.ok){ui.meErr=0;P=qApply(j);keepKey(j.k);store(ST+'p:'+U.id,JSON.stringify(P));if(location.hash.startsWith('#/me'))drawMe();(hq=>qFlush().then(()=>{if(hq&&ui.stab==='home'&&location.hash.match(/^#\/?(me)?$/))drawMe()}))(qGet().length);bxFlush();rqFlush()}
    else if(j&&!j.ok){if(j.error==='program'){logout(true);modal(progMsg(),[{t:'Yopish'}])}else{toast(U.guest?'Mehmon muddati tugadi. Qaytadan kiring.':'Qaytadan kiring');logout(true)}}}   /* 'program' (api v16): signed out of THIS site only (its own ST keys) */
  catch(e){ui.meErr=1;if(P&&location.hash.startsWith('#/me'))drawMe();if(!P)view().innerHTML=`<div class="wrap"><div class="card sec"><h3>Internet aloqasi yo‘q</h3><p class="muted">Aloqani tekshirib, qayta urinib ko‘ring.</p><button class="btn red big" onclick="lastFetch=0;route()">Qayta urinish</button></div></div>`}
}
function stNav(tab){return `<nav class="stnav ${STABS.length===2?'two':STABS.length===3?'three':''}" aria-label="Bo‘limlar">${STABS.map(([k,l,ic])=>`<a href="#/me${k==='home'?'':'/'+k}" class="${k===tab||(tab==='map'&&k==='home')?'on':''}"${k===tab||(tab==='map'&&k==='home')?' aria-current="page"':''}>${ic}<span>${l}</span></a>`).join('')}</nav>`}
function drawMe(){
  const tab=ui.stab;rulesSync(P);
  if(tab==='map'){const t=tracks(P).find(x=>x.aid===ui.aid);if(!t){go('#/me',true);return}view().innerHTML=mapHTML(P,t)+stNav(tab);bindMap(P,t);
    const pd=ui.pendingDone;if(pd&&pd.aid===t.aid){ui.pendingDone=null;const st=t.steps[pd.i];
      if(st&&!st.done&&!t.booster&&pd.i===t.cur){const pf=stepProof(st.l);if(!pf.ok)toast(pf.msg);else stepMark(P,t,pd.i,'done',pf.info)}
      else if(st&&st.done&&isExam(st.l)){const inf=resText(examRes(st.l));if(inf&&inf!==st.info){P.info=P.info||{};P.info[t.aid+':'+pd.i]=inf;store(ST+'p:'+U.id,JSON.stringify(P));cpost({action:'mark',id:U.id,t:U.t,aid:t.aid+':'+pd.i,status:'done',info:inf}).catch(()=>{})}}}return}
  if(tab!=='liga'){ui.lgX=null;ui.lgHtml=null}   /* 06.12.2026, Multi-Level's race: back on the Reyting, the runners start again */
  const html=`<div class="wrap st anim${tab==='profil'?' stprof':tab==='tahlil'?' sttl':''}">${tab==='liga'?ligaHTML(P):tab==='profil'?profHTML(P):tab==='tahlil'?tahlilHTML(P):homeHTML(P)}</div>`+stNav(tab);
  const same=tab==='liga'&&ui.lgHtml===html&&!!$('.lgrc');   /* fresh data with the same numbers keeps the page (the race does not restart) */
  if(!same)view().innerHTML=html;ui.lgHtml=tab==='liga'?html:null;
  if(tab==='liga'&&!same)lgRun();
  if(tab==='liga')bindLg();
  document.querySelectorAll('[data-lgv]').forEach(b=>b.onclick=()=>{if(b.classList.contains('on'))return;sfx('tap');store(ST+'lgv:'+U.id,b.dataset.lgv);drawMe()});   /* Reyting: "Bu hafta" / "Umumiy" (06.12.2026 fix: was missing) */
  const lrb=$('#lgRules');if(lrb)lrb.onclick=()=>{sfx('open');rulesPop(P)};   /* Reyting: the rules bar */
  if(tab==='liga'&&ui.toRules&&lrb){ui.toRules=0;setTimeout(()=>rulesPop(P),300)}
  if(tab==='profil')bindProf();
  if(tab==='tahlil')bindTahlil();
  const pk=$('#pf2Ok'),pg=$('#pf2Go');if(pk||pg){const seen=()=>store(ST+'pf2:'+U.id,'1');   /* Profil 2.0 update card: once per student and phone */
    if(pk)pk.onclick=()=>{sfx('tap');seen();const c=pk.closest('.pf2new');if(c)c.remove()};if(pg)pg.addEventListener('click',seen)}
  giftCheck();rkCheck();
  document.querySelectorAll('[data-go]').forEach(c=>c.onclick=()=>{sfx('open');go(c.dataset.go)});
  const tl=$('#tgLink');if(tl)tl.onclick=tgLinkModal;
  document.querySelectorAll('[data-hv]').forEach(b=>b.onclick=()=>{if(b.classList.contains('on'))return;sfx('tap');store(ST+'hv:'+U.id,b.dataset.hv);drawMe()});
  if(tab==='home')globeInit();
  const tds=$('#tdSend');if(tds)tds.onclick=async()=>{tds.disabled=true;tds.textContent='Yuborilmoqda…';await qFlush();const n=qGet().length;toast(n?'Hali yuborilmadi: internetni tekshiring':'Ustozga yuborildi ✓');drawMe()};
  if(tab==='home'){tgNudge();bxAnim();const c=$('[data-count]'),k=ST+'xpseen:'+U.id,from=+store(k)||0,to=c?+c.dataset.count:0;
    if(c&&to>from&&!matchMedia('(prefers-reduced-motion: reduce)').matches){const t0=performance.now(),f=n=>{const q=Math.min(1,(n-t0)/1100);c.textContent=Math.round(from+(to-from)*(1-Math.pow(1-q,3)));if(q<1)requestAnimationFrame(f)};requestAnimationFrame(f)}
    store(k,String(to))}
}
/* friendly, skippable Telegram reminder — at most once every 3 days */
function tgNudge(){const s=P&&P.student;if(!s||s.type==='guest'||!P.tgBot||s.tg||$('.tgnudge'))return;
  const k=ST+'tgn:'+U.id;if(Date.now()-(+store(k)||0)<3*864e5)return;
  clearTimeout(ui.tgn);ui.tgn=setTimeout(()=>{if(ui.stab!=='home'||$('.tgnudge')||!location.hash.replace(/^#\/?/,'').match(/^(me)?$/))return;
    const d=document.createElement('div');d.className='tgnudge';d.setAttribute('role','dialog');d.setAttribute('aria-label','Telegram’ni ulash');
    d.innerHTML=`<button class="x" aria-label="Yopish">×</button><div class="ic">${TGI}</div><div class="tx"><b>Telegram’ni ulab qo‘ying 👋</b><span>Parolni eslab yurish shart emas — keyingi safar bir bosishda kirasiz. Ustoz xabarlari ham shu yerga keladi.</span>
      <div class="bt"><button class="btn red" data-y>Ulash</button><button class="btn ghost" data-n>Keyinroq</button></div></div>`;
    document.body.appendChild(d);requestAnimationFrame(()=>d.classList.add('on'));
    const shut=()=>{store(k,String(Date.now()));d.classList.remove('on');setTimeout(()=>d.remove(),300)};
    d.querySelector('[data-n]').onclick=shut;d.querySelector('.x').onclick=shut;d.querySelector('[data-y]').onclick=()=>{shut();tgLinkModal()}},1500)}
addEventListener('hashchange',()=>{const n=$('.tgnudge');if(n)n.remove()});
function myRank(p){const rows=p.board||[];const me=rows.find(r=>r.me);if(!me)return null;const better=rows.filter(r=>r.t>me.t);return{me,n:rows.length,gap:better.length?Math.min(...better.map(r=>r.t))-me.t:0}}
/* Profil 2.0 (from Multi-Level 02.12.2026; General English 3 since 06.12.2026: the same 14 ranks — its old 6 levels sit on the same
   XP steps — and G3P=false turns on the Multi-Level profile code below) (02.12.2026, docs/superpowers/specs/2026-12-02-ml-profile-2-design.md §5): Multi-Level has 14 ranks, General English 3 keeps
   its 6 levels. RK14[i] = [km, icon, name]; RKX[i] = [frame key, frame name, rank picture] of the same rank. The server (api v18 look.ts
   FRAMES, RANKPIC, FREE_NEW) holds the same numbers and judges every choice with its own km */
const RK14=[[0,'🌱','Yangi boshlovchi'],[25,'👟','Ilk qadam'],[50,'📘','Izlanuvchi'],[100,'🧭','Yo‘lchi'],[150,'⚡','Faol o‘quvchi'],[250,'🏃','Marafonchi'],
  [350,'🔥','Bilimdon'],[500,'🗺️','Kashfiyotchi'],[700,'💎','Usta'],[1200,'👑','Chempion'],[2000,'🛡️','Qahramon'],[3500,'🌟','Afsona'],[6000,'🚀','Kosmonavt'],
  [10000,'🌌','Koinot chempioni']];
const LVS=RK14;
const RKX=[['oddiy','Oddiy ramka',''],['kumush','Kumush halqa','chick'],['moviy','Moviy ramka','turtle'],['kompas','Kompas','camel'],['yashil','Yashil chaqmoq','parrot'],
  ['tezlik','Tezlik','leopard'],['olov','Olovli ramka','shark'],['xarita','Xarita','trex'],['olmos','Olmos ramka','whale'],['oltin','Oltin toj','peacock'],
  ['qalqon','Qalqon','comet'],['afsona','Afsona nuri','planet'],['orbita','Orbita','galaxy'],['galaktika','Galaktika','crown']];
const RKI=Object.create(null);RKX.forEach((r,i)=>{RKI[r[0]]=i});   /* frame key -> its rank */
const RKPIC={};RKX.forEach((r,i)=>{if(r[2])RKPIC[r[2]]=RK14[i][0]});   /* rank picture -> the km that opens it */
const FREE_NEW=['dog','rabbit','monkey','raccoon','otter','frog','hedgehog'];   /* the 7 new pictures open for everyone */
const XU='km';   /* 06.12.2026: his "Full Multi-Level km rules" */   /* the unit General English 3 shows (Multi-Level: km); used by the Profil 2.0 code */
const G3P=false;   /* 06.12.2026: Profil 2.0 is on in General English 3 */
function stLevel(x){let i=0;while(i<LVS.length-1&&x>=LVS[i+1][0])i++;const c=LVS[i],n=LVS[i+1];
  return{ic:c[1],n:c[2],next:n&&n[2],need:n?n[0]-x:0,pct:n?Math.round((x-c[0])/(n[0]-c[0])*100):100}}
function homeHTML(p){
  const s=p.student,rk=myRank(p),T=tracks(p),lv=stLevel(p.xp.T);
  const all=T.reduce((a,t)=>a+t.total,0),dn=T.reduce((a,t)=>a+t.done,0),pc=all?Math.round(dn/all*100):0;
  const pk=nextPick(T,p),nx=pk?pk.t:null;   /* 09.12.2026 (Multi-Level V2): the started task worked on last, else the first new one */
  const nxHref=nx?(nx.booster?'#/me/b/'+((nx.cur==null?nx.done:nx.cur)+1):'#/me/a/'+encodeURIComponent(nx.aid)):'#/me/liga';
  const h=new Date().getHours(),hi=h<11?'Xayrli tong':h<17?'Salom':'Xayrli kech';
  return `${todayHTML(p,T,nx,nxHref,pk&&pk.why)}
  <section class="sth">
    <div class="sth-top"><a class="sthav" href="#/me/profil" aria-label="Profil">${avHTML(p.av,s.name,frOf(p.fr,p.xp.T),'md',p.ph&&p.ph.c)}</a><div><small>${hi},</small><h1>${esc(s.name.split(' ')[0])}</h1>
      <div class="st-meta">${s.type==='guest'?'<span>Mehmon</span><span>vaqtinchalik kirish</span>':`<span>ID ${esc(s.id)}</span><span>${esc(s.group)}</span>`}${(()=>{const a=actOf(p);return `<a class="stkc ${a.cur?'on':''}" href="#/me/profil">🔥 ${a.cur} kun</a>`})()}</div></div>
      <div class="sth-ring" title="Umumiy progress">${bxRing(dn,all||1,'#fff')}<div><b>${pc}%</b><small>bajarildi</small></div></div></div>
    <div class="sth-stats">
      <a href="#/me/liga"><b>${rk?rk.me.r:'–'}<i>-o‘rin</i></b><span>${s.type==='guest'?'Mehmonlar':esc(s.group)}${rk?' · '+rk.n+' kishi':''}</span></a>
      <div><b data-count="${p.xp.T}">${p.xp.T}</b><span>km jami</span></div>
      <div><b>${dn}<i>/${all}</i></b><span>bosqich</span></div></div>
    <div class="sth-lv"><div><span class="sth-lvb">${lv.ic} ${lv.n}</span><small>${lv.next?`Keyingi daraja “${lv.next}” — yana ${lv.need} km`:'Eng yuqori daraja!'}</small></div>
      <div class="lvbar"><b style="width:${lv.pct}%"></b></div></div>
    <div class="sth-cta"><em>${!rk?'':rk.me.r===1?(p.xp.T?'🏆 Siz guruhda birinchisiz!':'⚡ Birinchi kilometrni hozir oling'):`🎯 Keyingi o‘ringa ${rk.gap} km qoldi`}</em>
      </div>
  </section>
  ${pf2Card(p)}${s.type!=='guest'&&p.tgBot&&!s.tg?`<button class="tglink" id="tgLink">${TGI}<span><b>Telegram’ni ulang</b><small>Keyingi safar parolsiz, bir bosishda kirasiz</small></span><em>Ulash</em></button>`:''}
  ${!G3&&p.ai?`<a class="aicard" href="mashq.html#ai"><span class="aicon">${AI_SVG}</span><span class="aitx"><b>AI Writing yordamchi</b><small>Xat va esselaringizni AI tekshiradi: ball, daraja, har bir xato o‘zbekcha tushuntirish bilan</small></span><em>Ochish</em></a>
  <a class="aicard sp" href="mashq.html#speak"><span class="aicon">🎙️</span><span class="aitx"><b>AI Speaking yordamchi</b><small>Imtihondagidek gapiring: AI tinglaydi, transkript qiladi va 4 mezon bo‘yicha baholaydi</small></span><em>Ochish</em></a>`:''}
  ${homeView()==='list'?`<div class="vtogrow"><h2 class="sech">Barcha topshiriqlar</h2>${viewTog('list')}</div>`+listHTML(p,T):globeHTML(p,T)}`;
}
/* V2 06.12.2026: the first card on the home page. The same next assignment as the old button (nx), its real title, step and
   due date (only when the data has one); an objective only where we know it (5A). Empty, all-done and could-not-load are different */
const UNIT_OBJ={'5a':'Tenglik va farqni as … as va qiyosiy sifat bilan ifodalang.'};
function unitOf(t){const l=(t.steps||[]).map(s=>s.l||'').join(' ');return /d=g3u5a\b/.test(l)?'5a':/d=g3u5b\b/.test(l)?'5b':''}
function receiptOf(aid){const q=qGet().some(b=>b.action==='mark'&&b.aid===aid);return q?'local':'sent'}
function todayHTML(p,T,nx,nxHref,why){
  const err=ui.meErr?`<p class="td-err" role="status">⚠ Yangi ma’lumotni yuklab bo‘lmadi: oxirgi saqlangan holat ko‘rsatilyapti. <button class="lnk" onclick="lastFetch=0;route()">Qayta urinish</button></p>`:'';
  const pend=qGet().filter(b=>b.action==='mark').length;
  const rc=pend?`<p class="td-rc local" role="status">⏳ ${pend} ta bajarilgan bosqich qurilmada saqlandi, ustozga hali yetib bormadi. Internet qaytganda o‘zi yuboriladi. <button class="lnk" id="tdSend">Hozir yuborish</button></p>`:'';
  const grp=esc(p.student.type==='guest'?'Mehmonlar':p.student.group);
  if(!T.length)return `<section class="td" aria-labelledby="tdH"><p class="td-k">Bugungi vazifa · ${grp}</p><h2 id="tdH">Hozircha topshiriq yo‘q</h2>
    <p class="muted">Ustoz yangi topshiriq e’lon qilsa, shu yerda birinchi bo‘lib chiqadi.</p>${err}<a class="btn ghost" href="#/me/dars/5a">5A qoidasini takrorlash (mashq)</a></section>`;
  const prev=T.filter(t=>t.finished);
  const prevHTML=prev.length?`<details class="td-prev"><summary>Oldingi darslar (${prev.length})</summary><ul>${prev.map(t=>`<li><a href="#/me/a/${encodeURIComponent(t.aid)}">${esc(t.title)}</a> <small>✓ bajarilgan · ko‘rib chiqish</small></li>`).join('')}</ul></details>`:'';
  if(!nx)return `<section class="td" aria-labelledby="tdH"><p class="td-k">Bugungi vazifa · ${grp}</p><h2 id="tdH">Hamma topshiriqlar bajarildi ✓</h2>
    <p class="muted">Yangi topshiriq chiqquncha bajarilganlarini ko‘rib chiqishingiz mumkin.</p>${lastHTML(p)}${rc}${err}${prevHTML}</section>`;
  const u=unitOf(nx),st=nx.cur>=0?nx.steps[nx.cur]:null,obj=UNIT_OBJ[u];
  const due=nx.due&&!isNaN(new Date(nx.due))?new Date(nx.due).toLocaleDateString('en-GB'):'';
  return `<section class="td" aria-labelledby="tdH"><p class="td-k">Bugungi vazifa · ${grp}${WHY[why]?` <span class="dn-why">${WHY[why]}</span>`:''}</p>
    <h2 id="tdH">${esc(nx.title)}</h2>
    <ul class="td-meta"><li>${nx.done?'Davom etmoqda':'Yangi'}</li>${st?`<li>${nx.cur+1}-bosqich / ${nx.total}: ${esc(st.t)}</li>`:''}${due?`<li>Muddat: ${due}</li>`:''}</ul>
    ${obj?`<p class="td-obj"><b>Maqsad:</b> ${esc(obj)}</p>`:''}
    <div class="td-act"><a class="btn red big" href="${nxHref}">${nx.done?'Davom etish':'Boshlash'} <span aria-hidden="true">→</span></a>${u&&window.G3L&&G3L.LESSONS[u]?`<a class="btn ghost" href="#/me/dars/${u}">Avval qoidani ko‘rish (2 daqiqa)</a>`:''}</div>
    ${lastHTML(p)}${rc}${err}${prevHTML}</section>`}
/* one assignment card (the same in the list and in the globe's panel) */
function tcardHTML(t,i){return `<button class="tcard ${t.finished?'fin':''}" data-go="#/me/a/${esc(t.aid)}">
      ${coverHTML(t.cover,i,`<span class="tnum">${t.done}<small>/${t.total}</small></span>${t.finished?'<span class="tbadge">🏆 Tugatildi</span>':t.done?'<span class="tbadge">Davom etmoqda</span>':'<span class="tbadge">Yangi</span>'}`)}
      <div class="tbody"><b>${esc(t.title)}</b>${t.sub?`<small>${esc(t.sub)}</small>`:''}
        <div class="track"><b style="width:${t.done/t.total*100}%"></b></div>
        <span class="tgo">${t.finished?'Sertifikatni ko‘rish':t.done?'Davom etish':'Boshlash'}</span></div>
    </button>`}
/* the classic view: every section one under another (when the student picks "Ro‘yxat") */
function listHTML(p,T){
  return `${SECS.map(([k,l])=>[k,l,T.filter(t=>secOf(t)===k)]).filter(g=>g[2].length).map(([k,l,ts])=>`<h2 class="sech">${l}</h2>
  <div class="tgrid">${ts.map(t=>tcardHTML(t,T.indexOf(t))).join('')}</div>`).join('')}`;
}

/* ================= TAHLIL (from Multi-Level 28.11–06.12.2026; General English 3 since 09.12.2026, his "Yes, bring them") =================
   Built only from the student's own data in the `me` answer: res (checked results), pat (when each step was finished), act (days on
   the platform), the maps. General English 3 has no mocks and no AI checks. A result's skill comes from its exercise id: the book's
   units (g3u1a …): g / wg / gb Grammatika, v / vb / wv Lug‘at, l Listening, r Reading, p / wp Talaffuz, x Gap tuzish, k Writing;
   Revise & Check (g3rc…): g Grammatika, v Lug‘at, r1 Reading, r2 Listening; the grammar lessons (gr1 …) Grammatika; everything else
   (Practical English, the lessons' own checks, Unit 4, the final test) is "Boshqa mashqlar". Nothing is made up: a number shows only
   when there is data behind it, a trend only with enough results. */
const TZO=5*36e5;   /* Tashkent = UTC+5 all year: the same days as the server's */
const tday=ms=>new Date(ms+TZO).toISOString().slice(0,10);
const SK=[['G','Grammatika'],['V','Lug‘at'],['R','Reading'],['L','Listening']];
const SKN={G:'Grammatika',V:'Lug‘at',R:'Reading',L:'Listening',P:'Talaffuz',X:'Gap tuzish',K:'Writing',O:'Boshqa mashqlar'};
const SKC={G:'#4C8DFF',V:'#D99A00',R:'#0EA5A4',L:'#8B5CF6'};
const SKI={L:'<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.6"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.6"/></svg>',
  R:'<svg viewBox="0 0 24 24"><path d="M3 5.5c2.7-1.4 5.7-1.4 9 .6 3.3-2 6.3-2 9-.6v13c-2.7-1.4-5.7-1.4-9 .6-3.3-2-6.3-2-9-.6z"/><path d="M12 6.1v13"/></svg>',
  G:'<svg viewBox="0 0 24 24"><path d="M6 3.5h8l4.5 4.5v12.5H6z"/><path d="M14 3.5V8h4.5M9 12.5h6.5M9 16h4.5"/></svg>',
  V:'<svg viewBox="0 0 24 24"><path d="M3 18.5 7.5 5.5l4.5 13M4.8 14h5.4"/><circle cx="16.8" cy="15" r="3.3"/><path d="M20.1 11.2v7.3"/></svg>'};
const SKXL={g:'G',wg:'G',gb:'G',v:'V',vb:'V',wv:'V',l:'L',r:'R',p:'P',wp:'P',x:'X',k:'K'};
function sk4(r){const d=String(r.d||''),x=String(r.x||''),m=/^[a-z]+/.exec(x),k=m?m[0]:'';
  if(/^g3u\d+[a-z]$/.test(d))return SKXL[k]||'O';
  if(/^g3rc\d+$/.test(d))return k==='g'?'G':k==='v'?'V':x==='r1'?'R':x==='r2'?'L':'O';
  if(r.k==='gr'&&!/^g3/.test(d))return 'G';
  return 'O'}
/* a map step's skill, from its link (grammar.html#d=g3u6b&x=g1) */
function stepSk(l){const d=/[#&]d=([a-z0-9]+)/.exec(l||''),x=/[#&]x=([a-z0-9]+)/.exec(l||'');return d?sk4({d:d[1],x:x?x[1]:'',k:/grammar\.html/.test(l)?'gr':'ex'}):''}
const avgOf=a=>a.length?Math.round(a.reduce((s,x)=>s+x,0)/a.length):null;
const trTxt=(v,u)=>v>0?'▲ +'+v+u:v<0?'▼ '+v+u:'= 0'+u;
/* per skill: the checked exercises, oldest first */
function skData(p){const out={};Object.keys(SKN).forEach(k=>out[k]={ex:[]});
  (p.res||[]).slice().sort((a,b)=>a.at-b.at).forEach(r=>{if(!r.of)return;out[sk4(r)].ex.push(r)});
  return out}
/* one tile: the average of the last 10 checked exercises of that skill */
function skSum(d){const e=d.ex;if(!e.length)return null;const pc=avgOf(e.slice(-10).map(pctOf));
  return{big:pc,of:'%',sub:e.length+' ta mashq o‘rtachasi',pc,tr:e.length>=10?avgOf(e.slice(-5).map(pctOf))-avgOf(e.slice(-10,-5).map(pctOf)):null,tu:'%',tw:'oldingi 5 tadan',n:e.length}}
function skTile(k,s){return `<a class="dsk-t${s?'':' none'}" href="#/me/tahlil/${k}" style="--sc:${SKC[k]}">
    <span class="dsi" aria-hidden="true">${SKI[k]}</span><b class="dsk-n">${SKN[k]}</b>
    ${s?`<strong>${s.big}<small>${s.of}</small></strong><span class="dsk-s">${esc(s.sub)}</span><span class="dsk-bar" aria-hidden="true"><i style="width:${Math.max(4,Math.min(100,s.pc))}%"></i></span>
      ${s.tr!=null?`<span class="dsk-tr ${s.tr>0?'up':s.tr<0?'dn':''}">${trTxt(s.tr,s.tu)} <small>${s.tw}</small></span>`:''}`
      :`<strong class="na">—</strong><span class="dsk-s">Hali natija yo‘q</span>`}</a>`}
function skTiles(p){const d=skData(p);return SK.map(([k])=>skTile(k,skSum(d[k]))).join('')}
function lastDone(p){   /* the newest finished thing: a checked result or a finished step */
  let r=null;(p.res||[]).forEach(x=>{if(x.at&&(!r||x.at>r.at))r=x});
  const A={};(p.assignments||[]).forEach(a=>A[a.aid]=a);const pt=p.pat||{};let s=null;
  for(const k in pt){const[aid,i]=k.split(':'),a=A[aid],st=a&&a.steps&&a.steps[+i];if(st&&pt[k]&&(!s||pt[k]>s.at))s={t:st.t||('Bosqich '+(+i+1)),at:pt[k]}}
  if(r&&(!s||r.at>=s.at))return{t:r.ti||'Mashq',sc:r.ok+'/'+r.of,at:r.at};
  return s?{t:s.t,sc:'',at:s.at}:null}
/* V2 (Multi-Level 06.12.2026): which task the home card offers, and why. 1) a started task (the one worked on last): "Qolgan joyingizdan";
   2) the first teacher map not started yet: "Ustoz bergan". The same pick every time for the same data. */
function nextPick(T,p){const open=T.filter(t=>!t.finished&&t.total);let best=null,bt=-1;
  open.forEach(t=>{if(!t.done)return;const a=lastAct(p,t.aid);if(a>bt){bt=a;best=t}});
  if(best)return{t:best,why:'res'};
  return open.length?{t:open[0],why:'ust'}:null}
const WHY={res:'Qolgan joyingizdan',ust:'Ustoz bergan'};
const lastHTML=p=>{const ld=lastDone(p);return ld?`<p class="dn-last"><span aria-hidden="true">✓</span> Oxirgi natija: <b>${esc(ld.t)}</b>${ld.sc?' · '+esc(ld.sc):''} · ${agoUz(ld.at)}</p>`:''};
/* this week (Monday to Sunday, Tashkent days) next to last week: days on the platform, checked results, finished steps, km from them */
function weekHTML(p){const a=actOf(p),tn=dnum(a.now),mon=tn-(new Date(a.now+'T12:00:00Z').getUTCDay()+6)%7;
  const inW=(d,w)=>{const n=dnum(d);return n>=mon-7*w&&n<=mon-7*w+6};
  const A={};(p.assignments||[]).forEach(x=>A[x.aid]=x);
  const cnt=w=>{const R=(p.res||[]).filter(r=>r.at&&inW(tday(r.at),w));let st=0,xp=0;const pt=p.pat||{};
    for(const k in pt){const x=A[k.split(':')[0]];if(x&&pt[k]&&inW(tday(pt[k]),w)){st++;xp+=xsOf(p,k,x.xp||0)}}
    return{days:a.days.filter(d=>inW(d,w)).length,ex:R.length,st,xp,min:Math.round(R.reduce((s,r)=>s+(r.sec||0),0)/60)}};
  const c=cnt(0),l=cnt(1),had=a.days.some(d=>dnum(d)<mon);   /* "last week" only for a student who was here before this week */
  const cmp=(x,y)=>had?`<small class="${x>y?'up':x<y?'dn':''}">o‘tgan hafta: ${y}</small>`:'';
  let cells='';for(let i=0;i<7;i++){const n=mon+i,s=dstr(n),on=a.days.includes(s);cells+=`<span class="dw-d${on?' on':''}${n===tn?' tdy':''}${n>tn?' fu':''}"><i aria-hidden="true">${on?'✓':''}</i><small>${WD[(i+1)%7]}</small></span>`}
  const nx=GIFTS.find(g=>a.best<g[0]),dd=n=>dstr(n).slice(8,10)+'.'+dstr(n).slice(5,7);
  /* the weekly race (General English 3 since 06.12.2026): this week's place from the server's board; nothing without weekly numbers */
  const rme=lgWeek(p)?lgRank(p.board||[],'w').find(r=>r.me):null;
  const race=rme?`<a class="dw-r" href="#/me/liga"><span>🏁 Hafta poygasi: ${rme.p?`<b>${rme.p}-o‘rin</b> · ${(p.board||[]).length} kishi ichida`:'<b>start chizig‘idasiz</b> — birinchi kilometrni bosib o‘ting'}</span><i aria-hidden="true">→</i></a>`:'';
  return `<section class="card dweek" aria-label="Bu hafta">
    <div class="dw-h"><h2>Bu hafta</h2><small>${dd(mon)} – ${dd(mon+6)}</small></div>
    <div class="dw-days" role="img" aria-label="Bu hafta ${c.days} kun platformaga kirdingiz">${cells}</div>
    <div class="dw-n"><div><b>${c.days}<i>/7</i></b><span>kun faol</span>${cmp(c.days,l.days)}</div><div><b>${c.ex}</b><span>mashq tekshirildi</span>${cmp(c.ex,l.ex)}</div>
      <div><b>${c.st}</b><span>bosqich bajarildi</span>${cmp(c.st,l.st)}</div><div><b>${c.xp}</b><span>${XU} topshiriqlardan</span>${cmp(c.xp,l.xp)}</div></div>
    ${c.min?`<p class="dw-t">Tekshirilgan mashqlarda shu hafta <b>${c.min} daqiqa</b> ishladingiz.</p>`:''}
    ${nx?`<p class="dw-g">🎁 Keyingi sovg‘a: <b>${nx[0]} kun ketma-ket</b> — yana ${Math.max(1,nx[0]-a.cur)} kun</p>`:''}${race}</section>`}
/* "Xatolarim": every wrong answer in one place (mashq.html#xato). The numbers are from the student's last visit of that page (it keeps
   a short summary on this phone); before the first visit the card only says what the page is. */
const XICON='<svg viewBox="0 0 24 24"><path d="M6 3.5h10.5A2.5 2.5 0 0 1 19 6v14.5H7.5A2.5 2.5 0 0 1 5 18V4.5a1 1 0 0 1 1-1z"/><path d="M5 18a2.5 2.5 0 0 1 2.5-2.5H19"/><path d="M9.5 7.5l4 4M13.5 7.5l-4 4"/></svg>';
function xatoCard(){if(!U||U.role!=='student')return '';let s=null;try{s=JSON.parse(store(ST+'xato:s:'+U.id)||'null')}catch(e){}
  const n=s?+s.due||0:null,rep=s?+s.rep||0:0;
  return `<a class="card dxato" href="mashq.html#xato"><span class="dx-ic" aria-hidden="true">${XICON}</span><span class="dx-t"><b>Xatolarim</b><small>${n==null?'Darslik mashqlaridagi xatolaringiz bir joyda: savol, javobingiz va to‘g‘ri javob':n?`${n} ta xato takrorlashni kutmoqda${rep?' · '+rep+' tasi takroriy':''}`:'Hamma xatolar tuzatilgan 👏'}</small></span><span class="dx-go"><span>${n?'Ishlash':'Ochish'}</span><i aria-hidden="true">→</i></span></a>`}
function sklHTML(p){return `<section class="dsk" aria-label="Ko‘nikmalarim"><div class="dsk-h"><h2>Ko‘nikmalarim</h2></div><div class="dsk-g" id="dskG">${skTiles(p)}</div></section>`}

/* ---------- the "Tahlil" tab ---------- */
const barHTML=pc=>`<span class="skb"><b class="${pcCls(pc)}" style="width:${Math.max(3,pc)}%"></b></span>`;
/* V2 (Multi-Level 06.12.2026, his ChatGPT audit M2-03): the same material done again - its first attempt vs its latest one (the first
   one is the one that counted for km; nothing here changes it) */
function reTry(e){const g={};e.forEach(r=>{const key=r.k+'|'+r.d+'|'+(r.x==null?'':r.x);(g[key]=g[key]||[]).push(r)});
  const L=Object.values(g).filter(a=>a.length>1);if(!L.length)return null;
  return{n:L.length,f:avgOf(L.map(a=>pctOf(a[0]))),l:avgOf(L.map(a=>pctOf(a[a.length-1])))}}
const rtHTML=rt=>rt?`<div class="tlr"><b>Qayta ishlangan ${rt.n} ta mashq</b><span>birinchi urinish <em>${rt.f}%</em> → oxirgi urinish <em class="${rt.l>rt.f?'up':rt.l<rt.f?'dn':''}">${rt.l}%</em></span><small>bir xil mashqning birinchi va oxirgi natijasi: o‘sishingiz shu.</small></div>`:'';
/* the next thing to do for a skill: the first unfinished map that still has a step of that skill to do */
const nextFor=(k,T)=>T.find(x=>!x.finished&&x.steps.some(s=>!s.done&&stepSk(s.l)===k));
const tlNext=(k,T,why)=>{const t=nextFor(k,T);return t?`<p class="tl-next"><span>${why}</span><a class="btn red" href="#/me/a/${encodeURIComponent(t.aid)}">${esc(t.title)} <span aria-hidden="true">→</span></a></p>`:''};
const tlHead=(k,sub)=>`<div class="tls-h"><span class="dsi" aria-hidden="true">${SKI[k]}</span><div><h2>${SKN[k]}</h2><small>${sub}</small></div></div>`;
function tlSkillHTML(k,d,T){const e=d.ex,wrap=h=>`<section class="card tls" id="tl-${k}" style="--sc:${SKC[k]}">${h}</section>`;
  const head=tlHead(k,`${e.length} ta tekshirilgan mashq`);
  if(!e.length){const t=nextFor(k,T);return wrap(head+`<p class="muted tl-empty">Hali ${SKN[k]} natijasi yo‘q.${t?` <a href="#/me/a/${encodeURIComponent(t.aid)}">Boshlash: ${esc(t.title)} →</a>`:''}</p>`)}
  const sparse=e.length<3,pc=avgOf(e.slice(-10).map(pctOf)),tr=e.length>=10?avgOf(e.slice(-5).map(pctOf))-avgOf(e.slice(-10,-5).map(pctOf)):null;
  let h=head+(sparse?`<p class="tl-sparse"><b>Hali yetarli natija yo‘q.</b> Ishonchli xulosa uchun kamida 3 ta tekshirilgan mashq kerak: hozir ${e.length} ta.</p>`:'');
  h+=`<div class="tlx"><span><b>Mashqlar</b><small>oxirgi ${Math.min(10,e.length)} tasining o‘rtachasi${tr!=null?' · '+trTxt(tr,'%')+' oldingi 5 tadan':''}</small></span>${barHTML(pc)}<em>${pc}%</em></div>`;
  if(e.length>1)h+=`<div class="cwrap" style="--cc:${SKC[k]}">${lineChart(e.slice(-20).map(r=>({l:dmY(r.at),v:pctOf(r),t:r.ok+'/'+r.of+' · '+pctOf(r)+'%'})),{min:0,max:100,unit:'%',grid:[0,50,100],label:SKN[k]+' natijalari'})}</div>`;
  h+=rtHTML(reTry(e))+tlNext(k,T,sparse?'Natija to‘plash uchun:':'Keyingi qadam:');
  return wrap(h)}
function tahlilHTML(p){const d=skData(p),T=tracks(p);
  const extra=['P','X','K','O'].map(k=>{const e=d[k].ex;if(!e.length)return '';const pc=avgOf(e.slice(-10).map(pctOf)),rt=reTry(e);
    return `<div class="tlx"><span><b>${SKN[k]}</b><small>${e.length} ta tekshirilgan mashq · oxirgi ${Math.min(10,e.length)} tasining o‘rtachasi${rt?` · qayta ishlangan ${rt.n} ta: ${rt.f}% → ${rt.l}%`:''}</small></span>${barHTML(pc)}<em>${pc}%</em></div>`}).join('');
  return `<h1 class="pgh">Tahlil</h1><p class="muted lgsub">Barcha raqamlar faqat sizning natijalaringizdan hisoblanadi.</p>${xatoCard()}${weekHTML(p)}${sklHTML(p)}
    ${SK.map(([k])=>tlSkillHTML(k,d[k],T)).join('')}
    ${extra?`<section class="card tls tlq"><div class="tls-h"><div><h2>Qo‘shimcha</h2><small>talaffuz, gap tuzish, writing va boshqa mashqlar</small></div></div>${extra}</section>`:''}`}
function bindTahlil(){const k=ui.tlSkill;if(k){const el=$('#tl-'+k);if(el)setTimeout(()=>el.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'}),60)}}

/* ================= KNOWLEDGE GLOBE (Multi-Level, 25.11.2026) =================
   Feedback: the long list of sections made students forget what was at the top. Now every kind of task is a place on
   a small planet: tap its pin (or its chip under the planet) and the planet turns, zooms in and that kind's tasks open
   below. The real continents (Natural Earth map) on one 2D canvas, no library. "Ro‘yxat" brings the old list back (remembered per student, on this device only). */
const GREG={mock:['🏁','#FF4D5A'],reading:['📖','#19B5BA'],listening:['🎧','#9B6BFF'],writing:['✍️','#2BC46A'],vocab:['🔤','#F2B000'],grammar:['🧩','#4C8DFF'],other:['⭐','#F0558A'],
  /* General English 3: one place per book unit */
  u1:['1️⃣','#F0558A'],u2:['2️⃣','#F2B000'],u3:['3️⃣','#9B6BFF'],u4:['4️⃣','#19B5BA'],u5:['5️⃣','#FF4D5A'],u6:['6️⃣','#FF8A3D'],u7:['7️⃣','#4C8DFF'],u8:['8️⃣','#00B3A4'],u9:['9️⃣','#C2410C'],rev:['🔁','#2BC46A']};
const homeView=()=>store(ST+'hv:'+U.id)==='list'?'list':'globe';
const viewTog=cur=>`<div class="vtog" role="group" aria-label="Ko‘rinish">${[['globe','🌍','Sayyora'],['list','☰','Ro‘yxat']].map(([k,e,l])=>`<button data-hv="${k}" class="${cur===k?'on':''}" aria-pressed="${cur===k}"><i aria-hidden="true">${e}</i><span>${l}</span></button>`).join('')}</div>`;
function globeRegions(p,T){
  const R=SECS.map(([k,l])=>({k,l,ts:T.filter(t=>secOf(t)===k)})).filter(r=>r.ts.length);
  R.forEach(r=>{r.e=GREG[r.k][0];r.c=GREG[r.k][1];r.d=r.ts.reduce((a,t)=>a+t.done,0);r.n=r.ts.reduce((a,t)=>a+t.total,0);r.open=r.ts.some(t=>!t.finished)});
  return R}
function globeHTML(p,T){
  const R=globeRegions(p,T);ui.greg=R;ui.gT=T;if(!R.length)return '';
  return `<section class="glb" aria-label="Bilim sayyorasi">
    <div class="glbh"><div><h2>🌍 Bilim sayyorasi 2.0</h2><small>Bo‘limni bosing: sayyora yaqinlashadi va topshiriqlar ochiladi</small></div>${viewTog('globe')}</div>
    <div class="glb-layout"><div class="glb-stage"><div class="glbc"><canvas id="glbCv" tabindex="0" role="img" aria-label="Bo‘limlar sayyorasi. Strelkalar bilan aylantiring, + yoki − bilan masofani o‘zgartiring. Bo‘limni pastdagi tugmalar orqali oching."></canvas>
      <button class="glbback" id="glbBack">↺ Butun sayyora</button>
      <div class="glbz"><button data-gz="1" aria-label="Yaqinlashtirish">+</button><button data-gz="-1" aria-label="Uzoqlashtirish">−</button></div>
      <span class="glbhint" aria-hidden="true">👆 Har tomonga aylantiring, belgini bosing</span></div>
    <div id="glbPanel"></div></div><nav class="glb-nav" aria-labelledby="glbNavTitle"><h3 id="glbNavTitle">Bo‘limlar</h3><div class="glbchips">${R.map((r,i)=>`<button class="glbchip" data-gi="${i}" style="--gc:${r.c}" aria-pressed="false"><i aria-hidden="true">${r.e}</i>${esc(r.l)}<small>${r.d}/${r.n}</small></button>`).join('')}</div>
  </nav></div></section>`}
function gpanelHTML(r,T){
  return `<div class="glbp" style="--gc:${r.c}"><div class="glbp-h"><span class="glbp-e" aria-hidden="true">${r.e}</span><div><h2>${esc(r.l)}</h2>
    <small>${r.ts.length} ta topshiriq · ${r.d}/${r.n} bosqich bajarildi</small></div><button class="glbp-x" data-gx aria-label="Yopish">×</button></div>
    <div class="tgrid">${r.ts.map(t=>tcardHTML(t,T.indexOf(t))).join('')}</div></div>`}
function bindCards(root){
  root.querySelectorAll('[data-go]').forEach(c=>c.onclick=()=>{sfx('open');go(c.dataset.go)})}
/* ===== Earth globe (26.11.2026): a green hologram of the real continents (Natural Earth 1:110m land): the land as a fine grid
   of light, glowing coasts, light orbits round it. One 2D canvas, no WebGL, no library.
   Spins freely in every direction (trackball + inertia), pinch / ctrl+wheel / +− zoom. A tapped section flies to the front
   with north up; left alone, the globe settles upright and turns slowly on its own axis. ===== */
const GEO_LAND='nlB_xBFJFJpBCrBAXGACLEuBAqBBQIKI.vjD1xBlBBZGLIBALGMImBDUFOF.nc3wBaJILCHCJfFfFlBDpBDvBAZIEIqBGSGMIKIMGMKKAeE.3rC9tBaDYELFRFbCTGEI.vuC9tBgBHLCZCbEOG.79B9sBWDWCMJPCXBXCbBTEJIMEaD.5qBrsBEHDHFHXBVDZAKIXBVDPGAIWIOCWAGKCIAQKKSCMHEFIJIH.vwD90BCAQMkBHECECICGCCAEACAcHaIEA6BEUDKBeH4BDuBFsCF6BG2CDwBF0BG4BGEItCChCEPI1BEEKIIGGDKfEPIdGwBBuBEeFiBGiBGQIHIZEbGpBCjBClBCNIZGPIFWKBSFiBCgBCQHgBCaEaGWGeCAIHIGGaEMFeEYEcAaCcGWEYEQBOAcCcDaAcEaBeBcAcAeAcAUGYEaDYCWIMFIHMFUGYHcBWFeCYEeBcBcDKINIJGXCLIDGHQQDaAaAYBUFIHcAaCaEaCUDaCSOQHWDaCQHaAYBYFQIIIUHcCUDOHaCUEWGYCcEaCSEMGGKDIFIFGFIFIAICIIGIKEGDKBIIIMGMIOGQGIIMGMGUAMGOEQCOGMGQCMDHHTFHDPEPBNDNFJFBHAHKFNDRBLFLFLJDHIHKFQDQFIHEHGHKFGHCRGHCHGHBJLHLFZDHFNHdFZDXDbDPHfBjBCfBfAGHeDWFMFVFhBCbFBHAHYFEHYHsBBkBFcFkBFyBDwBDiBFmBHUHKHYGgBGkBGqBGiBGyBAyBBoBFMIcG0BCmBEmBEqBCsBEeGNGHIAGlBApBDlBAFICQKEcEiBEYGYGSIcEaCOCgBCcCaEYEWGcGSGSGGIVEIIOIUCWGUGQIKKOEYAKHYAAIKIWBGHYBaEYCWAKHWGUEWCWCWGWCQGMGQDUCQJKFYEIIUEaAIHQIWCYAWAWBWBIFOFWEWAYAWAUEWCQGUCUCQGKMMGUDIFSDUAOFOFWGGISEWGSCYEQEQGQESBSGOGSASECISGQCUESCSBUBQDCJQFMFYBOFQFUAQESISDUBSDUAUAQVADBJTDPHCHYADHJFJJQFYBWEMIGIMGMGEGMKMCWCUCUCKIGIOIUEQEMIMCOEUBSCUCWAOEKOIFIJSBSBUCUBSAOCQBQDSEWASCUBOGKGOGYOOBOFOFaLUBSAWEUCSGMGYAOEQDKFOFWAODYFYBWCQGMGSCSBWBSCSASBSBSEWEUAWAUCSCEKCIMFEHGHIHSDWCaASCaAUAaAWBOFDHMFWDWFaDcBUDWAOGSDOFSFYBYBKHWDQHWBWAWBYAYAWDWDUDOFBHJFJJFFJJZBLHZDJHLFPHHHDFBJAHMHEFIHmBBIJjBBdDlBBRJDJHHJFaHKHSHYFcFeFuBFKJ6BDEBOF4BEuBF.rqBzhBaNcDHJTAJGFHPFVCPGTCZMTKbYSDcNaHKKGOUIOBGJ.xkB9fQHFHbFHIRJJKYKQD.-rBhffBAMEIAEOFSDCD.86CvZUFKCQEMBCXHFBPFGNNDANCLQBOLQAK.ksDxZEHQIEHAJFHNPJHIJPAPFFNLTPJJDRALGVCDGKQaUMEQGQMMKKOIGCKOK.ktDzWOTCOIFEPQFMBMIKBDRFLPCFFCJBDHJJNPHBGHCKQFMVICIOGCQAMHOAEJINSJOIAMJOF.uoD7NHDJGNINMLODGKAKHKFGFQL.wvD5KGFBLNBJCBKIGIB.vwDrK0gHDNDBIKEGAzgHGECBJ.8oDpKFBFIAG.uoDpJEPFCDBBGBQ.qfvICXGHBJDFFMDFEPBHFDBRHVJbLlBHbHVPFRHLGPGDKBSHQAOCQKCAIKOCOFIDOASGKCOKAMEIEIAMMQMGKBIIBKOCMGKGJGH.45CzIGNOGGHKHBHERCJGBGRBJGNWJOJMHBDMNITIEIJEEEVOLKHQPEPCJBNKPBRDJDRAJDNJTNHHPFJFRHJDNDNCFLHVARHJHLHPILECKJDRNRGJCLCTGLMDQDKJITCGKDOJNRDMMCMIKBOPRLFHPPIAMLOJIEEZMNATKjBBZFVHTCTJRFDJFHRALBRENBNBLJFAJDJHNCNATMLEAMKCEEAICOBMJUDMAKHOAGHIDQJQDIKHHSKFGHAKJQBGDGCMEECKBMIOCNIOSGIIQIKCEBQGMCEGGAKAWGKKGKKKCIAKOSIRKEHKGKKDCOKKGIKEAGIBAEKCKEOJMLMAMBDMKQIEBGIMMGKBSEAKPGMEMFMHQDGCMFMEIAECKJFJHHFACHFJHJCFQLQFKFOLGAKFEFSFOGEMEICMGQBIAGBMEQCEBGEKEMAGIGGJCLEBCHGJCL.qlDxGGFNAHMMD.urCrGHBZOSEKFIF.ykDlGHALCFECIODGD.ilD_FDDNSDMGAIP.4tCpGPFBECGIMUICEQGOAICGBFFVHPF.2pChFIFMCEHVDNBLAIKKC.6sChFBLdDbCAIQEMFOA.-jDlFADPIJGHIECIFQH.uiDxEDBHEHIAEMH.8jCnEmBBGIkBHINeDYLVHVKRBVCREXINCHDjBIDKRAOUYBQFIB.m0C7DJNBQEGEIEF.uhDnEFBHIJMDQECCFGFILKF.g_CtDJBDDJFLDJAPGLGCGSDKCEKCACJMAGIKGBMMCEDAL.wvClCFFNEDIUC.yxC9BGPPKPALANAEMaA.2_C5CFFDMDIHGLKNGEEMFGDIDIJIF.6zCXGfWLQWWMSASHOFWDiBNmBLOJKJELgBLGJRBENSLMVMAAHODFDWHBFNBDGRCTEPMJMLQZKPFLFCPPFJCVCRQTEDFZAIQOGFWJQlBSPAdUFJHBDIAIPKWGOABGdAHMREHKcEKGgBH.ouCcPTNDTEfARDDNSRMIkBIAJJEHLRHUZDFSXALLFHGKQTHDGCINMCUNFCXAbLDHGGSDUHAFOIOCOKgBEISOQFYBYAUO.uwCWBPJCBNIJFBHMFaEQGICLMB.kiC1DVAPSZQHMPQJOPcPSFQHQROJQPMTWBKMBgBDSRONMHSVWAQNMPOJHPMHIACNIJOBKNDX.2pCkBWRXBFNARRNBTHdBGVHHMNCJGXHHKNAPCBaJGJQBSCSMOOFQEEQIEYEOQKMIISKOOKQIAKJCHMFSFBHNAEJNHLROR.gvCoFCLALFRHUHJGPFHXMFOGKLIFHJCNLDGIQMGMIGJQGEKOABQQJCJ.4yB8DRDHQDcIgBOJKNKVDT.hmBqGRBDCGGAIMCEA.wtCuGHHFLFFLOEGEGCMMADLQS.iqC6FZRKOOMMOKUEPNL.msCuHMFMAAHJJLFAKAK.uuC0HGXPGAFGLJFAOFCDMMBAILQSB.-rCmIDRJKJQSB.6rCyLMFGGCFBHGNDPLHDPEPMBICaJBLGDBJPKHMDHNMRDJGCIGEFGBHJMDIAUIHCgBGS._oBsLDDPALBAKCCQAKB.hwBmLFDLEJGCGIAEAOBKDEF.rtBuMSDCEQAMFEAEFMABFKAKHHHJEHAHABDHADEFBHNFEAENEHBNCHDLGCIUDOBIGJIAILCEG.-kC2LPJPGBSKIWGMAEHHH.lhD-LDDDEAEDICCCEAEACCBIBEBCBGHHF.xhD8MFADEBCCCGBGB._hDoNABJAAC.xiDqNBAFADEACGCCA.xjD4NDBFECACCEA.5xBoOIHUCGDSLMJGAMDBFQAOHBDNDLANCdBOKHGLAHGDMLAREFEZEHEIETCNJHADFHBJCMGEIIEKEQCECSBQA.twB8OFBDMHGEMGAIR.4rCoOJPJQBQMSQQKFDL.zwB0QVDBIKCOB.jwB0QDNDCCKJIAC.k0CqVEFLLHGJDFLLGAKKMMDIK.0VqWNJCBABTHJCDIIACACGQA.6OqWKFQAQABDMCBFdBAEXE.2J8XFPCFDJPIJCbKEKWBWC.4F4ZMNBZJAHFHGAYDMKB.k4CmXHPEJJNZHjBBbVNGAQjBDVJXAUPNfLJJIESLGHOUGKMUMOMoBGWDUkBOJeUKIOYDYIMWEKbAPRT.gGsaHPHEFOEGOI.-5C0bODOIEVbFRTfOJVVADUKOWCGcGQWV.5nBidQBSAJHHAXIFGIG.zmB2eJAZGRKGCaFWH.ltCqeJBhBIFIPGDGVEFKAGWDMDSBIHKHUH.hjB2fNROGMDFFSFIGUHFNOECJINJPHBNEEQDEXRLAOKTETAnBABGMIHEQMUgBOMQGKADF.9yC4hBUCHVSPHALIHKJGBKAG.45C2fWhBdGLbSVANPMLNDQCUBWEOCcLSCcSKHIKEENITBR.nE2gBjBLbCQWJUcQOISCULJNEN.-H4iBLPVMBIeG.z_C2jBTHJGDKSGMEMBKF.7B0kBVTUCWADPRRUBUZOBMXGHYDBLLFIJRJZAhBFJELJRCNFLEeUSEfEFIWGLKEOeBEMNMXEFGIIFGLJAULKIUQQQA.vnDulBLBLCNGUEQB.xxB8mBHLHCFGCCIGIA.lzBmnBXJNADGQIaA.prD8nBMDMCQFUBBBNDPEHERBDC.n1BipBEJKEMFWFYFAJQCOHRFdGLITJbJHKZBQKEQGS.hJypBDNWNZN5BNRDZC3BIUIrBKkBEAGpBEMOgBCeNeMaFgBK.tvB-pBVADKIKSEQFAHBD.vwDkrByBP0BTBLOFFQ2BDoBRTJfBBRHDRAPGZGDKTCXBJGEIXDKJLHghHAZJZCSJMPKFCHFFjBE3BNRBfPbLHHbOzBPJIRJbEFNXTCHWDBbTBHPIHhBLHVdDFVbRHOHeLsBKcSMAIgBGiBYkBUkBQQeXBLRzBVPazBHxBfQNrBDdBAOdEZJ7BChCF_BlBtCvBgBBKLUDMKWBcVCRPTBXHfdbHNZXbVLLbLLALKbNBHHCHHFFANJDDDHFLDJDAJBBIBMJQXGLAXHJRDPHRBBKEQJUQENQJEBBFBBEDAFEGIEEBCGMBELCHEbFPHTFKKDIQMLKPFXNLLTBJJMLQDAJQDWOSHOACLbDJLRJJNUJITMROPAPLDELMFDPDPLBNTPbRXbRbPVBLJHGLHbJTDHVJAFOGIbGJBZRPRDNOVUZSLMPIlBBhBPNXLPRXRHMGOPMPCHMJURIRAEQRABVJdFPAPOAIRERKJMDKJGBMLILANBJCFCLIFGRAFNBRQXQBKLMBSHKCODKHGDKJMJKDLDKEOGSBQGOHMCWHKFYDaHQNJVNLCLEGaDSPYEGLENQFKBKDKHMRACHFLJEBBFCHCBHNAXDAPJJbNXXNLTNAHJFRFJBFPEZCPHRAhBLBHPGFRFHLHFRSJcHUFKJSFaDMRcHmBFaAYDUbLNCZYIIFGVSPEFQNOlBDfAbBlBGVEVCHaJCPBTJXGTQTGLSPaJBNGFHLCEJBDGNIRKDEHOHAHBHCFGFEFCDBOGKGCGFALDLEHECAFQEQAMBOOOMOOGGCBBHBDCPINMFODMBKLEFIDADHLBFHFHNJCDFBJCLBDJALFBJDDLAHFAHJFLCLFJANFDJAFTHfJRNJBFCJHNDPBFADFFABFJAFBNAFMCMDGDOFIECBICEAIBKHGAIJGLSFQNOHCNUBOCMLWJIJEFMAEFKFEFQNQJOJAEKAIEIBCFHDPDJFDFIJINeBBIVMTQfIJGLSVDBANYREDGTDDCTIXIDKHMXGRKJcRKLMLGFKFEFAHLFIDIDEHIJKAUGUCSGKCIEKAIAIEMCIGIAAFBJALDFDVJVLZRdRVVZTRdRTPVXDJDFNHFHFBDNFHDLHHJXCLMFCFFLCFBJGLKTGDEJBTEPAfEJFNHNLLTHVJVVHBNPHDBNKPEJAFEABTBHEDBHJHPFXLHFCHEBBJDPBPFJNJDBHJFJJNXVNLNHVHJBBDLCJDVELBHAVHPBLHJAHGFCJIABDECMHOGEAOLUJQPaNQHODUFOFeAYBMHIJQLYDOPSBQBMESGSCKGSEIMMGKCOAMFGFMDMAEGIFUDOJMCEBGFQPUTUNSLUAGEGGQEODEGWEQHMJEDKDCAGTHHCHFPCJMHONONARAPDPDfLLFRFRGHANELAXDNFTHDCFATIRQRKLOFCNIJKDIBOJMHIDCFEBKBEFCLKHADGAEFEBEBQCIHQJGIEKOEKBMGKESDUBKCKDKLICIAKIGGKAGGOMOGCGMAKIOMGOUKISCQOKGQQDaIQCMMMUKQIOUGOOAMJUCUDIAUKWEMIUGiBEgBCKDUIUAIDOAWKODAJQICDJJAJGDBRLJCJMAEJIDYFICQDaHKRSDcHWJKEKKFQGIQKMCcDGHIAGDUBGFaAUFSFKBQGIGSCODGJEIQFQAKEGGBCGKEOCGIQKOBQEIFKIILBRENLdBPKVCDHNDTMVALUNKKQLKWSeCIOmBBYMYGiBAiBNcHYESBYKCKDMLILCFGZSXIPKOEQQJIcIAGRDPBLFTBPFALKFUCDHVDZJLEEITGCEUIFEfEAITBFLPNAFJDFCDXLHFNGLCHSFDDXBHFPJHICENCJAXDOLJBLAJKDDGLKJHDKJKFAJREGJLBIRNAPIHQDOHKJKAGDCAELIBICOCGBEDCFGJERGLIRGPOECJIAILCFHFGAIECPCPFCJBFGJSJKPWPQAGFFDSFOFSJCDDHLKPCHLOHBJJBJPHBAGEMEEHKFKHEFILEJINCPIRONKFUJCPIJDLHHBRLlBGdFBLALRNZDBFLLHPILLHDNNDNNZATALHHHJCFIFKTEHFJEJBEQBMJCDGCOIIAIEMAIDGAIAOHIcOYBcAWDQCgBBKMEoBTWPKdIBOaEiBFFYSJuBQGQSEQEKGSecIQAEEQAEDOKDIBMHKAUEGEGSCIEQGBJDFCFKBDHFCPNGJAHUDAHWEKGWHKFOGgBIYIUDCFUAEKcGDQAQKMSIQPQAEQCMFBNGBMaGaCUDWCWKTKjBBjBFfFLMTGEUHSIMSMuBWOEBIbKhBFTNELfPnBRNbONUJRVVFHhBJRXCLPXAFSPWPeLMnBXZDbKHWFuBSM2BSmBUmBcwBmBgBQ4BYsBKgBBeQmBAkBE-BNZFWLUGiBL2BDsCXQHANVJfF5CQNDgBNCdaFQDCILKOGwBLQGLOuBUSBUFKOPMKMNM4BHKJXBALOFgBEEMqBKmCSQBTLYBOGmBCeIWLYMVMMI6BHcFoCVOKTKBGXCIILQAGkBSOSOE2BDELTPOFGNDbWLJNlBbWBIGWGGKSKLKIOVCDKQUZQkBODOKCKLHTWBJOiBIqBAkBLRSBUkBGwBBqBCPMYMWAoBK0BEGE2BCQDsBKmBAEKUIwBIiBFbFuBBEJUE6BAsBJQHDJVFzBJPFYDeDSEKNKGgBEgCDEJ0CBCOqBBgBAgBLKLLHYPgBHUUgBHiBGmBHOGiBBPScI0FLSL0BPwCEoBBQHBPYFcEkBCkBDmBCkBRYGPOKI-BFqBC6BJ.2e6ZKNKBGDPBDPDHFDAJGNSDOJeDeGCEDOEWPGGONAESUFQINMFKPDBPFOBEGIDIXGHSLGAGUBAOSEQBESDOTBPEXHRDJLRDTTSRBNWX.37BmrBNFZGPBbISGOIUDMDGD.vwD2sBghHNVADG.vwD2sBCCSAcFBDTDZB.x4BurBATaQYNFNUNUOOSCWcBeBaJCJPLOJBJlBNbBVGFJRRFHXNbBPHBLVDZPTVHPBXeBITKNcEmBHUHOJYFWHgBBWBBPGTOVeTQGKWJeNMgBIWOMOBONSXOYWJSFeOGiBFUBSESFYLGHkBAARGXSDOLeMUWMIQRaXWXHNaJSLgBFOFIPODIFCXNFNHhBFXRhBBrBEdATBPNZHdbVRQEgBaqBQeCSJRLGVGPaJiBEUWANOHXLtBLRHXPNCBSkBQfAVDCFTJVFTFLNBBALGJIABGGDBFLBJAPDHALBPFeEGDbFNAAEFFGBDNNPBGDAFGEJEDAHFHJPBCGMJIDQBHELNCOFARGBCFETNPTFNLJAJHBFVNLJHLDNENGPKNAJIVANAHFLFBJCBIHGJQJQDIEODKPQHETJDCJKLEVBRCPBHBEFAHEDDBHCHDNANMRBNELBRDRPTHJJFHANCJEFHRDNBbBJEJGJEPONELIJWDIJSGOCQEMEMIGMAQEGOGWEQAMAGDAJLJDNEBDJDNFEDAABEBADDJCBBHCBDJDDBBDFGDCEGDCAEEGACBCAKAKAGCCCGAGBEAECKBCBGDGDIBGFBBBDCHDFBHBJCDAJBBBHAFDDCFCDGJIHKHGHADIACAGDKCIEMEGGMABBMBIDIFGDMBOOICAIEQMKMACEQBQKIGIIIAGFDFBFJBGHALJJIPIAGQHGAQYIBIIIGNOBOJAFSBWCKHQBMGAEYCYAPFGJQAQJCPKAIDOHMNAJIAMJIFYDCEQAUDIDODWPCHIAELMhBKDCNPPGFkBBATQMYFiBNKJDLYGmBJeAePaVOFSAIHGXELHhBJLbbNXNPFBFNClBFdBNFHDZTZBTRJDLVAdHPHVFVPRTBNCLDTDJNJVjBRPNHHTNLHLVLPEJBRKNBLMBJaRDNOHBJRZdJnBDVCELDPEJLFVDRIHFCTOFKIGLRFPLBTFJRAPLFNUNUDHRXLLXRHHHGVMLHCRAHDRHDRHBXIVOXKHOGMJMBiBIUWQdGSQGiBYHKqBNGFZLEGcGmBKMFUBWICMgBOgBKeFeGQBYMaEmBGqBGsBBgBDeTKBIlBUjBWPOHQCGPaTkBRoBHKHONOPIIIJUGOQMKODKHJLKEEBSGEEMIOBIMEMIBGICBKGGKCIMIKHGEMDSEEDSHKFGDMEEDCDGJGJBDFHFDABDKLFBBBJBDMBDFCDIHCFCHAADDCJEDGCCAGFEHEFCBGFECFDDDEHCBEAGCIDCEEHGHIDGJIJICEEDCCDGFCBFLCFCJEJAFEJELAJEJIXWJGPGLBPFJBNENERKPCVKRIDGLCTGHIVMJMDKGCBGEGAGFKBIFKRUTOJORIBECMJGLKDOLALMHKBGJOHQCIPIFBLGBHCJCNIHONEFCAEHCAELGFGFMJGTGHGJAJKAIJIHADJHBAFMNMNKJEAQBKJGNKBDDGNELMCCIBIIAKNOLGHMHMHQHSDKLMJCBGLCFETCDEBMTUPcAEJGNSDQJKEQASFQISEkBDcFQFKCEeHKRGGDQFQDAlBUNIjBILSEMZKDQXOAKLIRGDSZQLSRCfAXGpBUREjBIbBlBKXIVDENLBVDRFVDDKKUWGFGZLNLbNOJRPVHTFFHdJFJXHNARDTHRFhBFBEWISGWMYCKIcMEEQICOMMXFFELHLKFFHKTHLABMEGLIZDRKLEBMNIIMQKGKQCOBQIQAOGDIJEOILAVDFFNGdDbGHIZMcIsBKQABJqBAPMXINKTIbIMKkBAYKGKUIUCmBKSBeMeFQHIEiBBBDgBDUCqBFmBBQBaEeFWDmBDgBJUBSIYGeBeIgBGOHOEGKOBgBRcOCPYEIGYBgBHuBHcDUCaJbJkBD2BCSEULWKTIMIYASCQDULWCiBJgBEeADMSEgBHARMQQAKUVMXICWYOaBUJcVRJ.rnC2tBJHuBGaJYKSHQRKINUSCUBWHMTGNiBJkBJBHfBMHFFjBCjBGVBlBF7BDZBLKZGRBXQMCgBCcAaElBErBBbAJIuBIfAhBGQOOI2BM.phC8tBRLdOGCaA.1vB2tBAFTCVAVDFCVKCIICuBB.j2B4tBQNSQ0BKiBVDLoBGUIsBLcHCJmBGUNwBHSHSRjBJuBLgBFeReAFNhBXXIfUZBBLULcJIDMTFNZExBQcPWLCH1BIpBMXKGGdKbKAF5BDRIOOmBAoBEFGIKYUDIHIdKpBGOEVORAPIJFjBDnCGrBGfCPIUIbAFUQSUI0BG.3-BkuBYDkBEGFTJgBHDRhBHRCNGxBQAGqBBVO.45C4tBdApBCBCSIaCcH.n6BwtBVPVCLQAKKKUEqBAmBDdR.prC0sBzBJJItBMGGQQSOTMkCCcDyBAUFWHZFvBNZN.m-C-uBVHfClBIGGkBD.v6B8uBLHbCXEKKcESF.26CovBPPpCAfDnBOKMaE2BA.x9B-vBQHALJNfBVEAKfABOWAeGcA.zjC0vBIHSEUAEJLJjCBxBJdADGqBK5CDbEcUSG4BHkBLiBAbSSIUB.-jBmsBLB_BEFIjBGBKUEBMoBQREwBQFKuBKiCOiCCiBIoBCOHNFnCJ7BH9BTdTfRER.l7BmwBWFoBASFFHYFMDcAcBgBEoBCiBBUHGHNDbFZE5BDnBAhBCzBGHMBKTIpBCVIII.zoCwwBBNPHRAlBHfDbEiBQqBMeA.z6BuwBJAlBCDEoBAOD.7kCywBlBFbGQIcCcD.uP2wBrBJjBGOELIqBEIH.xkCkxBXDfAAEUGKB.77B6wBdFPGJIAIaBKAYH.x-B-wBIHfCfGtBCUGXEBIoBB2BH.2hC-wBxDHmBaQCOA0BL.uL6xBgCNxBHJPRDJPXApBMSGdGnBSPQ4BGKFcAIGeC.8PoyBoBFdL5BB5BEDEbCVI-BGcDUG.-fqyBZBRBBBXDVEMItBAoBEeAEFMGSCeD.u-BqxBpBB3BEhBIPOZE0BOqBGoBLuBR.r2B6xBYHbFjBNjBBpBCVKCGQGlBAVGLKOIOGUCHEuBCaLiBDgBD.5qB-zB2BBqBBkBFADvBJxBDRDsBAtBLhBFhBPnBDND7BBcBNDQJRFfFJHbFEDiBAAD1BLzBG5BDdClBCBKkBEJOOC0BJZOhBEQIkBEGGbIHM2BBQBgBItBClCBjBIPIXGDGeEYAmBEeIYBWFQMaCkBC8BCMB6BCqBA.9Qm0B-DPlBHrCArDBKDmCC-BFmBGQHVJ0BGgDI8BDMHxCNJF_BBuBBXNPLAXYLdBhBFmBJERVAaRrBBYHHFbDbAaNAHnBIJFcDaLGPhBDPIXKGLXL2BAcB1BP1BP7BHVATHbTrBNLBbDbDRNANJLfPIPJPJTbBdSnBARKNUhBYJODSbSIONIUYeGIIEQVFLDRBXGBOIKUAoBDhBMRGTBPGWSLIPOXUZIAI1BMpBC1BBvBAXGhBM0BGoBCzCEtBICIsCKqCKII1BGSIkCOeCHKuBE-BE-BAWF0BKwBFcBqBFvBKCIkCMmCAaGmCC';   /* land outlines: Natural Earth 1:110m (public domain) via world-atlas@2.0.2; 0.1° steps, delta-coded */
const GEO={};   /* decoded once per page: coastlines, the land mask and the dot grid */
function geoData(){
  if(GEO.coast)return GEO;
  const rad=Math.PI/180,A='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_',T=new Uint8Array(128);
  for(let i=0;i<64;i++)T[A.charCodeAt(i)]=i;
  const rings=GEO_LAND.split('.').map(s=>{let i=0,x=0,y=0;const r=[];
    const rd=()=>{let v=0,sh=0,c;do{c=T[s.charCodeAt(i++)];v|=(c&31)<<sh;sh+=5}while(c&32);return v&1?-((v+1)>>1):v>>1};
    while(i<s.length){x+=rd();y+=rd();r.push(x/10,y/10)}return r});
  const V=(lo,la)=>[Math.cos(la*rad)*Math.sin(lo*rad),Math.sin(la*rad),Math.cos(la*rad)*Math.cos(lo*rad)];
  /* coastlines as one flat list of unit vectors; b[k]=1 where a new line starts */
  const p=[],b=[];
  for(const r of rings){const n=r.length/2;let on=false;
    for(let k=1;k<=n;k++){const i=2*(k-1),j=2*(k%n),a0=r[i],a1=r[i+1],c0=r[j],c1=r[j+1];
      if(Math.abs(a0)>179.95&&Math.abs(c0)>179.95){on=false;continue}   /* the map is cut along 180° (Wrangel Island): not a coast */
      if(!on){p.push(...V(a0,a1));b.push(1);on=true}p.push(...V(c0,c1));b.push(0)}}
  GEO.coast={p:new Float32Array(p),b:new Uint8Array(b)};
  /* land mask (equirectangular, 0.25°): rings unwrapped across 180°, Antarctica closed round the pole, the Caspian left as water */
  const mw=1440,mh=720,mc=document.createElement('canvas');mc.width=mw;mc.height=mh;const mx=mc.getContext('2d');
  mx.beginPath();
  for(const r of rings){const n=r.length/2,L=[r[0]];let sl=r[1];
    for(let k=1;k<n;k++){let lo=r[2*k];const p=L[k-1];while(lo-p>180)lo-=360;while(lo-p<-180)lo+=360;L.push(lo);sl+=r[2*k+1]}
    let d=r[0]-L[n-1];while(d>180)d-=360;while(d<-180)d+=360;const sw=L[n-1]+d-L[0],pole=sl<0?-90:90;
    for(const o of[-360,0,360]){const X=lo=>(lo+o+180)/360*mw,Y=la=>(90-la)/180*mh;
      mx.moveTo(X(L[0]),Y(r[1]));for(let k=1;k<n;k++)mx.lineTo(X(L[k]),Y(r[2*k+1]));
      if(Math.abs(sw)>180){mx.lineTo(X(L[0]+sw),Y(r[1]));mx.lineTo(X(L[0]+sw),Y(pole));mx.lineTo(X(L[0]),Y(pole))}
      mx.closePath()}}
  mx.fillStyle='#fff';mx.fill('evenodd');
  const im=mx.getImageData(0,0,mw,mh).data,mask=new Uint8Array(mw*mh);for(let i=0;i<mask.length;i++)mask[i]=im[4*i+3]>127?1:0;
  GEO.land=(lo,la)=>mask[Math.min(mh-1,Math.max(0,Math.floor((90-la)/180*mh)))*mw+((Math.floor((lo+180)/360*mw)%mw+mw)%mw)];
  GEO.dc={};
  return GEO}
function geoDots(n){   /* an even grid of dots over the land (Fibonacci sphere), as unit vectors */
  const G=geoData();if(G.dc[n])return G.dc[n];
  const o=[],ga=Math.PI*(3-Math.sqrt(5)),dg=180/Math.PI;
  for(let i=0;i<n;i++){const y=1-2*(i+.5)/n,r=Math.sqrt(1-y*y),t=ga*i,x=Math.cos(t)*r,z=Math.sin(t)*r;
    if(G.land(Math.atan2(x,z)*dg,Math.asin(y)*dg))o.push(x,y,z)}
  return G.dc[n]=new Float32Array(o)}
function globeInit(){
  const cv=$('#glbCv'),R=ui.greg||[],T=ui.gT||[];if(!cv||!R.length)return;
  const box=cv.parentNode,panel=$('#glbPanel'),back=$('#glbBack'),RM=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const chips=[...box.closest('.glb').querySelectorAll('.glbchip')];
  let closeRegion=()=>showRegion(-1);
  function showRegion(i){
    const region=R[i];
    ui.gsec=region?.k??null;
    chips.forEach((chip,index)=>{
      chip.classList.toggle('on',index===i);
      chip.setAttribute('aria-pressed',index===i);
    });
    panel.innerHTML=region?gpanelHTML(region,T):'';
    if(region){
      bindCards(panel);
      panel.querySelector('[data-gx]').onclick=()=>{sfx('tap');closeRegion();chips[i].focus()};
    }
  }
  const ctx=cv.getContext('2d');
  if(!ctx||typeof Path2D!=='function'){
    box.hidden=true;
    const reset=()=>showRegion(-1);
    chips.forEach((chip,i)=>chip.onclick=()=>{
      if(ui.gsec===R[i].k)reset();
      else showRegion(i);
    });
    showRegion(R.findIndex(r=>r.k===ui.gsec));
    return;
  }
  const rad=Math.PI/180,TAU=Math.PI*2;
  const TAN=.5,DH=3.15,DSEL=2.45,DMIN=2.05,DMAX=5,GR=1.25,HM=1.13,AUTO=.0001;
  /* quaternion helpers: the globe's turn is one quaternion, so it can spin in any direction without locking */
  const qm=(a,b)=>[a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3],a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2],a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1],a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];
  const qa=(x,y,z,g)=>{const s=Math.sin(g/2);return[Math.cos(g/2),x*s,y*s,z*s]};
  const qn=q=>{const l=Math.hypot(q[0],q[1],q[2],q[3])||1;return[q[0]/l,q[1]/l,q[2]/l,q[3]/l]};
  const qs=(a,b,t)=>{let d=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];if(d<0){b=b.map(v=>-v);d=-d}
    if(d>.9995)return qn(a.map((v,i)=>v+(b[i]-v)*t));const th=Math.acos(d),s=Math.sin(th),wa=Math.sin((1-t)*th)/s,wb=Math.sin(t*th)/s;return a.map((v,i)=>v*wa+b[i]*wb)};
  const qmat=q=>{const[w,x,y,z]=q;return[1-2*(y*y+z*z),2*(x*y-w*z),2*(x*z+w*y),2*(x*y+w*z),1-2*(x*x+z*z),2*(y*z-w*x),2*(x*z-w*y),2*(y*z+w*x),1-2*(x*x+y*y)]};
  const ease=k=>k<.5?4*k*k*k:1-Math.pow(-2*k+2,3)/2;
  const G=geoData();
  /* the sections stand on real land, spread round the world (Tashkent first) */
  const ANC=[[69.3,41.3],[-98,39],[134,-24],[22,2],[-60,-11],[9,49],[113,33],[78,22],[-110,58],[28,-26]];
  const C=R.map((r,i)=>{const a=ANC[i%ANC.length],lo=a[0]*rad,la=a[1]*rad;return{lo,la,v:[Math.cos(la)*Math.sin(lo),Math.sin(la),Math.cos(la)*Math.cos(lo)]}});
  let sd=7;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
  const STARS=Array.from({length:300},()=>{const z=rnd()*2-1,t=rnd()*TAU,r=Math.sqrt(1-z*z);return[r*Math.cos(t),z,r*Math.sin(t),rnd()*TAU,.6+rnd()*.9]});
  const NDOT=22000;   /* dots over the whole sphere; the land keeps about 29% of them */
  const homeQ=qm(qa(1,0,0,.38),qa(0,1,0,-55*rad));
  const S={q:homeQ,w:[0,0,0],sp:0,D:DH,Dt:DH,sel:-1,tw:null,drag:null,pinch:null,hover:false,vis:true,
    hit:[],time:0,pf:[],warm:20,lq:0,rel:0};
  const DPRQ=[2,1.5,1];
  let W=0,H=0,dpr=1,last=performance.now(),M=qmat(S.q);
  const size=()=>{const b=box.getBoundingClientRect(),w=Math.round(b.width),h=Math.round(b.height),d=Math.min(DPRQ[S.lq],devicePixelRatio||1);
    if(w===W&&h===H&&d===dpr)return;W=w;H=h;dpr=d;cv.width=Math.max(1,Math.round(W*dpr));cv.height=Math.max(1,Math.round(H*dpr));
    if(W&&H)draw(last)};   /* redraw at once: a resized canvas is blank until drawn */
  const ro=window.ResizeObserver?new ResizeObserver(size):null;if(ro)ro.observe(box);
  const io=window.IntersectionObserver?new IntersectionObserver(es=>{S.vis=es[es.length-1].isIntersecting;S.pf=[];S.warm=10}):null;if(io)io.observe(box);
  const rv=v=>[M[0]*v[0]+M[1]*v[1]+M[2]*v[2],M[3]*v[0]+M[4]*v[1]+M[5]*v[2],M[6]*v[0]+M[7]*v[1]+M[8]*v[2]];
  const pill=(x,y,w,h,r)=>{ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()};
  const BUF={};
  function draw(t){
    if(!W||!H)return;
    const cx=W/2,cy=H/2,F=Math.min(W,H)/2/TAN,D=S.D,Rs=F*GR/Math.sqrt(Math.max(.05,D*D-GR*GR)),zc=GR*GR/D,k0=F/DH;
    const zp=S.sel>=0?Math.max(0,Math.min(1,(DH-D)/(DH-DSEL))):0,lo=S.lq>=2,sc=Math.sqrt(Rs/(F*GR/Math.sqrt(DH*DH-GR*GR)));
    const m=M.map(v=>v*GR),pj=q=>{const k=F/Math.max(.2,D-q[2]);return[cx+q[0]*k,cy-q[1]*k,k]};
    const proj=(src,key)=>{let b=BUF[key];if(!b||b.length!==src.length)b=BUF[key]=new Float32Array(src.length);
      for(let i=0,n=src.length;i<n;i+=3){const x=src[i],y=src[i+1],z=src[i+2],X=m[0]*x+m[1]*y+m[2]*z,Y=m[3]*x+m[4]*y+m[5]*z,Z=m[6]*x+m[7]*y+m[8]*z,k=F/Math.max(.2,D-Z);
        b[i]=cx+X*k;b[i+1]=cy-Y*k;b[i+2]=Z}return b};
    const path=(L,b,front)=>{ctx.beginPath();let on=false;const f=L.b;
      for(let k=1,n=f.length;k<n;k++){if(f[k]){on=false;continue}const i=3*k-3,j=3*k,z=(b[i+2]+b[j+2])/2;
        if(front?z>zc:z<=zc){if(!on){ctx.moveTo(b[i],b[i+1]);on=true}ctx.lineTo(b[j],b[j+1])}else on=false}};
    const dots=(b,front,sz,col,a0,a1)=>{const nb=front?4:1,span=GR-zc,P=[];for(let q=0;q<nb;q++)P.push(new Path2D());
      for(let i=0,n=b.length;i<n;i+=3){const z=b[i+2];if(front?z<=zc:z>zc)continue;
        const q=front?Math.min(nb-1,((z-zc)/span*nb)|0):0,s=sz*(front?.55+.45*(q+.5)/nb:.8);P[q].rect(b[i]-s/2,b[i+1]-s/2,s,s)}
      ctx.fillStyle=col;for(let q=0;q<nb;q++){ctx.globalAlpha=a0+(a1-a0)*(q+.5)/nb;ctx.fill(P[q])}ctx.globalAlpha=1};
    const disc=r=>{ctx.beginPath();ctx.arc(cx,cy,r,0,TAU)};
    const glow=(r0,r1,st,ox,oy)=>{const g=ctx.createRadialGradient(cx+(ox||0),cy+(oy||0),r0,cx,cy,r1);st.forEach(s=>g.addColorStop(s[0],s[1]));ctx.fillStyle=g;disc(r1);ctx.fill()};
    const ORB=[[1.3,1.2,.4,1],[1.5,-.45,2.2,-1],[1.72,.18,4.1,1]];   /* [radius, tilt, phase, direction] of the light orbits (hologram) */
    const orbits=front=>{const fa=1-.75*zp;ctx.lineCap='round';
      for(const[r0,tl,a0,dr]of ORB){const ph=a0+(RM?0:S.time*.00003*dr),cp=Math.cos(ph),sp=Math.sin(ph),ct=Math.cos(tl),st=Math.sin(tl),r=r0*GR;
        const at=th=>{const x=Math.cos(th)*r,z0=Math.sin(th)*r,z1=z0*ct;return[x*cp+z1*sp,-z0*st,-x*sp+z1*cp]};
        ctx.strokeStyle='#BB9CFF';ctx.lineWidth=1;ctx.globalAlpha=fa*.26;ctx.beginPath();
        let p=at(0),ps=pj(p);
        for(let n=1;n<=96;n++){const q=at(n/96*TAU),s=pj(q);if((p[2]+q[2]<0)!==front){ctx.moveTo(ps[0],ps[1]);ctx.lineTo(s[0],s[1])}p=q;ps=s}
        ctx.stroke();
        if(!RM){const h=a0*3+S.time*.00055*dr;ctx.lineWidth=2;
          for(let n=0;n<18;n++){const q0=at(h-dr*n*.035),q1=at(h-dr*(n+1)*.035);if((q0[2]+q1[2]<0)===front)continue;const s0=pj(q0),s1=pj(q1);
            ctx.globalAlpha=fa*(1-n/18)*.9;ctx.strokeStyle=n<3?'#E6FFF8':'#BB9CFF';ctx.beginPath();ctx.moveTo(s0[0],s0[1]);ctx.lineTo(s1[0],s1[1]);ctx.stroke()}}}
      ctx.globalAlpha=1};
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
    /* stars far away: they turn with the globe, hidden behind it */
    ctx.fillStyle='#B9FFEA';
    for(const s of STARS){const q=rv(s);if(q[2]>-.25)continue;const k=F/-q[2],x=cx+q[0]*k,y=cy-q[1]*k;
      if(x<0||y<0||x>W||y>H||Math.hypot(x-cx,y-cy)<Rs*1.04)continue;ctx.globalAlpha=RM?.35:.12+.3*Math.abs(Math.sin(t/1700+s[3]));ctx.fillRect(x,y,s[4],s[4])}
    ctx.globalAlpha=1;
    /* the hologram: a glass globe, the land as a fine grid of light, glowing coasts, light orbits; the far side shows faintly through */
    glow(Rs*.9,Rs*1.4,[[0,'rgba(164,112,245,.22)'],[1,'rgba(164,112,245,0)']]);
    orbits(false);
    const bd=proj(geoDots(lo?Math.round(NDOT*.6):NDOT),'d'),bc=proj(G.coast.p,'c');
    dots(bd,false,1.1*sc,'#BB9CFF',.1,.1);
    path(G.coast,bc,false);ctx.strokeStyle='rgba(180,142,255,.16)';ctx.lineWidth=1;ctx.stroke();
    glow(0,Rs,[[0,'rgba(25,13,72,.98)'],[.75,'rgba(53,34,108,.96)'],[1,'rgba(99,69,164,.98)']]);
    glow(Rs*.7,Rs,[[0,'rgba(180,142,255,0)'],[1,'rgba(180,142,255,.3)']]);
    dots(bd,true,1.5*sc,'#BB9CFF',.3,.95);
    path(G.coast,bc,true);ctx.globalCompositeOperation='lighter';
    if(!lo){ctx.strokeStyle='rgba(180,142,255,.28)';ctx.lineWidth=3.2;ctx.stroke()}
    ctx.strokeStyle='rgba(236,219,255,.85)';ctx.lineWidth=1.1;ctx.stroke();ctx.globalCompositeOperation='source-over';
    ctx.strokeStyle='rgba(208,175,255,.55)';ctx.lineWidth=1.4;disc(Rs);ctx.stroke();
    orbits(true);
    /* the sections: a glass badge on a thin stem above its place, back to front */
    S.hit=[];const zt=GR/D;
    const pins=C.map((c,i)=>{const v=rv(c.v),b0=[v[0]*GR,v[1]*GR,v[2]*GR],q=[b0[0]*HM,b0[1]*HM,b0[2]*HM];return{i,fz:v[2],b:pj(b0),q,s:pj(q)}}).sort((a,b)=>a.q[2]-b.q[2]);
    for(const o of pins){const r=R[o.i],sel=o.i===S.sel,x=o.s[0],y=o.s[1];
      let al=Math.max(0,Math.min(1,(o.fz-zt+.1)/.28));if(S.sel>=0&&!sel)al*=1-.8*zp;if(sel)al=1;
      if(al<.03)continue;
      const pr=20*Math.min(1.25,Math.max(.8,o.s[2]/k0))*(sel?1.08:1);
      ctx.globalAlpha=al*.85;ctx.strokeStyle=r.c;ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(o.b[0],o.b[1]);ctx.lineTo(x,y);ctx.stroke();
      ctx.globalCompositeOperation='lighter';
      let g=ctx.createRadialGradient(o.b[0],o.b[1],0,o.b[0],o.b[1],7);g.addColorStop(0,r.c);g.addColorStop(1,'rgba(0,0,0,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(o.b[0],o.b[1],7,0,TAU);ctx.fill();
      g=ctx.createRadialGradient(x,y,pr*.7,x,y,pr*2.1);g.addColorStop(0,r.c);g.addColorStop(1,'rgba(0,0,0,0)');ctx.globalAlpha=al*.4;ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,pr*2.1,0,TAU);ctx.fill();
      ctx.globalCompositeOperation='source-over';
      if((r.open||sel)&&!RM){const ph=(t/1500+o.i*.27)%1;ctx.strokeStyle=r.c;ctx.globalAlpha=al*(1-ph)*.8;ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(x,y,pr+ph*14,0,TAU);ctx.stroke()}
      ctx.globalAlpha=al;ctx.fillStyle='rgba(7,13,30,.9)';ctx.beginPath();ctx.arc(x,y,pr,0,TAU);ctx.fill();ctx.lineWidth=sel?3:2;ctx.strokeStyle=r.c;ctx.stroke();
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.font=Math.round(pr*1.02)+'px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';ctx.fillText(r.e,x,y+1);
      const la=sel?1:al*Math.max(0,Math.min(1,(o.fz-zt)/.25));
      if(la>.05){const sub=r.d+'/'+r.n;ctx.font='700 13px Inter,system-ui,sans-serif';
        const w1=ctx.measureText(r.l).width;ctx.font='600 12px Inter,system-ui,sans-serif';const w2=ctx.measureText(sub).width,w=w1+w2+26,ly=Math.min(y+pr+7,H-26);
        const lx=Math.max(4,Math.min(W-4-w,x-w/2));   /* keep the whole label inside the frame */
        ctx.globalAlpha=la;ctx.fillStyle='rgba(8,13,32,.86)';pill(lx,ly,w,23,11.5);ctx.fill();
        ctx.strokeStyle=r.c;ctx.lineWidth=1.5;ctx.stroke();ctx.textAlign='left';ctx.fillStyle='#fff';ctx.font='700 13px Inter,system-ui,sans-serif';ctx.fillText(r.l,lx+10,ly+12);
        ctx.fillStyle=r.c;ctx.font='600 12px Inter,system-ui,sans-serif';ctx.fillText(sub,lx+16+w1,ly+12)}
      ctx.globalAlpha=1;
      if(al>.5)S.hit.push({i:o.i,x,y:y+6,r:pr+14})}
  }
  /* left alone, the globe comes back upright (north up, tilted at most a little) */
  function upright(dt){
    const Q=qmat(S.q),n=[Q[1],Q[4],Q[7]];let a=Math.atan2(n[2],n[1]);a=Math.max(-.35,Math.min(.55,a));
    const nt=[0,Math.cos(a),Math.sin(a)],c=[n[1]*nt[2]-n[2]*nt[1],n[2]*nt[0]-n[0]*nt[2],n[0]*nt[1]-n[1]*nt[0]],l=Math.hypot(c[0],c[1],c[2]),d=n[0]*nt[0]+n[1]*nt[1]+n[2]*nt[2];
    const g=Math.atan2(l,d);if(g<1e-4)return;const ax=l>1e-6?[c[0]/l,c[1]/l,c[2]/l]:[1,0,0];
    S.q=qn(qm(qa(ax[0],ax[1],ax[2],g*(1-Math.exp(-dt/700))),S.q))}
  function frame(t){
    if(!cv.isConnected){if(ro)ro.disconnect();if(io)io.disconnect();return}
    requestAnimationFrame(frame);
    const raw=t-last,dt=Math.min(50,raw);last=t;if(!S.vis||!W)return;
    /* motion: a flight to a place, or the free spin (finger speed after a swipe), then the slow turn on the globe's own axis */
    if(S.tw){const k=Math.min(1,(t-S.tw.t0)/S.tw.d);S.q=qs(S.tw.q0,S.tw.q1,ease(k));if(k>=1)S.tw=null}
    else if(!S.drag){const wm=Math.hypot(S.w[0],S.w[1],S.w[2]),kk=1-Math.exp(-dt/(wm>AUTO*1.5?1100:500));
      S.w=S.w.map(v=>v*(1-kk));const m=wm*(1-kk);
      if(m>1e-8)S.q=qn(qm(qa(S.w[0]/m,S.w[1]/m,S.w[2]/m,m*dt),S.q));
      const ts=S.sel<0&&!RM&&!S.pinch?(S.hover?.3:1)*AUTO:0;S.sp+=(ts-S.sp)*(1-Math.exp(-dt/900));
      if(S.sp>1e-7)S.q=qn(qm(S.q,qa(0,1,0,S.sp*dt)));
      if(S.sel<0&&!S.pinch&&m<AUTO*3&&t-S.rel>1500)upright(dt)}
    const dD=S.Dt-S.D;S.D=Math.abs(dD)<1e-4||RM?S.Dt:S.D+dD*(1-Math.exp(-dt/240));
    M=qmat(S.q);
    if(!RM)S.time+=dt;
    const t0=performance.now();draw(t);const cost=performance.now()-t0;
    /* adaptive quality: when drawing is slow or frames come slower than ~25 fps, draw fewer pixels, then fewer dots and no glow
       (a steady 30 fps alone is not slow: phones in power saving mode cap the frame rate there) */
    if(raw<400){if(S.warm>0)S.warm--;else S.pf.push([raw,cost])}   /* a long gap = tab was hidden, not a slow frame */
    if(S.pf.length>=40){let a=0,c=0;S.pf.forEach(p=>{a+=p[0];c+=p[1]});a/=S.pf.length;c/=S.pf.length;S.pf=[];box.dataset.ms=c.toFixed(1);
      if((a>40||c>14)&&S.lq<2){S.lq++;S.warm=15;box.dataset.q='q'+S.lq;size()}}}
  const DIRF=(()=>{const l=Math.hypot(0,.2,1);return[0,.2/l,1/l]})();
  let scrollTimer;
  function mark(i){
    clearTimeout(scrollTimer);
    showRegion(i);
    box.classList.toggle('zoomed',i>=0);
  }
  closeRegion=unpick;
  /* fly to the place: it comes to the front, north up, and the globe zooms in */
  function pick(i,anim){
    if(i===S.sel&&anim){unpick();return}
    const q1=qn(qm(qa(1,0,0,C[i].la-Math.asin(DIRF[1])),qa(0,1,0,-C[i].lo)));
    S.sel=i;ui.gsec=R[i].k;S.w=[0,0,0];S.Dt=DSEL;
    if(!anim||RM){S.q=q1;S.tw=null;S.D=DSEL}else S.tw={t0:performance.now(),d:1100,q0:S.q.slice(),q1};
    mark(i);
    if(anim){sfx('open');scrollTimer=setTimeout(()=>{if(!panel.isConnected)return;const b=panel.getBoundingClientRect();
      if(b.top>innerHeight*.8)scrollTo({top:scrollY+b.top-innerHeight*.5,behavior:RM?'auto':'smooth'})},RM?0:750)}}
  function unpick(){S.sel=-1;S.tw=null;S.Dt=DH;S.w=[0,0,0];S.rel=performance.now();mark(-1)}
  function resetView(){
    unpick();
    S.sp=0;
    if(RM){S.q=homeQ;S.D=DH}
    else S.tw={t0:performance.now(),d:550,q0:S.q.slice(),q1:homeQ};
  }
  /* pointers: one finger/mouse turns the globe in any direction (it follows the finger), two fingers pinch-zoom, a tap opens a place */
  const pts=new Map(),clampD=v=>Math.max(DMIN,Math.min(DMAX,v));
  const begin=(x,y)=>{S.drag={sx:x,sy:y,x,y,t:performance.now(),moved:false,tap:true};S.w=[0,0,0]};
  cv.addEventListener('pointerdown',e=>{if(pts.size>=2||(e.pointerType==='mouse'&&e.button!==0))return;pts.set(e.pointerId,[e.clientX,e.clientY]);try{cv.setPointerCapture(e.pointerId)}catch(_){}
    if(pts.size===1)begin(e.clientX,e.clientY);
    else if(pts.size===2){S.tw=null;const[a,b]=[...pts.values()];S.pinch={d0:Math.hypot(a[0]-b[0],a[1]-b[1])||1,D0:S.Dt};if(S.drag)S.drag.tap=false;box.classList.add('used')}});
  cv.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,[e.clientX,e.clientY]);
    if(S.pinch&&pts.size>=2){const[a,b]=[...pts.values()];S.Dt=clampD(S.pinch.D0*S.pinch.d0/(Math.hypot(a[0]-b[0],a[1]-b[1])||1));return}
    const d=S.drag;if(!d)return;
    if(!d.moved&&Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>7){d.moved=true;d.tap=false;S.tw=null;box.classList.add('used')}
    if(!d.moved)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y,l=Math.hypot(dx,dy),now=performance.now();if(l<.01)return;
    const F=Math.min(W,H)/2/TAN,g=l*S.D/(F*1.3),ax=dy/l,ay=dx/l;
    S.q=qn(qm(qa(ax,ay,0,g),S.q));
    const it=g/Math.max(8,now-d.t),wi=[ax*it,ay*it,0];S.w=S.w.map((v,i)=>v*.4+wi[i]*.6);
    const wm=Math.hypot(S.w[0],S.w[1],S.w[2]);if(wm>.012)S.w=S.w.map(v=>v*.012/wm);
    d.x=e.clientX;d.y=e.clientY;d.t=now});
  const end=e=>{const had=pts.delete(e.pointerId);if(!had)return;S.rel=performance.now();
    if(S.pinch){if(pts.size<2)S.pinch=null;if(pts.size===1){const[p]=[...pts.values()];begin(p[0],p[1]);S.drag.tap=false;S.drag.moved=true}else S.drag=null;return}
    const d=S.drag;S.drag=null;if(!d)return;
    if(d.moved){if(RM||performance.now()-d.t>90)S.w=[0,0,0];return}
    if(!d.tap||e.type!=='pointerup')return;
    box.classList.add('used');const b=cv.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;let best=null,bd=1e9;
    S.hit.forEach(h=>{const q=Math.hypot(h.x-x,h.y-y);if(q<h.r&&q<bd){bd=q;best=h}});
    if(best)pick(best.i,true);else if(S.sel>=0)unpick()};
  cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);cv.addEventListener('lostpointercapture',end);
  cv.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')S.hover=true});
  cv.addEventListener('pointerleave',()=>{S.hover=false});
  cv.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();S.Dt=clampD(S.Dt*Math.exp(e.deltaY*.002));box.classList.add('used')},{passive:false});
  function zoom(inward){
    S.Dt=clampD(S.Dt*(inward?.8:1.25));
    box.classList.add('used');
  }
  const turns={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
  cv.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const turn=turns[e.key];
    if(turn){
      S.tw=null;S.w=[0,0,0];S.rel=performance.now();
      S.q=qn(qm(qa(turn[0],turn[1],0,12*rad),S.q));
      box.classList.add('used');
    }else if(e.key==='+'||e.key==='=')zoom(true);
    else if(e.key==='-')zoom(false);
    else if(e.key==='Home')resetView();
    else return;
    e.preventDefault();
  });
  box.querySelectorAll('[data-gz]').forEach(b=>b.onclick=()=>{sfx('tap');zoom(b.dataset.gz==='1')});
  chips.forEach((chip,i)=>chip.onclick=()=>pick(i,true));
  back.onclick=()=>{sfx('tap');resetView()};
  box.dataset.q='q0';
  size();
  const k0=R.findIndex(r=>r.k===ui.gsec);if(k0>=0)pick(k0,false);
  setTimeout(()=>box.classList.add('hinted'),5000);   /* the hint fades by itself so it never covers a label for long */
  requestAnimationFrame(frame)}
function podium(rows){
  const top=rows.filter(r=>r.r<=3&&r.t>0).slice(0,3);if(!top.length)return '';
  const order=[top[1],top[0],top[2]].filter(Boolean);
  return `<div class="pod">${order.map(r=>`<div class="pd p${Math.min(r.r,3)} ${r.me?'me':''}">${avHTML(r.a,r.n,frOf(r.f,r.t),'pdm',r.ph)}<b>${esc(r.n)}</b><span>${r.t} km</span><i>${r.r}</i></div>`).join('')}</div>`;
}
function ligaHTML(p){
  return liga2HTML(p);   /* 06.12.2026: General English 3 gets Multi-Level's race (his "Full Multi-Level km rules") */
  const rows=p.board||[];
  return `<h1 class="pgh">Reyting</h1>
  <p class="muted lgsub">${esc(p.student.type==='guest'?'Mehmonlar':p.student.group)} guruhi. ${fairOn(p)?'km faqat to‘g‘ri javoblar uchun beriladi.':'km '+(G3?'topshiriqlar':'Booster testlari va topshiriqlar')+' uchun beriladi.'}</p>
  ${podium(rows)}
  <div class="card lglist">${rows.map(r=>`<div class="lgr ${r.me?'me':''}"><span class="lgn">${r.r}</span>${avHTML(r.a,r.n,frOf(r.f,r.t),'xs',r.ph)}<b>${esc(r.n)}${r.me?' <small>(siz)</small>':''}</b><span></span><span class="lgt">${r.t}<small> km</small></span></div>`).join('')||'<div class="empty">Hali hech kim km olmagan.</div>'}</div>
  ${fairOn(p)?xpRulesHTML(p):xpOldHTML(p)}`;
}
function xpOldHTML(p){return `<div class="card xprule"><b>${G3?'km qanday olinadi':'Kilometrlar qanday yig‘iladi'}</b><p class="${G3?'hide':''}">Booster testini A–E bilan tugatsangiz: ${(p.rules&&p.rules.base)||10} ${XU} va har bir to‘g‘ri javob uchun yana ${(p.rules&&p.rules.perOk)||2} ${XU}.</p><p>Ustoz topshirig‘ining har bir bosqichini “Bajardim” desangiz: o‘sha topshiriq uchun belgilangan ${XU}.</p><p>Platformaga ketma-ket kirgan kunlar uchun sovg‘a: ${GIFTS.map(g=>g[0]+' kun +'+g[1]).join(', ')} ${XU} — har biri faqat bir marta.</p></div>`}
/* ================= REYTING (Multi-Level, 30.11.2026): the race =================
   "Hafta poygasi" (this week, a red running track) and "Umumiy marafon" (all time, a blue one), the "Siz" card on a race number,
   last week's winners and everyone in a list. api v8 adds to each board row w = XP this week, l = XP last week, s = days in a row,
   and profile.wk = this week's Monday (Tashkent). An older answer has none of them: then the page shows "Umumiy" only.
   Every number here comes from the server's board; the page shows XP as kilometres (1 XP = 1 km). */
const tashDay=()=>new Date(Date.now()+5*36e5).toISOString().slice(0,10);   /* today in Tashkent (UTC+5) by this device's clock */
function lgWeek(p){const rows=p.board||[];if(!p.wk||!rows.length||!rows.every(r=>typeof r.w==='number'&&typeof r.l==='number'))return null;
  const m=dnum(p.wk),t=dnum(tashDay());if(!(m>0)||t>m+6)return null;   /* saved data from a week that has ended: wait for fresh data */
  return{m,left:Math.min(7,Math.max(1,m+7-t))}}
/* sorted by XP (this week: w, all time: t), then by name; equal XP = the same place; this week, 0 XP = no place yet */
function lgRank(rows,k){const R=rows.map(r=>Object.assign({},r,{v:+r[k]||0})).sort((a,b)=>b.v-a.v||String(a.n).localeCompare(String(b.n)));
  R.forEach((r,i)=>{r.p=k==='w'&&!r.v?0:i&&R[i-1].v===r.v?R[i-1].p:i+1});return R}
const dmD=n=>dstr(n).slice(8,10)+'.'+dstr(n).slice(5,7);
/* the time left in this week's race: days; on its last day (Sunday) hours, as the week ends on Monday 00:00 in Tashkent */
function lgLeft(w){if(w.left>1)return 'marraga '+w.left+' kun';const ms=(w.m+7)*864e5-5*36e5-Date.now();
  return ms<36e5?'marragacha 1 soatdan kam':'marragacha '+Math.ceil(ms/36e5)+' soat'}
/* who runs on the track: the first five (more when that reaches the student: up to the one just behind them); a student further
   down sees the first three, "⋮" (null) and their own lane between the runner just ahead and the one just behind. This week only
   those with km run; a student with 0 km this week waits at the start line in the last lane */
function lgLanes(R,wk){const me=R.find(r=>r.me),C=wk?R.filter(r=>r.v>0):R.slice(),i=me?C.indexOf(me):-1;
  if(i>=0&&i<=5)return C.slice(0,Math.max(5,i+2));
  if(i>5)return [...C.slice(0,3),null,...C.slice(i-1,i+2)];
  const L=C.slice(0,5);if(me){if(C.length>5)L.push(null);L.push(me)}return L}
/* the marathon's level lines (all time): a level's km on the same scale as the runners, only where it fits between start and finish */
function lgMarks(mx){const M=[];let last=-1;LVS.forEach((l,i)=>{const x=l[0]/mx;if(i&&x>=.08&&x<=.9&&x-last>=.2){M.push([i,x]);last=x}});return M}
/* the race (his "make something unique", 30.11.2026): each runner (the avatar) is as far from the start line as their km, the leader
   at the finish. The lanes keep --x:0 here (the same data = the same HTML); lgRun() moves them to data-x */
function lgTrack(R,k,w,tabs){const wk=k==='w',L=lgLanes(R,wk),mx=Math.max(1,...R.map(r=>r.v)),any=R.some(r=>r.v>0),M=wk||!any?[]:lgMarks(mx);
  const lane=r=>{if(!r)return '<div class="lgln lggap" aria-hidden="true"><span class="lgln-n">⋮</span></div>';const x=Math.min(1,r.v/mx);
    return `<div class="lgln${r.me?' me':''}${r.p&&r.p<=3&&r.v>0?' m'+r.p:''}" role="listitem" style="--x:0" data-x="${x.toFixed(4)}" data-key="${k}:${esc(r.n)}" data-lgi="${R.indexOf(r)}" tabindex="0" aria-label="${esc(r.n)}: ${r.v} km">
      <span class="lgln-n">${r.p||'–'}</span><span class="lgtrl" aria-hidden="true"></span><span class="lgrn">${avHTML(r.a,r.n,frOf(r.f,r.t),'xs',r.ph)}</span>
      <span class="lgtg ${x>.5?'l':'r'}"><b>${r.me?'<em>Siz</em>':esc(r.n)}</b><i>${wk&&r.v?'+':''}${r.v} km</i></span></div>`};
  return `<section class="lgrc ${wk?'week':'all'}" aria-label="${wk?'Hafta poygasi':'Umumiy marafon'}">
    <div class="lgrc-h"><div class="lgrc-t"><b>${wk?'Hafta poygasi':'Umumiy marafon'}</b><small>${wk?`${dmD(w.m)} – ${dmD(w.m+6)} · ${lgLeft(w)}`:'Boshidan beri bosib o‘tilgan masofa'}</small></div>${tabs}</div>
    ${wk&&!any?'<p class="lgrc-new">🏁 Yangi hafta — yangi poyga! Hamma start chizig‘ida: birinchi kilometr sizniki bo‘lsin.</p>':''}
    <div class="lgtr${M.length?' cp':''}" role="list">${M.map(([i,x])=>`<span class="lgcp" style="--x:${x.toFixed(4)}" aria-hidden="true"><i class="lvp l${i}">${LVS[i][0]}</i></span>`).join('')}${L.map(lane).join('')}</div>
    ${M.length?`<p class="lgcp-k">Chiziqlar — darajalar: ${M.map(([i])=>`<span><i class="lvp l${i}">${LVS[i][0]} km</i> ${esc(LVS[i][2])}</span>`).join(' ')}</p>`:''}</section>`}
/* the runners run to their places: from the start line, or from where they stood when fresh data moves them (ui.lgX, cleared when
   the student leaves the Reyting). Only when the race is drawn anew; with "reduce motion" they stand in place at once */
function lgRun(){const L=[...document.querySelectorAll('.lgln[data-x]')],tr=$('.lgtr');if(!L.length||!tr)return;const X=ui.lgX||(ui.lgX={});
  const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* each runner's start: where it stood before, else the start line; one already in its place shows its name at once (.in) */
  tr.classList.add('nt');L.forEach(e=>{const k=e.dataset.key,f=still?e.dataset.x:X[k]!=null?X[k]:'0';e.style.setProperty('--x',f);if(+f===+e.dataset.x)e.classList.add('in')});
  void tr.offsetWidth;tr.classList.remove('nt');L.forEach(e=>{X[e.dataset.key]=e.dataset.x});
  /* the others run, one after another; the name and km appear when the runner arrives */
  requestAnimationFrame(()=>requestAnimationFrame(()=>L.filter(e=>!e.classList.contains('in')).forEach((e,i)=>setTimeout(()=>{
    e.style.setProperty('--x',e.dataset.x);e.classList.add('run');setTimeout(()=>e.classList.add('in'),1150);setTimeout(()=>e.classList.remove('run'),1300)},i*80))))}
/* a change of the student's place since their last visit on this phone: the place is kept per view (lgpos:, this week by its Monday);
   the first draw after the page loads keeps the earlier place as the base, so fresh data and redraws compare with that visit */
function lgMove(k,w,me){if(!U||!me.p)return '';const key=ST+'lgpos:'+U.id+':'+k,wk=k==='w'?w.m:0,B=ui.lgBase||(ui.lgBase={});
  if(!(k in B)){let o=null;try{o=JSON.parse(store(key)||'null')}catch(e){}B[k]=o&&o.w===wk?+o.p||0:0}
  store(key,JSON.stringify({w:wk,p:me.p}));const d=B[k]?B[k]-me.p:0;
  return d?`<small class="lgmv ${d>0?'up':'dn'}">${d>0?'▲ '+d+' o‘ringa ko‘tarildingiz':'▼ '+(-d)+' o‘ringa tushdingiz'} — oxirgi kirganingizdan beri</small>`:''}
function lgMe(R,k,p,w){const me=R.find(r=>r.me);if(!me)return '';const wk=k==='w';
  const t=nextOf(tracks(p),p),i=t?(t.cur<0?0:t.cur):0,go=t?(t.booster?'#/me/b/'+(i+1):'#/me/a/'+encodeURIComponent(t.aid)+'/open/'+i):'';   /* = the home's "Keyingi qadam" */
  const up=R.filter(r=>r.v>me.v),tg=up.length?up[up.length-1]:null;   /* R is sorted: the last one above is the nearest */
  let msg,bar='';   /* equal km share a place (as on the board), so his km minus mine reaches it: the same gap as the home's "Keyingi o‘ringa" (myRank) */
  if(!me.v&&wk)msg='Bu hafta hali yugurmadingiz. Bitta topshiriqni bajaring — poygaga qo‘shilasiz!';
  else if(tg){msg=`🎯 ${tg.p}-o‘ringa chiqish uchun yana <b>${tg.v-me.v} km</b> kerak`;
    bar=`<div class="lgme-bar" role="img" aria-label="${me.v} / ${tg.v} km"><i style="width:${Math.max(3,Math.min(100,Math.round(me.v/tg.v*100)))}%"></i></div>`}
  else{const tie=R.filter(r=>!r.me&&r.v===me.v).length,nx=R.find(r=>!r.me&&r.v<me.v&&r.v>0);
    msg=!me.v?'⚡ Hali hech kim yugurmagan — birinchi bo‘ling!':tie?`🏆 1-o‘rinni yana ${tie} kishi bilan baham ko‘ryapsiz. Yana 1 km — va yolg‘iz birinchisiz!`
      :`🏆 Siz ${wk?'bu hafta':'guruhda'} 1-o‘rindasiz!${nx?` ${esc(nx.n)} sizdan <b>${me.v-nx.v} km</b> ortda.`:''}`}
  return `<section class="card lgme" aria-label="Sizning o‘rningiz"><div class="lgme-pl">${me.p?`<b>${me.p}</b><small>-o‘rin</small>`:'<b>–</b><small>o‘rin yo‘q</small>'}</div>
    <div class="lgme-tx"><span class="lgme-k">${wk?'Bu hafta':'Jami'}: <b>${me.v} km</b> · <span>${R.length} kishi ichida</span>${me.s?` · <span>🔥 ${me.s} kun ketma-ket</span>`:''}</span><p>${msg}</p>${bar}${lgMove(k,w,me)}</div>
    ${go?`<a class="btn red lgme-go" href="${go}">${t.done?'Davom etish':'Boshlash'} <span aria-hidden="true">→</span></a>`:''}</section>`}
function lgLast(R,w){const L=R.filter(r=>r.l>0).sort((a,b)=>b.l-a.l||String(a.n).localeCompare(String(b.n))).slice(0,3);if(!L.length)return '';
  L.forEach((r,i)=>{r.lp=i&&L[i-1].l===r.l?L[i-1].lp:i+1});const mw=L.find(r=>r.me);
  return `<section class="card lglast" aria-label="O‘tgan hafta g‘oliblari"><div class="lglast-h"><b>🏅 O‘tgan hafta g‘oliblari</b><small>${dmD(w.m-7)} – ${dmD(w.m-1)}</small></div>
    <div class="lglast-g">${L.map(r=>`<div class="lgl${r.me?' me':''}"><span class="lgl-rb m${r.lp}" aria-hidden="true"></span><span class="lgl-md m${r.lp}">${r.lp}</span>${avHTML(r.a,r.n,frOf(r.f,r.t),'sm',r.ph)}<b>${esc(r.n)}${r.me?' <em>Siz</em>':''}</b><span>+${r.l} km</span></div>`).join('')}</div>
    ${mw?`<p class="lglast-me">🎉 Tabriklaymiz! O‘tgan hafta ${mw.lp}-o‘rinni egalladingiz.</p>`:''}</section>`}
function lgList(R,k){const wk=k==='w';
  return `<div class="card lglist lg2"><div class="lg2-h"><b>Barcha ishtirokchilar</b><small>${R.length} kishi</small></div>${R.map((r,i)=>`<div class="lgr${r.me?' me':''}" style="--i:${Math.min(i,24)}" data-lgi="${i}" tabindex="0" role="button" aria-label="${esc(r.n)}"><span class="lgn${r.p&&r.p<=3&&r.v>0?' m'+r.p:''}">${r.p||'–'}</span>${avHTML(r.a,r.n,frOf(r.f,r.t),'sm',r.ph)}<span class="lgw"><b>${esc(r.n)}${r.me?' <em>Siz</em>':''}</b><small><i class="lvp l${lvIdx(r.t)}">${LVS[lvIdx(r.t)][2]}</i>${r.s?` <span class="lgs">🔥 ${r.s} kun</span>`:''}</small></span><span class="lgt">${wk&&r.v?'+':''}${r.v}<small> km</small></span></div>`).join('')||'<div class="empty">Hali hech kim yugurmagan.</div>'}</div>`}
function liga2HTML(p){const w=lgWeek(p),k=w&&store(ST+'lgv:'+(U&&U.id))!=='t'?'w':'t',R=lgRank(p.board||[],k);
  const tabs=w?`<div class="seg lgseg" role="tablist" aria-label="Reyting davri">${[['w','Bu hafta'],['t','Umumiy']].map(([v,l])=>`<button type="button" role="tab" data-lgv="${v}" class="${k===v?'on':''}" aria-selected="${k===v}">${l}</button>`).join('')}</div>`:'';
  return `<h1 class="pgh">Reyting</h1>
  <p class="muted lgsub">${esc(p.student.type==='guest'?'Mehmonlar':p.student.group)} guruhi. ${fairOn(p)?'Kilometrlar faqat to‘g‘ri javoblar uchun beriladi.':'Kilometrlar Booster testlari va topshiriqlar uchun beriladi.'}${w?' Har dushanba yangi haftalik poyga boshlanadi.':''}</p>
  ${fairOn(p)?rulesBar():''}${lgTrack(R,k,w,tabs)}${lgMe(R,k,p,w)}${k==='w'?lgLast(R,w):''}${lgList(R,k)}
  ${fairOn(p)?'':xpOldHTML(p)}`}
/* the fair XP rules (Multi-Level, api v7, 30.11.2026): the same numbers as fair.ts on the server */
function xpRulesHTML(p){const r=p.rules||{};
  return `<div class="card xprule" id="xpRules"><b>Kilometrlar qanday yig‘iladi</b>
    <p>Kilometrlar (km) faqat <b>to‘g‘ri javoblar</b> uchun beriladi va faqat <b>birinchi urinish</b> hisoblanadi. Qayta ishlash — mashq qilish uchun, u kilometrlarni o‘zgartirmaydi. Oldin ular XP deb atalardi: 1 XP = 1 km.</p>
    <p><b>Mashq, grammatika, Listening booster:</b> bosqich kilometri × to‘g‘ri javoblar ulushi. ${passPc(p,0)} dan kam bo‘lsa — 0 km. Masalan, ${kmSh(p,10)} kilometrlik mashqda 8/10 → ${kmSh(p,8)} km, 4/10 → 0 km.</p>
    <p><b>Mock test:</b> ${r.mock>0?`har bir to‘g‘ri javob uchun ${r.mock} km, kamida ${passPc(p,1)} to‘g‘ri bo‘lsa. Masalan, ${MOCK_Q} savollik testda: 21 ta to‘g‘ri → ${r.mock*21} km, ${MOCK_Q} ta → ${r.mock*MOCK_Q} km, 10 ta → 0 km (kamida ${mockNeed(p,MOCK_Q)} ta kerak).`:`75 km × to‘g‘ri javoblar ulushi, kamida ${passPc(p,1)}. Masalan, 21/35 → 45 km, 10/35 → 0 km.`} Mock test vaqti tugamaguncha yakunlanmaydi.</p>
    <p><b>Reading Part 1 Booster:</b> o‘qishda 6 tadan kamida ${r.bpass||3} ta to‘g‘ri bo‘lsa ${bxp(p,r.bpass||3)}–${bxp(p,6)} km, kam bo‘lsa 0 km.</p>
    ${v9(p)?`<p><b>Dars, so‘z ro‘yxati va izohlar:</b> km berilmaydi. O‘qib chiqib “Bajardim” desangiz, keyingi bosqich ochiladi.</p>
    <p><b>Yozish topshirig‘i:</b> km birinchi AI tekshiruvi bahosiga qarab: bosqich kilometri × AI bahosi / ${aiOf(p)}, kamida ${aiPass(p)}/${aiOf(p)}. AI tekshiruvisiz — 0 km.</p>
    ${r.real?`<p><b>Bo‘sh urinish:</b> savollarning yarmidan kamiga javob berilgan urinish hisoblanmaydi — km bermaydi, birinchi urinish ham bo‘lmaydi va unda to‘g‘ri javoblar ko‘rsatilmaydi. Masalan, mock testni ochib, javob bermay vaqti tugasa, keyingi to‘liq urinishingiz birinchi urinish bo‘ladi. Tez ishlash uchun km kamaymaydi.</p>`:''}`
    :`<p><b>Dars, so‘zlar va yozish bosqichlari:</b> o‘qib yoki yozib “Bajardim” desangiz — belgilangan km.</p>`}
    ${hwOn(p)?`<p><b>Vazifalar:</b> ustoz muddat bilan beradi. Muddatida bajarsangiz — ${hwPrize(p)?'vazifada ko‘rsatilgan km qo‘shiladi (xarita bosqichlari o‘z km’ini ham beradi)':'odatdagi km (xarita bosqichlari o‘z km’ini beradi, yozma vazifada — ustoz belgilagan km)'}. Bajarilmasa — vazifa km’ining ${hwPen(p)} baravari ayriladi; muddatdan keyin ${hwBack(p)} kun ichida bajarsangiz, jarimaning yarmi qaytadi. Ustoz uzrli deb belgilasa — km berilmaydi ham, olinmaydi ham.${hwPrize(p)?` <b>AI Speaking vazifasi:</b> vazifa berilgandan keyin 4 qismning hammasi (1.1, 1.2, 2, 3) AI bilan tekshirilsa bajarilgan bo‘ladi, har bir qismda kamida ${SPEAK_W} ta so‘z eshitilishi kerak — eng osoni “To‘liq mock imtihon”.`:''}</p>
    <p><b>Qarz:</b> km 0 dan pastga tushmaydi: qolgani “qarz” bo‘ladi va yangi km avval qarzni to‘laydi. Hafta poygasi har dushanba yangidan boshlanadi.</p>`:''}
    <p><b>Ketma-ket kirgan kunlar uchun sovg‘a:</b> ${GIFTS.map(g=>g[0]+' kun +'+g[1]).join(', ')} km — har biri faqat bir marta.</p>
    <p class="muted">Oldingi natijalar ham shu qoidalar bilan qayta hisoblangan.</p></div>`}

/* 04.12.2026 (his "the rules in the Reyting are so much ... need to be brief ... a small bar ... a pop up and the background is blurred"):
   the Reyting (Multi-Level) shows a bar; it opens the rules in a few short lines (the same numbers as fair.ts). The details of each kind of
   test stay in the pop-up of its map step ("Ochish" / "Boshlash"), which every student sees before a test */
const rulesBar=()=>`<button type="button" class="card dxato lgrb" id="lgRules"><span class="dx-ic" aria-hidden="true">📋</span><span class="dx-t"><b>Reyting qoidalari</b><small>Kilometrlar qanday yig‘iladi — qisqa qilib</small></span><span class="dx-go"><span>Ochish</span><i aria-hidden="true">→</i></span></button>`;
function rulesPop(p){const r=p.rules||{},L=[
    ['✅','Km faqat <b>to‘g‘ri javoblar</b> uchun beriladi va faqat <b>birinchi urinish</b> hisoblanadi.'],
    ['🔁','Qayta ishlash — mashq uchun: km o‘zgarmaydi.'],
    ['📝',`Mashq, grammatika, Listening booster: kamida <b>${passPc(p,0)}</b> to‘g‘ri bo‘lsa km olasiz.`],
    ['🎯',r.mock>0?`Mock test: har bir to‘g‘ri javob — <b>${r.mock} km</b> (kamida ${passPc(p,1)} to‘g‘ri bo‘lsa).`:`Mock test: to‘g‘ri javoblarga qarab 75 km gacha (kamida ${passPc(p,1)} to‘g‘ri bo‘lsa).`],
    ...(v9(p)?[['📖','Dars, so‘z ro‘yxati va izohlar: km berilmaydi.'],['✍️',`Yozish: km AI bahosiga qarab (kamida ${aiPass(p)}/${aiOf(p)}).`]]:[]),
    ...(r.real?[['⏳','Savollarning yarmidan kamiga javob berilgan urinish hisoblanmaydi.']]:[]),
    ...(hwOn(p)?[['📌',`Vazifa muddatida bajarilmasa — vazifa km’ining ${hwPen(p)} baravari ayriladi.`]]:[]),
    ['🔥',`Ketma-ket kirgan kunlar uchun sovg‘a (bir marta): ${GIFTS.map(g=>g[0]+' kun +'+g[1]).join(', ')} km.`],
    ['🏁','Hafta poygasi har dushanba yangidan boshlanadi.']];
  modal(`<h3 class="rp-h">📋 Reyting qoidalari</h3><ul class="rp-l">${L.map(([i,t])=>`<li><span aria-hidden="true">${i}</span><p>${t}</p></li>`).join('')}</ul>
    <p class="muted rp-n">Har bir testning qisqa qoidasi uni ochishdan oldin ham ko‘rsatiladi.</p>`,[{t:'Tushunarli',cls:'red'}]);
  const bg=[...document.querySelectorAll('.modal-bg')].pop();if(bg)bg.classList.add('mblur','mtall','mrules')}


/* ================= PROFILE (Multi-Level, 25.11.2026): avatar + frame, days in a row, gifts, graphs ================= */
/* 06.12.2026: helpers the Profil 2.0 code uses (copied from Multi-Level): today in Tashkent, this week's race rows */
const xsOf=(p,k,full)=>{const v=p&&p.xs&&p.xs[k];return v?v[0]:full};
const qarzOf=p=>Math.max(0,+(((p&&p.rules&&p.rules.hw&&p.xp)||{}).Q)||0);   /* 06.12.2026: the km rules' debt (homework only) */
const fairOn=p=>!!(p&&p.rules&&p.rules.fair);
const passPc=(p,ex)=>{const x=(((p&&p.rules)||{}).pass||[[1,2],[3,10]])[ex?1:0];return Math.round(x[0]/x[1]*100)+'%'};   /* the least share of right answers that gives XP */
const v9=p=>fairOn(p)&&p.rules.none===0;
const shOf=p=>{const s=fairOn(p)&&p.rules.share;return Array.isArray(s)&&s[1]>0?s:[1,1]};
const kmSh=(p,x)=>{const s=shOf(p);return Math.round((+x||0)*s[0]/s[1])};
const halfOn=p=>{const s=shOf(p);return s[0]!==s[1]};
const mockOn=p=>fairOn(p)&&p.rules.mock>0;
const mockNeed=(p,q)=>{const x=(((p&&p.rules)||{}).pass||[[1,2],[3,10]])[1];return Math.ceil(q*x[0]/x[1])};   /* right answers needed for km */
const aiOf=p=>(p.rules||{}).aiOf||75,aiPass=p=>{const ps=((p.rules||{}).pass||[[1,2]])[0];return Math.ceil(aiOf(p)*ps[0]/ps[1])};
function lastAct(p,aid){let t=0;const pt=p.pat||{};for(const k in pt)if(k.split(':')[0]===aid&&pt[k]>t)t=pt[k];
  (p.res||[]).forEach(r=>{if(r.a===aid&&r.at>t)t=r.at});
  if(aid===BOOSTER_AID)Object.values(((p.booster||{}).tests)||{}).forEach(x=>{const a=x&&x.res&&x.res.at;if(a>t)t=a});
  return t}
function nextOf(T,p){const open=T.filter(t=>!t.finished&&t.total);let best=null,bt=0;open.forEach(t=>{const a=lastAct(p,t.aid);if(a>bt){bt=a;best=t}});return best||open[0]||null}
const MOCK_Q=35;   /* = Multi-Level (fair.ts MOCK_Q): only for the rules text */
const hwOn=p=>false;   /* General English 3 has no homework tasks page: the rules do not list them */
const hwPen=p=>((((p&&p.rules)||{}).hw)||[2,3])[0],hwBack=p=>((((p&&p.rules)||{}).hw)||[2,3])[1];
const hwPrize=p=>!!((((p&&p.rules)||{}).hw)||[])[2],SPEAK_W=10,SPEAK_URL='mashq.html#speak';
function rulesSync(p){const g=p&&p.rules&&p.rules.gifts;if(Array.isArray(g))g.forEach(x=>{const f=GIFTS.find(y=>y[0]===x[0]);if(f)f[1]=x[1]})}
const AVS={fox:['🦊','#FFE3D1','Tulki'],lion:['🦁','#FFF0C2','Sher'],tiger:['🐯','#FFE6CC','Yo‘lbars'],panda:['🐼','#E6E9EF','Panda'],koala:['🐨','#E3E8F0','Koala'],owl:['🦉','#EFE2D3','Boyqush'],
  dolphin:['🐬','#DCEBFF','Delfin'],eagle:['🦅','#EDE3D8','Burgut'],wolf:['🐺','#E2E5EA','Bo‘ri'],bear:['🐻','#F1E1D3','Ayiq'],cat:['🐱','#FBE3EE','Mushuk'],penguin:['🐧','#DDF2FB','Pingvin'],
  butterfly:['🦋','#EADFFF','Kapalak',3],dragon:['🐉','#DDF5E4','Ajdar',7],unicorn:['🦄','#FBE0F1','Yagona shox',14],rocket:['🚀','#DCE6FF','Raketa',30],star:['🌟','#FFF1C9','Yulduz',60]};
/* Profil 2.0: Multi-Level's 7 new free pictures and 13 rank pictures; every picture is drawn from img/av/<key>.webp (Fluent 3D, MIT) and
   its emoji is the fallback when the file cannot load. General English 3 keeps its 17 */
if(!G3P)Object.assign(AVS,{dog:['🐶','#F6E7D8','Kuchukcha'],rabbit:['🐰','#F3E8F5','Quyon'],monkey:['🐵','#F2E3D3','Maymun'],raccoon:['🦝','#E4E6EC','Yenot'],
  otter:['🦦','#EADFD3','Suvsar'],frog:['🐸','#E2F5DC','Qurbaqa'],hedgehog:['🦔','#EFE6DA','Tipratikan'],
  chick:['🐣','#FFF4CC','Jo‘ja'],turtle:['🐢','#DFF3E4','Toshbaqa'],camel:['🐫','#F5E9D6','Tuya'],parrot:['🦜','#DDF5E8','To‘tiqush'],leopard:['🐆','#FCEBD2','Qoplon'],
  shark:['🦈','#DCEEFB','Akula'],trex:['🦖','#E3F3D8','Tiranozavr'],whale:['🐳','#D9EEFF','Kit'],peacock:['🦚','#DDF3F1','Tovus'],comet:['☄️','#E6E3FF','Kometa'],
  planet:['🪐','#F3E6FF','Sayyora'],galaxy:['🌌','#1E1B4B','Somon yo‘li'],crown:['👑','#FFF1C2','Toj']});
/* [days in a row, XP given once, gift avatar, badge name] — the server counts the same (GIFTS in core.ts) */
const GIFTS=[[3,5,'butterfly','Uchqun'],[7,10,'dragon','Bir hafta'],[14,15,'unicorn','Ikki hafta'],[30,20,'rocket','Bir oy'],[60,30,'star','Ikki oy']];
const FRAMES=['Oddiy ramka','Moviy ramka','Yashil chaqmoq','Olovli ramka','Olmos ramka','Oltin toj'];
const lvIdx=x=>{let i=0;while(i<LVS.length-1&&(x||0)>=LVS[i+1][0])i++;return i};
/* the frame a student shows: Multi-Level = the frame they picked (f, a frame key) or Avto ('' = the frame of the rank their XP give);
   General English 3 = its level's number, as before. Earned stays earned: the server keeps a picked frame even when XP fall */
const frOf=(f,t)=>G3P?lvIdx(t):typeof f==='string'&&RKI[f]!=null?f:RKX[lvIdx(t)][0];
const frName=k=>RKX[RKI[k]!=null?RKI[k]:0][1];
/* a student's own photo, by its random code (never a sign-in token or a key in a picture's address) */
const phSrc=c=>CLOUD_URL+'?action=photo&c='+encodeURIComponent(c);
/* avatar + frame. Multi-Level: fr = a frame key (frOf), the picture from img/av/<key>.webp or the approved photo by its code (ph);
   General English 3: fr = its level's number and the emoji, exactly as before */
function avHTML(av,name,fr,cls,ph){
  if(G3P){const a=AVS[av];
    return `<span class="avf fr${fr==null?'x':fr} ${cls?'z'+cls:''}" aria-hidden="true"><span class="avi${a?' em':''}" ${a?`style="background:${a[1]}"`:''}>${a?a[0]:esc(initials(name))}</span></span>`}
  const a=typeof av==='string'&&Object.prototype.hasOwnProperty.call(AVS,av)?AVS[av]:null,k=typeof fr==='string'&&RKI[fr]!=null?fr:'oddiy',p=av==='photo'&&ph?String(ph):'';
  const pic=p?`<img class="avph" src="${esc(phSrc(p))}" alt="" loading="lazy" decoding="async" data-i="${esc(initials(name))}">`
    :a?`<img class="avim" src="img/av/${av}.webp" alt="" decoding="async" data-e="${a[0]}">`:esc(initials(name));
  return `<span class="avf f-${k} ${cls?'z'+cls:''}" aria-hidden="true">${k==='afsona'||k==='galaktika'?'<i class="spark"></i>':''}<span class="avi${a?' em':''}${p?' ph':''}" ${a?`style="background:${a[1]}"`:''}>${pic}</span></span>`}
/* a picture that cannot load (a very old phone, no internet): its emoji instead; a photo that cannot load: the initials */
document.addEventListener('error',e=>{const t=e.target;if(!t||t.tagName!=='IMG'||!t.parentNode||!t.parentNode.classList||!t.parentNode.classList.contains('avi'))return;
  const s=t.parentNode;if(t.classList.contains('avim'))s.textContent=t.dataset.e||'';else if(t.classList.contains('avph')){s.classList.remove('ph');s.textContent=t.dataset.i||''}},true);
/* a Multi-Level picture alone, as the picker draws it (02.12.2026: the streak gifts too); put in a .avi, a picture that cannot load shows its
   emoji (the handler above) */
const avImg=k=>`<img class="avim" src="img/av/${k}.webp" alt="" decoding="async" data-e="${AVS[k][0]}">`;
const dnum=d=>Math.round(Date.parse(d+'T00:00:00Z')/864e5);
const dstr=n=>new Date(n*864e5).toISOString().slice(0,10);
const WD=['Ya','Du','Se','Ch','Pa','Ju','Sh'];
const dmY=t=>{const d=new Date(t);return String(d.getDate()).padStart(2,'0')+'.'+String(d.getMonth()+1).padStart(2,'0')};
const agoUz=t=>{if(!t)return 'hech qachon';const d=(Date.now()-t)/60000;if(d<2)return 'hozirgina';if(d<60)return Math.round(d)+' daqiqa oldin';if(d<1440)return Math.round(d/60)+' soat oldin';const n=Math.round(d/1440);return n===1?'kecha':n+' kun oldin'};
const hm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
const durUz=s=>s==null?'':s<60?s+' soniya':Math.floor(s/60)+' daq'+(s%60&&s<600?' '+(s%60)+' s':'');
function actOf(p){const a=(p&&p.act)||{};return{cur:a.cur||0,best:a.best||0,total:a.total||0,today:!!a.today,days:a.days||[],gifts:a.gifts||[],now:a.now||new Date().toISOString().slice(0,10)}}
const pctOf=r=>r&&r.of?Math.round(r.ok/r.of*100):0;
const pcCls=p=>p>=80?'g':p>=50?'y':'r';
/* which skill a result belongs to: the map's banner, else the kind of material */
function skillOf(r,asg){if(!G3)return SKN[sk4(r,asg)]||'Mashqlar';   /* Multi-Level (28.11.2026): the four skills + Grammatika / Lug‘at, the same as "Tahlil" (Booster → Reading, a mock → its own skill) */
  if(r.k==='bx')return 'Booster';if(r.k==='exam')return 'Mock test';
  /* General English 3 units (g3u5a …): the exercise id says the skill (r1 Reading, v1/vb1 Lug‘at, g1 Grammatika, wg1 = Workbook g1 …) */
  if(/^g3u\d+[a-z]$/.test(r.d||'')){const k=String(r.x||'').replace(/^w(?=[a-z]\d)/,'').charAt(0);return {g:'Grammatika',v:'Lug‘at',p:'Talaffuz',l:'Listening',r:'Reading',x:'Gap tuzish',k:'Writing'}[k]||'Mashqlar'}
  if(r.k==='gr')return 'Grammatika';
  const a=r.a&&(asg||[]).find(x=>x.aid===r.a),c=a&&a.cover;
  if(c){if(/^(reading|rp3|rp2)$/.test(c))return 'Reading';if(/^(listening|lmock)$/.test(c))return 'Listening';if(c==='vocab')return 'Lug‘at';if(c==='grammar')return 'Grammatika';if(/^(wr1|wr2|writing)$/.test(c))return 'Writing'}
  const d=r.d||'';return /^gr/.test(d)?'Grammatika':/^voc|^v\d/.test(d)?'Lug‘at':/^l/.test(d)?'Listening':/^r/.test(d)?'Reading':'Mashqlar'}
/* a small line chart (SVG, no library): pts = [{l:label, v:value}] */
function lineChart(pts,o){o=o||{};const W=640,H=200,pl=34,pr=o.bands&&o.bands.length?46:14,pt=16,pb=28,n=pts.length;if(!n)return '';   /* level lines (B1 / B2 / C1): their labels sit in a right margin, so the score label never covers them (28.11.2026) */
  const min=o.min!=null?o.min:Math.min(...pts.map(p=>p.v)),max=o.max!=null?o.max:Math.max(1,...pts.map(p=>p.v));const sp=max-min||1;
  const X=i=>n===1?(pl+W-pr)/2:pl+i*(W-pl-pr)/(n-1),Y=v=>pt+(H-pt-pb)*(1-(v-min)/sp);
  const line=pts.map((p,i)=>`${i?'L':'M'}${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ');
  const area=`${line} L${X(n-1).toFixed(1)},${H-pb} L${X(0).toFixed(1)},${H-pb} Z`;const id='lg'+Math.random().toString(36).slice(2,7);
  const grid=(o.grid||[min,min+sp/2,max]).map(v=>`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" class="cgl"/><text x="${pl-6}" y="${Y(v)+4}" text-anchor="end" class="ctx">${Math.round(v)}${o.unit||''}</text>`).join('');
  const bands=(o.bands||[]).map(([v,l])=>`<line x1="${pl}" x2="${W-pr}" y1="${Y(v)}" y2="${Y(v)}" class="cbd"/><text x="${W-pr+7}" y="${Y(v)}" dy=".35em" text-anchor="start" class="cbl">${l}</text>`).join('');
  const step=Math.max(1,Math.ceil(n/8));
  const lbl=pts.map((p,i)=>i===n-1||(i%step===0&&n-1-i>=step)?`<text x="${X(i)}" y="${H-8}" text-anchor="middle" class="ctx">${esc(p.l)}</text>`:'').join('');
  const dots=pts.map((p,i)=>`<circle cx="${X(i)}" cy="${Y(p.v)}" r="${n>24?2.5:4}" class="cdot"><title>${esc(p.l)}: ${esc(p.t||Math.round(p.v)+(o.unit||''))}</title></circle>`).join('');
  const last=pts[n-1];
  return `<svg class="lchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label||'Grafik')}"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--cc)" stop-opacity=".32"/><stop offset="1" stop-color="var(--cc)" stop-opacity="0"/></linearGradient></defs>
    ${grid}${bands}<path d="${area}" fill="url(#${id})"/><path d="${line}" class="cln"/>${dots}${lbl}
    <text x="${Math.min(X(n-1),W-pr-4)}" y="${Math.max(12,Y(last.v)-10)}" text-anchor="end" class="cval">${esc(last.t||Math.round(last.v)+(o.unit||''))}</text></svg>`}
/* the XP line: every finished step and Booster test at its time, then today's total */
function xpLine(p){const ev=[];const A={};(p.assignments||[]).forEach(a=>A[a.aid]=a);
  Object.entries(p.pat||{}).forEach(([k,t])=>{const a=A[k.split(':')[0]];if(a&&t)ev.push([t,xsOf(p,k,a.xp)])});
  Object.entries(((p.booster||{}).tests)||{}).forEach(([k,x])=>{if(x&&x.kwt&&x.res&&x.res.at)ev.push([x.res.at,p.bs&&p.bs[k]?p.bs[k][0]:bxp(p,x.res.score)])});
  ev.sort((a,b)=>a[0]-b[0]);const by=new Map();let s=0;ev.forEach(([t,x])=>{s+=x;by.set(new Date(t).toDateString(),[t,s])});
  const pts=[...by.values()].slice(-20).map(([t,v])=>({l:dmY(t),v}));
  const T=(p.xp&&p.xp.T)||0;if(!pts.length||pts[pts.length-1].v!==T)pts.push({l:'bugun',v:T});return pts}
function heatHTML(days,now,weeks){const set=new Set(days),end=dnum(now),wd=new Date(now+'T12:00:00Z').getUTCDay(),last=end+(6-((wd+6)%7));
  const first=last-weeks*7+1;let cols='';
  for(let w=0;w<weeks;w++){let c='';for(let d=0;d<7;d++){const n=first+w*7+d,s=dstr(n);c+=`<i class="${n>end?'fu':set.has(s)?'on':''}" title="${s}"></i>`}cols+=`<span>${c}</span>`}
  return `<div class="heatw"><div class="heatl" aria-hidden="true"><span>Du</span><span></span><span>Ch</span><span></span><span>Ju</span><span></span><span>Ya</span></div><div class="heat" role="img" aria-label="Faol kunlar: ${set.size} kun">${cols}</div></div>
    <div class="heatk" aria-hidden="true"><i></i> kirmagan <i class="on"></i> platformaga kirgan</div>`}
function weekStrip(a){const end=dnum(a.now),set=new Set(a.days);let h='';
  for(let n=end-6;n<=end;n++){const s=dstr(n),wd=new Date(s+'T12:00:00Z').getUTCDay();h+=`<span class="wk ${set.has(s)?'on':''} ${n===end?'td':''}"><i>${set.has(s)?'🔥':n===end?'·':''}</i><small>${WD[wd]}</small></span>`}
  return `<div class="wks">${h}</div>`}
function profHTML(p){
  const s=p.student,a=actOf(p),x=p.xp||{T:0},li=lvIdx(x.T),lv=stLevel(x.T),rk=myRank(p),T=tracks(p);
  const R=(p.res||[]).slice().sort((q,w)=>q.at-w.at),nx=GIFTS.find(g=>a.best<g[0]);
  const all=T.reduce((q,t)=>q+t.total,0),dn=T.reduce((q,t)=>q+t.done,0);
  const avg=R.length?Math.round(R.reduce((q,r)=>q+pctOf(r),0)/R.length):null;
  const acc=R.slice(-20).map(r=>({l:dmY(r.at),v:pctOf(r),t:r.ok+'/'+r.of+' · '+pctOf(r)+'%'}));
  const ex=R.filter(r=>r.k==='exam'&&r.b!=null).map(r=>({l:dmY(r.at),v:r.b,t:r.b+' ball · '+(r.lv||'')}));
  const sk={};R.forEach(r=>{const k=skillOf(r,p.assignments);(sk[k]=sk[k]||[]).push(pctOf(r))});
  const skills=Object.entries(sk).map(([k,v])=>[k,Math.round(v.reduce((q,w)=>q+w,0)/v.length),v.length]).sort((q,w)=>w[2]-q[2]);
  const xl=xpLine(p);
  return `${G3P?`<section class="pfh">
    <button class="pfav" id="pfAv" aria-label="Rasmni almashtirish">${avHTML(p.av,s.name,frOf(p.fr,x.T),'xl',p.ph&&p.ph.c)}<span class="pfed">✎</span></button>
    <div class="pfn"><h1>${esc(s.name)}</h1><div class="st-meta">${s.type==='guest'?'<span>Mehmon</span>':`<span>ID ${esc(s.id)}</span><span>${esc(s.group)}</span>`}</div>
      <div class="pfb"><span class="pflv">${lv.ic} ${esc(lv.n)}</span><span class="pffr">${esc(G3P?FRAMES[li]:frName(frOf(p.fr,x.T)))}</span></div></div>
    <div class="pfx"><b>${x.T}</b><small>${XU}${qarzOf(p)?' · qarz '+qarzOf(p):''}</small></div>
  </section>`:pf2Top(p)}
  <section class="card pfs">
    <div class="pfsh"><div class="flame ${a.cur?'on':''}">🔥<b>${a.cur}</b></div>
      <div><h2>${a.cur?a.cur+' kun ketma-ket':'Seriya hali yo‘q'}</h2><p class="muted">${a.today?'Bugun kirdingiz ✓ Ertaga ham kiring — seriya uzilmasin!':a.cur?'Bugun ham kiring — seriya uzilmasin!':'Har kuni platformaga kiring: 3 kunda birinchi sovg‘a!'}</p>
        <div class="pfst2"><span>🏅 Eng uzun: <b>${a.best} kun</b></span><span>📅 Jami: <b>${a.total} kun</b></span></div></div></div>
    ${weekStrip(a)}
    ${nx?`<div class="pfnx"><div><b>🎁 Keyingi sovg‘a: ${nx[0]} kun ketma-ket</b><small>${G3P?AVS[nx[2]][0]:`<span class="avi em gin">${avImg(nx[2])}</span>`} ${esc(AVS[nx[2]][2])} avatari + ${nx[1]} ${XU} · yana ${Math.max(1,nx[0]-a.cur)} kun</small></div><div class="lvbar"><b style="width:${Math.min(100,Math.round(a.cur/nx[0]*100))}%"></b></div></div>`:'<div class="pfnx"><b>🏆 Barcha sovg‘alarni oldingiz! Siz haqiqiy chempionsiz.</b></div>'}
  </section>
  <h2 class="sech">Sovg‘alar</h2>
  <div class="gifts">${GIFTS.map(g=>{const got=a.best>=g[0],av=AVS[g[2]];return `<div class="gift ${got?'got':''}"><div class="gbx${G3P?'':' gpic'}">${!got?'🎁':G3P?av[0]:`<span class="avi em">${avImg(g[2])}</span>`}</div><b>${g[0]} kun</b><small>${got?esc(av[2])+' · +'+g[1]+' '+XU:'+'+g[1]+' '+XU+' · avatar'}</small><span class="gtag">${got?'✓ Olindi':a.cur?Math.min(a.cur,g[0])+'/'+g[0]:'🔒'}</span></div>`}).join('')}</div>
  <p class="muted gnote">${G3?'Sovg‘a km':'Sovg‘a kilometrlari'} har bir sovg‘a uchun faqat bir marta beriladi — hammaga adolatli.</p>
  <h2 class="sech">Natijalarim</h2>
  <div class="pft">
    <div class="card"><b>${rk?rk.me.r+'<small>-o‘rin</small>':'–'}</b><span>${s.type==='guest'?'mehmonlar':esc(s.group)} guruhida</span></div>
    <div class="card"><b>${dn}<small>/${all}</small></b><span>bosqich bajarildi</span></div>
    <div class="card"><b>${R.length}</b><span>tekshirilgan mashq</span></div>
    <div class="card"><b>${avg==null?'–':avg+'<small>%</small>'}</b><span>o‘rtacha natija</span></div>
  </div>
  <div class="card pfc"><h3>Mashqlardagi natijalar <small>oxirgi ${acc.length} ta, foizda</small></h3>
    ${acc.length?`<div class="cwrap" style="--cc:#E3101F">${lineChart(acc,{min:0,max:100,unit:'%',grid:[0,50,100],label:'Mashqlardagi natijalar'})}</div>`:'<p class="muted empty">Mashq bajarib, “Javoblarni tekshirish”ni bossangiz, natijangiz shu yerda chiziq bo‘lib chiqadi.</p>'}</div>
  <div class="card pfc"><h3>${G3?'km o‘sishi':'Bosib o‘tilgan masofa'}</h3>${xl.length>1?`<div class="cwrap" style="--cc:#2457D6">${lineChart(xl,{min:0,label:G3?'km o‘sishi':'Bosib o‘tilgan masofa'})}</div>`:`<p class="muted empty">${G3?'km to‘plaganingiz':'Kilometr yig‘ganingiz'} sari bu chiziq yuqoriga ko‘tariladi.</p>`}</div>
  ${ex.length?`<div class="card pfc"><h3>Mock testlar <small>ball, 75 dan</small></h3><div class="cwrap" style="--cc:#159947">${lineChart(ex,{min:0,max:75,grid:[0,38,75],bands:[[38,'B1'],[51,'B2'],[65,'C1']],label:'Mock testlar'})}</div></div>`:''}
  ${skills.length?`<div class="card pfc"><h3>Ko‘nikmalar <small>o‘rtacha foiz</small></h3><div class="skl">${skills.map(([k,v,n])=>`<div class="skr"><span>${esc(k)}<small>${n} ta</small></span><div class="skb"><b class="${pcCls(v)}" style="width:${Math.max(3,v)}%"></b></div><em>${v}%</em></div>`).join('')}</div></div>`:''}
  <div class="card pfc"><h3>Faollik kalendari <small>oxirgi 12 hafta</small></h3>${heatHTML(a.days,a.now,12)}</div>
  ${G3P?`<h2 class="sech">Ramkalar — qanday almashadi?</h2>
  <div class="card frl"><p class="muted">Ramkangiz ${G3?'km darajangizga':'kilometrlaringizga'} qarab <b>o‘zi almashadi</b>. ${G3?'km':'Kilometrlar'} — ${G3?'':'Booster testlari, '}topshiriq bosqichlari va kunlik seriya sovg‘alari uchun beriladi.</p>
    <div class="frs">${LVS.map((l,i)=>`<div class="fr ${i===li?'on':i<li?'pass':''}">${avHTML(p.av,s.name,G3?i:RKX[i][0],'md',p.ph&&p.ph.c)}<b>${l[1]} ${esc(l[2])}</b><small>${l[0]} ${XU}${i===li?' · siz shu yerdasiz':i<li?' · ✓':' · yana '+(l[0]-x.T)+' '+XU}</small><span>${esc(G3?FRAMES[i]:RKX[i][1])}</span></div>`).join('')}</div></div>`:ladSec(p)}
  ${R.length?`<h2 class="sech">So‘nggi natijalar</h2><div class="card rlist">${R.slice(-10).reverse().map(r=>`<div class="rrow"><span class="rsc ${pcCls(pctOf(r))}">${r.k==='exam'&&r.b!=null?r.b:r.ok+'/'+r.of}</span><span class="rtx"><b>${esc(r.ti||'Mashq')}</b><small>${dmY(r.at)} ${hm(r.at)}${r.sec?' · '+durUz(r.sec):''}${r.k==='exam'&&r.lv?' · '+esc(r.lv):''}</small></span><em>${pctOf(r)}%</em></div>`).join('')}</div>`:''}
  ${fxHTML()}`;
}
/* "Ovoz va tebranish" (26.11.2026): this device's FEEL settings, also used by the exercise and grammar pages */
function fxHTML(){const row=(id,on,t,d)=>`<label class="fxrow" data-press><span class="fxt"><b>${t}</b><small>${d}</small></span><input type="checkbox" class="fxsw" role="switch" id="${id}"${on?' checked':''}></label>`;
  return `<h2 class="sech">Ovoz va tebranish</h2><div class="card fxset">${row('fxSnd',FEEL.get('snd'),'🔊 Ovozlar','Tanlash, to‘g‘ri va xato javob, yutuqlar ovozi')}${FEEL.canHaptic()?row('fxHap',FEEL.get('hap'),'📳 Tebranish','Tugma bosilganda telefon yengil tebranadi'):''}</div>`}
function bindFx(){const s=$('#fxSnd'),h=$('#fxHap');
  if(s)s.onchange=()=>{FEEL.set('snd',s.checked);if(s.checked)FEEL.sound('pop')};
  if(h)h.onchange=()=>{FEEL.set('hap',h.checked);if(h.checked)FEEL.haptic('success')}}
function bindProf(){const b=$('#pfAv');if(b)b.onclick=avPick;
  if(!G3P){const r=$('#pfRasm'),f=$('#pfRamka'),sh=$('#pfShare');if(r)r.onclick=avPick;if(f)f.onclick=frPick;if(sh)sh.onclick=()=>{sfx('tap');shareCard()};
    const mq=$('#pfMaq');if(mq)mq.onclick=()=>{if(window.EdunestIntro)EdunestIntro.play({mode:'show'})};   /* 15.12.2026: EDUNEST opening scene, Maqtanish */
    document.querySelectorAll('.lrk[data-rk]').forEach(li=>{const open=()=>lrkOpen(+li.dataset.rk);li.onclick=open;li.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}}})}
  bindFx()}
function avPickG3(){const a=actOf(P),cur=P.av||'';
  const cell=(k,v)=>{const lock=v[3]&&a.best<v[3];return `<button class="avc ${k===cur?'on':''} ${lock?'lock':''}" data-av="${k}" ${lock?'aria-disabled="true"':''} aria-label="${esc(v[2])}"><span class="avi em" style="background:${v[1]}">${v[0]}</span><small>${lock?'🔒 '+v[3]+' kun':esc(v[2])}</small></button>`};
  modal(`<h3>Rasmingizni tanlang</h3><p class="muted" style="margin:4px 0 10px">Maxsus rasmlar ketma-ket kirgan kunlar uchun sovg‘a bo‘lib ochiladi.</p>
    <div class="avg">${Object.entries(AVS).filter(([,v])=>!v[3]).map(([k,v])=>cell(k,v)).join('')}</div>
    <h4 class="avh">🎁 Sovg‘a rasmlar</h4><div class="avg">${Object.entries(AVS).filter(([,v])=>v[3]).map(([k,v])=>cell(k,v)).join('')}</div>
    <button class="btn ghost block" data-av="" style="margin-top:10px">Bosh harflar (${esc(initials(P.student.name))})</button>`,[{t:'Yopish'}]);
  document.querySelectorAll('.modal-bg [data-av]').forEach(b=>b.onclick=async()=>{const k=b.dataset.av,v=AVS[k];
    if(v&&v[3]&&a.best<v[3]){sfx('lock');toast(`Bu rasm ${v[3]} kun ketma-ket kirsangiz ochiladi`);return}
    sfx('tap');const old=P.av;P.av=k;store(ST+'p:'+U.id,JSON.stringify(P));closeModals();drawMe();
    try{const j=await cpost({action:'setAv',id:U.id,t:U.t,av:k});if(!j||!j.ok)throw 0;toast('Rasm saqlandi')}catch(e){P.av=old;store(ST+'p:'+U.id,JSON.stringify(P));drawMe();toast('Saqlanmadi. Internetni tekshiring.')}})}
/* ================= PROFIL 2.0 (02.12.2026, design docs/superpowers/specs/2026-12-02-ml-profile-2-design.md §5-§9): Multi-Level ======== */
/* the colours of each rank: the profile top's tint, the rank chip's background and ink (from the approved mockup) */
const RKC=[['#EEF1F6','#E7EAF0','#5A6378'],['#EEF2F7','#E5EAF1','#475569'],['#E8EEFC','#E8EEFC','#2457D6'],['#DDF7F2','#D5F5EF','#0F766E'],['#E6F6EC','#E6F6EC','#13803D'],
  ['#FFE4DC','#FFE4DC','#C2410C'],['#FFEDD5','#FFEEDD','#C2410C'],['#DBEAFE','#DBEAFE','#1E40AF'],['#F1EAFE','#F1EAFE','#6D28D9'],['#FFF3D1','#FFF3D1','#A16207'],
  ['#E2E8F0','#E2E8F0','#334155'],['#F5E8FF','#F5E8FF','#7E22CE'],['#E0E7FF','#E0E7FF','#3730A3'],['#EDE9FE','#EDE9FE','#5B21B6']];
/* the profile top (mockup part 1): the picture in its frame, name, ID, group, rank, XP, the way to the next rank, Rasm / Ramka / Ulashish
   and the chips (days in a row, this week's race place when the week numbers exist, the gifts got) */
function pf2Top(p){const s=p.student,x=p.xp||{T:0},a=actOf(p),li=lvIdx(x.T),r=RK14[li],n=RK14[li+1],f=frOf(p.fr,x.T),q=qarzOf(p),c=RKC[li];
  const pct=n?Math.max(0,Math.min(100,Math.round((x.T-r[0])/(n[0]-r[0])*100))):100;
  const wk=lgWeek(p),me=wk?lgRank(p.board||[],'w').find(z=>z.me):null,gifts=GIFTS.filter(g=>a.best>=g[0]).length;
  return `<section class="pf2" style="--rk1:${c[0]};--rk4:${c[2]}40">
    <div class="pf2-row"><button class="pfav" id="pfAv" aria-label="Rasmni almashtirish">${avHTML(p.av,s.name,f,'xl',p.ph&&p.ph.c)}<span class="pfed">✎</span></button>
      <div class="pf2-id"><h1>${esc(s.name)}</h1><div class="pf2-meta">${s.type==='guest'?'<span>Mehmon</span>':`<span>ID ${esc(s.id)}</span><span>${esc(s.group)}</span>`}</div>
        <span class="rkchip" style="--rk2:${c[1]};--rk3:${c[2]}">${r[1]} ${esc(r[2])}</span></div></div>
    <div class="pf2-km"><b>${x.T}<small>km</small></b><span>${q?'qarz '+q+' km · ':''}Ramka: ${esc(frName(f))}</span></div>
    <div class="pf2-bar" role="img" aria-label="Keyingi darajagacha ${pct}%"><b style="width:${pct}%"></b></div>
    <p class="pf2-nx">${n?`Keyingi daraja: <b>${n[1]} ${esc(n[2])}</b> · yana <b>${n[0]-x.T} km</b>`:'<b>🌌 Eng yuqori daraja!</b> Siz — Koinot chempioni.'}</p>
    <div class="pf2-acts"><button type="button" id="pfRasm"><span aria-hidden="true">🖼️</span>Rasm</button><button type="button" id="pfRamka"><span aria-hidden="true">⭕</span>Ramka</button><button type="button" class="pri" id="pfShare"><span aria-hidden="true">📤</span>Ulashish</button><button type="button" id="pfMaq"><span aria-hidden="true">✨</span>Maqtanish</button></div>
    <div class="pf2-chips"><span>🔥 ${a.cur} kun ketma-ket</span>${me&&me.p?`<span>🏁 Hafta poygasi: ${me.p}-o‘rin</span>`:''}<span>🎁 ${gifts} ta sovg‘a</span></div></section>`}
/* the 14 ranks (mockup part 2): each in its own frame with the student's picture, its XP, frame and rank picture, and where the student
   is: ✓ o‘tilgan / ● siz shu yerdasiz / 🔒 yana N XP. A row opens a big preview */
function ladHTML(p){const x=p.xp||{T:0},li=lvIdx(x.T),s=p.student,ph=p.ph&&p.ph.c;
  return `<ol class="lad">${RK14.map((r,i)=>{const st=i<li?'pass':i===li?'here':'lock',k=RKX[i][2];
    return `<li class="lrk ${st}" data-rk="${i}" tabindex="0" role="button" aria-label="${esc(r[2])}, ${r[0]} km">${avHTML(p.av,s.name,RKX[i][0],'md',ph)}<span class="lrk-t"><b>${r[1]} ${esc(r[2])}</b><small>${r[0]} km · ${esc(RKX[i][1])}</small><span class="lrk-s">${st==='pass'?'✓ o‘tilgan':st==='here'?'● siz shu yerdasiz':'🔒 yana '+(r[0]-x.T)+' km'}</span></span>${k?`<span class="lrk-g"><span class="avi em" style="background:${AVS[k][1]}"><img class="avim" src="img/av/${k}.webp" alt="" decoding="async" data-e="${AVS[k][0]}"></span>${esc(AVS[k][2])}${i===4&&s.type!=='guest'?'<br>+ 📷 o‘z rasmi':''}</span>`:'<span class="lrk-g">—</span>'}</li>`}).join('')}</ol>`}
const ladSec=p=>`<h2 class="sech">Darajalar va ramkalar</h2><div class="card lad-c">${ladHTML(p)}</div>`;
function lrkOpen(i){const r=RK14[i],k=RKX[i][2];
  modal(`<div class="lrk-big">${avHTML(P.av,P.student.name,RKX[i][0],'xl',P.ph&&P.ph.c)}<h3>${r[1]} ${esc(r[2])}</h3><p class="muted">${r[0]} km · ${esc(RKX[i][1])}${k?' · rasm: '+esc(AVS[k][2]):''}</p></div>`,[{t:'Yopish'}])}
/* the 20 new pictures carry "YANGI" for 14 days from the first time this student opens the picker on this phone (ST+'avnew:'+id) */
const AVNEW=FREE_NEW.concat(RKX.map(r=>r[2]).filter(Boolean));
function avNew(){const k=ST+'avnew:'+U.id;let t=+store(k)||0;if(!t){t=Date.now();store(k,String(t))}return Date.now()-t<14*864e5}
/* the own photo (design §8): Multi-Level students only (not guests, not General English 3), from ⚡ Faol o‘quvchi (150 km; the server
   checks it too). The card in the picker says where the photo is: locked · upload · ⏳ waiting for the Ustoz · ✓ approved · not accepted.
   The page makes a 256x256 square from the middle of the picture (WebP 0.8, or JPEG when the browser cannot make WebP); drawing it anew
   also drops the file's hidden data (place, camera). Classmates see a photo only after the Ustoz approves it */
const PH_KM=150,PH_MAX=80000;
function phCardHTML(p){
  if(G3P||!p||!p.student||p.student.type==='guest')return '';
  const km=(p.xp||{}).T||0,ph=p.ph||{},c=ph.c||'',n=ph.n||'',st=ph.st||'',can=km>=PH_KM,nm=esc(initials(p.student.name));
  if(!can&&!c&&!n)return `<div class="phc lock"><h4 class="avh">📷 O‘z rasmingiz</h4><p>⚡ Faol o‘quvchi (${PH_KM} km) darajasidan ochiladi · yana <b>${PH_KM-km} km</b></p></div>`;
  const line=st==='wait'&&n?`<p class="phst">⏳ Ustoz tekshiryapti${c?'. Hozircha eski rasmingiz ko‘rinadi.':''}</p>`
    :st==='no'?'<p class="phst no">Ustoz bu rasmni qabul qilmadi. Boshqasini yuklashingiz mumkin.</p>'
    :c?`<p class="phst ok">✓ Tasdiqlandi</p><p>${p.av==='photo'?'Sinfdoshlaringiz endi rasmingizni ko‘radi.':'Uni taqish uchun «📷 O‘z rasmim»ni tanlang.'}</p>`:'<p>O‘z rasmingizni yuklang. Ustoz tasdiqlagach, sinfdoshlaringiz ham ko‘radi.</p>';
  return `<div class="phc"><h4 class="avh">📷 O‘z rasmingiz</h4><div class="phc-r">${c?`<button class="avc ${p.av==='photo'?'on':''}" data-av="photo" aria-label="O‘z rasmim"><span class="avi ph"><img class="avph" src="${esc(phSrc(c))}" alt="" decoding="async" data-i="${nm}"></span><small>📷 O‘z rasmim</small></button>`:''}${st==='wait'&&n?`<span class="phwait"><span class="avi ph"><img class="avph" src="${esc(phSrc(n))}" alt="" decoding="async" data-i="${nm}"></span><small>Yangi rasm</small></span>`:''}
    <div class="phc-t">${line}<div class="phc-b">${can?`<button type="button" class="btn ${c||n?'ghost':'red'}" id="phPick">📷 ${c||n?'Boshqa rasm yuklash':'Rasm yuklash'}</button>`:''}${c||n?'<button type="button" class="btn ghost" id="phDel">Olib tashlash</button>':''}</div></div></div>${can?'<input type="file" accept="image/*" id="phIn" hidden>':''}</div>`}
/* a picked file -> a 256x256 data URL (null = not a picture this browser can open). A phone photo taken sideways comes out upright: the
   browser turns it by its EXIF mark ('from-image'); a browser that does not know 'from-image' refuses it, and the <img> way below turns it */
async function phMake(f){let src=null,w=0,h=0,u='';
  try{if(window.createImageBitmap){src=await createImageBitmap(f,{imageOrientation:'from-image'});w=src.width;h=src.height}}catch(e){src=null}
  if(!src){try{u=URL.createObjectURL(f);src=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=u});w=src.naturalWidth;h=src.naturalHeight}catch(e){src=null}}
  try{if(!src||!w||!h)return null;
    const s=Math.min(w,h),cv=document.createElement('canvas');cv.width=cv.height=256;const x=cv.getContext('2d');
    x.fillStyle='#fff';x.fillRect(0,0,256,256);x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(src,(w-s)/2,(h-s)/2,s,s,0,0,256,256);
    let d=cv.toDataURL('image/webp',.8);
    if(/^data:image\/webp;/.test(d)){if(d.length>PH_MAX)d=cv.toDataURL('image/webp',.5)}
    else for(const q of [.85,.7,.55,.4]){d=cv.toDataURL('image/jpeg',q);if(d.length<=PH_MAX)break}
    return /^data:image\/(webp|jpeg);base64,/.test(d)&&d.length<=PH_MAX?d:null}
  catch(e){return null}
  finally{try{if(src&&src.close)src.close()}catch(e){}if(u)URL.revokeObjectURL(u)}}
const phErr=j=>!j?'Yuborilmadi. Internetni tekshiring.':j.error==='limit'?'Bugun 5 marta yukladingiz. Ertaga yana urinib ko‘ring.'
  :j.error==='locked'?`O‘z rasm ⚡ Faol o‘quvchi (${PH_KM} km) darajasidan ochiladi.`:j.error==='bad'?'Bu rasmni yuborib bo‘lmadi. Boshqa rasm tanlang.'
  :'Rasm yuklash hozircha ishlamayapti. Keyinroq urinib ko‘ring.';
/* the preview: the picture as classmates will see it (round, in the student's frame), "Boshqa rasm" / "Yuborish" */
async function phUpload(f){const d=await phMake(f);
  if(!d){sfx('lock');toast('Bu rasmni ochib bo‘lmadi. Boshqa rasm tanlang.');return}
  const fr=frOf(P.fr,(P.xp||{}).T||0);
  modal(`<h3>Rasmingiz shunday ko‘rinadi</h3><div class="phprev"><span class="avf f-${fr} zxl" aria-hidden="true">${fr==='afsona'||fr==='galaktika'?'<i class="spark"></i>':''}<span class="avi ph"><img class="avph" src="${d}" alt=""></span></span></div>
    <p class="muted phnote">Ustoz tasdiqlagach, sinfdoshlaringiz ham ko‘radi.</p><input type="file" accept="image/*" id="phIn2" hidden>`,
    [{t:'Boshqa rasm',keep:true,f:()=>{const i=$('#phIn2');if(i)i.click();return false}},
     {t:'Yuborish',cls:'red',keep:true,f:async()=>{let j=null;try{j=await cpost({action:'setPhoto',id:U.id,t:U.t,img:d})}catch(e){}
       if(!j||!j.ok){sfx('lock');toast(phErr(j));return false}
       P.ph=j.ph||{c:(P.ph||{}).c||'',n:'',st:'wait'};store(ST+'p:'+U.id,JSON.stringify(P));sfx('done');toast('Rasm yuborildi. Ustoz tekshiradi.');
       closeModals();drawMe();avPick();const k=$('.modal-bg .phc');if(k)k.scrollIntoView({block:'center'});return false}}]);
  const i2=$('#phIn2');if(i2)i2.onchange=()=>{const g=i2.files&&i2.files[0];i2.value='';if(g)phUpload(g)}}
/* "Olib tashlash": both photos go (the shown one and the waiting one); a picture that was the photo becomes the initials */
function phDel(){modal(`<h3>Rasmingizni olib tashlaysizmi?</h3><p class="muted" style="margin-top:6px">Yuklagan rasmlaringiz (ko‘rinayotgani ham, kutayotgani ham) o‘chiriladi.</p>`,
  [{t:'Bekor qilish'},{t:'Olib tashlash',cls:'red',keep:true,f:async()=>{let j=null;try{j=await cpost({action:'delPhoto',id:U.id,t:U.t})}catch(e){}
    if(!j||!j.ok){toast('Saqlanmadi. Internetni tekshiring.');return false}
    delete P.ph;if(P.av==='photo')P.av='';(P.board||[]).forEach(r=>{if(r.me){if(r.a==='photo')r.a='';delete r.ph}});
    store(ST+'p:'+U.id,JSON.stringify(P));closeModals();drawMe();toast('Rasm olib tashlandi')}}])}
function bindPhCard(){const i=$('#phIn'),b=$('#phPick'),d=$('#phDel');
  if(b&&i)b.onclick=()=>i.click();
  if(i)i.onchange=()=>{const f=i.files&&i.files[0];i.value='';if(f)phUpload(f)};
  if(d)d.onclick=phDel}
/* the rank-up moment (design §9, mockup part 5): the rank from the server's XP against the rank this phone saw last (ST+'rk:'+id).
   Never seen: kept silently (the update card says what is new). Higher: the window, once: the old frame turns into the new one, the new
   rank, frame and pictures ("📷" at 150 XP), confetti and the big sound; "Ramkani taqish" only for a frame picked by hand (it sets Avto).
   Lower (a recount): kept silently. No XP are given. It waits while another window is open (never two at once) */
function rkCheck(){if(G3P||!P||!U||!P.xp||!P.student)return;const k=ST+'rk:'+U.id,li=lvIdx(P.xp.T||0),s=store(k),o=s==null||s===''?-1:+s;
  if(!(o>=0)||o>=li){if(o!==li)store(k,String(li));return}
  if($('.giftbg')||$('.rkup')||$('.modal-bg'))return;
  store(k,String(li));rkShow(o,li)}
function rkShow(o,li){const r=RK14[li],s=P.student,ph=P.ph&&P.ph.c,hand=typeof P.fr==='string'&&RKI[P.fr]!=null,still=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pics=RKX.slice(o+1,li+1).map(x=>x[2]).filter(k=>k&&AVS[k]),up=f=>avHTML(P.av,s.name,f,'xl',ph);
  const d=document.createElement('div');d.className='rkup';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label','Yangi daraja');
  d.innerHTML=`<div class="lvup${still?' go done':''}"><small>${RK14[o][0]} → ${r[0]} km</small><h3>Yangi daraja!</h3><div class="stage"><span class="flash"></span><span class="upav">${up(still?RKX[li][0]:RKX[o][0])}</span></div>
    <div class="nm later">${r[1]} ${esc(r[2])}</div><div class="ln later">Yangi ramka: <b>${esc(RKX[li][1])}</b></div>
    ${pics.length?`<div class="ln later">${pics.map(k=>`<img src="img/av/${k}.webp" alt="">`).join('')}<span>${pics.length>1?'Yangi rasmlar ochildi':'Yangi rasm ochildi'}: <b>${pics.map(k=>esc(AVS[k][2])).join(', ')}</b></span></div>`:''}
    ${o<4&&li>=4&&s.type!=='guest'?'<div class="ln later">📷 O‘z rasmingizni qo‘yish mumkin</div>':''}
    <div class="bt later${hand?'':' one'}">${hand?'<button class="btn red" type="button" data-wear>Ramkani taqish</button>':''}<button class="btn" type="button" data-close>Ajoyib!</button></div></div>`;
  document.body.appendChild(d);const card=d.querySelector('.lvup');sfx('grand');
  if(!still){requestAnimationFrame(()=>card.classList.add('go'));setTimeout(confetti,1050);
    setTimeout(()=>{const u=d.querySelector('.upav');if(u)u.innerHTML=up(RKX[li][0])},1250);setTimeout(()=>card.classList.add('done'),1500)}
  const onKey=e=>{if(e.key==='Escape')close()},close=()=>{d.remove();document.removeEventListener('keydown',onKey)};
  document.addEventListener('keydown',onKey);
  d.onclick=e=>{if(e.target===d||e.target.closest('[data-close]')){sfx('tap');close()}};
  const w=d.querySelector('[data-wear]');if(w)w.onclick=async()=>{close();const old=P.fr;delete P.fr;store(ST+'p:'+U.id,JSON.stringify(P));drawMe();
    try{const j=await cpost({action:'setFr',id:U.id,t:U.t,fr:''});if(!j||!j.ok)throw 0;toast('Yangi ramka taqildi')}
    catch(e){P.fr=old;store(ST+'p:'+U.id,JSON.stringify(P));drawMe();toast('Saqlanmadi. Internetni tekshiring.')}};
  setTimeout(()=>{const x=d.querySelector('[data-close]');if(x)x.focus()},still?0:1500)}
/* the update card (design §9): once per student and phone (ST+'pf2:'+id), on the home page, in the style of the 30.11 race card */
function pf2Card(p){if(G3P||!U||!p||!p.student||store(ST+'pf2:'+U.id))return '';const km=(p.xp||{}).T||0,r=RK14[lvIdx(km)];
  return `<section class="card xpnew pf2new" aria-label="Profil yangilandi"><div class="pf2new-r">${avHTML(p.av,p.student.name,frOf(p.fr,km),'md',p.ph&&p.ph.c)}<div><b>✨ Profil yangilandi: 14 daraja, yangi ramkalar va 3D rasmlar</b>
    <p>Siz hozir: <b>${r[1]} ${esc(r[2])}</b> · ${km} km. Har bir yangi daraja — yangi ramka va yangi rasm.${p.student.type==='guest'?'':' 150 km dan o‘z rasmingizni ham qo‘yishingiz mumkin.'}</p></div></div>
    <div class="xpn-b"><button class="btn ghost" id="pf2Ok" type="button">Tushunarli</button><a class="btn red" href="#/me/profil" id="pf2Go">Ko‘rish</a></div></section>`}
/* a bottom sheet (the classmate card, the share picture): ✕, "Yopish", the backdrop, Esc and a page change close it; one at a time */
let MXC=null;
function bsheet(html,label,onClose){if(MXC)MXC();const prev=document.activeElement,d=document.createElement('div');d.className='mxs-bg';
  d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label',label||'');
  d.innerHTML=`<div class="mxs"><span class="mxs-grab" aria-hidden="true"></span><button class="mxs-x" type="button" aria-label="Yopish" data-close>✕</button>${html}<button class="btn ghost block" type="button" data-close>Yopish</button></div>`;
  const onKey=e=>{if(e.key==='Escape')close()},close=()=>{if(MXC!==close)return;MXC=null;d.remove();document.removeEventListener('keydown',onKey);removeEventListener('hashchange',close);
    if(onClose)onClose();try{if(prev&&prev.focus)prev.focus()}catch(e){}};
  MXC=close;document.addEventListener('keydown',onKey);addEventListener('hashchange',close);d.onclick=e=>{if(e.target===d||e.target.closest('[data-close]'))close()};
  document.body.appendChild(d);const x=d.querySelector('.mxs-x');if(x)x.focus();return d}
/* the classmate card (design §9): a runner or a list row of the race; only the board rows (the student's own group). The gap: this
   week's XP in Hafta poygasi, all XP in Umumiy marafon */
function lgSheet(r,k,R){const me=R.find(x=>x.me),wk=k==='w',li=lvIdx(r.t),c=RKC[li],g=me&&!r.me?(wk?(+r.w||0)-(+me.w||0):(+r.t||0)-(+me.t||0)):0;
  const msg=r.me?'Bu sizning kartangiz — sinfdoshlaringiz shuni ko‘radi.':!me?'':(g>0?`Sizdan ${g} km oldinda`:g<0?`Sizdan ${-g} km orqada`:'Siz bilan teng')+` <small>(${wk?'bu hafta':'jami'})</small>`;
  bsheet(`${avHTML(r.a,r.n,frOf(r.f,r.t),'xl',r.ph)}<h3>${esc(r.n)}</h3><span class="rkchip" style="--rk2:${c[1]};--rk3:${c[2]}">${RK14[li][1]} ${esc(RK14[li][2])}</span>
    <div class="mxst"><div><b>${+r.t||0}</b><small>jami km</small></div>${typeof r.w==='number'?`<div><b>${r.w}</b><small>bu hafta</small></div>`:''}${typeof r.s==='number'?`<div><b>🔥 ${r.s}</b><small>kun ketma-ket</small></div>`:''}</div>
    ${msg?`<p class="mxmsg">${msg}</p>`:''}`,r.n)}
function bindLg(){const w=lgWeek(P),k=w&&store(ST+'lgv:'+(U&&U.id))!=='t'?'w':'t',R=lgRank(P.board||[],k);
  document.querySelectorAll('[data-lgi]').forEach(e=>{const r=R[+e.dataset.lgi];if(!r)return;const open=()=>{sfx('tap');lgSheet(r,k,R)};
    e.onclick=open;e.onkeydown=ev=>{if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();open()}}})}
/* the share picture (design §9, mockup part 7): 1080x1350 drawn here after the fonts load; then the phone's share sheet with the PNG
   where it can share files, else a sheet with the picture and "Saqlash". A photo is drawn with crossOrigin (the server allows it), so
   the picture can still be saved. Nothing goes to the server */
const FRING={oddiy:['l','#E4E7ED','#AEB6C3'],kumush:['c','#F8FAFC','#A7B0BE','#EEF2F7','#8792A4','#F8FAFC'],moviy:['l','#8FB2F7','#2457D6'],
  kompas:['c','#2DD4BF','#0F766E','#2DD4BF','#0F766E','#2DD4BF'],yashil:['l','#5BE08F','#159947'],tezlik:['l','#FF8A4C','#E3101F'],
  olov:['c','#FFB300','#FF6B00','#E3101F','#FF6B00','#FFB300'],xarita:['l','#38BDF8','#1E3A8A'],olmos:['c','#7DD3FC','#A78BFA','#F0ABFC','#67E8F9','#7DD3FC'],
  oltin:['c','#FFE08A','#F59E0B','#FFF6CF','#D97706','#FFE08A'],qalqon:['l','#A3B1C6','#2F3D52'],afsona:['c','#A855F7','#F5B700','#EC4899','#F5B700','#A855F7'],
  orbita:['l','#312E81','#0B1022'],galaktika:['c','#7C3AED','#2563EB','#06B6D4','#EC4899','#7C3AED']};
const FEMB={kompas:'🧭',yashil:'⚡',tezlik:'🏃',olov:'🔥',xarita:'🗺️',olmos:'💎',oltin:'👑',qalqon:'🛡️',afsona:'🌟',orbita:'🪐',galaktika:'🌌'};
const imgLoad=(src,cors)=>new Promise(ok=>{const i=new Image();if(cors)i.crossOrigin='anonymous';i.onload=()=>ok(i);i.onerror=()=>ok(null);i.src=src});
function rrect(g,x,y,w,h,r){g.beginPath();g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()}
async function shareDraw(){const s=P.student,x=P.xp||{T:0},a=actOf(P),li=lvIdx(x.T||0),r=RK14[li],f=frOf(P.fr,x.T||0),c=RKC[li];
  const wk=lgWeek(P),me=wk?lgRank(P.board||[],'w').find(z=>z.me):null,ph=P.av==='photo'&&P.ph&&P.ph.c,av=Object.prototype.hasOwnProperty.call(AVS,P.av)?AVS[P.av]:null;
  try{if(document.fonts&&document.fonts.load)await Promise.all(['700 80px Oswald','600 30px Inter','700 30px Inter','800 60px Inter'].map(q=>document.fonts.load(q)))}catch(e){}
  const pic=ph?await imgLoad(phSrc(ph),true):av?await imgLoad('img/av/'+P.av+'.webp'):null;
  const W=1080,H=1350,cv=document.createElement('canvas');cv.width=W;cv.height=H;const g=cv.getContext('2d'),F=(w,px,o)=>`${w} ${px}px ${o?'Oswald':'Inter'},system-ui,sans-serif`;
  const bg=g.createLinearGradient(W*.42,0,W*.58,H);bg.addColorStop(0,'#141B2D');bg.addColorStop(.6,'#1E2A4A');bg.addColorStop(1,'#2B1730');g.fillStyle=bg;g.fillRect(0,0,W,H);
  g.fillStyle='#E3101F';g.fillRect(0,0,W,140);g.fillStyle='#fff';g.textBaseline='middle';g.textAlign='left';g.font=F(700,72,1);g.fillText('EDUNEST',64,74);
  g.textAlign='right';g.globalAlpha=.9;g.font=F(700,34);g.fillText('Multi-Level',W-64,76);g.globalAlpha=1;
  const cx=W/2,cy=440,R=190,ir=R*.88,fr=FRING[f]||FRING.oddiy;let rg;
  if(fr[0]==='c'&&g.createConicGradient)rg=g.createConicGradient(0,cx,cy);else rg=g.createLinearGradient(cx-R,cy-R,cx+R,cy+R);
  fr.slice(1).forEach((col,i,A)=>rg.addColorStop(i/(A.length-1),col));
  if(f==='qalqon'){g.beginPath();g.arc(cx,cy,R+12,0,Math.PI*2);g.fillStyle='#F5B700';g.fill()}
  g.beginPath();g.arc(cx,cy,R,0,Math.PI*2);g.fillStyle=rg;g.fill();
  g.save();g.beginPath();g.arc(cx,cy,ir,0,Math.PI*2);g.closePath();g.fillStyle=ph?'#E5E7EB':av?av[1]:'#FDE8EA';g.fill();g.clip();g.textAlign='center';g.textBaseline='middle';
  if(pic&&ph){const m=Math.min(pic.naturalWidth,pic.naturalHeight);g.drawImage(pic,(pic.naturalWidth-m)/2,(pic.naturalHeight-m)/2,m,m,cx-ir,cy-ir,ir*2,ir*2)}
  else if(pic){const d=ir*1.6;g.drawImage(pic,cx-d/2,cy-d/2,d,d)}
  else if(av){g.font=F(400,Math.round(ir*1.05));g.fillText(av[0],cx,cy+ir*.06)}
  else{g.fillStyle='#E3101F';g.font=F(800,Math.round(ir*.78));g.fillText(initials(s.name),cx,cy+ir*.04)}
  g.restore();g.beginPath();g.arc(cx,cy,ir,0,Math.PI*2);g.lineWidth=6;g.strokeStyle='rgba(255,255,255,.92)';g.stroke();
  if(FEMB[f]){g.font=F(400,Math.round(R*.5));g.textAlign='center';g.textBaseline='middle';g.fillText(FEMB[f],cx+R*.74,cy+R*.74)}
  g.fillStyle='#fff';g.textAlign='center';g.textBaseline='alphabetic';let fs=64;g.font=F(800,fs);while(fs>34&&g.measureText(s.name).width>W-120){fs-=4;g.font=F(800,fs)}g.fillText(s.name,cx,760);
  const chip=r[1]+' '+r[2];g.font=F(800,38);const cw=g.measureText(chip).width+64;rrect(g,cx-cw/2,800,cw,72,36);g.fillStyle=c[1];g.fill();g.fillStyle=c[2];g.textBaseline='middle';g.fillText(chip,cx,838);
  const kmS=String(x.T||0);g.textBaseline='alphabetic';g.font=F(700,190,1);const kw=g.measureText(kmS).width;g.font=F(600,60);const uw=g.measureText(' km').width,kx=cx-(kw+uw)/2;
  g.textAlign='left';g.fillStyle='#fff';g.font=F(700,190,1);g.fillText(kmS,kx,1075);g.globalAlpha=.75;g.font=F(600,60);g.fillText(' km',kx+kw,1075);g.globalAlpha=1;
  const chips=['🔥 '+a.cur+' kun ketma-ket'];if(me&&me.p)chips.push('🏁 Hafta poygasi: '+me.p+'-o‘rin');
  g.font=F(700,32);g.textBaseline='middle';g.textAlign='center';const ws=chips.map(t=>g.measureText(t).width+52),tot=ws.reduce((q,w)=>q+w,0)+18*(chips.length-1);let px=cx-tot/2;
  chips.forEach((t,i)=>{rrect(g,px,1112,ws[i],62,20);g.fillStyle='rgba(255,255,255,.12)';g.fill();g.fillStyle='#fff';g.fillText(t,px+ws[i]/2,1144);px+=ws[i]+18});
  g.fillStyle='rgba(255,255,255,.12)';g.fillRect(0,1232,W,2);g.fillStyle='#C9D3EA';g.font=F(600,32);g.fillText('toxirovteacher.github.io/edunest-multilevel',cx,1292);
  return cv}
async function shareCard(){const b=$('#pfShare');if(b){if(b.disabled)return;b.disabled=true}
  try{const cv=await shareDraw(),blob=await new Promise(ok=>cv.toBlob(ok,'image/png'));if(!blob)throw 0;
    const file=new File([blob],'edunest-profil.png',{type:'image/png'});
    if(navigator.canShare&&navigator.share){let can=false;try{can=navigator.canShare({files:[file]})}catch(e){}
      if(can){try{await navigator.share({files:[file],title:'EDUNEST'});return}catch(e){if(e&&e.name==='AbortError')return}}}
    const url=URL.createObjectURL(blob);
    bsheet(`<h3>Profilingiz rasmi</h3><img class="shimg" src="${url}" alt="Profil rasmi" width="1080" height="1350"><p class="muted" style="margin:0">Rasmni bosib turing → Saqlash</p><a class="btn red block" href="${url}" download="edunest-profil.png">Saqlash</a>`,'Ulashish',()=>URL.revokeObjectURL(url))}
  catch(e){toast('Rasm tayyorlanmadi. Qayta urinib ko‘ring.')}
  finally{if(b)b.disabled=false}}
/* the picture picker: everyone's 19, the streak gifts (days in a row), the rank pictures (km), the own-photo card. The worn picture is never
   shown locked (earned stays earned) and tapping it changes nothing; a locked one says what opens it and sends nothing */
function avPick(){if(G3P)return avPickG3();
  const a=actOf(P),cur=P.av||'',km=(P.xp||{}).T||0,nw=avNew();
  const cell=(k,why)=>{const v=AVS[k],on=k===cur,lk=!!why&&!on;
    return `<button class="avc ${on?'on':''} ${lk?'lock':''}" data-av="${k}" ${lk?`aria-disabled="true" data-why="${why}"`:''} aria-label="${esc(v[2])}"><span class="avi em" style="background:${v[1]}"><img class="avim" src="img/av/${k}.webp" alt="" decoding="async" data-e="${v[0]}"></span><small>${lk?'🔒 '+why:esc(v[2])}</small>${nw&&AVNEW.indexOf(k)>=0?'<span class="avnew">YANGI</span>':''}</button>`};
  modal(`<h3>Rasmingizni tanlang</h3><p class="muted" style="margin:4px 0 10px">Rasmlar ketma-ket kirgan kunlar va yangi darajalar uchun sovg‘a bo‘lib ochiladi.</p>
    <div class="pk2"><h4 class="avh">Hammaga ochiq</h4><div class="avg">${Object.keys(AVS).filter(k=>!AVS[k][3]&&RKPIC[k]==null).map(k=>cell(k,'')).join('')}</div>
    <h4 class="avh">Ketma-ket kunlar sovg‘asi</h4><div class="avg">${GIFTS.map(g=>cell(g[2],a.best<g[0]?g[0]+' kun':'')).join('')}</div>
    <h4 class="avh">Daraja sovg‘asi</h4><div class="avg">${RKX.filter(r=>r[2]).map(r=>cell(r[2],km<RKPIC[r[2]]?RKPIC[r[2]]+' km':'')).join('')}</div>
    ${phCardHTML(P)}</div>
    <button class="btn ghost block" data-av="" style="margin-top:10px">Bosh harflar (${esc(initials(P.student.name))})</button>`,[{t:'Yopish'}]);$('.modal-bg').classList.add('mtall');
  document.querySelectorAll('.modal-bg [data-av]').forEach(b=>b.onclick=async()=>{const k=b.dataset.av,why=b.dataset.why;
    if(why){sfx('lock');toast(/kun$/.test(why)?`Bu rasm ${parseInt(why,10)} kun ketma-ket kirsangiz ochiladi`:`Bu rasm ${why} dan ochiladi`);return}
    if(k===cur){closeModals();return}
    sfx('tap');const old=P.av;P.av=k;store(ST+'p:'+U.id,JSON.stringify(P));closeModals();drawMe();
    try{const j=await cpost({action:'setAv',id:U.id,t:U.t,av:k});if(!j||!j.ok)throw 0;toast('Rasm saqlandi')}catch(e){P.av=old;store(ST+'p:'+U.id,JSON.stringify(P));drawMe();toast('Saqlanmadi. Internetni tekshiring.')}});
  bindPhCard()}
/* the frame picker: Avto (always the newest rank's frame) or any frame whose XP the student has reached; a worn frame is never shown
   locked (earned stays earned) and tapping it changes nothing; a locked one says its XP and sends nothing */
function frPick(){const km=(P.xp||{}).T||0,cur=typeof P.fr==='string'&&RKI[P.fr]!=null?P.fr:'',s=P.student,ph=P.ph&&P.ph.c;
  const cell=(r,i)=>{const on=r[0]===cur,lk=km<RK14[i][0]&&!on;
    return `<button class="frc ${on?'on':''} ${lk?'lock':''}" data-fr="${r[0]}" ${lk?`aria-disabled="true" data-why="${RK14[i][0]}"`:''} aria-label="${esc(r[1])}">${avHTML(P.av,s.name,r[0],'md',ph)}<small>${lk?'🔒 '+RK14[i][0]+' km':esc(r[1])}</small></button>`};
  modal(`<h3>Ramkangizni tanlang</h3><p class="muted" style="margin:4px 0 10px">Yetib kelgan darajalaringizning istalgan ramkasini taqing yoki “Avto”ni qoldiring.</p>
    <button class="autochip ${cur?'':'on'}" data-fr="">⟳ Avto: har doim eng yangi daraja</button>
    <div class="frg">${RKX.map(cell).join('')}</div>`,[{t:'Yopish'}]);$('.modal-bg').classList.add('mtall');
  document.querySelectorAll('.modal-bg [data-fr]').forEach(b=>b.onclick=async()=>{const k=b.dataset.fr,why=b.dataset.why;
    if(why){sfx('lock');toast(`Bu ramka ${why} km dan ochiladi`);return}
    if(k===cur){closeModals();return}
    sfx('tap');const old=P.fr;if(k)P.fr=k;else delete P.fr;store(ST+'p:'+U.id,JSON.stringify(P));closeModals();drawMe();
    try{const j=await cpost({action:'setFr',id:U.id,t:U.t,fr:k});if(!j||!j.ok)throw 0;toast(k?'Ramka saqlandi':'Avto: ramka darajangiz bilan almashadi')}
    catch(e){if(old)P.fr=old;else delete P.fr;store(ST+'p:'+U.id,JSON.stringify(P));drawMe();toast('Saqlanmadi. Internetni tekshiring.')}})}
/* a new streak gift: the box shakes, opens, shows the avatar (Multi-Level: its 3D picture), the badge and the XP */
function giftCheck(){if(!P||!P.act||!U)return;const k=ST+'gifts:'+U.id;let seen=[];try{seen=JSON.parse(store(k)||'[]')||[]}catch(e){}
  const got=P.act.gifts||[],nw=got.filter(g=>!seen.includes(g));if(!nw.length||$('.giftbg')||$('.rkup'))return;
  store(k,JSON.stringify(got));const g=GIFTS.find(x=>x[0]===Math.max(...nw));if(!g)return;const av=AVS[g[2]];
  const gx=GIFTS.filter(x=>nw.includes(x[0])).reduce((q,x)=>q+x[1],0);   /* two milestones reached at once (e.g. 3 and 7 days): both XP shown */
  const d=document.createElement('div');d.className='giftbg';d.setAttribute('role','dialog');d.setAttribute('aria-label','Sovg‘a');
  d.innerHTML=`<div class="giftc"><small>🔥 ${g[0]} kun ketma-ket!</small><h3>Sizga sovg‘a bor!</h3><button class="gbox" id="gOpen" aria-label="Sovg‘ani ochish">🎁</button><p class="muted">Qutini bosing</p></div>`;
  document.body.appendChild(d);sfx('open');
  $('#gOpen').onclick=()=>{sfx('grand');confetti();d.querySelector('.giftc').innerHTML=`<small>🏅 “${esc(g[3])}” nishoni</small><h3>${esc(av[2])} avatari ochildi!</h3>
    <div class="gwin"><span class="avi em" style="background:${av[1]}">${G3P?av[0]:avImg(g[2])}</span></div><p class="gxp">+${gx} ${XU}</p><p class="muted">Bu sovg‘a faqat bir marta beriladi. Keyingisi: ${(GIFTS.find(x=>x[0]>g[0])||[0])[0]?((GIFTS.find(x=>x[0]>g[0]))[0]+' kun ketma-ket'):'barchasi olindi!'}</p>
    <div class="gbtn"><button class="btn red big" id="gSet">Avatarni qo‘yish</button><button class="btn ghost big" id="gOk">Ajoyib!</button></div>`;
    $('#gOk').onclick=()=>d.remove();
    $('#gSet').onclick=async()=>{d.remove();P.av=g[2];store(ST+'p:'+U.id,JSON.stringify(P));drawMe();try{const j=await cpost({action:'setAv',id:U.id,t:U.t,av:g[2]});if(!j||!j.ok)throw 0;toast('Yangi avatar qo‘yildi')}catch(e){toast('Saqlanmadi')}}}}
/* results the exercise pages could not send wait on this device (ST+'rq:'+id); they go out with the next page load */
async function rqFlush(){if(!U||U.role!=='student')return;const k=ST+'rq:'+U.id;let q=[];try{q=JSON.parse(store(k)||'[]')}catch(e){}if(!q.length||ui.rqBusy)return;ui.rqBusy=true;const sent=[];
  for(const b of q){try{const j=await cpost(Object.assign({},b,{action:'res',id:U.id,t:U.t,v:'ml'}));if(j&&(j.ok||j.error==='bad'))sent.push(b.cid)}catch(e){}}
  let now=[];try{now=JSON.parse(store(k)||'[]')}catch(e){}const left=now.filter(b=>!sent.includes(b.cid));store(k,left.length?JSON.stringify(left):null);ui.rqBusy=false;if(sent.length)lastFetch=0}
function sendRes(b){if(!U||U.role!=='student')return;const k=ST+'rq:'+U.id;let q=[];try{q=JSON.parse(store(k)||'[]')}catch(e){}
  b.cid=Date.now().toString(36)+Math.random().toString(36).slice(2,8);q.push(b);store(k,JSON.stringify(q.slice(-40)));rqFlush()}

/* ---------- the journey map ---------- */
function mapHTML(p,t){
  const earned=t.steps.reduce((s,x)=>s+(x.done?x.xp||0:0),0);
  return `<div class="mapwrap">
    <div class="maphead">
      <div><h1>${esc(t.title)}</h1><p>${t.done}/${t.total} bosqich · ${earned} km</p></div>${sndBtn()}
    </div>
    <div class="mapprog"><b style="width:${t.done/t.total*100}%"></b></div>
    <div class="map" id="map" aria-label="Yo‘l xaritasi"></div>
  </div>
  <div class="sheet-bg hide" id="sheetBg"></div><div class="sheet" id="sheet" role="dialog" aria-modal="true" aria-hidden="true"></div>`;
}
function layoutMap(p,t){
  const box=$('#map');if(!box)return;const W=Math.min(box.clientWidth,460);const n=t.steps.length;
  const gap=t.booster?118:128,top=84;const amp=W*0.30,cx=W/2;
  const pos=i=>({x:cx+Math.sin(i*1.05)*amp,y:top+i*gap});
  const endY=top+n*gap+40;
  const pts=[...t.steps.map((_,i)=>pos(i)),{x:cx,y:endY}];
  const seg=(a,b)=>{const my=(a.y+b.y)/2;return `M${a.x},${a.y} C${a.x},${my} ${b.x},${my} ${b.x},${b.y}`};
  let paths='';for(let i=0;i<pts.length-1;i++){const done=i<t.steps.length&&t.steps[i].done&&(i+1>=t.steps.length||t.steps[i+1].done||i+1===t.cur);paths+=`<path d="${seg(pts[i],pts[i+1])}" class="${t.steps[i].done?'pdone':'plock'}"/>`}
  let html=`<svg class="mapsvg" width="${W}" height="${endY+110}" viewBox="0 0 ${W} ${endY+110}" aria-hidden="true">${paths}</svg>`;
  if(t.booster)[0,10,20].forEach((k,j)=>{if(k<n)html+=`<div class="mregion" style="top:${pos(k).y-62}px">${j+1}-to‘plam · Test ${k+1}–${Math.min(k+10,n)}</div>`});
  t.steps.forEach((s,i)=>{const q=pos(i);const st=s.done?'done':i===t.cur?'cur':'lock';
    html+=`<button class="mnode ${st}" data-i="${i}" style="left:${q.x}px;top:${q.y}px" aria-label="${esc(s.t)}${s.done?', bajarilgan':i===t.cur?', joriy bosqich':', yopiq'}">
      ${s.done?IC.check:st==='lock'?IC.lock:`<span class="mn">${i+1}</span>`}
      ${st==='cur'?`<span class="mhere ${q.x>cx?'l':'r'}">Siz shu yerdasiz</span>`:''}
      ${st==='cur'&&t.booster?'':`<span class="mlbl">${esc(t.booster?String(i+1):s.t)}${s.done&&s.score!=null?` · ${s.score}/6`:''}</span>`}</button>`});
  const fin=t.finished;
  html+=`<button class="mnode goal ${fin?'done':'lock'}" data-goal="1" style="left:${cx}px;top:${endY}px" aria-label="Sertifikat">${IC.trophy}<span class="mlbl">${fin?'Sertifikat':'Oxirida: sertifikat'}</span></button>`;
  box.style.height=(endY+110)+'px';box.style.width=W+'px';box.innerHTML=html;
  const bx=box.getBoundingClientRect();box.querySelectorAll('.mlbl').forEach(l=>{const r=l.getBoundingClientRect();const dx=r.left<bx.left+2?bx.left+2-r.left:r.right>bx.right-2?bx.right-2-r.right:0;if(dx)l.style.transform=`translateX(calc(-50% + ${Math.round(dx)}px))`});
}
function bindMap(p,t){
  bindSnd();layoutMap(p,t);
  ui.onResize=()=>layoutMap(p,t);
  const key=ST+'seen:'+p.student.id+':'+t.aid;const raw=store(key);const seen=raw==null?null:+raw;const fresh=seen!=null&&t.done>seen;store(key,String(t.done));
  $('#map').onclick=e=>{const b=e.target.closest('.mnode');if(!b)return;
    if(b.dataset.goal){if(t.finished){sfx('grand');certificate(p,t)}else{sfx('lock');toast('Avval barcha bosqichlarni tugating')}return}
    const i=+b.dataset.i,s=t.steps[i];
    if(!s.done&&i!==t.cur){sfx('lock');b.classList.remove('shake');void b.offsetWidth;b.classList.add('shake');toast('Avval oldingi bosqichni tugating');return}
    sfx('tap');openSheet(p,t,i)};
  const cur=$('#map .mnode.cur')||$('#map .mnode.goal');
  if(cur)setTimeout(()=>cur.scrollIntoView({block:'center',behavior:fresh?'smooth':'auto'}),fresh?500:50);
  if(fresh){const gained=t.steps.slice(seen,t.done).reduce((s,x)=>s+(x.xp||0),0);
    setTimeout(()=>{t.finished?sfx('grand'):sfx('win');confetti();xpPop(gained,t.finished)},350);
    const last=document.querySelector(`#map .mnode[data-i="${t.done-1}"]`);if(last)last.classList.add('pop')}
}
/* our own pages open in the same tab and get the map + step, so their "Bajardim" can come back here */
const ownPage=l=>/^(viewer|mashq|grammar)\.html/.test(l||'');
const grLesson=l=>/^(?:grammar|mashq)\.html#d=gr\d[a-z0-9-]*&x=n\d/.test(l||'');   /* the grammar lesson: read to the end, nothing to check */
function stepHref(l,aid,i){return ownPage(l)?`${l}&a=${encodeURIComponent(aid)}&s=${i}`:l}
function xpPop(n,fin){const d=document.createElement('div');d.className='xppop';d.innerHTML=`<b>+${n} km</b><span>${fin?'Hammasi tugadi! Sertifikat tayyor':'Keyingi bosqich ochildi'}</span>`;document.body.appendChild(d);setTimeout(()=>d.remove(),2600)}
function openSheet(p,t,i){
  const s=t.steps[i];const sh=$('#sheet'),bg=$('#sheetBg');
  let body;
  if(t.booster){const n=i+1;
    body=`<div class="shk">${n}-test · ${s.pack}-to‘plam</div><h3>Reading Part 1, Test ${n}</h3>
      <p class="muted">${s.done?`Bajarilgan: o‘qish ${s.score}/6, ${s.xp} km. Xohlasangiz qayta ishlashingiz mumkin.`:`Matnni o‘qing, bo‘sh joylarni to‘ldiring, so‘ng A–E mashqlarini bajaring. Tugatsangiz ${bxp(p,0)}–${bxp(p,6)} km olasiz.`}</p>
      <div class="shb"><a class="btn red big block" href="#/me/b/${n}" id="shGo">${s.done?'Qayta ishlash':'Boshlash'}</a></div>`}
  else{const ex=isExam(s.l),er=ex?examRes(s.l):null,inf=er?resText(er):s.info;
    const rcp=s.done?(receiptOf(t.aid+':'+i)==='local'?'<p class="sh-rc local" role="status">⏳ Qurilmada saqlandi · ustozga hali yetib bormadi (internet qaytganda o‘zi yuboriladi)</p>':'<p class="sh-rc ok" role="status">✓ Ustozga yuborildi</p>'):'';
    body=`<div class="shk">${ex?'Mock test · bitta o‘tirishda':`${i+1}-bosqich / ${t.total}`}</div><h3>${esc(s.t)}</h3>${rcp}
      <p class="muted">${s.done?'Bu bosqich bajarilgan.'+(inf?' Natija: '+esc(inf)+'.':''):ex?`Barcha qismlar bitta testda, vaqt to‘xtamaydi. Testni yakunlab, natija sahifasida “Bajardim”ni bossangiz ${t.xpEach} km va sertifikat olasiz.`:grLesson(s.l)?`Darsni oching va oxirigacha o‘qing: oxirida “Bajardim” tugmasi chiqadi. ${t.xpEach} km olasiz.`:ownPage(s.l)?`Mashqni oching va oxirigacha bajaring: javoblar tekshirilgach “Bajardim” tugmasi chiqadi. ${t.xpEach} km olasiz.`:`Topshiriqni bajaring va “Bajardim” ni bosing. ${t.xpEach} km olasiz.`}</p>
      <div class="shb">${s.l?`<a class="btn ${s.done?'ghost':'red'} big block" href="${esc(stepHref(s.l,t.aid,i))}" ${ownPage(s.l)?'':'target="_blank" rel="noopener"'} id="shOpen">${ex?(s.done||er?'Natijani ko‘rish':'Testni ochish'):'Ochish'}</a>`:''}
        ${s.done||ex||ownPage(s.l)?'':`<button class="btn ${s.l?'ghost':'red'} big block" id="shDone">Bajardim</button>`}</div>`}
  sh.innerHTML=`<div class="grab"></div>${body}<button class="btn ghost block" id="shClose">Yopish</button>`;
  sh.classList.add('on');sh.setAttribute('aria-hidden','false');bg.classList.remove('hide');
  const close=()=>{sh.classList.remove('on');sh.setAttribute('aria-hidden','true');bg.classList.add('hide')};
  bg.onclick=close;$('#shClose').onclick=close;
  const go_=$('#shGo');if(go_)go_.onclick=()=>{sfx('open');close()};
  const op=$('#shOpen');if(op)op.onclick=()=>{sfx('open');stepMark(p,t,i,'opened')};
  const dn=$('#shDone');if(dn)dn.onclick=()=>{close();stepMark(p,t,i,'done')};
  setTimeout(()=>{const f=sh.querySelector('.btn.red,.btn');if(f)f.focus()},60);
}
async function stepMark(p,t,i,status,info0){
  const aid=t.aid+':'+i;const cur=(P.progress||{})[aid];if(cur==='done'||cur===status)return;
  P.progress=P.progress||{};P.progress[aid]=status;
  if(status==='done'){P.xp.A+=t.xpEach;P.xp.an++;P.xp.T+=t.xpEach;const me=(P.board||[]).find(r=>r.me);if(me)me.t=P.xp.T}
  store(ST+'p:'+U.id,JSON.stringify(P));
  const info=status==='done'?(info0||resText(examRes(t.steps[i].l))||''):'';if(info){P.info=P.info||{};P.info[aid]=info;store(ST+'p:'+U.id,JSON.stringify(P))}
  if(status==='done')drawMe();
  const body=Object.assign({action:'mark',id:U.id,t:U.t,aid,status},info?{info}:{});
  try{const j=await cpost(body);if(!j||!j.ok)throw 0;if(status==='done'){lastFetch=0;toast('✓ Ustozga yuborildi')}}catch(e){if(status==='done'){qPush(body);toast('⏳ Qurilmada saqlandi. Internet qaytganda ustozga yuboriladi');if(ui.stab==='home')drawMe()}}
}
/* marks that could not reach the server wait here and are re-sent on the next load */
const qKey=()=>ST+'q:'+U.id;
function qGet(){try{return JSON.parse(store(qKey())||'[]')}catch(e){return []}}
function qPush(b){const q=qGet().filter(x=>x.aid!==b.aid||x.action!==b.action);q.push(b);store(qKey(),JSON.stringify(q))}
async function qFlush(){const q=qGet();if(!q.length)return;const left=[];for(const b of q){try{const j=await cpost(Object.assign({},b,{t:U.t}));if(!j||!j.ok)left.push(b)}catch(e){left.push(b)}}store(qKey(),left.length?JSON.stringify(left):null);if(left.length<q.length)lastFetch=0}
function qApply(p){qGet().forEach(b=>{if(b.action==='mark'&&b.status==='done'){p.progress=p.progress||{};if(p.progress[b.aid]!=='done'){p.progress[b.aid]='done';const a=(p.assignments||[]).find(x=>b.aid.startsWith(x.aid+':'));if(a){p.xp.A+=a.xp;p.xp.an++;p.xp.T+=a.xp}}if(b.info){p.info=p.info||{};p.info[b.aid]=b.info}}});bxApply(p);return p}
/* proof that a step was really done: mashq saves the checked result on this device */
function stepProof(l){const m=/^(?:mashq|grammar)\.html#d=([a-z0-9-]+)&x=([\w-]+)/.exec(l||'');if(!m)return{ok:true};
  if(m[2]==='all'){const r=examRes(l);return r?{ok:true,info:resText(r)}:{ok:false,msg:'Avval testni oxirigacha ishlang'}}
  let s=null;try{s=JSON.parse(store(ST+'mashq:'+U.id+':'+m[1]+':'+m[2])||'null')}catch(e){}
  if(s&&s.r&&s.r.of)return{ok:true,info:s.r.ok+'/'+s.r.of+' to‘g‘ri'};
  if(s&&s.w&&Object.values(s.w.t||{}).some(x=>typeof x==='string'&&x.trim().split(/\s+/).length>=30))return{ok:true,info:'javob yozildi'};
  if(s&&s.v)return{ok:true};
  return{ok:false,msg:'Avval mashqni bajaring: javoblarni tekshiring, keyin “Bajardim”ni bosing'}}

/* ---------- certificate (PNG to keep or share) ---------- */
async function certificate(p,t){
  const s=p.student,st=bstats(p.booster);
  const W=2000,H=1414,cv=document.createElement('canvas');cv.width=W;cv.height=H;const x=cv.getContext('2d');
  try{await document.fonts.load('800 80px Onest');await document.fonts.load('500 40px Onest')}catch(e){}
  const F=(w,sz)=>`${w} ${sz}px Onest, system-ui, sans-serif`;
  x.fillStyle='#fff';x.fillRect(0,0,W,H);
  x.fillStyle='#141B2D';x.fillRect(0,0,W,26);x.fillRect(0,H-26,W,26);
  x.fillStyle='#E3101F';x.fillRect(0,26,W,10);x.fillRect(0,H-36,W,10);
  x.strokeStyle='#DCE1EA';x.lineWidth=3;x.strokeRect(70,90,W-140,H-180);
  const logo=new Image();logo.src=LOGO;await new Promise(r=>{logo.onload=r;logo.onerror=r});
  try{x.drawImage(logo,W/2-70,150,140,140)}catch(e){}
  x.textAlign='center';x.fillStyle='#E3101F';x.font=F(800,40);x.fillText(G3?'EDUNEST ACADEMY · GENERAL ENGLISH · LEVEL 3':'EDUNEST ACADEMY · MULTI-LEVEL',W/2,350);
  x.fillStyle='#141B2D';x.font=F(800,150);x.fillText('SERTIFIKAT',W/2,510);
  x.fillStyle='#5A6378';x.font=F(500,44);x.fillText('Ushbu sertifikat',W/2,610);
  let nm=s.name,sz=120;x.font=F(800,sz);while(x.measureText(nm).width>W-360&&sz>60){sz-=6;x.font=F(800,sz)}
  x.fillStyle='#141B2D';x.fillText(nm,W/2,750);
  x.fillStyle='#E3101F';x.fillRect(W/2-260,785,520,6);
  x.fillStyle='#5A6378';x.font=F(500,44);x.fillText('ga',W/2,860);
  x.fillStyle='#141B2D';x.font=F(800,58);x.fillText(`“${t.title}”`,W/2,950);
  const ex=!t.booster&&t.total===1&&isExam(t.steps[0].l);const inf=ex?(resText(examRes(t.steps[0].l))||t.steps[0].info||''):'';const ip=inf.split(' · ');
  x.fillStyle='#5A6378';x.font=F(500,44);x.fillText(ex?'sinov imtihonini to‘liq topshirgani uchun beriladi.':'dasturini to‘liq tugatgani uchun beriladi.',W/2,1020);
  const stats=t.booster?[`${BOOSTER_TESTS} test`,`O‘qish aniqligi ${st.acc||0}%`,`${t.steps.reduce((a,b)=>a+(b.xp||0),0)} km`]:ex&&ip.length===3?[`To‘g‘ri javoblar: ${ip[0]}`,ip[1],/^[ABC]\d$/.test(ip[2])?ip[2]+' daraja':ip[2]]:[`${t.total} bosqich`,`${t.total*t.xpEach} km`];
  x.fillStyle='#141B2D';x.font=F(700,40);x.fillText(stats.join('   ·   '),W/2,1105);
  x.textAlign='left';x.fillStyle='#141B2D';x.font=F(800,44);x.fillText("A'zamjon Toxirov",150,1250);
  x.fillStyle='#5A6378';x.font=F(500,34);x.fillText('C1 o‘qituvchi, EDUNEST Academy',150,1298);
  x.strokeStyle='#141B2D';x.lineWidth=3;x.beginPath();x.moveTo(150,1195);x.lineTo(620,1195);x.stroke();
  x.textAlign='right';x.fillStyle='#5A6378';x.font=F(500,34);x.fillText('Sertifikat raqami',W-150,1250);
  x.fillStyle='#141B2D';x.font=F(800,44);x.fillText(`EDN-${s.id}-${t.aid==='booster'?'RB30':t.aid.slice(-4).toUpperCase()}`,W-150,1298);
  const url=cv.toDataURL('image/png');
  modal(`<h3>Tabriklaymiz!</h3><p class="muted" style="margin-top:4px">Sertifikatingiz tayyor. Uni yuklab oling yoki do‘stlaringizga ulashing.</p><img class="certimg" src="${url}" alt="Sertifikat">`,
    [{t:'Yopish'},{t:'Yuklab olish',cls:'red',f:()=>{const a=document.createElement('a');a.href=url;a.download=`EDUNEST-sertifikat-${s.id}.png`;document.body.appendChild(a);a.click();a.remove()}}]);
  confetti();
}

/* ================= TEACHER ================= */
async function loadT(force){
  if(TD&&!force)return TD;
  const j=await cget({action:'tlist',key:U.pass},25000);
  if(j&&!j.ok&&/key/.test(j.error||'')){logout(true);toast('Parol o‘zgargan. Qaytadan kiring.');throw new Error('auth')}
  if(!j||!j.ok)throw new Error(j&&j.error||'error');
  j.roster=j.roster.filter(r=>r.type==='guest'?!G3:mineG(r.group));j.assignments=j.assignments.filter(mineA).filter(a=>!isSoon(a));
  keepKey(j.k);TD=j;return TD;
}
const xpOf=id=>((TD.xp||{})[id])||{B:0,bn:0,A:0,an:0,G:0,T:0};
const actT=id=>((TD.act||{})[id])||{cur:0,best:0,total:0,d7:0,last:0,today:false};
const rsT=id=>((TD.rs||{})[id])||{n:0,acc:null,last:0};
const forGroup=(a,g)=>a.groups.toUpperCase()==='ALL'||a.groups.toUpperCase().split(/[,\s]+/).includes(String(g).toUpperCase());
function groupRank(group){
  const rows=TD.roster.filter(s=>s.group===group).map(s=>({s,o:xpOf(s.id)}));
  rows.sort((a,b)=>b.o.T-a.o.T||a.s.name.localeCompare(b.s.name));
  rows.forEach((r,i)=>{r.r=i&&rows[i-1].o.T===r.o.T?rows[i-1].r:i+1});return rows;
}
function tRows(){
  const as=TD.assignments.filter(a=>!a.hidden);const rk={};
  [...new Set(TD.roster.map(s=>s.group))].forEach(g=>groupRank(g).forEach(r=>rk[r.s.id]=r.r));
  return TD.roster.map(s=>{const b=TD.booster[s.id]||{};const pr=TD.progress[s.id]||{};
    const mine=as.filter(a=>forGroup(a,s.group));const stot=mine.reduce((n,a)=>n+a.steps.length,0);
    const sdone=mine.reduce((n,a)=>n+a.steps.filter((_,i)=>pr[a.aid+':'+i]==='done').length,0);
    const ac=actT(s.id),rs=rsT(s.id);
    return{s,done:+b.done||0,last:Math.max(b.last||0,ac.last||0,rs.last||0),sdone,stot,xp:xpOf(s.id).T,rank:rk[s.id],ac,rs}});
}
const TTABS=[['students','O‘quvchilar'],['act','Faollik'],['assign','Topshiriqlar'],['league','Reyting'],...(G3?[['photos','Rasmlar']]:[['ai','AI Writing'],['guests','Mehmonlar'],['photos','Rasmlar']]),['settings','Sozlamalar']];
async function teacherHome(tab){
  document.body.classList.remove('st-mode');
  tab=TTABS.some(t=>t[0]===tab)?tab:'students';ui.ttab=tab;setBack(null);
  if(!TD)view().innerHTML='<div class="wrap"><div class="loading" style="margin-top:60px"><div class="spin"></div>Yuklanmoqda…</div></div>';
  try{await loadT()}catch(e){view().innerHTML=`<div class="wrap"><div class="card sec"><h3>Ma’lumot yuklanmadi</h3><p class="muted">${esc(e.message)}</p><button class="btn red big" onclick="TD=null;route()">Qayta urinish</button></div></div>`;return}
  const rows=tRows();const st=rows.filter(r=>r.s.type!=='guest'),gu=rows.filter(r=>r.s.type==='guest');
  const week=Date.now()-7*864e5;
  view().innerHTML=`<div class="wrap anim tab-${tab}">
    <h1 class="pgh">Ustoz paneli</h1>
    <div class="kpis">
      <div class="card kpi"><div class="l">O‘quvchilar</div><div class="v">${st.length}</div><div class="muted ks">${tGroups().map(g=>g+' '+st.filter(r=>r.s.group===g).length).join(', ')}</div></div>
      <div class="card kpi ${G3?'hide':''}"><div class="l">Mehmonlar</div><div class="v">${gu.length}</div><div class="muted ks">${gu.filter(r=>r.s.joined&&new Date(r.s.joined).getTime()>week).length} ta shu hafta</div></div>
      <div class="card kpi"><div class="l">Bugun kirganlar</div><div class="v">${st.filter(r=>r.ac.today).length}</div><div class="muted ks">shu hafta ${st.filter(r=>r.ac.d7>0).length} o‘quvchi</div></div>
      <div class="card kpi"><div class="l">Jami km</div><div class="v">${rows.reduce((s,r)=>s+r.xp,0)}</div><div class="muted ks">hamma o‘quvchilar</div></div>
    </div>
    <div class="ttabs">${TTABS.map(([k,l])=>`<button class="${tab===k?'on':''}" data-t="${k}">${l}${k==='guests'?` <b>${gu.length}</b>`:k==='assign'?` <b>${TD.assignments.filter(a=>!a.hidden).length+(G3?0:1)}</b>`:k==='photos'&&TD.phw?` <b>${TD.phw}</b>`:''}</button>`).join('')}
      <div style="flex:1"></div><button class="btn ghost" id="tRef">Yangilash</button></div>
    <div id="tBody"></div></div>`;
  document.querySelectorAll('.ttabs [data-t]').forEach(b=>b.onclick=()=>go('#/teacher/'+b.dataset.t));
  $('#tRef').onclick=()=>{TD=null;teacherHome(tab)};
  if(tab==='assign')tAssign();else if(tab==='league')tLeague();else if(tab==='settings')tSettings();else if(tab==='ai')tAI();else if(tab==='act')tAct();else if(tab==='photos')tPhotos();else tList(tab==='guests'?gu:st,tab==='guests');
}
/* ---------- AI Writing (Gemini): settings + every check students made ---------- */
const AI_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z"/><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z"/></svg>';
const AI_TN={'1.1':'Task 1.1 · norasmiy xat','1.2':'Task 1.2 · rasmiy xat','2':'Part 2 · esse','S1.1':'Speaking 1.1 · suhbat','S1.2':'Speaking 1.2 · taqqoslash','S2':'Speaking 2 · monolog','S3':'Speaking 3 · munozara'};
const AI_CN=[['task','Topshiriq'],['fluency','Ravonlik'],['grammar','Grammatika'],['vocabulary','Lug‘at'],['organisation','Bog‘lanish'],['mechanics','Imlo'],['pronunciation','Talaffuz']];
const aiLvC=l=>l==='C1'?'#159947':l==='B2'?'#2F80ED':l==='B1'?'#D98A06':'#E3101F';
function aiDetail(c){const r=c.r||{},all=r.mistakes||[],er=all.filter(m=>m.kind!=='tip'),tp=all.filter(m=>m.kind==='tip');
  const mi=(m,i)=>`<div class="aimi"><b>${i+1}.</b> <del>${esc(m.original)}</del> → <ins>${esc(m.correction)}</ins><small>${esc(m.explain_uz)}</small></div>`;
  return `<div class="aidet">${c.task?`<div class="aiblk"><h4>Topshiriq</h4><p class="pre">${esc(c.task)}</p></div>`:''}
    <div class="aiblk"><h4>${/^S/.test(c.type)?'Aytgani (AI transkripti)':'O‘quvchi matni'} · ${c.words} so‘z</h4><p class="pre">${esc(c.text)}</p></div>
    <div class="aiblk"><h4>Ballar</h4><div class="aisc">${AI_CN.filter(([k])=>k in (r.scores||{})).map(([k,n])=>`<span><b>${r.scores[k]}/10</b>${n}</span>`).join('')}<span><b>${r.max?r.points+'/'+r.max:r.kind==='speaking'?r.pct+'%':c.score+'/75'}</b>${esc(c.level)}</span></div><p>${esc(r.summary_uz||'')}</p>${r.word_note_uz?`<p>⚠️ ${esc(r.word_note_uz)}</p>`:''}</div>
    <div class="aiblk"><h4>Xatolar (${er.length})</h4>${er.length?er.map(mi).join(''):'<p>Xato topilmadi.</p>'}</div>
    ${tp.length?`<div class="aiblk"><h4>Tavsiyalar (${tp.length}) — xato emas</h4>${tp.map(mi).join('')}</div>`:''}
    ${r.improved?`<div class="aiblk"><h4>AI yaxshilagan variant</h4><p class="pre">${esc(r.improved)}</p></div>`:''}</div>`}
async function tAI(){
  const B=$('#tBody');B.innerHTML='<div class="loading" style="margin-top:30px"><div class="spin"></div>Yuklanmoqda…</div>';
  let j=null;try{j=await cget({action:'ailist',key:U.pass},30000)}catch(e){}
  if(!j||!j.ok){B.innerHTML='<div class="card sec"><h3>Yuklanmadi</h3><p class="muted">Google skript yangilanganini tekshiring (yangi versiya), so‘ng “Yangilash”ni bosing.</p></div>';return}
  const A=j.ai,C=j.checks||[];const F=ui.aif=ui.aif||{q:'',t:''};if(ui.aiq){F.q=ui.aiq;ui.aiq=''}
  const week=Date.now()-7*864e5,wk=C.filter(c=>c.at>week),avg=C.length?Math.round(C.reduce((s,c)=>s+c.score,0)/C.length):0;
  B.innerHTML=`<div class="card sec aiset"><h3>${AI_SVG} AI Writing tekshiruvi <small>Google Gemini · bepul</small></h3>
      <p class="aist ${A.on?'on':''}">${A.on?'Yoqilgan — o‘quvchilar Writing sahifalarida va «AI Writing yordamchi»da tekshira oladi':A.hasKey?'O‘chirilgan — o‘quvchilar hozir tekshira olmaydi':'Hali ulanmagan — Gemini kalitini qo‘ying'}</p>
      ${A.hasKey?'':`<ol class="aisteps"><li><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener"><b>aistudio.google.com/apikey</b></a> sahifasini oching va Google akkauntingiz bilan kiring.</li><li><b>Create API key</b> tugmasini bosing, kalitni nusxa oling.</li><li>Kalitni pastdagi qatorga qo‘yib, <b>Ulash</b>ni bosing. Kalit faqat sizning Google skriptingizda saqlanadi.</li></ol>`}
      <div class="setrow"><input id="aiKey" type="password" autocomplete="off" placeholder="${A.hasKey?'Yangi kalit (almashtirish uchun)':'AIza…'}"><button class="btn red" id="aiKeySave">${A.hasKey?'Almashtirish':'Ulash'}</button></div>
      ${A.hasKey?`<div class="setrow airow2"><label for="aiLim">Kunlik limit, 1 o‘quvchiga</label><input id="aiLim" type="number" inputmode="numeric" min="0" max="50" value="${A.limit}"><button class="btn ghost" id="aiLimSave">Saqlash</button><button class="btn ${A.on?'ghost':'navy'}" id="aiOn">${A.on?'O‘chirish':'Yoqish'}</button></div>
      <p class="muted aihint">0 = cheksiz. Bepul Google limiti butun sayt uchun umumiy: juda ko‘p o‘quvchi bir vaqtda tekshirsa, ularga «biroz kuting» chiqadi. Bepul tarifda Google yuborilgan matnlardan o‘z mahsulotlarini yaxshilash uchun foydalanishi mumkin; o‘quvchi ismi va ID yuborilmaydi.</p>`:''}</div>
    <div class="kpis"><div class="card kpi"><div class="l">Jami tekshiruv</div><div class="v">${C.length}</div><div class="muted ks">oxirgi 300 tasi</div></div>
      <div class="card kpi"><div class="l">Shu hafta</div><div class="v">${wk.length}</div><div class="muted ks">${new Set(wk.map(c=>c.id)).size} o‘quvchi</div></div>
      <div class="card kpi"><div class="l">O‘rtacha ball</div><div class="v">${avg}</div><div class="muted ks">75 dan, taxminiy</div></div>
      <div class="card kpi"><div class="l">Foydalanganlar</div><div class="v">${new Set(C.map(c=>c.id)).size}</div><div class="muted ks">o‘quvchi</div></div></div>
    <div class="tfil"><input id="aiQ" placeholder="Ism yoki ID" value="${esc(F.q)}" aria-label="Qidirish"><select id="aiT" aria-label="Topshiriq turi"><option value="">Barcha turlar</option>${['1.1','1.2','2','S1.1','S1.2','S2','S3'].map(k=>`<option value="${k}" ${F.t===k?'selected':''}>${AI_TN[k]}</option>`).join('')}</select></div>
    <div id="aiList" class="ailist"></div>`;
  const draw=()=>{const q=F.q.toLowerCase();const L=C.filter(c=>(!F.t||c.type===F.t)&&(!q||(c.name+' '+c.id).toLowerCase().includes(q)));
    $('#aiList').innerHTML=L.length?L.map(c=>{const i=C.indexOf(c);return `<div class="card aichk"><button class="aihd" data-ai="${i}" aria-expanded="false">
        <span class="ailv" style="background:${aiLvC(c.level)}">${esc(c.level==='B1 dan past'?'B1−':c.level)}<small>${c.r&&c.r.max?c.r.points+'/'+c.r.max:c.r&&c.r.kind==='speaking'?c.r.pct+'%':c.score}</small></span>
        <span class="aitx"><b>${esc(c.name)}</b><small>${esc(c.group)} · ${AI_TN[c.type]||esc(c.type)} · ${c.words} so‘z · ${new Date(c.at).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'})}</small></span>
        <span class="aiar">›</span></button><div class="aibody" hidden></div></div>`}).join(''):'<p class="muted empty">Hali tekshiruvlar yo‘q.</p>';
    document.querySelectorAll('[data-ai]').forEach(b=>b.onclick=()=>{const bd=b.nextElementSibling,open=bd.hidden;if(open&&!bd.innerHTML)bd.innerHTML=aiDetail(C[+b.dataset.ai]);bd.hidden=!open;b.setAttribute('aria-expanded',open)})};
  $('#aiQ').oninput=e=>{F.q=e.target.value;draw()};$('#aiT').onchange=e=>{F.t=e.target.value;draw()};draw();
  const save=async(body,ok)=>{try{const x=await cpost(Object.assign({action:'setAi',key:U.pass},body));if(!x.ok)throw x;toast(x.warn==='busy'?'Kalit saqlandi. Google hozir band — birozdan keyin sinab ko‘ring.':ok);tAI()}
    catch(e){toast(e&&e.error==='badkey'?'Google bu kalitni qabul qilmadi. Kalitni tekshiring.':'Saqlanmadi. Skript yangilanganini tekshiring.');const kb=$('#aiKeySave');if(kb){kb.disabled=false;kb.textContent=A.hasKey?'Almashtirish':'Ulash'}}};
  $('#aiKeySave').onclick=()=>{const k=$('#aiKey').value.trim();if(!/^\S{20,}$/.test(k)){toast('Kalit noto‘g‘ri ko‘rinishda');return}$('#aiKeySave').disabled=true;$('#aiKeySave').textContent='Tekshirilmoqda…';save({aikey:k},'AI ulandi va yoqildi ✓')};
  if($('#aiLimSave'))$('#aiLimSave').onclick=()=>save({limit:+$('#aiLim').value||0},'Limit saqlandi');
  if($('#aiOn'))$('#aiOn').onclick=()=>save({on:!A.on},A.on?'AI o‘chirildi':'AI yoqildi');
}
/* ---------- students: groups, new students, edit, move, remove ---------- */
const tGroups=()=>{const s=new Set(GROUPS.filter(g=>g!=='GUEST'));(TD?TD.roster:[]).forEach(r=>{if(r.type!=='guest'&&r.group&&mineG(r.group))s.add(String(r.group))});return [...s]};
const isNewS=s=>!!s.joined&&Date.now()-new Date(s.joined).getTime()<14*864e5;
const normG=g=>String(g||'').toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,20);
function tList(rows,guests){
  ui.tf=ui.tf||{q:'',g:'ALL',sort:'xp'};const f=ui.tf;if(guests)f.g='ALL';
  if(f.g!=='ALL'&&f.g!=='NEW'&&f.g!=='NOPIN'&&!tGroups().includes(f.g))f.g='ALL';
  const sel=ui.sel=ui.sel instanceof Set?ui.sel:new Set();[...sel].forEach(id=>{if(!rows.some(x=>x.s.id===id))sel.delete(id)});
  const pass=x=>f.g==='ALL'||(f.g==='NEW'?isNewS(x.s):f.g==='NOPIN'?(!x.s.hasPin&&!x.s.tg):x.s.group===f.g);
  const chips=()=>guests?'':[['ALL','Barchasi',rows.length,''],...tGroups().map(g=>[g,g,rows.filter(x=>x.s.group===g).length,'']),
      ['NEW','Yangi (14 kun)',rows.filter(x=>isNewS(x.s)).length,'new'],['NOPIN','Hali kirmagan',rows.filter(x=>!x.s.hasPin&&!x.s.tg).length,'warn']]
    .map(([k,l,n,c])=>`<button class="rs-chip ${c} ${f.g===k?'on':''}" data-fg="${esc(k)}">${esc(l)} <b>${n}</b></button>`).join('');
  const bulk=()=>{const n=sel.size,box=$('#rsBulk');if(!box)return;if(!n){box.innerHTML='';box.hidden=true;return}box.hidden=false;
    box.innerHTML=`<b>${n} ta tanlandi</b><select id="rsTo" aria-label="Qaysi guruhga">${tGroups().map(g=>`<option>${esc(g)}</option>`).join('')}<option value="+">+ Yangi guruh…</option></select>
      <button class="btn red" id="rsMove">Ko‘chirish</button><button class="btn ghost" id="rsDel" style="color:#fff">O‘chirish</button><button class="btn ghost" id="rsClr" style="color:#fff">Bekor</button>`;
    $('#rsClr').onclick=()=>{sel.clear();draw()};
    $('#rsMove').onclick=async()=>{let g=$('#rsTo').value;if(g==='+'){g=normG(prompt('Yangi guruh nomi (lotin harflari, masalan: TIGERS)')||'');if(!g)return}
      if(G3&&!SITE_GROUPS.includes(g)){toast('Bu saytda faqat DOLPHINS va PENGUINS');return false}
      const b=$('#rsMove');b.disabled=true;b.textContent='Saqlanmoqda…';
      try{const j=await cpost({action:'importRoster',key:U.pass,rows:[...sel].map(id=>[id,'',g,''])});if(!j.ok)throw 0;toast(`${sel.size} ta o‘quvchi ${g} guruhiga o‘tkazildi`);sel.clear();ui.tf.g=g;TD=null;teacherHome('students')}
      catch(e){toast('Saqlanmadi');b.disabled=false;b.textContent='Ko‘chirish'}};
    $('#rsDel').onclick=()=>{const ids=[...sel];modal(`<h3>${ids.length} ta o‘quvchini o‘chirasizmi?</h3><p class="muted" style="margin-top:6px">Ular ro‘yxatdan butunlay o‘chadi va saytga kira olmaydi. Buni qaytarib bo‘lmaydi (kerak bo‘lsa qaytadan qo‘shasiz).</p>`,
      [{t:'Bekor qilish'},{t:'Ha, o‘chirish',cls:'red',f:async()=>{toast('O‘chirilmoqda…');let n=0;for(const id of ids){try{const j=await cpost({action:'editStudent',key:U.pass,id,remove:true});if(j.ok)n++}catch(e){}}
        toast(`${n} ta o‘quvchi o‘chirildi`);sel.clear();TD=null;teacherHome(guests?'guests':'students')}}])}};
  const draw=()=>{
    let r=rows.filter(x=>pass(x)&&(!f.q||(x.s.name+' '+x.s.id+' '+x.s.phone).toLowerCase().includes(f.q.toLowerCase())));
    r.sort(f.sort==='done'?(a,b)=>b.done-a.done:f.sort==='last'?(a,b)=>b.last-a.last:f.sort==='act'?(a,b)=>b.ac.d7-a.ac.d7||b.ac.cur-a.ac.cur||b.last-a.last:f.sort==='acc'?(a,b)=>(b.rs.acc==null?-1:b.rs.acc)-(a.rs.acc==null?-1:a.rs.acc):f.sort==='lazy'?(a,b)=>(a.last||0)-(b.last||0):f.sort==='name'?(a,b)=>a.s.name.localeCompare(b.s.name):f.sort==='new'?(a,b)=>new Date(b.s.joined||0)-new Date(a.s.joined||0):(a,b)=>b.xp-a.xp||a.s.name.localeCompare(b.s.name));
    if($('#rsChips'))$('#rsChips').innerHTML=chips();
    $('#tTbl').innerHTML=r.length?`<label class="muted" style="display:flex;align-items:center;gap:10px;font-weight:700;font-size:14px;margin:0 0 6px 16px"><input type="checkbox" class="rs-ck" id="rsAll" ${r.every(x=>sel.has(x.s.id))?'checked':''}> Hammasini tanlash (${r.length})</label>`+r.map(x=>`<div class="card srow rsrow${guests?'':' wact'}">
      <input type="checkbox" class="rs-ck" data-ck="${esc(x.s.id)}" ${sel.has(x.s.id)?'checked':''} aria-label="${esc(x.s.name)} ni tanlash">
      <div class="sav avw">${avHTML((TD.av||{})[x.s.id],x.s.name,frOf((TD.fr||{})[x.s.id],x.xp),'sm',(TD.ph||{})[x.s.id])}</div>
      <div class="sn"><b>${esc(x.s.name)}${isNewS(x.s)?'<span class="rs-new">YANGI</span>':''}</b><small>${guests?(x.s.joined?'kelgan: '+new Date(x.s.joined).toLocaleDateString('en-GB'):'mehmon'):`ID ${esc(x.s.id)}, ${esc(x.s.group)}, ${x.s.hasPin?'parol bor':x.s.tg?'Telegram':'<span class="nopin">hali kirmagan</span>'}${x.s.tgu?', '+esc(x.s.tgu):x.s.tg?', Telegram ✓':''}`}</small></div>
      <div class="sp2"><b>${x.xp} km</b><small>${x.rank?x.rank+'-o‘rin':''}</small></div>
      <div class="sp2 ${G3?'hide':''}"><b>${x.done}/${BOOSTER_TESTS}</b><div class="minibar"><b style="width:${x.done/BOOSTER_TESTS*100}%"></b></div><small>Booster</small></div>
      <div class="sp2"><b>${x.sdone}/${x.stot}</b><small>bosqichlar</small></div>
      ${guests?'':`<div class="sp2 sact"><b><span class="${x.ac.today?'tdy':''}" title="ketma-ket kunlar">🔥 ${x.ac.cur}</span> · ${x.ac.d7}/7 kun</b><small>${x.ac.last?esc(agoUz(x.ac.last)):'hali kirmagan'}${x.rs.n?` · <span class="pc ${pcCls(x.rs.acc)}">${x.rs.acc}%</span> (${x.rs.n})`:''}</small></div>`}
      <div class="sbtns">${x.s.phone&&x.s.phone.length===9?`<a class="btn ghost call" href="${tel(x.s.phone)}" aria-label="Qo‘ng‘iroq ${phoneNice(x.s.phone)}">📞<span>${phoneNice(x.s.phone)}</span></a>`:''}<button class="btn ghost" data-ed="${esc(x.s.id)}" aria-label="${esc(x.s.name)}: tahrirlash">✎</button><button class="btn navy" data-s="${esc(x.s.id)}">Profil</button></div>
    </div>`).join(''):'<p class="muted empty">Bu yerda hali hech kim yo‘q.</p>';
    document.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>go('#/teacher/s/'+encodeURIComponent(b.dataset.s)));
    document.querySelectorAll('[data-ed]').forEach(b=>b.onclick=()=>editStudentBox(TD.roster.find(s=>s.id===b.dataset.ed)));
    document.querySelectorAll('[data-ck]').forEach(c=>c.onchange=()=>{c.checked?sel.add(c.dataset.ck):sel.delete(c.dataset.ck);bulk();const a=$('#rsAll');if(a)a.checked=r.every(x=>sel.has(x.s.id))});
    const a=$('#rsAll');if(a)a.onchange=()=>{r.forEach(x=>a.checked?sel.add(x.s.id):sel.delete(x.s.id));draw()};
    document.querySelectorAll('[data-fg]').forEach(b=>b.onclick=()=>{f.g=b.dataset.fg;draw()});
    bulk();
  };
  $('#tBody').innerHTML=`${guests||!TD.phw?'':`<a class="phline" href="#/teacher/photos">📷 ${TD.phw} ta yangi rasm <span>Ko‘rish →</span></a>`}${guests?'':'<div class="rs-chips" id="rsChips"></div>'}<div class="tfil">
    <input id="tQ" placeholder="Ism, ID yoki telefon" value="${esc(f.q)}" aria-label="Qidirish">
    <select id="tS" aria-label="Tartib"><option value="xp">km bo‘yicha</option><option value="name" ${f.sort==='name'?'selected':''}>Ism bo‘yicha</option><option value="new" ${f.sort==='new'?'selected':''}>Yangi qo‘shilganlar</option><option value="done" ${f.sort==='done'?'selected':''}>Booster bo‘yicha</option><option value="last" ${f.sort==='last'?'selected':''}>Oxirgi faollik</option><option value="act" ${f.sort==='act'?'selected':''}>Eng faollar (7 kun)</option><option value="acc" ${f.sort==='acc'?'selected':''}>O‘rtacha natija</option><option value="lazy" ${f.sort==='lazy'?'selected':''}>Uzoq kirmaganlar</option></select>
    ${guests?'':'<button class="btn red" id="tImp">+ O‘quvchi qo‘shish</button>'}
  </div><div id="tTbl" class="slist"></div><div class="rs-bulk" id="rsBulk" hidden></div>`;
  $('#tQ').oninput=e=>{f.q=e.target.value;draw()};$('#tS').onchange=e=>{f.sort=e.target.value;draw()};
  if($('#tImp'))$('#tImp').onclick=()=>addStudentBox();
  draw();
}
/* the Ustoz "Rasmlar" tab (Profil 2.0, design §8): the photos waiting first (large, ✓ Tasdiqlash / ✗ Rad etish), then the approved
   ones (Olib tashlash, after a question). Until the server has it (api v18 + migration 004) it says so */
async function tPhotos(){const B=$('#tBody');B.innerHTML='<div class="loading" style="margin-top:30px"><div class="spin"></div>Yuklanmoqda…</div>';
  let j=null;try{j=await cget({action:'tphotos',key:U.pass},25000)}catch(e){}
  if(!j||!j.ok||!Array.isArray(j.photos)){B.innerHTML=j?'<div class="card sec phempty"><h3>Rasmlar hozircha yoqilmagan</h3><p class="muted">Server yangilangach, o‘quvchilar yuklagan rasmlar shu yerda chiqadi.</p></div>'
    :'<div class="card sec phempty"><h3>Rasmlar yuklanmadi</h3><p class="muted">Internetni tekshiring, so‘ng «Yangilash»ni bosing.</p></div>';return}
  const L=j.photos,W=L.filter(x=>x.st==='wait'&&x.n),A=L.filter(x=>x.c);
  const card=(x,w)=>`<div class="card phx ${w?'wait':''}" data-id="${esc(x.id)}"><img class="phbig" src="${esc(phSrc(w?x.n:x.c))}" alt="${esc(x.name)}" loading="lazy" decoding="async">
    <div class="phx-t"><b>${esc(x.name)}</b><small>${esc(x.group)} · ID ${esc(x.id)}${(w?x.at:x.ok)?' · '+esc(agoUz(w?x.at:x.ok)):''}</small></div>
    <div class="phx-b">${w?`<button class="btn red" data-ph="ok" data-id="${esc(x.id)}">✓ Tasdiqlash</button><button class="btn ghost" data-ph="no" data-id="${esc(x.id)}">✗ Rad etish</button>`
      :`<button class="btn ghost" data-ph="del" data-id="${esc(x.id)}">Olib tashlash</button>`}</div></div>`;
  B.innerHTML=`<p class="muted phhint">O‘quvchi yuklagan rasm siz tasdiqlaguncha sinfdoshlariga ko‘rinmaydi.</p>
    <h2 class="sech">Yangi rasmlar (${W.length})</h2>${W.length?`<div class="phgrid">${W.map(x=>card(x,1)).join('')}</div>`:'<p class="muted empty">Hozircha yangi rasm yo‘q.</p>'}
    <h2 class="sech">Tasdiqlangan rasmlar (${A.length})</h2>${A.length?`<div class="phgrid ok">${A.map(x=>card(x,0)).join('')}</div>`:'<p class="muted empty">Hali tasdiqlangan rasm yo‘q.</p>'}`;
  B.querySelectorAll('[data-ph]').forEach(b=>b.onclick=()=>{const id=b.dataset.id,st=b.dataset.ph;
    const send=async()=>{b.disabled=true;let r=null;try{r=await cpost({action:'tphoto',key:U.pass,id,st})}catch(e){}
      toast(r&&r.ok?(st==='ok'?'Tasdiqlandi':st==='no'?'Rad etildi':'Olib tashlandi'):r&&r.error==='none'?'Bu rasm allaqachon o‘zgargan':'Saqlanmadi. Qayta urining.');
      TD=null;teacherHome('photos')};
    if(st==='del')modal('<h3>Rasmni olib tashlaysizmi?</h3><p class="muted" style="margin-top:6px">Rasm o‘chiriladi. O‘quvchi xohlasa, yangisini yuklaydi.</p>',[{t:'Bekor qilish'},{t:'Olib tashlash',cls:'red',f:send}]);
    else send()})}
function grpSelect(id,cur){const gs=tGroups();if(cur&&!gs.includes(cur))gs.push(cur);
  return `<select id="${id}">${gs.map(g=>`<option ${g===cur?'selected':''}>${esc(g)}</option>`).join('')}${G3?'':'<option value="+">+ Yangi guruh…</option>'}</select><input id="${id}N" placeholder="Yangi guruh nomi, masalan: TIGERS" hidden style="margin-top:8px">`}
function bindGrp(id,F){const s=$('#'+id),n=$('#'+id+'N');F.group=s.value;s.onchange=()=>{n.hidden=s.value!=='+';F.group=s.value==='+'?normG(n.value):s.value;if(!n.hidden)n.focus()};n.oninput=()=>{n.value=n.value.toUpperCase();F.group=normG(n.value)}}
function editStudentBox(s){if(!s)return;const guest=s.type==='guest';const F={name:s.name,phone:s.phone||'',group:s.group};
  modal(`<h3>O‘quvchini tahrirlash</h3><p class="muted" style="margin-top:4px">${guest?'Mehmon':'ID '+esc(s.id)}${isNewS(s)?' · yangi qo‘shilgan':''}</p>
    <div class="rs-form"><div><label for="esN">Ism familiya</label><input id="esN" value="${esc(s.name)}" autocomplete="off"></div>
      <div class="rs-row2">${guest?'':`<div><label for="esG">Guruh</label>${grpSelect('esG',s.group)}</div>`}<div><label for="esP">Telefon (9 raqam)</label><input id="esP" inputmode="numeric" value="${esc(s.phone||'')}" placeholder="901234567"></div></div></div>
    <div class="rs-danger"><p>${guest?'Mehmonni':'O‘quvchini'} ro‘yxatdan butunlay o‘chirish</p><button class="btn ghost" id="esDel" style="color:var(--red)">O‘chirish</button></div>`,
    [{t:'Bekor qilish'},{t:'Saqlash',cls:'red',keep:1,f:async()=>{const name=cleanName(F.name).trim(),phone=F.phone.replace(/\D/g,'').slice(-9);
      if(name.split(' ').filter(Boolean).length<2){toast('Ism va familiyani yozing');return false}
      if(!guest&&!F.group){toast('Guruh nomini yozing');return false}
      if(phone&&phone.length!==9){toast('Telefon 9 ta raqam bo‘lsin');return false}
      const body={action:'editStudent',key:U.pass,id:s.id,name,phone};if(!guest)body.group=F.group;
      try{const j=await cpost(body);if(!j.ok)throw 0;toast('Saqlandi');TD=null;route()}catch(e){toast('Saqlanmadi')}}}]);
  $('#esN').oninput=e=>F.name=e.target.value;$('#esP').oninput=e=>F.phone=e.target.value;if(!guest)bindGrp('esG',F);
  $('#esDel').onclick=()=>modal(`<h3>${esc(s.name)} ni o‘chirasizmi?</h3><p class="muted" style="margin-top:6px">U ro‘yxatdan o‘chadi va saytga kira olmaydi. Buni qaytarib bo‘lmaydi (kerak bo‘lsa qaytadan qo‘shasiz).</p>`,
    [{t:'Bekor qilish'},{t:'Ha, o‘chirish',cls:'red',f:async()=>{try{const j=await cpost({action:'editStudent',key:U.pass,id:s.id,remove:true});if(!j.ok)throw 0;toast('O‘chirildi');TD=null;
      if(location.hash.startsWith('#/teacher/s/'))go('#/teacher/'+(guest?'guests':'students'),true);else route()}catch(e){toast('Xatolik')}}}]);
}
function nextId(){const n=TD.roster.map(s=>+s.id).filter(x=>x>0&&x<1e7);return n.length?String(Math.max(...n)+1):''}
function parseRoster(txt){
  return txt.split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{const m=l.match(/^(\S*?\d{3,}\S*)[\s,;|\t]+(.*)$/)||l.match(/^(\S*?\d{3,}\S*)$/);if(!m)return null;
    const name=cleanName((m[2]||'').replace(/[\t|;]+/g,' ').replace(/\+?\d[\d\s-]{8,}$/,'')).trim();return{id:m[1].replace(/[^\w-]/g,''),name}}).filter(Boolean);
}
function addStudentBox(mode){mode=mode||'one';const F={id:nextId(),name:'',phone:'',group:ui.tf&&tGroups().includes(ui.tf.g)?ui.tf.g:tGroups()[0]};
  const known=new Set(TD.roster.map(s=>s.id));
  modal(`<h3>O‘quvchi qo‘shish</h3>
    <div class="seg rs-tabs"><button class="${mode==='one'?'on':''}" id="adOne">Bitta</button><button class="${mode==='list'?'on':''}" id="adList">Ro‘yxat bilan</button></div>
    ${mode==='one'?`<div class="rs-form">
      <div class="rs-row2"><div><label for="adI">ID raqam</label><input id="adI" inputmode="numeric" value="${esc(F.id)}"></div><div><label for="adG">Guruh</label>${grpSelect('adG',F.group)}</div></div>
      <div><label for="adN">Ism familiya</label><input id="adN" placeholder="Ali Valiyev" autocomplete="off"></div>
      <div><label for="adP">Telefon (ixtiyoriy, 9 raqam)</label><input id="adP" inputmode="numeric" placeholder="901234567"></div>
      <p class="muted" style="margin:0;font-size:14px">O‘quvchi birinchi kirishda shu ID bilan o‘ziga parol o‘ylab topadi.</p></div>`
    :`<p class="muted" style="margin:6px 0 10px">Har bir qatorda: ID va to‘liq ism familiya. Ro‘yxatda bor o‘quvchilar o‘zgarmaydi, faqat yangilari qo‘shiladi.</p>
      <div class="rs-form" style="margin-bottom:10px"><div><label for="adG">Guruh</label>${grpSelect('adG',F.group)}</div></div>
      <textarea id="impT" class="imptxt" rows="7" placeholder="63050 Ali Valiyev&#10;63051 Vali Aliyev"></textarea>
      <p class="muted" id="impInfo" style="font-size:14px;margin:8px 0 0"></p>`}`,
    [{t:'Bekor qilish'},{t:'Qo‘shish',cls:'red',keep:1,f:async()=>{const g=F.group;if(!g){toast('Guruh nomini yozing');return false}
      if(G3&&!SITE_GROUPS.includes(g)){toast('Bu saytda faqat DOLPHINS va PENGUINS');return false}
      let rows;
      if(mode==='one'){const id=F.id.trim().replace(/[^\w-]/g,''),name=cleanName(F.name).trim(),ph=F.phone.replace(/\D/g,'').slice(-9);
        if(!id){toast('ID yozing');return false}if(known.has(id)){toast('Bu ID allaqachon bor');return false}
        if(name.split(' ').filter(Boolean).length<2){toast('Ism va familiyani yozing');return false}if(ph&&ph.length!==9){toast('Telefon 9 ta raqam bo‘lsin');return false}
        rows=[[id,name,g,ph]]}
      else{const rr=F.rows||[];if(!rr.length){toast('Ro‘yxat bo‘sh');return false}const bad=rr.filter(r=>!r.name&&!known.has(r.id));if(bad.length){toast(`${bad.length} ta yangi ID uchun ism yo‘q`);return false}
        rows=rr.map(r=>[r.id,r.name,known.has(r.id)?'':g,''])}
      try{const j=await cpost({action:'importRoster',key:U.pass,rows});if(!j.ok)throw 0;toast(mode==='one'?'O‘quvchi qo‘shildi ✓':`Qo‘shildi: ${j.added}, yangilandi: ${j.updated}`);ui.tf=Object.assign(ui.tf||{},{g:'NEW',sort:'new'});TD=null;teacherHome('students')}catch(e){toast('Saqlanmadi')}}}]);
  $('#adOne').onclick=()=>addStudentBox('one');$('#adList').onclick=()=>addStudentBox('list');bindGrp('adG',F);
  if(mode==='one'){$('#adI').oninput=e=>F.id=e.target.value;$('#adN').oninput=e=>F.name=e.target.value;$('#adP').oninput=e=>F.phone=e.target.value;$('#adN').focus()}
  else{const t=$('#impT');t.oninput=()=>{F.rows=parseRoster(t.value);const nw=F.rows.filter(r=>!known.has(r.id)).length;
    $('#impInfo').textContent=F.rows.length?`${F.rows.length} ta qator: ${nw} ta yangi, ${F.rows.length-nw} ta bor`:''};t.focus()}
}
function tSettings(){
  if(G3){   /* api-g3 (01.12.2026, the split): the teacher password, guest code, Telegram bot and AI are shared by every site and changed only in the Multi-Level panel */
    $('#tBody').innerHTML=`<div class="setg">
    <div class="card sec"><h3>Umumiy sozlamalar</h3>
      <p class="muted">Bu sozlamalar Multi-Level panelida: ustoz paroli, mehmon kodi, Telegram bot va AI kaliti. Ularni o‘sha yerda o‘zgartiring.</p>
      <a class="btn navy" href="https://toxirovteacher.github.io/edunest-multilevel/" target="_blank" rel="noopener">Multi-Level platformasiga o‘tish</a></div>
    <div class="card sec"><h3>Telegram bot</h3>
      ${TD.tgBot?`<p class="muted">Ulangan: <a href="https://t.me/${esc(TD.tgBot)}" target="_blank" rel="noopener"><b>@${esc(TD.tgBot)}</b></a>. O‘quvchilar saytga Telegram orqali kiradi; ularning Telegram raqami va @username’i ro‘yxatda ko‘rinadi.</p>`:'<p class="muted">Bot ulanmagan.</p>'}
      <p><b>${TD.roster.filter(r=>r.type!=='guest'&&r.tg).length}</b> / ${TD.roster.filter(r=>r.type!=='guest').length} o‘quvchi Telegram ulagan.</p></div>
    <div class="card sec"><h3>O‘quvchi parollari</h3>
      <p class="muted">Har bir o‘quvchi birinchi kirishda o‘ziga 4–8 xonali parol o‘ylab topadi. Parolni unutgan o‘quvchining profilini oching va “Parolni yangilash” ni bosing: keyingi kirishda u yangi parol o‘ylab topadi.</p>
      <p><b>${TD.roster.filter(r=>r.type!=='guest'&&r.hasPin).length}</b> / ${TD.roster.filter(r=>r.type!=='guest').length} o‘quvchi parol o‘rnatgan.</p></div>
  </div>`;return}
  $('#tBody').innerHTML=`<div class="setg">
    <div class="card sec"><h3>Mehmon kodi</h3>
      <p class="muted">Yangi kelgan o‘quvchilarga darsda ayting. Kodsiz hech kim mehmon sifatida kira olmaydi. Mehmonlar 3 kun foydalanadi.</p>
      <div class="gcode">${esc(TD.guestCode||'')}</div>
      <div class="setrow"><input id="gcNew" inputmode="numeric" placeholder="Yangi kod (kamida 4 belgi)" maxlength="12"><button class="btn red" id="gcSave">Almashtirish</button></div></div>
    <div class="card sec"><h3>Ustoz paroli</h3>
      <p class="muted">Kamida 8 belgi: harf, raqam va belgi aralash bo‘lsin. Almashtirgandan keyin barcha qurilmalarda yangi parol bilan kirasiz.</p>
      <div class="setrow"><input id="tpNew" type="password" autocomplete="new-password" placeholder="Yangi parol"><input id="tpNew2" type="password" autocomplete="new-password" placeholder="Takrorlang"></div>
      <button class="btn navy" id="tpSave" style="margin-top:10px">Parolni almashtirish</button></div>
    <div class="card sec"><h3>Telegram bot</h3>
      ${TD.tgBot?`<p class="muted">Ulangan: <a href="https://t.me/${esc(TD.tgBot)}" target="_blank" rel="noopener"><b>@${esc(TD.tgBot)}</b></a>. O‘quvchilar saytga Telegram orqali kiradi; ularning Telegram raqami va @username’i ro‘yxatda ko‘rinadi.</p>
        <p><b>${TD.roster.filter(r=>r.type!=='guest'&&r.tg).length}</b> / ${TD.roster.filter(r=>r.type!=='guest').length} o‘quvchi Telegram ulagan.</p>`
      :`<p class="muted">BotFather bergan tokenni shu yerga qo‘ying. Token faqat sizning Google skriptingizda saqlanadi, saytda ko‘rinmaydi.</p>`}
      <div class="setrow"><input id="tgTok" type="password" autocomplete="off" placeholder="${TD.tgBot?'Yangi token (almashtirish uchun)':'123456789:AA…'}"><button class="btn red" id="tgSave">${TD.tgBot?'Almashtirish':'Ulash'}</button></div></div>
    <div class="card sec"><h3>O‘quvchi parollari</h3>
      <p class="muted">Har bir o‘quvchi birinchi kirishda o‘ziga 4–8 xonali parol o‘ylab topadi. Parolni unutgan o‘quvchining profilini oching va “Parolni yangilash” ni bosing: keyingi kirishda u yangi parol o‘ylab topadi.</p>
      <p><b>${TD.roster.filter(r=>r.type!=='guest'&&r.hasPin).length}</b> / ${TD.roster.filter(r=>r.type!=='guest').length} o‘quvchi parol o‘rnatgan.</p></div>
  </div>`;
  $('#tgSave').onclick=async()=>{const t=$('#tgTok').value.trim();if(!/^\d{6,12}:[\w-]{30,}$/.test(t)){toast('Token noto‘g‘ri ko‘rinishda');return}
    $('#tgSave').disabled=true;try{const j=await cpost({action:'setBotToken',key:U.pass,token:t});if(!j.ok)throw j;sstore(ST+'tgbot',null);toast('Bot ulandi: @'+j.bot);TD=null;teacherHome('settings')}
    catch(e){$('#tgSave').disabled=false;toast(e&&e.error==='token'?'Telegram bu tokenni qabul qilmadi':'Ulab bo‘lmadi. Skriptga ruxsat berilganini tekshiring.')}};
  $('#gcSave').onclick=async()=>{const c=$('#gcNew').value.trim();if(c.length<4){toast('Kamida 4 belgi');return}
    try{const j=await cpost({action:'setGuestCode',key:U.pass,code:c});if(!j.ok)throw 0;toast('Mehmon kodi almashtirildi');TD=null;teacherHome('settings')}catch(e){toast('Saqlanmadi')}};
  $('#tpSave').onclick=()=>{const a=$('#tpNew').value,b=$('#tpNew2').value;
    if(a.length<8){toast('Kamida 8 belgi');return}if(a!==b){toast('Parollar bir xil emas');return}
    modal('<h3>Parolni almashtirasizmi?</h3><p class="muted" style="margin-top:6px">Yangi parolni eslab qoling yoki xavfsiz joyga yozib qo‘ying.</p>',[{t:'Bekor qilish'},{t:'Almashtirish',cls:'red',f:async()=>{
      try{const j=await cpost({action:'setTeacherKey',key:U.pass,newKey:a});if(!j.ok)throw 0;U.pass=a;sstore(ST+'t',a);toast('Parol almashtirildi')}catch(e){toast('Saqlanmadi')}}}])};
}
function tLeague(){
  ui.lg=ui.lg||{g:GROUPS.find(g=>TD.roster.some(s=>s.group===g))||'SHARKS'};const L=ui.lg;
  const groups=GROUPS.filter(g=>TD.roster.some(s=>s.group===g));const rows=groupRank(L.g);
  $('#tBody').innerHTML=`<div class="mkbar"><div class="seg">${groups.map(g=>`<button class="${g===L.g?'on':''}" data-lg="${g}">${g==='GUEST'?'Mehmonlar':g}</button>`).join('')}</div></div>
    <div class="card lgtab"><table><thead><tr><th>O‘rin</th><th>O‘quvchi</th>${G3?'':'<th>Booster</th>'}<th>Topshiriqlar</th><th>Seriya sovg‘asi</th><th>Jami km</th></tr></thead>
    <tbody>${rows.map(r=>`<tr><td><b>${r.r}</b></td><td><button class="lnk" data-s="${esc(r.s.id)}">${esc(r.s.name)}</button></td>${G3?'':`<td>${r.o.B}<small> / ${r.o.bn} test</small></td>`}<td>${r.o.A}<small> / ${r.o.an} bosqich</small></td><td>${r.o.G||0}<small> · eng uzun ${actT(r.s.id).best} kun</small></td><td><b>${r.o.T}</b></td></tr>`).join('')}</tbody></table></div>`;
  document.querySelectorAll('[data-lg]').forEach(b=>b.onclick=()=>{L.g=b.dataset.lg;tLeague()});
  document.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>go('#/teacher/s/'+encodeURIComponent(b.dataset.s)));
}
function stepRow(i,s){return `<div class="steprow" data-k="${i}"><span class="stn">${i+1}</span><input class="stT" placeholder="Bosqich nomi, masalan: Test ${i+1}" value="${esc(s.t||'')}" aria-label="Bosqich ${i+1} nomi"><input class="stL" placeholder="Havola (ixtiyoriy)" value="${esc(s.l||'')}" inputmode="url" aria-label="Bosqich ${i+1} havolasi"><button class="btn ghost stX" aria-label="Bosqichni o‘chirish">✕</button></div>`}
/* V2 06.12.2026 (G2-04): one snapshot per published map and group: topshirdi / qayta mashq kerak / boshlagan / topshirmadi.
   Only data the panel already has (progress + the saved result text, e.g. "7/10 to‘g‘ri"). "Qayta mashq kerak" = some step's saved
   result under 60%; a step without a result text is not judged. Names link to the student's existing page; nothing new is tracked */
const REVIEW_BELOW=0.6;
function snapOf(a,x){const pr=TD.progress[x.s.id]||{},inf=(TD.info||{})[x.s.id]||{};
  const low=a.steps.map((s,i)=>{const m=/(\d+)\s*\/\s*(\d+)/.exec(inf[a.aid+':'+i]||'');return pr[a.aid+':'+i]==='done'&&m&&+m[2]>0&&+m[1]/+m[2]<REVIEW_BELOW?(i+1)+'-bosqich '+m[1]+'/'+m[2]:null}).filter(Boolean);
  const fin=a.steps.every((_,i)=>pr[a.aid+':'+i]==='done'),st=a.steps.some((_,i)=>pr[a.aid+':'+i]);
  return{st:low.length?'rev':fin?'fin':st?'part':'none',low}}
function snapHTML(a,rows){
  const gs=tGroups().filter(g=>rows.some(x=>x.s.type!=='guest'&&x.s.group===g&&forGroup(a,g)));
  if(!gs.length)return '<p class="snap-none muted">Bu topshiriq ko‘rinadigan o‘quvchi yo‘q.</p>';
  const L=[['rev','⚠ Qayta mashq kerak'],['part','◐ Boshlagan, tugatmagan'],['none','○ Topshirmadi'],['fin','✓ Topshirdi']];
  return gs.map(g=>{const who=rows.filter(x=>x.s.type!=='guest'&&x.s.group===g).map(x=>({x,...snapOf(a,x)}));
    const by=k=>who.filter(w=>w.st===k);
    return `<details class="snap"><summary><b>${esc(g)}</b> ${L.map(([k,l])=>`<span class="snp ${k}">${l}: <b>${by(k).length}</b></span>`).join('')}</summary>
      ${L.map(([k,l])=>by(k).length?`<div class="snap-g"><small>${l}</small><ul>${by(k).map(w=>`<li><a href="#/teacher/s/${encodeURIComponent(w.x.s.id)}">${esc(w.x.s.name)}</a>${w.low.length?` <small>${esc(w.low.join(', '))}</small>`:''}</li>`).join('')}</ul></div>`:'').join('')}
      <p class="muted snap-n">Qayta mashq kerak: biror bosqich natijasi 60% dan past. Natijasi yozilmagan bosqich baholanmaydi. Boshlagan: kamida bitta bosqichni ochgan yoki bajargan.</p></details>`}).join('')}
function tAssign(){
  const rows=tRows();
  const cnt=a=>{const who=rows.filter(x=>forGroup(a,x.s.group));const pr=id=>TD.progress[id]||{};
    const fin=who.filter(x=>a.steps.every((_,i)=>pr(x.s.id)[a.aid+':'+i]==='done')).length;
    const st=who.filter(x=>a.steps.some((_,i)=>pr(x.s.id)[a.aid+':'+i])).length;return{tot:who.length,fin,st}};
  const bRows=rows.filter(x=>x.s.type!=='guest');
  ui.steps=ui.steps||[{t:'',l:''}];
  /* a map published before 20.11.2026 may still link mashq.html#d=gr1… : the same material as grammar.html#d=gr1… */
  const sameL=(x,y)=>String(x||'').replace(/^grammar\.html#/,'mashq.html#')===String(y||'').replace(/^grammar\.html#/,'mashq.html#');
  const pub=c=>TD.assignments.find(a=>a.steps[0]&&sameL(a.steps[0].l,c.steps[0].l));
  const libHTML=G3?'':`<div class="card sec lib">
    <h3>Tayyor materiallar</h3>
    <p class="muted" style="font-size:14px;margin:4px 0 10px">Saytga yuklangan materiallar. “E’lon qilish”ni bossangiz, o‘quvchilar sahifasida xarita bo‘lib chiqadi. Keyin pastdagi ro‘yxatdan yashirish yoki o‘chirish mumkin.</p>
    <div class="field"><label>Kimlarga e’lon qilinsin</label><div class="gchips">${[...GROUPS.filter(g=>g!=='GUEST'),'ALL'].map(g=>`<button class="lgchip gchip ${g==='ALL'?'':'on'}" data-lg="${g}">${g==='ALL'?'Hammaga (mehmonlar ham)':g}</button>`).join('')}</div></div>
    <div class="liblist">${LIB.map((c,i)=>{const a=pub(c),cv=COVERS[c.cover]||{c1:'#141B2D',c2:'#E3101F'};return `<div class="libitem ${a?'on':''}">
      <span class="libsw" style="--c1:${cv.c1};--c2:${cv.c2}">${c.steps.length}</span>
      <div class="libtx"><b>${esc(c.title)}</b><small>${c.steps.length} bosqich · har biri ${c.xp} km · ${esc(c.note)}</small><a class="liblink" href="${esc(c.steps.length>1?docHome(c.steps[0].l):c.steps[0].l)}" target="_blank" rel="noopener">Ko‘rib chiqish →</a></div>
      ${a?`<span class="tag ok">${a.hidden?'E’lon qilingan (yashirilgan)':'✓ E’lon qilingan'}</span>`:`<button class="btn red libpub" data-lib="${i}">E’lon qilish</button>`}</div>`}).join('')}</div>
    ${LIB.some(c=>!pub(c))?`<button class="btn ghost" id="libAll" style="margin-top:12px">Hammasini e’lon qilish</button>`:''}
  </div>`;
  const formHTML=`<div class="card sec">
    <h3>Yangi topshiriq (xarita)</h3>
    <p class="muted" style="font-size:14px;margin:4px 0 6px">Har bir bosqich o‘quvchi xaritasida bitta nuqta bo‘ladi. Bosqichlar ketma-ket ochiladi.</p>
    <div class="agrid">
      <div class="field"><label for="aT">Nomi</label><input id="aT" placeholder="Listening Part 2 Booster"></div>
      <div class="field"><label for="aN">Qisqa izoh (ixtiyoriy)</label><input id="aN" placeholder="9 ta test, har biri skript bilan"></div>
    </div>
    <div class="field"><label>Bosqichlar</label><div id="stList">${ui.steps.map((s,i)=>stepRow(i,s)).join('')}</div>
      <button class="btn ghost" id="stAdd" style="margin-top:8px">+ Bosqich qo‘shish</button></div>
    <div class="agrid">
      <div class="field"><label for="aX">Har bir bosqich uchun km</label><input id="aX" type="number" min="1" max="100" value="10" inputmode="numeric"></div>
      <div class="field"><label>Kimlarga</label><div class="gchips">${['ALL',...GROUPS].map(g=>`<button class="gchip ${g==='ALL'?'on':''}" data-g="${g}">${g==='ALL'?'Hammaga':g==='GUEST'?'Mehmonlar':g}</button>`).join('')}</div></div>
    </div>
    <div class="field"><label>Banner</label><div class="cvchips">${Object.entries(COVERS).filter(([k])=>k!=='booster'&&(G3?!/^(rp|wr|ai)/.test(k):!/^(u\d|rc)/.test(k))).map(([k,c],j)=>`<button class="cvchip ${j?'':'on'}" data-cv="${k}" style="--c1:${c.c1};--c2:${c.c2}">${c.l}</button>`).join('')}</div></div>
    <button class="btn red big" id="aAdd" style="margin-top:14px">E’lon qilish</button>
  </div>
  `,listHTML=`<h2 class="sech">Barcha topshiriqlar</h2>
  <div class="alist">
    <div class="card asg main ${G3?'hide':''}"><div class="aic">📖</div><div class="atx"><div class="at">Reading Part 1 Booster</div><div class="as">30 bosqich, har doim hammaga ko‘rinadi. km avtomatik.</div>
      <div><span class="tag ok">${bRows.filter(x=>x.done>=BOOSTER_TESTS).length}/${bRows.length} tugatdi</span> <span class="tag">${bRows.filter(x=>x.done).length} boshladi</span></div></div></div>
    ${TD.assignments.slice().reverse().map(a=>{const c=cnt(a);return `<div class="card asg ${a.hidden?'hid':''}">
    <div class="aic">${a.hidden?'🙈':'🗺️'}</div>
    <div class="atx"><div class="at">${esc(a.title)}</div><div class="as">${a.steps.length} bosqich, har biri ${a.xp} km, ${esc(a.groups==='ALL'?'hammaga':a.groups)}${a.note?', '+esc(a.note):''}</div>
      <div><span class="tag ok">${c.fin}/${c.tot} tugatdi</span> <span class="tag">${c.st} boshladi</span></div>${a.hidden?'':snapHTML(a,rows)}</div>
    <div class="abtns"><button class="btn ghost" data-hide="${a.aid}" data-h="${a.hidden?0:1}">${a.hidden?'Ko‘rsatish':'Yashirish'}</button><button class="btn ghost" data-del="${a.aid}" aria-label="O‘chirish">🗑</button></div>
  </div>`}).join('')}</div>`;
  /* 06.12.2026 (from Multi-Level's "Topshiriqlar in 3 parts", e7f325c): General English 3 has no ready materials, so two parts:
     🗺️ E’lon qilingan / ＋ Yangi xarita. The group chips and the server calls stay as they were */
  {const sec=ui.asec=ui.asec==='new'?'new':'pub',nPub=TD.assignments.filter(a=>!a.hidden).length;
    $('#tBody').innerHTML=`<div class="gav asv" role="tablist">${[['pub','🗺️ E’lon qilingan',nPub],['new','＋ Yangi xarita','']].map(([k,l,n])=>`<button class="${sec===k?'on':''}" data-as="${k}" role="tab" aria-selected="${sec===k}">${l}${n!==''?` <b>${n}</b>`:''}</button>`).join('')}</div>
    <div class="asp ${sec==='pub'?'':'hide'}" data-asp="pub">${listHTML}</div><div class="asp ${sec==='new'?'':'hide'}" data-asp="new">${formHTML}</div>`;
    document.querySelectorAll('[data-as]').forEach(b=>b.onclick=()=>{ui.asec=b.dataset.as;
      document.querySelectorAll('[data-as]').forEach(x=>{const on=x===b;x.classList.toggle('on',on);x.setAttribute('aria-selected',on)});
      document.querySelectorAll('[data-asp]').forEach(p=>p.classList.toggle('hide',p.dataset.asp!==ui.asec))})}
  const sync=()=>{ui.steps=[...document.querySelectorAll('.steprow')].map(r=>({t:r.querySelector('.stT').value,l:r.querySelector('.stL').value}))};
  const redraw=()=>{$('#stList').innerHTML=ui.steps.map((s,i)=>stepRow(i,s)).join('')};
  $('#stList').oninput=sync;
  document.querySelectorAll('.cvchip').forEach(b=>b.onclick=()=>document.querySelectorAll('.cvchip').forEach(x=>x.classList.toggle('on',x===b)));
  $('#stList').onclick=e=>{const b=e.target.closest('.stX');if(!b)return;sync();ui.steps.splice(+b.closest('.steprow').dataset.k,1);if(!ui.steps.length)ui.steps=[{t:'',l:''}];redraw()};
  $('#stAdd').onclick=()=>{sync();ui.steps.push({t:'',l:''});redraw();const r=document.querySelectorAll('.steprow');r[r.length-1].querySelector('.stT').focus()};
  const chips=(sel,attr)=>document.querySelectorAll(sel).forEach(b=>b.onclick=()=>{const all=b.dataset[attr]==='ALL';
    document.querySelectorAll(sel).forEach(x=>{if(all)x.classList.toggle('on',x===b);else if(x.dataset[attr]==='ALL')x.classList.remove('on')});
    if(!all)b.classList.toggle('on');if(!document.querySelector(sel+'.on'))document.querySelector(sel+'[data-'+attr+'="ALL"]').classList.add('on')});
  chips('.gchip[data-g]','g');chips('.lgchip','lg');
  const libPub=async list=>{const g=[...document.querySelectorAll('.lgchip.on')].map(x=>x.dataset.lg).join(',')||'ALL';
    document.querySelectorAll('.libpub,#libAll').forEach(b=>b.disabled=true);let n=0;
    try{for(const c of list){const j=await cpost({action:'addAssign',key:U.pass,title:c.title,note:c.note,steps:c.steps,xp:c.xp,groups:g,cover:c.cover});if(!j.ok)throw 0;n++;
        if(c.steps.some(x=>isExam(x.l))){const d=examDoc(c.steps[0].l);const old=TD.assignments.filter(a=>!a.hidden&&a.steps.length>1&&a.steps.every(x=>examDoc(x.l)===d&&!isExam(x.l)));
          for(const o of old)await cpost({action:'editAssign',key:U.pass,aid:o.aid,hidden:true})}}
      toast(n>1?n+' ta material e’lon qilindi':'E’lon qilindi')}catch(e){toast(n?n+' tasi e’lon qilindi, qolgani chiqmadi. Qayta urining.':'E’lon qilinmadi. Qayta urining.')}
    TD=null;try{await loadT()}catch(e){}teacherHome('assign')};
  document.querySelectorAll('.libpub').forEach(b=>b.onclick=()=>libPub([LIB[+b.dataset.lib]]));
  const la=$('#libAll');if(la)la.onclick=()=>{const todo=LIB.filter(c=>!pub(c));modal(`<h3>${todo.length} ta materialni e’lon qilasizmi?</h3><p class="muted" style="margin-top:6px">${todo.map(c=>esc(c.title)).join(', ')}.</p>`,[{t:'Bekor qilish'},{t:'E’lon qilish',cls:'red',f:()=>libPub(todo)}])};
  $('#aAdd').onclick=async()=>{sync();const t=$('#aT').value.trim();if(!t){toast('Nomini yozing');$('#aT').focus();return}
    const steps=ui.steps.map((s,i)=>{let l=s.l.trim();if(l&&!/^https?:\/\//.test(l)&&!/^(mashq|viewer|grammar)\.html#/.test(l))l='https://'+l;return{t:s.t.trim()||('Bosqich '+(i+1)),l}}).filter((s,i)=>s.t||s.l);
    const g=[...document.querySelectorAll('.gchip[data-g].on')].map(x=>x.dataset.g).join(',')||'ALL';
    $('#aAdd').disabled=true;$('#aAdd').textContent='E’lon qilinmoqda…';
    const cover=(document.querySelector('.cvchip.on')||{}).dataset?.cv||'';
    try{const j=await cpost({action:'addAssign',key:U.pass,title:t,note:$('#aN').value.trim(),steps,xp:+$('#aX').value||10,groups:g,cover});if(!j.ok)throw 0;
      ui.steps=null;ui.asec='pub';toast('E’lon qilindi');TD=null;await loadT();teacherHome('assign')}catch(e){toast('E’lon qilinmadi. Qayta urining.');$('#aAdd').disabled=false;$('#aAdd').textContent='E’lon qilish'}};
  document.querySelectorAll('[data-hide]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await cpost({action:'editAssign',key:U.pass,aid:b.dataset.hide,hidden:b.dataset.h==='1'});TD=null;await loadT();teacherHome('assign')}catch(e){toast('Xatolik')}});
  document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>modal('<h3>Topshiriqni o‘chirasizmi?</h3><p class="muted" style="margin-top:6px">O‘quvchilar uni boshqa ko‘rmaydi va bu topshiriq uchun olingan km hisobdan chiqadi.</p>',
    [{t:'Bekor qilish'},{t:'O‘chirish',cls:'red',f:async()=>{try{await cpost({action:'editAssign',key:U.pass,aid:b.dataset.del,remove:true});TD=null;await loadT();teacherHome('assign')}catch(e){toast('Xatolik')}}}]));
}
/* ---------- monitoring (Multi-Level, 25.11.2026): what each student does, every checked result with every answer ---------- */
function resRow(r,who){const pc=pctOf(r);
  return `<button class="rrow lnkrow" data-rp="${r.p}"><span class="rsc ${pcCls(pc)}">${r.k==='exam'&&r.b!=null?r.b:r.ok+'/'+r.of}</span>
    <span class="rtx"><b>${who?esc(who)+' · ':''}${esc(r.ti||'Mashq')}</b><small>${dmY(r.at)} ${hm(r.at)}${r.sec?' · '+durUz(r.sec):''}${r.k==='exam'?' · '+(r.lv?esc(r.lv):'')+' · '+r.ok+'/'+r.of:''}</small></span><em>${pc}%</em><span class="aiar">›</span></button>`}
function bindRes(){document.querySelectorAll('[data-rp]').forEach(b=>b.onclick=()=>resDetail(+b.dataset.rp))}
async function resDetail(p){
  modal('<div class="loading"><div class="spin"></div>Yuklanmoqda…</div>',[{t:'Yopish'}]);
  let j=null;try{j=await cget({action:'tdet',key:U.pass,p},20000)}catch(e){}
  const box=document.querySelector('.modal-bg .modal')||document.querySelector('.modal-bg>div');if(!box)return;const tgt=box.querySelector('.loading');
  if(!j||!j.ok){if(tgt)tgt.outerHTML='<p class="muted">Yuklanmadi. Qayta urinib ko‘ring.</p>';return}
  const r=j.r,pc=pctOf(r),s=(TD.roster.find(x=>x.id===r.id)||{name:r.id});
  const html=`<div class="rdet"><small class="muted">${esc(s.name)} · ${dmY(r.at)} ${hm(r.at)}${r.sec?' · '+durUz(r.sec):''}</small><h3>${esc(r.ti||'Mashq')}</h3>
    <div class="rdsum"><span class="rsc ${pcCls(pc)}">${r.ok}/${r.of}</span><b>${pc}%</b>${r.k==='exam'&&r.b!=null?`<span class="tag ok">${r.b} ball · ${esc(r.lv||'')}</span>`:''}</div>
    ${r.per&&r.per.length?`<table class="rdper"><tbody>${r.per.map(x=>`<tr><td>${esc(x.l)}</td><td>${esc(x.t||'')}</td><td><b>${x.ok}/${x.of}</b></td></tr>`).join('')}</tbody></table>`:''}
    <h4>Har bir javob</h4><div class="dets">${(r.det||[]).map(([n,g,ok,rt])=>`<div class="det ${ok?'ok':'bad'}"><b>${esc(n)}</b><span>${g?esc(g):'<i>bo‘sh</i>'}</span>${ok?'<em class="okm">✓</em>':`<em>to‘g‘ri: ${esc(rt)}</em>`}</div>`).join('')||'<p class="muted">Javoblar saqlanmagan.</p>'}</div></div>`;
  if(tgt)tgt.outerHTML=html}
function tStuAct(j){const a=actOf(j),R=j.res||[],avg=R.length?Math.round(R.reduce((q,r)=>q+pctOf(r),0)/R.length):null;
  const byT=R.slice().sort((q,w)=>q.at-w.at);
  const acc=byT.slice(-30).map(r=>({l:dmY(r.at),v:pctOf(r),t:r.ok+'/'+r.of+' · '+pctOf(r)+'%'}));
  const ex=byT.filter(r=>r.k==='exam'&&r.b!=null).map(r=>({l:dmY(r.at),v:r.b,t:r.b+' ball · '+(r.lv||'')}));
  const sk={};R.forEach(r=>{const k=skillOf(r,TD.assignments);(sk[k]=sk[k]||[]).push(pctOf(r))});
  const skills=Object.entries(sk).map(([k,v])=>[k,Math.round(v.reduce((q,w)=>q+w,0)/v.length),v.length]).sort((q,w)=>w[2]-q[2]);
  return `<div class="pft tpft">
    <div class="card"><b>🔥 ${a.cur}</b><span>kun ketma-ket${a.today?' · bugun kirdi':''}</span></div>
    <div class="card"><b>${a.best}</b><span>eng uzun seriya</span></div>
    <div class="card"><b>${a.total}</b><span>jami faol kun</span></div>
    <div class="card"><b>${R.length}</b><span>tekshirilgan mashq</span></div>
    <div class="card"><b>${avg==null?'–':avg+'<small>%</small>'}</b><span>o‘rtacha natija</span></div>
    <div class="card"><b>${(j.xp&&j.xp.G)||0}</b><span>seriya sovg‘a km</span></div></div>
  ${acc.length?`<div class="card pfc"><h3>Natijalar chizig‘i <small>oxirgi ${acc.length} ta, foizda</small></h3><div class="cwrap" style="--cc:#E3101F">${lineChart(acc,{min:0,max:100,unit:'%',grid:[0,50,100],label:'Natijalar'})}</div></div>`:''}
  ${ex.length?`<div class="card pfc"><h3>Mock testlar <small>ball, 75 dan</small></h3><div class="cwrap" style="--cc:#159947">${lineChart(ex,{min:0,max:75,grid:[0,38,75],bands:[[38,'B1'],[51,'B2'],[65,'C1']],label:'Mock testlar'})}</div></div>`:''}
  ${skills.length?`<div class="card pfc"><h3>Ko‘nikmalar <small>o‘rtacha foiz</small></h3><div class="skl">${skills.map(([k,v,n])=>`<div class="skr"><span>${esc(k)}<small>${n} ta</small></span><div class="skb"><b class="${pcCls(v)}" style="width:${Math.max(3,v)}%"></b></div><em>${v}%</em></div>`).join('')}</div></div>`:''}
  <div class="card pfc"><h3>Faollik kalendari <small>oxirgi 12 hafta</small></h3>${heatHTML(a.days,a.now,12)}</div>
  <h2 class="sech" id="thH">📜 O‘quvchi tarixi</h2><div id="tHist"><div class="card"><div class="loading"><div class="spin"></div>Yuklanmoqda…</div></div></div>
  <h2 class="sech">Kirish tarixi</h2><div class="card" id="tVis"><div class="loading"><div class="spin"></div>Yuklanmoqda…</div></div>`}
async function tVisits(id){let j=null;try{j=await cget({action:'tvis',key:U.pass,id},20000)}catch(e){}const b=$('#tVis');if(!b)return;
  if(!j||!j.ok){b.innerHTML='<p class="muted">Yuklanmadi.</p>';return}
  const V=j.vis.slice().reverse();b.innerHTML=V.length?`<table class="vtab"><thead><tr><th>Kun</th><th>Birinchi kirish</th><th>Oxirgi faollik</th><th>Necha marta</th></tr></thead><tbody>${V.slice(0,60).map(v=>`<tr><td><b>${v.d.split('-').reverse().join('.')}</b> <small>${WD[new Date(v.d+'T12:00:00Z').getUTCDay()]}</small></td><td>${hm(v.f)}</td><td>${hm(v.l)}</td><td>${v.n}</td></tr>`).join('')}</tbody></table>${V.length>60?`<p class="muted">… yana ${V.length-60} kun</p>`:''}`:`<p class="muted empty">Hali kirmagan (${G3?'hisob platforma yangilangan kundan boshlangan':'hisob 25.11.2026 dan boshlangan'}).</p>`}
async function tFeed(){
  const B=$('#gaBody')||$('#tBody');B.innerHTML='<div class="loading" style="margin-top:30px"><div class="spin"></div>Yuklanmoqda…</div>';
  let j=null;try{j=await cget({action:'tact',key:U.pass,days:14},30000)}catch(e){}
  if(!j||!j.ok){B.innerHTML='<div class="card sec"><h3>Yuklanmadi</h3><p class="muted">Internetni tekshiring, so‘ng “Yangilash”ni bosing.</p></div>';return}
  const F=ui.af=ui.af||{g:'ALL',q:'',k:'',n:120};
  const S={};TD.roster.forEach(s=>S[s.id]=s);const A={};TD.assignments.forEach(a=>A[a.aid]=a);
  const ok=id=>!!S[id]&&(F.g==='ALL'||S[id].group===F.g)&&(!F.q||(S[id].name+' '+id).toLowerCase().includes(F.q.toLowerCase()));
  const ev=[];j.res.forEach(r=>ev.push({t:r.at,id:r.id,ty:'res',r}));
  j.prog.forEach(p=>{const k=String(p.a).split(':'),a=A[k[0]];if(a)ev.push({t:p.at,id:p.id,ty:p.st,a,i:+k[1],info:p.i})});
  ev.sort((x,y)=>y.t-x.t);
  const tday=j.vis.filter(v=>v.d===j.today),seen7=new Set(j.vis.filter(v=>dnum(v.d)>dnum(j.today)-7).map(v=>v.id));
  const studs=TD.roster.filter(s=>s.type!=='guest'),away=studs.filter(s=>!seen7.has(s.id));
  const days=[];for(let n=dnum(j.today)-13;n<=dnum(j.today);n++){const d=dstr(n);days.push([d,new Set(j.vis.filter(v=>v.d===d&&S[v.id]&&S[v.id].type!=='guest').map(v=>v.id)).size])}
  const mx=Math.max(1,...days.map(d=>d[1]));
  const who=id=>{const s=S[id];return `<button class="who" data-s="${esc(id)}">${avHTML((TD.av||{})[id],s.name,frOf((TD.fr||{})[id],xpOf(id).T),'xs',(TD.ph||{})[id])}<b>${esc(s.name)}</b><small>${esc(s.group)}</small></button>`};
  const dayH=d=>d===j.today?'Bugun':dnum(d)===dnum(j.today)-1?'Kecha':d.split('-').reverse().join('.')+' · '+WD[new Date(d+'T12:00:00Z').getUTCDay()];
  const draw=()=>{const L=ev.filter(e=>ok(e.id)&&(!F.k||(F.k==='res'?e.ty==='res':e.ty!=='res')));let last='',html='';
    L.slice(0,F.n).forEach(e=>{const d=new Date(e.t),ds=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      if(ds!==last){html+=`<h4 class="evd">${dayH(ds)}</h4>`;last=ds}
      const st=e.a?(e.a.steps[e.i]||{}).t||('Bosqich '+(e.i+1)):'';
      html+=`<div class="ev">${who(e.id)}<span class="evt">${hm(e.t)}</span>${e.ty==='res'?resRow(e.r).replace('class="rrow lnkrow"','class="rrow lnkrow evr"')
        :`<span class="evx ${e.ty==='done'?'dn':''}">${e.ty==='done'?'✔ bajardi':'📂 ochdi'}: <b>${esc(e.a.title)}</b> · ${esc(st)}${e.info?` <span class="tag ok">${esc(e.info)}</span>`:''}</span>`}</div>`});
    $('#evList').innerHTML=html||'<p class="muted empty">Hozircha hech narsa yo‘q. O‘quvchilar mashq bajarganda shu yerda ko‘rinadi.</p>';
    $('#evMore').hidden=L.length<=F.n;
    document.querySelectorAll('#evList [data-s]').forEach(b=>b.onclick=()=>go('#/teacher/s/'+encodeURIComponent(b.dataset.s)));bindRes()};
  B.innerHTML=`<div class="card pfc"><h3>Kunlik faollik <small>platformaga kirgan o‘quvchilar, 14 kun</small></h3>
      <div class="dbars">${days.map(([d,n])=>`<div class="dbar ${d===j.today?'td':''}" title="${d}: ${n} o‘quvchi"><em>${n||''}</em><b style="height:${Math.round(n/mx*100)}%"></b><small>${d.slice(8)}</small></div>`).join('')}</div></div>
    <div class="actg"><div class="card sec"><h3>Bugun platformada <b class="cnt">${tday.filter(v=>S[v.id]).length}</b></h3><div class="whos">${tday.filter(v=>S[v.id]).map(v=>`<div class="whor">${who(v.id)}<small>${hm(v.f)}–${hm(v.l)} · ${v.n} marta</small></div>`).join('')||'<p class="muted">Bugun hali hech kim kirmadi.</p>'}</div></div>
      <div class="card sec"><h3>7 kundan beri kirmagan <b class="cnt warn">${away.length}</b></h3><p class="muted" style="font-size:13px;margin:2px 0 8px">${G3?'Hisob platforma yangilangan kundan boshlangan':'Hisob 25.11.2026 dan boshlangan'}.</p><div class="whos">${away.slice(0,60).map(s=>`<div class="whor">${who(s.id)}${s.phone&&s.phone.length===9?`<a class="btn ghost call" href="${tel(s.phone)}">📞</a>`:''}</div>`).join('')||'<p class="muted">Hamma faol 👏</p>'}</div></div></div>
    <h2 class="sech">Nima qilishyapti</h2>
    <div class="tfil"><input id="evQ" placeholder="Ism yoki ID" value="${esc(F.q)}" aria-label="Qidirish"><select id="evG" aria-label="Guruh"><option value="ALL">Barcha guruhlar</option>${tGroups().map(g=>`<option ${F.g===g?'selected':''}>${esc(g)}</option>`).join('')}</select>
      <select id="evK" aria-label="Turi"><option value="">Hammasi</option><option value="res" ${F.k==='res'?'selected':''}>Faqat natijalar</option><option value="st" ${F.k==='st'?'selected':''}>Faqat bosqichlar</option></select></div>
    <div id="evList" class="evl"></div><button class="btn ghost block" id="evMore" hidden>Yana ko‘rsatish</button>`;
  $('#evQ').oninput=e=>{F.q=e.target.value;draw()};$('#evG').onchange=e=>{F.g=e.target.value;draw()};$('#evK').onchange=e=>{F.k=e.target.value;draw()};
  $('#evMore').onclick=()=>{F.n+=120;draw()};
  document.querySelectorAll('.actg [data-s]').forEach(b=>b.onclick=()=>go('#/teacher/s/'+encodeURIComponent(b.dataset.s)));
  draw()}
/* ---------- 04.12.2026 (his "i want to get the full control of what my students doing ... full monitoring of their results"):
   Faollik = 👥 Guruh (every student of a group in a period: what they did, how they did), 📒 Jurnal (tests x students, first try),
   🎯 Test (one test: who took it, first-try scores, the most missed questions), 📰 Lenta (the feed as before).
   Data: api v20 tjour (results without answers + steps + days, in a date range) and tmat (one test with every answer). Read only.
   Honest rules: the first attempt counts ("xatolar ustida" = redo of the wrong ones is never a first try); retries are shown apart;
   a student with no record shows "Hali urinmagan" / "Faollik yo‘q", never a 0. ---------- */
const GA_V=[['grp','👥 Guruh'],['q','🚦 Navbat'],['jur','📒 Jurnal'],['test','🎯 Test'],['feed','📰 Lenta']];   /* 🚦 Navbat: 09.12.2026 */
const GA_P=[['today','Bugun'],['week','Shu hafta'],['7','7 kun'],['30','30 kun'],['all','Hammasi'],['own','Sana']];
const GA_ST={sub:['✅','Natija topshirdi'],open:['📂','Ochdi, natija yo‘q'],came:['👀','Faqat kirdi'],none:['💤','Faollik yo‘q']};
const gaDay=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function gaRange(F){const n=new Date(),t=gaDay(n),back=k=>{const d=new Date(n);d.setDate(d.getDate()-k);return gaDay(d)};
  if(F.p==='today')return[t,t];if(F.p==='week')return[back((n.getDay()+6)%7),t];if(F.p==='7')return[back(6),t];if(F.p==='30')return[back(29),t];
  if(F.p==='all')return['2026-11-25',t];const a=F.from||back(6),z=F.to||t;return a<=z?[a,z]:[z,a]}
const gaBase=ti=>String(ti||'Mashq').replace(/ · (\d+-urinish|xatolar ustida|vaqt tugadi)$/,'');
const gaRedo=r=>/ · xatolar ustida$/.test(String(r.ti||''));
const gaKey=r=>r.k+'|'+r.d+'|'+(r.x||'');
const gaDur=s=>!s?'–':s<3600?Math.max(1,Math.round(s/60))+' daq':Math.floor(s/3600)+' soat '+Math.round(s%3600/60)+' daq';
const gaPc=r=>r.k==='exam'&&r.b!=null?r.b+'/75':pctOf(r)+'%';
let GAC=null;
function gaStud(F){return TD.roster.filter(s=>F.g==='GUEST'?s.type==='guest':s.type!=='guest'&&s.group===F.g)}
function gaStats(j,ids){const S={};ids.forEach(id=>S[id]={res:[],op:0,dn:0,vis:[],secs:0});
  j.res.forEach(r=>{const s=S[r.id];if(s){s.res.push(r);s.secs+=r.sec||0}});
  j.prog.forEach(p=>{const s=S[p.id];if(s){if(p.st==='done')s.dn++;else s.op++}});
  j.vis.forEach(v=>{const s=S[v.id];if(s)s.vis.push(v)});
  ids.forEach(id=>{const s=S[id];s.res.sort((a,b)=>a.p-b.p);
    s.last=Math.max(0,...s.res.map(r=>r.at),...s.vis.map(v=>v.l||0));
    s.state=s.res.length?'sub':(s.op||s.dn)?'open':s.vis.length?'came':'none';
    const f={};s.res.forEach(r=>{if(!gaRedo(r)&&!f[gaKey(r)])f[gaKey(r)]=r});s.first=Object.values(f);
    s.avg=s.first.length?Math.round(s.first.reduce((q,r)=>q+pctOf(r),0)/s.first.length):null;
    s.mock=s.res.filter(r=>r.k==='exam').length;s.lastR=s.res[s.res.length-1]||null});
  return S}
function gaTests(j,ids){const IN=new Set(ids),T={};
  j.res.forEach(r=>{if(!IN.has(r.id))return;const k=gaKey(r),t=T[k]=T[k]||{key:k,k:r.k,d:r.d,x:r.x||'',ti:gaBase(r.ti),who:new Set(),n:0,last:0};
    t.who.add(r.id);t.n++;t.last=Math.max(t.last,r.at)});
  return Object.values(T).sort((a,b)=>b.who.size-a.who.size||b.last-a.last)}
async function tAct(){
  const F=ui.ga=ui.ga||{v:'grp',g:tGroups()[0]||'GUEST',p:'week',st:'',so:'last',tk:'',op:'',y:0};
  if(F.g!=='GUEST'&&!tGroups().includes(F.g))F.g=tGroups()[0]||'GUEST';
  const B=$('#tBody'),[from,to]=gaRange(F);
  B.innerHTML=`<div class="gav" role="tablist">${GA_V.map(([k,l])=>`<button class="${F.v===k?'on':''}" data-gv="${k}" role="tab" aria-selected="${F.v===k}">${l}</button>`).join('')}</div>
    ${F.v==='feed'?'':`<div class="gaf"><select id="gaG" aria-label="Guruh">${tGroups().map(g=>`<option ${F.g===g?'selected':''}>${esc(g)}</option>`).join('')}</select>
      <div class="gap">${GA_P.map(([k,l])=>`<button class="gchip ${F.p===k?'on':''}" data-gp="${k}">${l}</button>`).join('')}</div>
      ${F.p==='own'?`<div class="gad"><input type="date" id="gaA" value="${from}" min="2026-11-25" aria-label="Boshlanish"><span>—</span><input type="date" id="gaZ" value="${to}" min="2026-11-25" aria-label="Tugash"></div>`:''}</div>`}
    <div id="gaBody"><div class="loading" style="margin-top:30px"><div class="spin"></div>Yuklanmoqda…</div></div>`;
  document.querySelectorAll('[data-gv]').forEach(x=>x.onclick=()=>{F.v=x.dataset.gv;F.y=0;tAct()});
  const g=$('#gaG');if(g)g.onchange=()=>{F.g=g.value;F.op='';F.y=0;tAct()};
  document.querySelectorAll('[data-gp]').forEach(x=>x.onclick=()=>{F.p=x.dataset.gp;F.y=0;if(F.p==='own'&&!F.from){F.from=from;F.to=to}tAct()});
  ['#gaA','#gaZ'].forEach((s,i)=>{const e=$(s);if(e)e.onchange=()=>{if(!e.value)return;F[i?'to':'from']=e.value;tAct()}});
  if(F.v==='feed')return tFeed();
  let j=GAC&&GAC.from===from&&GAC.to===to&&Date.now()-GAC.t<120000?GAC.j:null;
  if(!j){try{j=await cget({action:'tjour',key:U.pass,from,to},45000)}catch(e){}
    if(!j||!j.ok||!Array.isArray(j.res)){const b=$('#gaBody');if(b)b.innerHTML=`<div class="card sec"><h3>Yuklanmadi</h3><p class="muted">${j&&(j.error==='unknown action'||(j.ok&&!Array.isArray(j.res)))?'Server hali yangilanmagan.':'Internetni tekshiring, so‘ng “Yangilash”ni bosing.'}</p></div>`;return}
    GAC={from,to,j,t:Date.now()}}
  if(ui.ga!==F||!$('#gaBody'))return;
  gaDraw(F,j)}
/* 🚦 Navbat (from Multi-Level V2 06.12.2026, his ChatGPT audit M2-04; General English 3 since 09.12.2026, his "Yes, bring them"): one
   group, one period, two lists with the reason for each name. Topshirmaganlar: no result in the period (what they did instead).
   Yordam kerak: first tries averaging under 50% (at least 3), or the same material 3+ times still under 60%. General English 3 has no
   mocks and no AI checks, so Multi-Level's mock rule and "Tekshiruv kutilmoqda" list are not here. No deadlines, no penalties. Read only. */
const TQ={low:50,min:3,again:3,pass:60};
function tqHelp(x){const w=[];
  if(x.first.length>=TQ.min&&x.avg<TQ.low)w.push(`Birinchi urinishlar: ${x.first.length} ta, o‘rtacha <b>${x.avg}%</b> (chegara ${TQ.low}%)`);
  const g={};x.res.forEach(r=>{(g[gaKey(r)]=g[gaKey(r)]||[]).push(r)});
  Object.values(g).filter(a=>a.length>=TQ.again&&pctOf(a[a.length-1])<TQ.pass).forEach(a=>w.push(`«${esc(gaBase(a[0].ti))}» ${a.length} marta, oxirgisi <b>${gaPc(a[a.length-1])}</b> (chegara ${TQ.pass}%)`));
  return w}
function gaQueue(F,j,S0,S,head,who,lastTx){
  const not=S0.filter(s=>S[s.id].state!=='sub').sort((a,b)=>S[b.id].last-S[a.id].last);
  const help=S0.map(s=>[s,tqHelp(S[s.id])]).filter(([,w])=>w.length).sort((a,b)=>b[1].length-a[1].length);
  const sec=(id,ic,t,n,rule,body)=>`<section class="card tq" id="${id}"><div class="tqh"><h3>${ic} ${t} <b>${n}</b></h3><p class="muted tqr">${rule}</p></div>${body}</section>`;
  return head+`<div class="tqg">`+
    sec('tqNot','📭','Topshirmaganlar',not.length,'Shu davrda birorta natija yubormagan o‘quvchilar. Muddat va jarima yo‘q: faqat kim yordamga muhtojligini ko‘rish uchun.',
      not.length?`<ul class="tql">${not.map(s=>{const x=S[s.id],[ic,lb]=GA_ST[x.state];return `<li>${who(s)}<span class="tqw">${ic} ${lb}<small>Oxirgi faollik: ${lastTx(x.last)}${x.op||x.dn?` · ${x.op} bosqich ochdi`:''}</small></span></li>`}).join('')}</ul>`
        :'<p class="muted tqe">Hamma shu davrda natija yubordi.</p>')+
    sec('tqHelp','🆘','Yordam kerak',help.length,`Birinchi urinishlar o‘rtachasi ${TQ.low}% dan past (kamida ${TQ.min} ta) yoki bir mashq ${TQ.again}+ marta ishlanib, oxirgisi ${TQ.pass}% dan past.`,
      help.length?`<ul class="tql">${help.map(([s,w])=>`<li>${who(s)}<span class="tqw">${w.map(x=>`<small>${x}</small>`).join('')}</span></li>`).join('')}</ul>`
        :'<p class="muted tqe">Bu davrda hech kim bu chegaralardan pastga tushmadi.</p>')+`</div>`}
function gaDraw(F,j){const box=$('#gaBody'),S0=gaStud(F),ids=S0.map(s=>s.id),S=gaStats(j,ids),T=gaTests(j,ids);
  const per=j.from===j.to?j.from.split('-').reverse().join('.'):j.from.split('-').reverse().join('.')+' – '+j.to.split('-').reverse().join('.');
  const head=`<p class="muted gaper">${esc(F.g==='GUEST'?'Mehmonlar':F.g)} · ${per} · ${S0.length} o‘quvchi${j.full?' · <b>juda ko‘p natija: davrni qisqartiring</b>':''}</p>`;
  const who=s=>`<button class="who" data-s="${esc(s.id)}">${avHTML((TD.av||{})[s.id],s.name,frOf((TD.fr||{})[s.id],xpOf(s.id).T),'xs',(TD.ph||{})[s.id])}<b>${esc(s.name)}</b><small>${esc(s.id)}</small></button>`;
  const lastTx=t=>t?dmY(t)+' '+hm(t):'—';
  let html='';
  if(F.v==='grp'){const cnt=k=>S0.filter(s=>S[s.id].state===k).length;
    const so={last:(a,b)=>S[b.id].last-S[a.id].last,name:(a,b)=>a.name.localeCompare(b.name),n:(a,b)=>S[b.id].res.length-S[a.id].res.length,avg:(a,b)=>(S[a.id].avg==null?999:S[a.id].avg)-(S[b.id].avg==null?999:S[b.id].avg)}[F.so]||(()=>0);
    const L=S0.filter(s=>!F.st||S[s.id].state===F.st).sort(so);
    html=head+`<div class="gast"><button class="gchip ${F.st?'':'on'}" data-gs="">Hammasi <b>${S0.length}</b></button>${Object.entries(GA_ST).map(([k,[i,l]])=>`<button class="gchip st-${k} ${F.st===k?'on':''}" data-gs="${k}">${i} ${l} <b>${cnt(k)}</b></button>`).join('')}</div>
      <div class="gaso"><label for="gaSo">Tartib</label><select id="gaSo"><option value="last">Oxirgi faollik</option><option value="name">Ism</option><option value="n">Natijalar soni</option><option value="avg">O‘rtacha natija (pastdan)</option></select></div>
      <div class="gal">${L.map(s=>{const x=S[s.id],[ic,lb]=GA_ST[x.state],days=new Set(x.vis.map(v=>v.d)).size,open=F.op===s.id;
        return `<div class="card gar st-${x.state}"><div class="garh">${who(s)}<span class="gas" title="${lb}">${ic} <small>${lb}</small></span></div>
          <div class="gam"><span><b>${x.res.length}</b>natija</span><span><b>${x.mock}</b>mock</span><span><b>${x.avg==null?'–':x.avg+'%'}</b>1-urinish</span><span><b>${gaDur(x.secs)}</b>vaqt</span><span><b>${days}</b>kun</span></div>
          <p class="galast muted">Oxirgi faollik: ${lastTx(x.last)}${x.op||x.dn?` · bosqich: ${x.op} ochdi, ${x.dn} bajardi`:''}</p>
          ${x.lastR?`<div class="garl">${resRow(x.lastR)}</div>`:''}
          ${x.res.length||x.op||x.dn?`<button class="btn ghost gaxp" data-gx="${esc(s.id)}" aria-expanded="${open}">${open?'Yopish ▴':'Shu davrda nima qildi ▾'}</button>`:''}
          ${open?gaHist(j,s.id):''}</div>`}).join('')||'<div class="card sec"><p class="muted">Bu tanlovda o‘quvchi yo‘q.</p></div>'}</div>`}
  else if(F.v==='q')html=gaQueue(F,j,S0,S,head,who,lastTx);
  else{const TL=T,tk=TL.find(t=>t.key===F.tk)?F.tk:(TL[0]||{}).key||'';F.tk=tk;const t=TL.find(x=>x.key===tk);
    const sel=TL.length?`<div class="gats"><label for="gaT">${F.v==='jur'?'Test':'Test yoki mashq'}</label><select id="gaT">${TL.map(x=>`<option value="${esc(x.key)}" ${x.key===tk?'selected':''}>${esc(x.ti)} · ${x.who.size} o‘quvchi</option>`).join('')}</select></div>`:'';
    if(!TL.length)html=head+'<div class="card sec"><p class="muted">Bu davrda bu guruhdan tekshirilgan natija yo‘q.</p></div>';
    else if(F.v==='jur')html=head+gaJur(S0,S,TL,t)+sel+gaJurList(S0,S,t);
    else html=head+sel+`<div id="gaTest"><div class="loading"><div class="spin"></div>Yuklanmoqda…</div></div>`}
  box.innerHTML=html;
  document.querySelectorAll('[data-gs]').forEach(x=>x.onclick=()=>{F.st=x.dataset.gs;F.y=0;gaDraw(F,j)});
  const so=$('#gaSo');if(so){so.value=F.so;so.onchange=()=>{F.so=so.value;gaDraw(F,j)}}
  const ts=$('#gaT');if(ts)ts.onchange=()=>{F.tk=ts.value;gaDraw(F,j)};
  document.querySelectorAll('[data-gx]').forEach(x=>x.onclick=()=>{F.op=F.op===x.dataset.gx?'':x.dataset.gx;F.y=scrollY;gaDraw(F,j);scrollTo(0,F.y)});
  document.querySelectorAll('[data-gt]').forEach(x=>x.onclick=()=>{F.tk=x.dataset.gt;gaDraw(F,j);const e=$('#gaT');if(e)e.scrollIntoView({block:'center'})});
  document.querySelectorAll('#gaBody [data-s]').forEach(x=>x.onclick=()=>{F.y=scrollY;go('#/teacher/s/'+encodeURIComponent(x.dataset.s))});
  bindRes();
  if(F.v==='test'&&F.tk)gaTest(F,S0,T.find(x=>x.key===F.tk));
  if(F.y){const y=F.y;F.y=0;requestAnimationFrame(()=>scrollTo(0,y))}}
function gaHist(j,id){const A={};TD.assignments.forEach(a=>A[a.aid]=a);
  const ev=[];j.res.forEach(r=>{if(r.id===id)ev.push({t:r.at,r})});
  j.prog.forEach(p=>{if(p.id!==id)return;const k=String(p.a).split(':'),a=A[k[0]];ev.push({t:p.at,st:p.st,a,i:+k[1],info:p.i})});
  ev.sort((x,y)=>y.t-x.t);let last='',h='';
  ev.forEach(e=>{const d=dmY(e.t);if(d!==last){h+=`<h4 class="evd">${d}</h4>`;last=d}
    h+=e.r?`<div class="gah"><span class="evt">${hm(e.t)}</span>${resRow(e.r)}</div>`
      :`<div class="gah"><span class="evt">${hm(e.t)}</span><span class="evx ${e.st==='done'?'dn':''}">${e.st==='done'?'✔ bajardi':'📂 ochdi'}: <b>${esc(e.a?e.a.title:'Xarita')}</b>${e.a?' · '+esc((e.a.steps[e.i]||{}).t||('Bosqich '+(e.i+1))):''}${e.info?` <span class="tag ok">${esc(e.info)}</span>`:''}</span></div>`});
  return `<div class="gahl">${h||'<p class="muted">Yozuv yo‘q.</p>'}</div>`}
function gaTries(S,id,key){return S[id].res.filter(r=>gaKey(r)===key)}
function gaCell(L){if(!L.length)return'';const f=L.find(r=>!gaRedo(r))||L[0],more=L.length-1;return{f,more,best:L.reduce((q,r)=>Math.max(q,pctOf(r)),0)}}
function gaJur(S0,S,TL,t){const C=TL.slice(0,12);
  return `<div class="card gajt"><div class="gajw"><table><thead><tr><th>O‘quvchi</th>${C.map(x=>`<th><button class="gath ${t&&x.key===t.key?'on':''}" data-gt="${esc(x.key)}" title="${esc(x.ti)}">${esc(x.ti)}</button><small>${x.who.size}</small></th>`).join('')}</tr></thead>
    <tbody>${S0.map(s=>`<tr><th><button class="lnk" data-s="${esc(s.id)}">${esc(s.name)}</button></th>${C.map(x=>{const c=gaCell(gaTries(S,s.id,x.key));
      return c?`<td><button class="gac ${pcCls(pctOf(c.f))}" data-rp="${c.f.p}" title="${esc(x.ti)}">${gaPc(c.f)}${c.more?`<small>+${c.more}</small>`:''}</button></td>`:'<td class="gan">·</td>'}).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="muted gajn">Katakda — birinchi urinish (bosing: har bir javob). <b>+2</b> — yana 2 urinish. “·” — hali urinmagan.</p></div>`}
function gaJurList(S0,S,t){if(!t)return'';const L=S0.map(s=>({s,L:gaTries(S,s.id,t.key)}));const done=L.filter(x=>x.L.length),not=L.filter(x=>!x.L.length);
  done.sort((a,b)=>pctOf(gaCell(b.L).f)-pctOf(gaCell(a.L).f));
  return `<div class="gajl"><h3 class="sech">${esc(t.ti)} <small class="muted">${done.length}/${S0.length} o‘quvchi</small></h3>
    <div class="card rlist">${done.map(({s,L})=>{const c=gaCell(L);return `<div class="gajr"><button class="lnk" data-s="${esc(s.id)}">${esc(s.name)}</button>${resRow(c.f)}${c.more?`<small class="muted">yana ${c.more} urinish · eng yaxshisi ${c.best}%</small>`:''}</div>`}).join('')}</div>
    ${not.length?`<h4 class="evd">Hali urinmagan · ${not.length}</h4><div class="card gano">${not.map(({s})=>`<button class="lnk" data-s="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div>`:''}</div>`}
async function gaTest(F,S0,t){const box=$('#gaTest');if(!box||!t)return;
  let j=null;try{j=await cget({action:'tmat',key:U.pass,k:t.k,d:t.d,x:t.x},45000)}catch(e){}
  if(!$('#gaTest')||F.tk!==t.key)return;
  if(!j||!j.ok){box.innerHTML='<div class="card sec"><p class="muted">Yuklanmadi. Qayta urinib ko‘ring.</p></div>';return}
  const IN={};S0.forEach(s=>IN[s.id]=s);const by={};
  j.res.filter(r=>IN[r.id]).sort((a,b)=>a.p-b.p).forEach(r=>(by[r.id]=by[r.id]||[]).push(r));
  const firsts=Object.values(by).map(L=>L.find(r=>!gaRedo(r))).filter(Boolean),retry=Object.values(by).reduce((q,L)=>q+L.length,0)-firsts.length;
  const not=S0.filter(s=>!by[s.id]);
  const avg=firsts.length?Math.round(firsts.reduce((q,r)=>q+pctOf(r),0)/firsts.length):0,secs=firsts.filter(r=>r.sec),avgS=secs.length?secs.reduce((q,r)=>q+r.sec,0)/secs.length:0;
  const ex=firsts.filter(r=>r.k==='exam'&&r.b!=null),avgB=ex.length?Math.round(ex.reduce((q,r)=>q+r.b,0)/ex.length):null;
  /* the most missed questions: each student's first attempt, students whose answers were saved */
  const Q={};firsts.forEach(r=>(r.det||[]).forEach(d=>{if(!Array.isArray(d))return;const n=String(d[0]),q=Q[n]=Q[n]||{n,tot:0,bad:0,blank:0,right:'',wr:{}};
    q.tot++;q.right=q.right||String(d[3]||'');if(!d[2]){q.bad++;const g=String(d[1]||'').trim();if(!g)q.blank++;else q.wr[g]=(q.wr[g]||0)+1}}));
  const QL=Object.values(Q).filter(q=>q.bad).sort((a,b)=>b.bad/b.tot-a.bad/a.tot||b.bad-a.bad||(+a.n)-(+b.n));
  const nShow=F.qall?QL.length:Math.min(8,QL.length);
  box.innerHTML=`<div class="gatk">
      <div class="card"><b>${firsts.length}<small>/${S0.length}</small></b><span>o‘quvchi topshirdi</span></div>
      <div class="card"><b>${avgB!=null?avgB+'<small>/75</small>':avg+'<small>%</small>'}</b><span>o‘rtacha, 1-urinish</span></div>
      <div class="card"><b>${avgS?gaDur(Math.round(avgS)):'–'}</b><span>o‘rtacha vaqt</span></div>
      <div class="card"><b>${retry}</b><span>qayta urinish</span></div></div>
    <h3 class="sech">Eng ko‘p xato qilingan savollar <small class="muted">har o‘quvchining birinchi urinishi · barcha vaqt</small></h3>
    <div class="card gaq">${QL.slice(0,nShow).map(q=>{const w=Object.entries(q.wr).sort((a,b)=>b[1]-a[1]).slice(0,2);
      return `<div class="gaqr"><span class="gaqn">${esc(q.n)}</span><div class="gaqt"><b>${q.bad} / ${q.tot} xato</b>${q.blank?` <small>(${q.blank} tasi bo‘sh)</small>`:''}
        <div class="gaqb"><b class="${pcCls(100-Math.round(q.bad/q.tot*100))}" style="width:${Math.round(q.bad/q.tot*100)}%"></b></div>
        <small>To‘g‘ri javob: <b>${esc(q.right)}</b>${w.length?' · ko‘p berilgan xato: '+w.map(([g,n])=>`“${esc(g)}” (${n})`).join(', '):''}</small></div></div>`}).join('')||'<p class="muted">Xato qilingan savol yo‘q 👏</p>'}
      ${QL.length>nShow?`<button class="btn ghost block" id="gaQall">Hammasi (${QL.length} ta savol)</button>`:''}</div>
    <h3 class="sech">Birinchi urinishlar</h3>
    <div class="card rlist">${firsts.slice().sort((a,b)=>pctOf(b)-pctOf(a)).map(r=>`<div class="gajr"><button class="lnk" data-s="${esc(r.id)}">${esc(IN[r.id].name)}</button>${resRow(r)}${by[r.id].length>1?`<small class="muted">yana ${by[r.id].length-1} urinish</small>`:''}</div>`).join('')||'<p class="muted">Hali hech kim topshirmagan.</p>'}</div>
    ${not.length?`<h4 class="evd">Hali urinmagan · ${not.length}</h4><div class="card gano">${not.map(s=>`<button class="lnk" data-s="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div>`:''}`;
  const qa=$('#gaQall');if(qa)qa.onclick=()=>{F.qall=1;gaTest(F,S0,t)};
  document.querySelectorAll('#gaTest [data-s]').forEach(x=>x.onclick=()=>{F.y=scrollY;go('#/teacher/s/'+encodeURIComponent(x.dataset.s))});
  bindRes()}
/* ---------- O‘quvchi tarixi (04.12.2026, Ustoz paneli step 2; his "full monitoring of their results and what have they done"):
   one dated list of everything one student did: every checked result (with its attempt number, whether it is the attempt that counts,
   an empty attempt, a redo of the mistakes, and the change from the first attempt on the same scale), map steps (opened / "Bajardim"
   pressed, with the time), the old Reading Part 1 Booster tests and the AI Writing / Speaking checks. Then "Qayta urinishlar": every
   material done more than once, attempt by attempt. Data: tjour (api v20, every result since 25.11.2026, up to 100 days) + the
   profile's last 300 results + ailist for this student (his last 300 AI checks). Read only. ---------- */
const TH_F=[['all','Hammasi'],['exam','Mock'],['ex','Mashq'],['bx','Booster'],['map','Xarita']];
const thKind=r=>r.k==='exam'?'exam':r.k==='bx'||/^(lb|rb)\d/.test(r.d||'')?'bx':'ex';
const thScore=r=>r.k==='exam'&&r.b!=null?r.b+'/75':r.ok+'/'+r.of;
const thVal=r=>r.k==='exam'&&r.b!=null?r.b:pctOf(r);
const thUnit=r=>r.k==='exam'&&r.b!=null?' ball':'%';
function thStep(aid){const k=String(aid).split(':'),a=(TD.assignments||[]).find(x=>x.aid===k[0]);
  if(!a)return{m:'Xarita (o‘chirilgan)',s:k[1]!=null?'Bosqich '+(+k[1]+1):''};const st=a.steps[+k[1]]||{};return{m:a.title,s:st.t||('Bosqich '+(+k[1]+1))}}
async function tHist(id,j){const box=$('#tHist');if(!box)return;
  const t=gaDay(new Date()),d100=new Date();d100.setDate(d100.getDate()-99);const from=gaDay(d100)>'2026-11-25'?gaDay(d100):'2026-11-25';
  let J=GAC&&GAC.from<=from&&GAC.to===t&&Date.now()-GAC.t<120000?GAC.j:null,A=null;
  await Promise.all([J?0:cget({action:'tjour',key:U.pass,from,to:t},45000).then(x=>{if(x&&x.ok&&Array.isArray(x.res))J=x}).catch(()=>{}),
    0]);
  if(!$('#tHist'))return;
  const byP=new Map();(j.res||[]).forEach(r=>byP.set(r.p,r));let full=false;
  if(J){J.res.forEach(r=>{if(r.id===id)byP.set(r.p,r)});full=!J.full}
  const R=[...byP.values()].sort((a,b)=>a.p-b.p),E=[],n={},first={},att={};
  R.forEach(r=>{const k=gaKey(r),redo=gaRedo(r),empty=r.an!=null&&r.of>0&&2*r.an<r.of;n[k]=(n[k]||0)+1;
    const cnt=!redo&&!empty&&!first[k];if(cnt)first[k]=r;
    const e={t:'res',f:thKind(r),at:r.at,r,n:n[k],cnt,empty,redo,f0:!cnt&&first[k]?first[k]:null};E.push(e);(att[k]=att[k]||[]).push(e)});
  const pr=J?(J.prog||[]).filter(p=>p.id===id):Object.entries(j.pat||{}).map(([a,at])=>({a,st:'done',at,i:((j.info||{})[a])||''}));
  if(J){const seen=new Set(pr.map(p=>p.a));Object.entries(j.pat||{}).forEach(([a,at])=>{if(!seen.has(a))pr.push({a,st:'done',at,i:((j.info||{})[a])||''})})}   /* steps finished before the tjour range */
  pr.forEach(p=>{if(!p.at)return;const x=thStep(p.a);E.push({t:'map',f:'map',at:p.at,done:p.st==='done',x,i:p.i||''})});
  const bt=(j.booster&&j.booster.tests)||{};Object.keys(bt).forEach(k=>{const x=bt[k];if(!x||!x.res||!x.res.at||R.some(r=>r.d==='booster'&&String(r.x)===String(k)))return;
    E.push({t:'boo',f:'bx',at:+x.res.at,k,sc:x.res.score,done:!!x.kwt})});
  const C=A?(A.checks||[]).filter(c=>c.id===id):[];C.forEach((c,i)=>E.push({t:'ai',f:'ai',at:c.at,c,i}));
  E.sort((a,b)=>b.at-a.at);
  const F=ui.thf=ui.thf&&ui.thf.id===id?ui.thf:{id,f:'all',lim:60};
  const cnt=k=>k==='all'?E.length:E.filter(e=>e.f===k).length;
  const retry=Object.values(att).filter(L=>L.filter(e=>!e.empty).length>1).sort((a,b)=>b[b.length-1].at-a[a.length-1].at);
  const draw=()=>{const L=E.filter(e=>F.f==='all'||e.f===F.f),S=L.slice(0,F.lim);let day='';
    const rows=S.map(e=>{const dk=gaDay(new Date(e.at)),h=dk!==day?`<h4 class="thd">${dk.split('-').reverse().join('.')} <small>${WD[new Date(dk+'T12:00:00Z').getUTCDay()]}</small></h4>`:'';day=dk;return h+thRow(e)}).join('');
    box.innerHTML=`<div class="thf">${TH_F.map(([k,l])=>`<button class="rs-chip ${F.f===k?'on':''}" data-thf="${k}">${l} <b>${cnt(k)}</b></button>`).join('')}</div>
      <div class="card thl">${rows||'<p class="muted empty">Bu bo‘limda hali hech narsa yo‘q.</p>'}</div>
      ${L.length>S.length?`<button class="btn ghost thmore" id="thMore">Yana ko‘rsatish (${L.length-S.length} ta qoldi)</button>`:''}
      ${retry.length&&(F.f==='all'||F.f==='exam'||F.f==='ex'||F.f==='bx')?`<h3 class="thsub">🔁 Qayta urinishlar <small class="muted">har biri o‘z shkalasida · ${retry.length} ta material</small></h3>
        <div class="card thr">${retry.slice(0,12).map(L=>{const r0=L[0].r;return `<div class="thri"><b>${esc(gaBase(r0.ti))}</b><div class="thra">${L.map(e=>`<button class="thch ${e.empty?'emp':e.cnt?'cnt':''}" data-rp="${e.r.p}" title="${e.n}-urinish"><i>${e.n}</i>${e.empty?'bo‘sh':thScore(e.r)}<small>${dmY(e.r.at)}</small></button>`).join('<span class="thar">→</span>')}</div></div>`}).join('')}</div>`:''}
      <p class="muted thcov">Qamrov: natijalar har bir javobi bilan 25.11.2026 dan saqlanadi${full?'':' (bu yerda — oxirgi 100 kun va oxirgi 300 natija)'}${J?'':'; to‘liq ro‘yxat yuklanmadi — faqat oxirgi 300 natija va tugatilgan bosqichlar'}. Xarita bosqichi uchun har birining oxirgi holati saqlanadi: “Ochdi” yoki “Bajardim” (o‘quvchi o‘zi bosadi). Kirishlar — pastdagi “Kirish tarixi”da.</p>`;
    box.querySelectorAll('[data-thf]').forEach(b=>b.onclick=()=>{F.f=b.dataset.thf;F.lim=60;draw()});
    const m=$('#thMore');if(m)m.onclick=()=>{F.lim+=60;draw()};
    box.querySelectorAll('[data-thai]').forEach(b=>b.onclick=()=>{const bd=b.nextElementSibling,open=bd.hidden;if(open&&!bd.innerHTML)bd.innerHTML=aiDetail(C[+b.dataset.thai]);bd.hidden=!open;b.setAttribute('aria-expanded',open)});
    bindRes()};
  draw()}
function thRow(e){
  if(e.t==='res'){const r=e.r,pc=pctOf(r),sb=x=>x.k==='exam'&&x.b!=null,d=e.f0&&!e.empty&&!e.redo&&sb(r)===sb(e.f0)?thVal(r)-thVal(e.f0):null;   /* only on the same scale; a redo of the mistakes is not compared */
    const tags=[`<i class="thn">${e.n}-urinish</i>`,e.cnt?'<i class="tht ok">hisoblanadi</i>':'',e.empty?'<i class="tht bad">bo‘sh urinish — hisoblanmaydi</i>':'',e.redo?'<i class="tht">xatolar ustida</i>':'',
      d!=null?`<i class="tht ${d>0?'up':d<0?'dn':''}">1-urinishdan ${d>0?'+':''}${d}${thUnit(r)}</i>`:''].join('');
    return `<button class="rrow lnkrow thi" data-rp="${r.p}"><span class="rsc ${e.empty?'r':pcCls(pc)}">${thScore(r)}</span>
      <span class="rtx"><b>${esc(gaBase(r.ti))}</b><small>${hm(r.at)}${r.sec?' · '+durUz(r.sec):''}${r.k==='exam'&&r.lv?' · '+esc(r.lv)+' · '+r.ok+'/'+r.of:''}${r.an!=null&&r.an<r.of?' · '+r.an+'/'+r.of+' javob berilgan':''}</small><span class="thtags">${tags}</span></span><em>${pc}%</em><span class="aiar">›</span></button>`}
  if(e.t==='map')return `<div class="rrow thi thm"><span class="thic">${e.done?'✅':'📂'}</span><span class="rtx"><b>${esc(e.x.s)}</b><small>${hm(e.at)} · ${esc(e.x.m)}${e.i?' · Natija: '+esc(e.i):''}</small><span class="thtags"><i class="tht">${e.done?'“Bajardim” bosildi':'ochdi, hali tugatmagan'}</i></span></span></div>`;
  if(e.t==='boo')return `<div class="rrow thi thm"><span class="rsc ${e.sc>=5?'g':e.sc>=3?'y':'r'}">${e.sc}/6</span><span class="rtx"><b>Reading Part 1 Booster · Test ${esc(e.k)}</b><small>${hm(e.at)} · o‘qish natijasi${e.done?' · A–E tugatilgan':' · A–E tugatilmagan'}</small><span class="thtags"><i class="tht">ilova ma’lumoti, javoblari saqlanmagan</i></span></span></div>`;
  const c=e.c;return `<div class="thai"><button class="rrow lnkrow thi" data-thai="${e.i}" aria-expanded="false"><span class="ailv" style="background:${aiLvC(c.level)}">${esc(c.level==='B1 dan past'?'B1−':c.level)}<small>${c.r&&c.r.max?c.r.points+'/'+c.r.max:c.r&&c.r.kind==='speaking'?c.r.pct+'%':c.score}</small></span>
    <span class="rtx"><b>${AI_TN[c.type]||esc(c.type)}</b><small>${hm(c.at)} · ${c.words} so‘z</small><span class="thtags"><i class="tht">AI bahosi (taxminiy)</i></span></span><em></em><span class="aiar">›</span></button><div class="aibody" hidden></div></div>`}
async function teacherStudent(id){
  document.body.classList.remove('st-mode');
  setBack('#/teacher/'+(ui.ttab||'students'),'Orqaga');
  view().innerHTML='<div class="wrap"><div class="loading" style="margin-top:60px"><div class="spin"></div>Yuklanmoqda…</div></div>';
  let j=null;try{await loadT();j=await cget({action:'tprofile',key:U.pass,id})}catch(e){}
  if(!j||!j.ok){view().innerHTML='<div class="wrap"><div class="card sec"><h3>O‘quvchi topilmadi</h3></div></div>';return}
  const r=TD.roster.find(x=>x.id===id)||{};const rk=myRank(j);const T=tracks(j);const st=bstats(j.booster);
  view().innerHTML=`<div class="wrap st anim">
    <div class="st-hello">${avHTML(j.av,j.student.name,frOf(j.fr,j.xp.T),'md',j.ph&&j.ph.c)}<div><h1>${esc(j.student.name)}</h1>
      <div class="st-meta"><span>ID ${esc(j.student.id)}</span><span>${esc(j.student.group)}</span><span>${j.xp.T} km</span>${rk?`<span>${rk.me.r}-o‘rin</span>`:''}</div></div>
      ${r.phone&&r.phone.length===9?`<a class="btn ghost call" href="${tel(r.phone)}">📞<span>${phoneNice(r.phone)}</span></a>`:''}
      ${r.tgu?`<a class="btn ghost tgb" href="https://t.me/${esc(r.tgu.slice(1))}" target="_blank" rel="noopener">${TGI}<span>${esc(r.tgu)}</span></a>`:''}
      ${r.tg?`<button class="btn ghost" id="tgUn">Telegramni uzish</button>`:''}
      <button class="btn ghost" id="stEdit">✎ Tahrirlash</button>
      ${r.type!=='guest'?`<button class="btn ghost" id="pinReset">${r.hasPin?'Parolni yangilash':'Parol hali yo‘q'}</button>`:''}
      ${G3?'':`<button class="btn ghost" id="aiOf">${AI_SVG.replace('<svg','<svg width="18" height="18"')}<span>AI tekshiruvlari</span></button>`}</div>
    ${tStuAct(j)}
    <h2 class="sech">Topshiriqlar</h2>
    <div class="alist">${T.map(t=>`<div class="card asg ${t.booster?'main':''}"><div class="aic">${t.finished?'🏆':t.booster?'📖':'🗺️'}</div>
      <div class="atx"><div class="at">${esc(t.title)}</div><div class="as">${t.done}/${t.total} bosqich, ${t.steps.reduce((a,b)=>a+(b.done?b.xp||0:0),0)} XP${t.steps.filter(x=>x.info).map(x=>' · Natija: '+esc(x.info)).join('')}</div>
      <div class="dots">${t.steps.map(s=>`<i class="${s.done?'on':''}" title="${esc(s.t)}"></i>`).join('')}</div></div></div>`).join('')}</div>
    ${st.read?`<h2 class="sech">Booster natijalari</h2><div class="card sec">${testBars(st)}</div>`:''}
    <a class="btn navy big ${G3?'hide':''}" style="margin-top:16px" href="${BOOSTER_URL}" target="_blank" rel="noopener">Booster bo‘yicha batafsil hisobot</a></div>`;
  const tu=$('#tgUn');if(tu)tu.onclick=()=>modal(`<h3>${esc(j.student.name)} Telegramini uzasizmi?</h3><p class="muted" style="margin-top:6px">O‘quvchi keyin profilidan qaytadan ulashi mumkin.${r.tgp?' Telegram raqami: '+phoneNice(r.tgp)+'.':''}</p>`,
    [{t:'Bekor qilish'},{t:'Uzish',cls:'red',f:async()=>{try{const x=await cpost({action:'tgUnlink',key:U.pass,id});if(!x.ok)throw 0;toast('Uzildi');TD=null;teacherStudent(id)}catch(e){toast('Xatolik')}}}]);
  $('#stEdit').onclick=()=>editStudentBox(r.id?r:null);
  bindRes();tVisits(id);tHist(id,j);
  const ao=$('#aiOf');if(ao)ao.onclick=()=>{ui.aiq=j.student.id;go('#/teacher/ai')};
  const pr=$('#pinReset');if(pr)pr.onclick=()=>{if(!r.hasPin){toast('O‘quvchi hali parol o‘rnatmagan');return}
    modal(`<h3>${esc(j.student.name)} uchun parolni yangilaysizmi?</h3><p class="muted" style="margin-top:6px">Eski parol ishlamay qoladi. Keyingi kirishda o‘quvchi yangi parol o‘ylab topadi.</p>`,
      [{t:'Bekor qilish'},{t:'Yangilash',cls:'red',f:async()=>{try{const x=await cpost({action:'resetPin',key:U.pass,id});if(!x.ok)throw 0;toast('Parol yangilandi');TD=null;teacherStudent(id)}catch(e){toast('Xatolik')}}}])};
}
function testBars(st){
  const W=600,H=110,bw=W/BOOSTER_TESTS;const m=Object.fromEntries(st.res);
  return `<svg class="chart" viewBox="0 0 ${W} ${H+26}" role="img" aria-label="Har bir test natijasi">${Array.from({length:BOOSTER_TESTS},(_,k)=>{const i=k+1,r=m[i];
    const h=r?Math.max(5,r.score/6*H):H;const c=!r?'var(--track)':r.score>=5?'#159947':r.score>=3?'#D98A06':'#E3101F';
    return `<rect x="${k*bw+3}" y="${H-h+2}" width="${bw-6}" height="${h}" rx="4" style="fill:${c}" ${r?'':'opacity=".5"'}/><text x="${k*bw+bw/2}" y="${H+20}" text-anchor="middle" font-size="9" font-weight="700" style="fill:var(--mute)">${i}</text>`}).join('')}</svg>`;
}
addEventListener('resize',()=>{clearTimeout(ui.rz);ui.rz=setTimeout(()=>{if(ui.stab==='map'&&ui.onResize&&location.hash.startsWith('#/me/a/'))ui.onResize()},150)});

/* ================= READING PART 1 BOOSTER — inside the platform (no separate page) =================
 * Same 30 tests, same A–E steps and the same saved data as the old booster.html,
 * so XP, the map, the ranking and the teacher's Booster report keep working. */
let BXT=null;
async function bxTests(){if(BXT)return BXT;const r=await fetch('rb1.json?v=2',{cache:'force-cache'});if(!r.ok)throw new Error('load');BXT=await r.json();return BXT}
const bxQ=()=>ST+'bxq:'+U.id;
function bxS(){P.booster=P.booster||{};P.booster.tests=P.booster.tests||{};return P.booster}
function bxApply(p){let q=null;try{q=JSON.parse(store(bxQ())||'null')}catch(e){}if(!q||!q.tests)return;
  const b=p.booster=p.booster||{};b.tests=b.tests||{};
  Object.keys(q.tests).forEach(k=>{const n=q.tests[k],o=b.tests[k],was=!!(o&&o.kwt&&o.res);
    if(!o||(n.res&&!o.res)||(n.kwt&&!o.kwt)){b.tests[k]=Object.assign({},o||{},n);if(!was&&n.kwt&&n.res){const x=bxp(p,n.res.score);p.xp.B+=x;p.xp.bn++;p.xp.T+=x}}});
  const m=(p.board||[]).find(r=>r.me);if(m)m.t=p.xp.T}
async function bxFlush(){if(!store(bxQ())||!P)return;const S=bxS();
  const data=Object.assign({},S,{key:U.id,name:P.student.name,group:P.student.group,updated:Date.now()});
  try{const j=await cpost({action:'save',app:'booster',key:U.id,data});if(j&&j.ok)store(bxQ(),null)}catch(e){}}
function bxSave(){const S=bxS();S.updated=Date.now();store(bxQ(),JSON.stringify({tests:S.tests,updated:S.updated}));store(ST+'p:'+U.id,JSON.stringify(P));bxFlush()}
const bxNorm=s=>String(s||'').toLowerCase().replace(/[’‘`ʼʻ´′‛]/g,"'").replace(/^[\s"'.,;:!?()]+|[\s"'.,;:!?()]+$/g,'').replace(/\s+/g,' ');
const bxRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const bxFmt=ms=>{const s=Math.round(ms/1000);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const bxShuf=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function bxLev(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=1;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length]}
function bxCls(t,i,u){const a=t.ans[i].toLowerCase();u=bxNorm(u);if(!u)return'blank';if(u===a)return'ok';if(u.split(' ').length>1)return'multi';
  if(u+'s'===a||a+'s'===u||u+'es'===a||a+'es'===u||(u==='feet'&&a==='foot')||(u==='foot'&&a==='feet'))return'plural';
  if(a.length>=4&&bxLev(u,a)<=2)return'spelling';if(!new RegExp('\\b'+bxRe(u)+'\\b','i').test(t.text.replace(/\{\d\}/g,' ')))return'notext';return'wrong'}
const BXCAT={ok:'To‘g‘ri',blank:'Bo‘sh qoldirilgan',plural:'Birlik / ko‘plik xatosi',spelling:'Imlo xatosi',notext:'Bu so‘z matnda yo‘q',wrong:'Matndagi boshqa so‘z',multi:'Bittadan ko‘p so‘z'};
const BXST=[['A','Matn'],['B','Kalit so‘zlar'],['C','Bo‘sh joy turi'],['D','So‘z juftliklari'],['E','Qisqa mazmun']];
function bxGloss(t){const g={};Object.entries(t.gloss||{}).forEach(([k,v])=>g[k.toLowerCase()]=v);(t.table||[]).forEach(r=>{const k=r[0].toLowerCase();if(!t.ans.includes(k)&&!g[k])g[k]=r[2]});return g}
function bxGlossify(txt,g){const ks=Object.keys(g).sort((a,b)=>b.length-a.length);if(!ks.length)return esc(txt);const re=new RegExp('\\b('+ks.map(bxRe).join('|')+')\\b','gi');return esc(txt).replace(re,m=>`<span class="bx-gl" data-k="${esc(m.toLowerCase())}">${m}</span>`)}
function bxFull(t){return t.text.replace(/\{(\d)\}/g,(m,n)=>t.ans[n-1])}
function bxSent(txt,re){const s=txt.replace(/\n\n/g,' ').match(/[^.!?]+[.!?]+/g)||[txt];return(s.find(x=>re.test(x))||'').trim()}
function bxEvidence(t,i){const g=t.text.replace(/\{(\d)\}/g,'_____');const re=new RegExp('\\b('+bxRe(t.ans[i])+')\\b','i');const s=bxSent(g,re);return s?esc(s).replace(re,'<mark>$1</mark>'):''}
function bxCtx(t,w){const re=new RegExp('\\b('+bxRe(w)+')\\b','i');let x=bxSent(bxFull(t),re);const m=x.search(re);
  if(x.length>100){const a=Math.max(0,m-42),b=Math.min(x.length,m+w.length+46);x=(a>0?'…':'')+x.slice(a,b)+(b<x.length?'…':'')}return esc(x).replace(re,'<b>$1</b>')}
function bxRing(v,max,col){const r=52,c=2*Math.PI*r,p=max?v/max:0;return `<svg viewBox="0 0 128 128" class="bx-ringsvg"><circle cx="64" cy="64" r="${r}" fill="none" stroke="var(--track)" stroke-width="12"/><circle cx="64" cy="64" r="${r}" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c}" data-o="${c*(1-p)}" class="bx-rg" transform="rotate(-90 64 64)"/></svg>`}
function bxAnim(){requestAnimationFrame(()=>requestAnimationFrame(()=>document.querySelectorAll('.bx-rg').forEach(e=>e.style.strokeDashoffset=e.dataset.o)))}
function bxHead(t,step,extra){return `<div class="bx-head"><div class="bx-ht"><small>Reading Part 1 · Test ${t.id} / ${BOOSTER_TESTS}</small><h1>${esc(t.title)}</h1></div>${extra||''}</div>
  <ol class="bx-steps">${BXST.filter(s=>t.extra||'AB'.includes(s[0])).map(([k,l])=>{const o=BXST.findIndex(x=>x[0]===k),c=BXST.findIndex(x=>x[0]===step);return `<li class="${o<c?'done':o===c?'on':''}"><i>${o<c?'✓':k}</i><span>${l}</span></li>`}).join('')}</ol>`}
function bxPop(el,txt){document.querySelectorAll('.bx-pop').forEach(x=>x.remove());const r=el.getBoundingClientRect(),p=document.createElement('div');p.className='bx-pop';p.innerHTML=`<small>${esc(el.textContent)}</small>${esc(txt)}`;document.body.appendChild(p);
  const w=p.offsetWidth;p.style.left=Math.max(10,Math.min(innerWidth-w-10,r.left+r.width/2-w/2))+'px';p.style.top=(r.top+scrollY-p.offsetHeight-8)+'px';setTimeout(()=>p.remove(),3200)}
addEventListener('scroll',()=>document.querySelectorAll('.bx-pop').forEach(x=>x.remove()),{passive:true});

async function bxOpen(n){
  document.body.classList.add('st-mode');setBack('#/me/a/'+BOOSTER_AID,'Xarita');ui.stab='bx';
  view().innerHTML='<div class="wrap"><div class="loading" style="margin-top:60px"><div class="spin"></div>Yuklanmoqda…</div></div>';
  let T;try{T=await bxTests()}catch(e){view().innerHTML=`<div class="wrap"><div class="card sec"><h3>Test yuklanmadi</h3><p class="muted">Internetni tekshirib, qayta urinib ko‘ring.</p><button class="btn red big" onclick="route()">Qayta urinish</button></div></div>`;return}
  const t=T.find(x=>x.id===n);if(!t){go('#/me/a/'+BOOSTER_AID,true);return}
  const d=bxS().tests[n]||{};ui.bx={t,n};
  if(!d.res)bxTest(t);else if(!d.kwt)bxResult(t,true);else bxFinal(t,false);
}
/* ---------- A · the test ---------- */
function bxTest(t){
  const k=ST+'bxp:'+U.id+':'+t.id;let pr=null;try{pr=JSON.parse(store(k)||'null')}catch(e){}
  pr=pr||{ans:['','','','','',''],acc:0,uz:0,blurs:0,started:false};pr.seg=Date.now();
  const sv=()=>{const now=Date.now();if(pr.started){pr.acc+=now-pr.seg}pr.seg=now;store(k,JSON.stringify(pr))};
  const g=bxGloss(t);
  const paras=t.text.split('\n\n').map(p=>'<p>'+p.split(/\{(\d)\}/).map((s,i)=>i%2?`<span class="bx-gap ${pr.ans[s-1]?'f':''}"><b>${s}</b><input data-q="${s-1}" value="${esc(pr.ans[s-1])}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-label="${s}-bo‘sh joy"></span>`:bxGlossify(s,g)).join('')+'</p>').join('');
  view().innerHTML=`<div class="wrap bx anim">${bxHead(t,'A',`<div class="bx-dots" id="bxDots">${[1,2,3,4,5,6].map(i=>`<i>${i}</i>`).join('')}</div>`)}
    <div class="bx-help"><b>Har bir bo‘sh joyga BITTA so‘z yozing.</b> Kerakli so‘z matnning boshqa joyida albatta bor. Nuqtali chiziq ostidagi so‘zni bossangiz, o‘zbekcha ma’nosi chiqadi.<small>Fill each gap with ONE word from the text.</small></div>
    <article class="bx-pass"><h2>${esc(t.title)}</h2>${paras}
      ${pr.started?'':`<div class="bx-cover"><div class="bx-start"><small>Test ${t.id} · 6 savol · ~8 daqiqa</small><h3>${esc(t.title)}</h3>
        <ul><li>6 ta bo‘sh joy — har biriga matndan bitta so‘z</li><li>Ekranda taymer yo‘q, lekin vaqtingiz yoziladi</li><li>Bitta urinish: tugatgach javoblarni ko‘rasiz</li></ul>
        <button class="btn red big block" id="bxGo">Boshlash</button></div></div>`}</article>
    <div class="bx-bar"><span id="bxCnt"></span><button class="btn red big" id="bxFin" ${pr.started?'':'disabled'}>Tugatish</button></div></div>`;
  const upd=()=>{const c=pr.ans.filter(a=>a.trim()).length;$('#bxCnt').innerHTML=`<b>${c}</b> / 6 javob`;document.querySelectorAll('#bxDots i').forEach((d,i)=>d.classList.toggle('f',!!pr.ans[i].trim()))};upd();
  const st=$('#bxGo');if(st)st.onclick=()=>{pr.started=true;pr.seg=Date.now();sv();sfx('open');$('.bx-cover').remove();$('#bxFin').disabled=false;const f=$('.bx-gap input');if(f)f.focus()};
  document.querySelectorAll('.bx-gap input').forEach(inp=>{inp.oninput=()=>{pr.ans[+inp.dataset.q]=inp.value;inp.parentNode.classList.toggle('f',!!inp.value.trim());sv();upd()};
    inp.onkeydown=e=>{if(e.key==='Enter'){const all=[...document.querySelectorAll('.bx-gap input')],nx=all[all.indexOf(inp)+1];nx?nx.focus():inp.blur()}}});
  document.querySelectorAll('.bx-gl').forEach(el=>el.onclick=e=>{e.stopPropagation();bxPop(el,g[el.dataset.k]);if(pr.started){pr.uz++;sv()}});
  ui.bxVis=()=>{if(!pr.started||!document.body.contains($('#bxFin')))return;if(document.hidden){sv();pr.blurs++;store(k,JSON.stringify(pr))}else pr.seg=Date.now()};
  $('#bxFin').onclick=()=>{const blank=pr.ans.filter(a=>!a.trim()).length,multi=pr.ans.some(a=>a.trim().split(/\s+/).length>1);
    modal(`<h3>Testni tugatasizmi?</h3>${blank?`<p style="margin-top:8px">⚠️ <b>${blank} ta bo‘sh joy</b> qoldi. Bo‘sh qoldirmang — taxmin ham to‘g‘ri chiqishi mumkin.</p>`:''}${multi?'<p style="margin-top:8px">⚠️ Ba’zi javoblarda bir nechta so‘z bor. Faqat BITTA so‘z yozing.</p>':''}${!blank&&!multi?'<p class="muted" style="margin-top:8px">Shundan keyin javoblarni o‘zgartirib bo‘lmaydi.</p>':''}`,
      [{t:'Qaytish'},{t:'Tugatish',cls:'red',f:()=>{sv();const ans=pr.ans.map(a=>a.trim()),cat=ans.map((a,i)=>bxCls(t,i,a));
        const S=bxS();S.tests[t.id]=Object.assign(S.tests[t.id]||{},{res:{ans,cat,score:cat.filter(c=>c==='ok').length,time:Math.max(1000,pr.acc),blurs:pr.blurs,uz:pr.uz,at:Date.now()}});
        store(k,null);bxSave();
        sendRes({kind:'bx',doc:'booster',sec:String(t.id),aid:BOOSTER_AID,step:t.id-1,title:'Booster · Test '+t.id+' · '+t.title,ok:cat.filter(c=>c==='ok').length,of:6,secs:Math.round(Math.max(1000,pr.acc)/1000),det:ans.map((a,i)=>[String(i+1),a,cat[i]==='ok'?1:0,t.ans[i]])});
        bxResult(t,false)}}])};
}
document.addEventListener('visibilitychange',()=>{if(ui.bxVis)ui.bxVis()});
/* ---------- result of A ---------- */
function bxFeedback(t,r){const f=[],c=r.cat,m=r.time/60000;
  f.push(r.score===6?['🏆','A’lo! Hamma so‘zni topdingiz.']:r.score>=4?['👍','Yaxshi! Qizil javoblarni va so‘z uchragan gapni qayta o‘qing.']:['📌','Bu matn qiyin bo‘ldi. Qayta sekin o‘qib, har bir javobni matndan toping.']);
  if(c.includes('plural'))f.push(['🔤','Birlik / ko‘plik: bo‘sh joy atrofiga qarang — a / one / single → birlik; these / many / their → ko‘pincha ko‘plik.']);
  if(c.includes('spelling'))f.push(['✍️','Imlo xatosi: javob matnda bor — harfma-harf ko‘chiring.']);
  if(c.includes('notext'))f.push(['🔎','Matnda yo‘q so‘z yozdingiz. Qoida: javob doim matnning o‘zida bo‘ladi.']);
  if(c.includes('blank'))f.push(['⛔','Hech qachon bo‘sh qoldirmang — matndagi istalgan so‘z bo‘sh joydan yaxshiroq.']);
  if(c.includes('multi'))f.push(['1️⃣','Faqat BITTA so‘z. Imtihonda ikki so‘z — xato javob.']);
  if(m<4&&r.score<5)f.push(['⚡','Juda tez ishladingiz, lekin ball yo‘qotdingiz. Shoshilmang, har bir bo‘sh joyni tekshiring.']);
  if(m>12)f.push(['⏱',`Siz ${bxFmt(r.time)} sarfladingiz. Imtihonda 1-qismni taxminan 8 daqiqada tugating.`]);
  if(r.blurs>0)f.push(['🚪',`Test vaqtida ${r.blurs} marta boshqa ilovaga chiqdingiz. Imtihonda diqqatni bir joyda saqlang.`]);
  return f}
function bxResult(t,resume){
  const r=bxS().tests[t.id].res,col=r.score>=5?'#159947':r.score>=3?'#D98A06':'#E3101F';ui.bxVis=null;
  view().innerHTML=`<div class="wrap bx anim">${bxHead(t,'A')}
    <div class="bx-res"><div class="bx-ring">${bxRing(r.score,6,col)}<div><b>${r.score}/6</b><small>to‘g‘ri</small></div></div>
      <div class="bx-rinfo"><div class="bx-mini"><div><b>${Math.round(r.score/6*100)}%</b><span>aniqlik</span></div><div><b>${bxFmt(r.time)}</b><span>vaqt (me’yor 8:00)</span></div><div><b>${r.uz}</b><span>UZ yordam</span></div><div><b>${r.blurs}</b><span>chiqib ketish</span></div></div>
        <ul class="bx-fb">${bxFeedback(t,r).map(f=>`<li><i>${f[0]}</i><span>${f[1]}</span></li>`).join('')}</ul></div></div>
    <h2 class="bx-h2">Javoblar — so‘z matnning qayerida edi?</h2>
    <div class="bx-ans">${t.ans.map((a,i)=>{const ok=r.cat[i]==='ok';return `<div class="bx-an ${ok?'ok':'no'}"><span class="n">${ok?'✓':i+1}</span><div>
      <div class="w">${ok?esc(a):`${r.ans[i]?`<s>${esc(r.ans[i])}</s>`:'<em>(bo‘sh)</em>'} → <b>${esc(a)}</b>`} <span class="tag">${BXCAT[r.cat[i]]}</span></div><div class="ev">📍 ${bxEvidence(t,i)}</div></div></div>`}).join('')}</div>
    <div class="bx-bar"><button class="btn ghost" id="bxMap">Xarita</button><button class="btn red big" id="bxB">B · Kalit so‘zlar →</button></div></div>`;
  bxAnim();if(!resume){sfx(r.score>=4?'win':'complete')}
  $('#bxMap').onclick=()=>go('#/me/a/'+BOOSTER_AID);$('#bxB').onclick=()=>bxB(t,{});
}
/* ---------- tap-to-match (B and D) ---------- */
function bxMatch(t,o){
  const n=o.rows.length,k={placed:Array(n).fill(null),locked:Array(n).fill(false),rev:Array(n).fill(false),checks:0,first:null,chip:null,row:null,order:bxShuf([...Array(n).keys()])};
  view().innerHTML=`<div class="wrap bx anim">${bxHead(t,o.step)}
    <div class="bx-help">${o.help}</div>
    <div class="bx-mt" id="bxRows"></div>
    <div class="bx-bank"><div class="bx-bh"><b>So‘zlar banki</b><span id="bxHint"></span></div><div class="bx-chips" id="bxChips"></div></div>
    <div class="bx-bar"><button class="btn ghost hide" id="bxRev">Javoblarni ko‘rsatish</button><span></span><button class="btn red big" id="bxChk">Tekshirish</button></div></div>`;
  const draw=()=>{
    $('#bxRows').innerHTML=o.rows.map((r,i)=>{const p=k.placed[i],cls=k.rev[i]?'rev':k.locked[i]?'ok':p!=null?'full':k.row===i?'sel':'';
      return `<div class="bx-mr"><span class="i">${i+1}</span><div class="l"><b>${esc(r[0])}</b>${o.ctx?`<small>${bxCtx(t,r[0])}</small>`:''}${r[2]&&o.uz?`<button class="bx-uz" data-u="${i}">UZ</button><em class="hide" id="bxU${i}">${esc(r[2])}</em>`:''}</div>
        <span class="a">→</span><button class="bx-slot ${cls}" data-i="${i}">${p!=null?esc(o.rows[p][1])+(k.locked[i]&&!k.rev[i]?' ✓':''):k.chip!=null?'shu yerga':'bo‘sh'}</button></div>`}).join('');
    const used=new Set(k.placed.filter(x=>x!=null));
    $('#bxChips').innerHTML=k.order.map(j=>`<button class="bx-chip ${used.has(j)?'used':''} ${k.chip===j?'sel':''}" data-j="${j}">${esc(o.rows[j][1])}</button>`).join('');
    $('#bxHint').textContent=used.size===n?'Hammasi joylandi — “Tekshirish”ni bosing':k.chip!=null?'Endi bo‘sh katakni bosing':'So‘zni bosing, keyin katakni';
    document.querySelectorAll('.bx-chip').forEach(c=>c.onclick=()=>{const j=+c.dataset.j;if(used.has(j))return;sfx('tap');if(k.row!=null){k.placed[k.row]=j;k.row=null;k.chip=null}else k.chip=k.chip===j?null:j;draw()});
    document.querySelectorAll('.bx-slot').forEach(s=>s.onclick=()=>{const i=+s.dataset.i;if(k.locked[i])return;if(k.placed[i]!=null){k.placed[i]=null;k.row=null}else if(k.chip!=null){k.placed[i]=k.chip;k.chip=null}else k.row=k.row===i?null:i;draw()});
    document.querySelectorAll('.bx-uz').forEach(b=>b.onclick=()=>$('#bxU'+b.dataset.u).classList.toggle('hide'))};
  const finish=()=>{o.done(k.first==null?0:k.first);const b=$('#bxChk');b.textContent=o.nextLabel;b.onclick=o.next;$('#bxRev').classList.add('hide');sfx('win');toast(k.first===n?'Mukammal! 🎉':'Bajarildi ✓')};
  $('#bxChk').onclick=()=>{if(k.placed.some(p=>p==null)){sfx('warn');toast('Avval hamma katakni to‘ldiring');return}k.checks++;const wrong=[];let right=0;
    k.placed.forEach((p,i)=>{if(k.locked[i])return;if(p===i){k.locked[i]=true;right++}else{wrong.push(i);k.placed[i]=null}});if(k.first==null)k.first=right;draw();
    wrong.forEach(i=>{const s=document.querySelector(`.bx-slot[data-i="${i}"]`);s.classList.add('shake')});
    if(k.locked.every(Boolean)){finish();return}sfx('wrong');toast(`${n-wrong.length}/${n} to‘g‘ri — qolganlarini qayta urinib ko‘ring`);if(k.checks>=2)$('#bxRev').classList.remove('hide')};
  $('#bxRev').onclick=()=>{o.rows.forEach((r,i)=>{if(!k.locked[i]){k.placed[i]=i;k.locked[i]=true;k.rev[i]=true}});draw();finish()};
  draw();scrollTo(0,0);
}
function bxB(t,acc){bxMatch(t,{step:'B',rows:t.table,ctx:true,uz:true,
  help:'<b>Chapdagi so‘zlar matndan olingan.</b> Bankdan ularga MA’NOSI YAQIN so‘zni tanlab, katakka qo‘ying. Imtihon tuzuvchilar so‘zlarni aynan shunday almashtiradi: <i>switched off → turned off</i>.<small>Find a word or phrase with a similar meaning.</small>',
  done:f=>{acc.b=f},nextLabel:t.extra?'C · Bo‘sh joy turi →':'Tugatish',next:()=>t.extra?bxC(t,acc):bxDone(t,acc)})}
/* ---------- C · gap detective ---------- */
const BXWT={N:['Ot · bitta','Singular noun'],P:['Ot · ko‘p','Plural noun'],V:['Fe’l · harakat','Verb'],A:['Sifat','Adjective']};
function bxC(t,acc){let i=0,ok=0;
  const draw=()=>{const ex=t.extra.c[i],g=t.text.replace(/\n\n/g,' '),s=(g.match(/[^.!?]+[.!?]+/g)||[g]).find(x=>x.includes('{'+(i+1)+'}'))||'';
    view().innerHTML=`<div class="wrap bx anim">${bxHead(t,'C')}
      <div class="bx-help"><b>Yozishdan oldin so‘rang: bu bo‘sh joyga qanday so‘z kerak?</b> Bitta narsami, ko‘p narsami, harakatmi yoki sifatmi — atrofdagi so‘zlarga qarab tanlang.</div>
      <div class="bx-card"><div class="bx-ck">Bo‘sh joy ${i+1} / 6</div><p class="bx-sent">${esc(s.trim()).replace(/\{(\d)\}/g,(m,dd)=>+dd===i+1?`<span class="bx-gx">${i+1}</span>`:'_____')}</p>
        <div class="bx-wt">${['N','P','V','A'].map(k=>`<button data-k="${k}"><b>${BXWT[k][0]}</b><small>${BXWT[k][1]}</small></button>`).join('')}</div><div id="bxCf"></div></div>
      <div class="bx-bar"><span><b>${ok}</b> to‘g‘ri</span><button class="btn red big hide" id="bxNx">${i<5?'Keyingi →':'D · So‘z juftliklari →'}</button></div></div>`;
    let did=false;document.querySelectorAll('.bx-wt button').forEach(b=>b.onclick=()=>{if(did)return;did=true;const good=b.dataset.k===t.types[i];if(good)ok++;sfx(good?'correct':'wrong');
      b.classList.add(good?'ok':'no');if(!good)document.querySelector(`.bx-wt [data-k="${t.types[i]}"]`).classList.add('ok');
      $('#bxCf').innerHTML=`<div class="bx-cfb ${good?'ok':'no'}"><b>${good?'To‘g‘ri!':'Unchalik emas.'}</b> Belgi: <mark>${esc(ex[0])}</mark> ${esc(ex[2])}<div>Javob: <b>${esc(t.ans[i])}</b></div></div>`;
      const nb=$('#bxNx');nb.classList.remove('hide');nb.onclick=()=>{if(i<5){i++;draw();scrollTo(0,0)}else{acc.c=ok;bxD(t,acc)}}})};draw()}
function bxD(t,acc){bxMatch(t,{step:'D',rows:t.extra.d.map(r=>[r[0],r[1],r[2]]),ctx:false,uz:false,
  help:'<b>Bu so‘z juftliklari matndan olingan.</b> Har bir boshlang‘ich qismni uning jufti bilan birlashtiring va ularni bitta ibora sifatida yodlang — ular boshqa testlarda ham chiqadi.',
  done:f=>{acc.d=f},nextLabel:'E · Qisqa mazmun →',next:()=>bxE(t,acc)})}
/* ---------- E · summary ---------- */
function bxE(t,acc){const e=t.extra.e;
  view().innerHTML=`<div class="wrap bx anim">${bxHead(t,'E')}
    <div class="bx-help"><b>Bu — o‘sha matn, lekin boshqa so‘zlar bilan aytilgan.</b> Har bir bo‘sh joyga asl matndan BITTA so‘z yozing.</div>
    <article class="bx-pass"><h2>Qisqa mazmun</h2><p>${esc(e.text).replace(/\{(\d)\}/g,(m,n)=>`<span class="bx-gap"><b>${n}</b><input data-e="${n-1}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${n}-bo‘sh joy"></span>`)}</p></article>
    <div id="bxEf"></div>
    <div class="bx-bar"><button class="btn ghost" id="bxTx">Asl matn</button><button class="btn red big" id="bxEc">Tekshirish</button></div></div>`;
  scrollTo(0,0);
  $('#bxTx').onclick=()=>modal(`<h3>${esc(t.title)}</h3><div class="bx-modaltext">${bxFull(t).split('\n\n').map(p=>`<p>${esc(p)}</p>`).join('')}</div>`,[{t:'Yopish',cls:'red'}]);
  $('#bxEc').onclick=()=>{const ins=[...document.querySelectorAll('[data-e]')];if(ins.some(x=>!x.value.trim())){toast('Avval hamma bo‘sh joyni to‘ldiring');return}
    let ok=0;ins.forEach((x,i)=>{const good=e.ans[i].map(a=>a.toLowerCase()).includes(bxNorm(x.value));if(good)ok++;x.readOnly=true;x.parentNode.classList.add(good?'ok':'no');if(!good)x.value=x.value+' → '+e.ans[i][0]});
    acc.e=ok;sfx(ok>=5?'win':'complete');
    $('#bxEf').innerHTML=`<div class="bx-cfb ${ok>=5?'ok':'no'}"><b>${ok}/6 to‘g‘ri.</b> ${ok===6?'A’lo — matnni to‘liq tushundingiz!':'Qizil joylarni asl matndan toping.'}</div>`;
    const b=$('#bxEc');b.textContent='Testni yakunlash 🏁';b.onclick=()=>bxDone(t,acc)}}
/* ---------- finish: save, XP, then the final page ---------- */
function bxDone(t,acc){const S=bxS(),d=S.tests[t.id]=S.tests[t.id]||{};const first=!d.kwt;
  if(first){d.kwt={tFirst:acc.b||0,tTotal:(t.table||[]).length||8,hFirst:0,hTotal:0,at:Date.now()};if(t.extra)d.kwt.extra={c:acc.c||0,cT:6,d:acc.d||0,dT:t.extra.d.length,e:acc.e||0,eT:6};
    let gained=0;if(d.res){gained=bxp(P,d.res.score);P.xp.B+=gained;P.xp.bn++;P.xp.T+=gained;const m=(P.board||[]).find(r=>r.me);if(m)m.t=P.xp.T}
    bxSave();bxFinal(t,true,gained)}else bxFinal(t,false)}
function bxFinal(t,fresh,gained){
  const d=bxS().tests[t.id]||{},r=d.res,k=d.kwt||{},x=k.extra;ui.bxVis=null;const nx=t.id<BOOSTER_TESTS?t.id+1:null;
  view().innerHTML=`<div class="wrap bx anim">
    <div class="bx-win ${fresh?'fresh':''}"><div class="bx-trophy">🏆</div><div><small>Test ${t.id} · ${esc(t.title)}</small><h1>${fresh?'Test yakunlandi!':'Bu test bajarilgan'}</h1>
      <p>${r?`O‘qish: <b>${r.score}/6</b> · vaqt ${bxFmt(r.time)}`:''}${gained?` · <b class="xp">+${gained} km</b>`:''}</p></div></div>
    <div class="bx-sum"><div><b>${k.tFirst||0}/${k.tTotal||8}</b><span>B · Kalit so‘zlar (1-urinish)</span></div>${x?`<div><b>${x.c}/${x.cT}</b><span>C · Bo‘sh joy turi</span></div><div><b>${x.d}/${x.dT}</b><span>D · Juftliklar</span></div><div><b>${x.e}/${x.eT}</b><span>E · Qisqa mazmun</span></div>`:''}</div>
    <div class="card sec"><h3>Mening kalit so‘zlar jadvalim</h3><p class="muted">Bu jadvalni lug‘at daftaringizga ko‘chiring.</p>
      <div class="bx-tw"><table class="bx-tbl"><thead><tr><th>#</th><th>Matnda</th><th>Ma’nosi yaqin</th><th>O‘zbekcha</th></tr></thead><tbody>${(t.table||[]).map((r,i)=>`<tr><td>${i+1}</td><td><b>${esc(r[0])}</b></td><td>${esc(r[1])}</td><td class="u">${esc(r[2])}</td></tr>`).join('')}</tbody></table></div></div>
    ${t.extra?`<div class="card sec"><h3>So‘z juftliklarim</h3><div class="bx-tw"><table class="bx-tbl"><tbody>${t.extra.d.map((r,i)=>`<tr><td>${i+1}</td><td><b>${esc(r[0])}</b> <span class="red">${esc(r[1])}</span></td></tr>`).join('')}</tbody></table></div></div>`:''}
    <div class="bx-bar"><button class="btn ghost" id="bxAns">Javoblar</button><button class="btn ghost" id="bxAgain">Mashqlarni qayta ishlash</button>${nx?`<button class="btn red big" id="bxNext">Test ${nx} →</button>`:`<button class="btn red big" id="bxMap2">Xaritaga</button>`}</div></div>`;
  if(fresh){confetti();sfx('grand');if(gained)xpPop(gained,false)}
  $('#bxAns').onclick=()=>{if(r)bxResult(t,true)};$('#bxAgain').onclick=()=>bxB(t,{});
  const nb=$('#bxNext');if(nb)nb.onclick=()=>go('#/me/b/'+nx);const mb=$('#bxMap2');if(mb)mb.onclick=()=>go('#/me/a/'+BOOSTER_AID);
}

/* ================= START ================= */
(function start(){
  const t=sstore(ST+'t');
  if(t){U={role:'teacher',pass:t};enterApp();route();return}
  try{U=JSON.parse(store(ST+'session')||'null')}catch(e){U=null}
  if(U&&U.role==='student'&&U.id&&U.t){const exp=+String(U.t).split('.')[0]||0;
    if(!exp||exp>Date.now()){enterApp();if(!location.hash||location.hash==='#/'||location.hash.startsWith('#/login'))history.replaceState(null,'','#/me');route();return}}
  if(U){store(ST+'session',null);dropKey()}
  U=null;route();
})();
