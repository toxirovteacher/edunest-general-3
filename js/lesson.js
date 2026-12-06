/* lesson.js (06.12.2026, General English 3 V2): one small lesson layout, used by the public sample (#/namuna/5a) and by the signed-in
   practice page (#/me/dars/5a). Maqsad -> Qoidani ko‘rish -> Mashq -> Xatoni tushunish -> Qayta urinib ko‘rish.
   The lessons are data (LESSONS below); a second lesson is the same code with other data. Nothing here talks to the server:
   no result, no km, no progress is ever sent or saved. A refresh starts the run again at question 1. Examples are our own (fictional). */
(function(){
'use strict';
const E=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const en=s=>`<span lang="en">${E(s)}</span>`;

const LESSONS={
 '5a':{unit:'5A · Fast forward',skill:'Qiyosiy sifat va as … as',
  goal:'Ikki transport vositasini inglizcha taqqoslashni mashq qiling.',
  objective:'Tenglik va farqni as … as va qiyosiy sifat bilan ifodalang.',
  table:{cap:'Maktabga yo‘l (o‘ylab topilgan misol)',head:['Transport','Travel time','Fare'],rows:[['Bus','30 minutes','2,000 so‘m'],['Tram','20 minutes','2,000 so‘m']]},
  rule:[['Farq (2 ta narsa)','adjective + -er + than','fast → faster than'],['Tenglik','as + adjective + as','as cheap as']],
  worked:{en:'The bus is slower than the tram.',uz:'Avtobus yo‘lda 30 daqiqa, tramvay esa 20 daqiqa yuradi. Ikki narsani taqqoslashda slow → slower va than ishlatiladi.'},
  items:[
   {k:'choice',q:'The tram is ___ than the bus.',opts:['fast','faster','fastest'],ok:'faster',
    full:'The tram is faster than the bus.',
    good:'To‘g‘ri. Tramvay 20 daqiqa, avtobus 30 daqiqa: ikki narsani taqqoslayapmiz, shuning uchun fast → faster + than.',
    why:{fast:'Bu yerda ikki narsa taqqoslanyapti va gapda than bor. Sifatning qiyosiy shaklini tanlang: fast + -er.',
         fastest:'fastest — guruhdagi eng yuqori daraja (the fastest). Bizda faqat ikkita transport bor va gapda than bor: qiyosiy shakl kerak.'}},
   {k:'choice',q:'The bus ticket is ___ the tram ticket.',opts:['as cheap as','cheaper than','the cheapest'],ok:'as cheap as',
    full:'The bus ticket is as cheap as the tram ticket.',
    good:'To‘g‘ri. Ikkala chipta ham 2,000 so‘m — narxlar teng. Tenglik: as + adjective + as.',
    why:{'cheaper than':'Jadvalga qarang: ikkala chipta ham 2,000 so‘m. Narxlar teng, demak biri arzonroq emas. Tenglikni qanday aytamiz?',
         'the cheapest':'the cheapest — guruhdagi eng arzoni. Bu yerda ikki narx teng: tenglikni as + adjective + as bilan ayting.'}},
   {k:'order',q:'Tramvay safari avtobus safaridan qisqaroq.',pieces:['The tram ride','is','shorter','than','the bus ride'],
    ok:'The tram ride is shorter than the bus ride.',
    good:'To‘g‘ri. Tartib: ega → is → qiyosiy sifat → than → taqqoslanadigan narsa.',
    why:'Tartibni tekshiring: ega (The tram ride) → is → qiyosiy sifat (shorter) → than → taqqoslanadigan narsa (the bus ride).'}],
  retry:[
   {k:'choice',q:'The bus is ___ than the tram.',opts:['slow','slower','slowest'],ok:'slower',full:'The bus is slower than the tram.',
    good:'To‘g‘ri. Avtobus 30 daqiqa yuradi: slow → slower + than.',
    why:{slow:'Gapda than bor: qiyosiy shakl kerak (slow + -er).',slowest:'slowest — eng sekini (guruhda). Ikki narsa uchun slower than.'}},
   {k:'choice',q:'The tram ticket is ___ the bus ticket.',opts:['as expensive as','more expensive than','the most expensive'],ok:'as expensive as',
    full:'The tram ticket is as expensive as the bus ticket.',
    good:'To‘g‘ri. Narxlar teng (2,000 so‘m): as expensive as.',
    why:{'more expensive than':'Narxlar teng: 2,000 va 2,000. Farq yo‘q, tenglik kerak: as … as.','the most expensive':'the most expensive — guruhdagi eng qimmati. Bu yerda ikki narx teng: as … as.'}},
   {k:'order',q:'Avtobus safari tramvay safaridan uzunroq.',pieces:['The bus ride','is','longer','than','the tram ride'],
    ok:'The bus ride is longer than the tram ride.',good:'To‘g‘ri. ega → is → longer → than → the tram ride.',
    why:'Tartib: ega (The bus ride) → is → qiyosiy sifat (longer) → than → the tram ride.'}]},
 /* the second lesson: the same layout with other data (proves the pattern is reusable; not linked from the landing) */
 '5b':{unit:'5B · Superlative cities?',skill:'Orttirma daraja (the -est)',
  goal:'Uchta shaharni inglizcha taqqoslab, eng yuqori darajani ayting.',
  objective:'Guruhdagi eng yuqori darajani the + -est bilan ifodalang.',
  table:{cap:'Uchta shahar (o‘ylab topilgan misol)',head:['City','Population','Summer'],rows:[['Northtown','1 million','25°C'],['Riverside','3 million','30°C'],['Sunville','2 million','35°C']]},
  rule:[['Eng (3 va undan ko‘p)','the + adjective + -est','big → the biggest'],['Uzun sifat','the most + adjective','the most popular']],
  worked:{en:'Northtown is the smallest city.',uz:'Uchta shahar ichida Northtownda eng kam odam yashaydi (1 million). Guruhda eng kichigi: the smallest.'},
  items:[
   {k:'choice',q:'Riverside is ___ city.',opts:['big','bigger','the biggest'],ok:'the biggest',full:'Riverside is the biggest city.',
    good:'To‘g‘ri. 3 million — uchtasining eng kattasi: the biggest.',
    why:{big:'Uchta shahar ichida eng kattasini aytyapmiz: the + -est.',bigger:'bigger — ikki narsa uchun (than bilan). Uchtadan eng kattasi: the biggest.'}},
   {k:'choice',q:'Sunville has ___ summer.',opts:['the hottest','hotter','hot'],ok:'the hottest',full:'Sunville has the hottest summer.',
    good:'To‘g‘ri. 35°C — eng issiq: the hottest.',
    why:{hotter:'hotter — ikki narsa uchun. Uchta shahar ichida eng issig‘i: the hottest.',hot:'Jadvalda eng yuqori harorat Sunvilleda. Eng yuqori daraja: the hottest.'}},
   {k:'order',q:'Northtown — eng salqin shahar.',pieces:['Northtown','is','the coolest','city'],ok:'Northtown is the coolest city.',
    good:'To‘g‘ri. ega → is → the coolest → city.',why:'Tartib: ega (Northtown) → is → the + -est (the coolest) → city.'}],
  retry:[
   {k:'choice',q:'Northtown is ___ city.',opts:['the smallest','smaller','small'],ok:'the smallest',full:'Northtown is the smallest city.',
    good:'To‘g‘ri. 1 million — eng kami: the smallest.',why:{smaller:'smaller — ikkita uchun. Uchtadan: the smallest.',small:'Eng kichigini aytyapmiz: the + -est.'}},
   {k:'choice',q:'Northtown has ___ summer of the three.',opts:['the coolest','cooler','cool'],ok:'the coolest',full:'Northtown has the coolest summer of the three.',
    good:'To‘g‘ri. 25°C — uchtasining eng salqini: the coolest.',why:{cooler:'cooler — ikkita uchun. Uchtadan: the coolest.',cool:'Eng salqinini aytyapmiz: the + -est.'}},
   {k:'order',q:'Sunville — eng issiq shahar.',pieces:['Sunville','is','the hottest','city'],ok:'Sunville is the hottest city.',
    good:'To‘g‘ri. ega → is → the hottest → city.',why:'Tartib: ega (Sunville) → is → the hottest → city.'}]}};
function shuffle(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[a[i],a[j]]=[a[j],a[i]]}return a}

/* mount(el, key, opt): opt.mode 'public' | 'student'; opt.after(sum) returns extra HTML for the summary (links); opt.title(t) sets document.title */
function mount(el,key,opt){
  opt=opt||{};const L=LESSONS[key];if(!L){el.innerHTML='<div class="ls"><p>Bu dars topilmadi.</p></div>';return}
  const S={stage:'intro',set:'items',i:0,first:{},tries:0,pick:null,order:[],checked:null,missed:[]};
  const list=()=>S.set==='items'?L.items:S.retryList;
  const head=()=>`<header class="ls-head"><p class="ls-kick">${E(L.unit)} · ${E(L.skill)}</p>
      <span class="ls-tag ${opt.mode==='student'?'st':''}">${opt.mode==='student'?'Mashq · hisobga olinmaydi':'Namunaviy dars · kirish shart emas'}</span></header>`;
  const table=()=>`<figure class="ls-tbl"><figcaption>${E(L.table.cap)}</figcaption><table lang="en"><thead><tr>${L.table.head.map(h=>`<th scope="col">${E(h)}</th>`).join('')}</tr></thead>
      <tbody>${L.table.rows.map(r=>`<tr>${r.map((c,j)=>j?`<td>${E(c)}</td>`:`<th scope="row">${E(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></figure>`;
  const steps=cur=>{const N=[['intro','Maqsad'],['rule','Qoida'],['q','Mashq'],['sum','Natija']];const at=N.findIndex(x=>x[0]===cur);
    return `<ol class="ls-steps" aria-label="Dars bosqichlari">${N.map(([k,l],j)=>`<li class="${j<at?'done':j===at?'on':''}" ${j===at?'aria-current="step"':''}>${l}</li>`).join('')}</ol>`};
  function draw(focusSel){
    let body='';
    if(S.stage==='intro')body=`${steps('intro')}<section class="ls-card"><h2 class="ls-h" tabindex="-1">Maqsad</h2><p class="ls-goal">${E(L.goal)}</p>
        <p class="ls-muted">3 ta qisqa savol, taxminan 2 daqiqa. Xato qilsangiz, nima uchun xato ekanini o‘zbekcha tushuntiramiz va qayta urinasiz.</p>
        <button class="ls-btn" data-a="rule">Qoidani ko‘rish <span aria-hidden="true">→</span></button></section>`;
    else if(S.stage==='rule')body=`${steps('rule')}<div class="ls-grid">${table()}<section class="ls-card"><h2 class="ls-h" tabindex="-1">Qoidani ko‘rish</h2>
        <ul class="ls-rule">${L.rule.map(r=>`<li><b>${E(r[0])}</b><code lang="en">${E(r[1])}</code><span lang="en">${E(r[2])}</span></li>`).join('')}</ul>
        <div class="ls-ex"><small>Ishlangan misol</small><p class="ls-en">${en(L.worked.en)}</p><p>${E(L.worked.uz)}</p></div>
        <button class="ls-btn" data-a="start">Mashqni boshlash <span aria-hidden="true">→</span></button></section></div>`;
    else if(S.stage==='q'){const it=list()[S.i],n=list().length,ck=S.checked;
      const pick=it.k==='choice'?`<div class="ls-opts" role="radiogroup" aria-label="Javobni tanlang">${it._o.map(o=>`<button role="radio" aria-checked="${S.pick===o}" class="ls-opt ${S.pick===o?'on':''} ${ck&&S.pick===o?(ck.ok?'ok':'no'):''}" data-o="${E(o)}" ${ck&&ck.ok?'disabled':''} lang="en">${E(o)}</button>`).join('')}</div>`
        :`<div class="ls-build" aria-live="off"><p class="ls-slot ${ck?(ck.ok?'ok':'no'):''}" lang="en" aria-label="Siz tuzgan gap">${S.order.length?S.order.map(x=>E(x)).join(' '):'<span class="ls-ph">Bo‘laklarni tartib bilan bosing</span>'}</p>
          <div class="ls-pcs">${it._o.map((p,j)=>`<button class="ls-pc" data-p="${j}" ${S.order.includes(p)||(ck&&ck.ok)?'disabled':''} lang="en">${E(p)}</button>`).join('')}</div>
          <div class="ls-row"><button class="ls-btn line sm" data-a="undo" ${!S.order.length||(ck&&ck.ok)?'disabled':''}>↶ Oxirgisini olish</button><button class="ls-btn line sm" data-a="clear" ${!S.order.length||(ck&&ck.ok)?'disabled':''}>Tozalash</button></div></div>`;
      const fb=ck?`<div class="ls-fb ${ck.ok?'ok':'no'}" role="status"><b>${ck.ok?'✓ To‘g‘ri':'✗ Hali emas'}</b><p>${E(ck.msg)}</p>${ck.ok?`<p class="ls-en">${en(it.full||it.ok)}</p>`:''}</div>`:'';
      const ready=it.k==='choice'?!!S.pick:S.order.length===it.pieces.length;
      body=`${steps('q')}<div class="ls-grid">${table()}<section class="ls-card"><p class="ls-cnt">${S.set==='retry'?'Takrorlash · ':''}${S.i+1}-savol / ${n}</p>
        <h2 class="ls-h ls-q" tabindex="-1">${it.k==='order'?'Gap tuzing: <span class="ls-uz">“'+E(it.q)+'”</span>':en(it.q)}</h2>${pick}${fb}
        <div class="ls-row">${ck&&ck.ok?`<button class="ls-btn" data-a="next">${S.i+1<n?'Keyingi savol':'Natijani ko‘rish'} <span aria-hidden="true">→</span></button>`
          :ck?`<button class="ls-btn" data-a="again">Qayta urinish</button>`:`<button class="ls-btn" data-a="check" ${ready?'':'disabled'}>Tekshirish</button>`}</div></section></div>`}
    else{const n=L.items.length,ok=L.items.filter((_,j)=>S.first[j]).length;
      const retry=S.set==='retry';
      body=`${steps('sum')}<section class="ls-card ls-sum"><h2 class="ls-h" tabindex="-1">${retry?'Takrorlash tugadi':ok===n?'Ajoyib!':'Yaxshi urinish'}</h2>
        <p class="ls-big">${n} savoldan <b>${ok}</b> tasini birinchi urinishda to‘g‘ri bajardingiz.</p>
        <p>${ok===n?'Maqsadga erishdingiz: '+E(L.objective):'Hali mashq kerak: '+E(L.objective)}</p>
        ${S.missed.length&&!retry?`<p class="ls-muted">Birinchi urinishda xato bo‘lgan savollar: ${S.missed.map(j=>j+1+'-savol').join(', ')}. Ularni yangi misollarda takrorlang.</p>`:''}
        <div class="ls-row">${S.missed.length&&!retry?`<button class="ls-btn" data-a="review">Xatolarni yangi misolda takrorlash</button><button class="ls-btn line" data-a="restart">Boshidan qayta</button>`
          :`<button class="ls-btn ${retry?'line':''}" data-a="restart">Yangi urinish</button>`}</div>
        ${opt.after?opt.after({ok,n,key}):''}<p class="ls-note">Bu mashq natijasi hech qayerga yuborilmaydi va km bermaydi.</p></section>`}
    el.innerHTML=`<div class="ls" data-lesson="${E(key)}">${head()}${body}</div>`;
    const f=el.querySelector(focusSel||'.ls-h');if(f&&opt.focus!==false)f.focus({preventScroll:false});opt.focus=true;
  }
  function prep(){list().forEach(it=>{if(!it._o)it._o=it.k==='order'?shuffle(it.pieces):it.opts.slice()})}
  function check(){const it=list()[S.i];const ans=it.k==='choice'?S.pick:S.order.join(' ').replace(/\s+/g,' ').trim()+'.';
    const ok=it.k==='choice'?ans===it.ok:ans===it.ok;
    if(S.tries===0&&S.set==='items'){S.first[S.i]=ok;if(!ok)S.missed.push(S.i)}   /* the first try counts once; retries never change it */
    S.tries++;S.checked={ok,msg:ok?it.good:(it.k==='choice'?(it.why[S.pick]||'Jadvalga qarab, qaytadan o‘ylab ko‘ring.'):it.why)};draw('.ls-fb')}
  el.onclick=e=>{const b=e.target.closest('button');if(!b||b.disabled||!el.contains(b))return;const it=S.stage==='q'?list()[S.i]:null;
    if(b.dataset.o!=null){S.pick=b.dataset.o;S.checked=null;draw('.ls-opt.on');return}
    if(b.dataset.p!=null){S.order.push(it._o[+b.dataset.p]);S.checked=null;draw(S.order.length===it.pieces.length?'[data-a="check"]':'.ls-pc:not([disabled])');return}
    const a=b.dataset.a;
    if(a==='rule'){S.stage='rule';draw()}
    else if(a==='start'){S.stage='q';S.set='items';S.i=0;S.first={};S.missed=[];S.tries=0;S.pick=null;S.order=[];S.checked=null;prep();draw()}
    else if(a==='check')check();
    else if(a==='again'){S.checked=null;S.pick=null;S.order=[];draw(it.k==='choice'?'.ls-opt':'.ls-pc')}
    else if(a==='undo'){S.order.pop();S.checked=null;draw('.ls-pc:not([disabled])')}
    else if(a==='clear'){S.order=[];S.checked=null;draw('.ls-pc')}
    else if(a==='next'){if(S.i+1<list().length){S.i++;S.tries=0;S.pick=null;S.order=[];S.checked=null;draw()}else{S.stage='sum';draw()}}
    else if(a==='review'){S.set='retry';S.retryList=S.missed.map(j=>L.retry[j]);S.retryList.forEach(x=>{x._o=null});S.stage='q';S.i=0;S.tries=0;S.pick=null;S.order=[];S.checked=null;prep();draw()}
    else if(a==='restart'){L.items.forEach(x=>{x._o=null});S.stage='q';S.set='items';S.i=0;S.first={};S.missed=[];S.tries=0;S.pick=null;S.order=[];S.checked=null;prep();draw()}};
  opt.focus=opt.focus!==false;draw();
}
window.G3L={LESSONS,mount};
})();
