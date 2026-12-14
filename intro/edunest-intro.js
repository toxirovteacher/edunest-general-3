/* EDUNEST opening scene (v1, 14.12.2026)
   One scene for all three platforms (IELTS, Multi-Level, General English 3).
   - First visit (not signed in, never seen on this platform): everything is
     downloaded first, then one "Boshlash" tap plays it start to end.
   - "Maqtanish": signed-in students replay it for a friend; the ending shows
     how to join instead of entering the platform.
   Usage:
     EdunestIntro.init({platform:'ielts', signedIn:()=>!!session});
     EdunestIntro.play({mode:'show'});          // Maqtanish button
     EdunestIntro.maqtanishButton(parentEl);    // ready-made button
   Files it expects (base folder, default "intro/"):
     voice.mp3, s1.webp … s5.webp, teacher-cutout.webp
   plus the site's own teacher.jpg and img/logo.png. */
(function () {
  'use strict';
  var KEY = 'edn_intro_v1_';
  var NAMES = { ielts: 'IELTS', multilevel: 'Multi-Level', general3: 'General English · Level 3' };
  var O = { platform: 'ielts', base: 'intro/', photo: 'cutout', teacher: 'teacher.jpg', logo: 'img/logo.png', assets: null, signedIn: null, onDone: null, delay: 700 };

  /* word timings of voice.mp3 (seconds) */
  var W = [["Assalomu",0.216,0.507],["alaykum!",0.533,1.16],["Men",1.36,1.6],["A'zamjon",1.68,2.16],["Toxirov,",2.24,2.96],["sizning",3.04,3.36],["ustozingizman.",3.44,4.64],["Bu",4.72,4.8],["platformada",5.04,5.52],["siz",5.56,5.76],["haqiqiy",5.84,6.24],["imtihon",6.32,6.72],["formatidagi",6.8,7.36],["testlarni",7.48,7.893],["ishlaysiz.",7.947,8.72],["Testdan",9.04,9.44],["keyin",9.52,9.84],["darhol",10.08,10.56],["sertifikat",10.64,11.12],["olasiz.",11.2,11.82],["Har",12.14,12.3],["bir",12.38,12.46],["xatoingizni",12.5,13.1],["tahlil",13.18,13.5],["qilib,",13.58,13.9],["o‘sishingizni",13.94,14.54],["kuzatib",14.593,14.94],["borasiz.",15.02,15.74],["Men",15.82,15.9],["esa",15.98,16.22],["doim",16.38,16.7],["yoningizdaman.",16.74,17.74],["Tayyormisiz?",17.82,18.78],["Unda",18.86,19.1],["boshladik!",19.14,19.9]];
  var END = 20.45;
  /* caption lines: [first word index, last word index] */
  var LINES = [[0, 1], [2, 6], [7, 14], [15, 19], [20, 27], [28, 31], [32, 34]];
  /* scenes: [start time, id] */
  var SCENES = [[0, 'logo'], [1.3, 'me'], [4.68, 'tests'], [8.86, 'result'], [12.02, 'grow'], [15.78, 'near'], [17.78, 'go']];

  var CSS = "\
.ei{position:fixed;inset:0;z-index:2147483000;background:#0b1020;color:#fff;font-family:Onest,system-ui,-apple-system,'Segoe UI',sans-serif;overflow:hidden;-webkit-tap-highlight-color:transparent;opacity:0;transition:opacity .5s}\
.ei.in{opacity:1}.ei.out{opacity:0;pointer-events:none}\
.ei *{box-sizing:border-box}\
.ei-blur{position:absolute;inset:-40px;background-size:cover;background-position:center;filter:blur(28px) brightness(.45);transform:scale(1.1);transition:background-image .6s}\
.ei-stage{position:absolute;left:50%;top:0;bottom:0;width:min(100vw,56.25vh);transform:translateX(-50%);overflow:hidden;background:#141B2D;box-shadow:0 0 80px rgba(0,0,0,.6)}\
.ei-sc{position:absolute;inset:0;opacity:0;transition:opacity .7s ease}\
.ei-sc.on{opacity:1}\
.ei-pl{position:absolute;inset:-6%;background-size:cover;background-position:center;will-change:transform}\
.ei-sc.on .ei-pl{animation:eiKB 7s ease-out forwards}\
.ei-sc[data-id=go].on .ei-pl{animation:eiPush 3.6s cubic-bezier(.4,0,.2,1) forwards}\
@keyframes eiKB{from{transform:scale(1.02) translateY(1.5%)}to{transform:scale(1.12) translateY(-1.5%)}}\
@keyframes eiPush{from{transform:scale(1)}to{transform:scale(1.35)}}\
.ei-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(11,16,32,.6) 0%,rgba(11,16,32,0) 24%,rgba(11,16,32,.15) 42%,rgba(11,16,32,.86) 64%,rgba(11,16,32,.96) 100%)}\
.ei-sc[data-id=go] .ei-shade{background:radial-gradient(ellipse 80% 30% at 50% 36%,rgba(11,16,32,.75),rgba(11,16,32,0) 70%),linear-gradient(180deg,rgba(11,16,32,.5),rgba(11,16,32,0) 25%,rgba(11,16,32,0) 60%,rgba(11,16,32,.9))}\
.ei-sc[data-id=logo] .ei-shade,.ei-sc[data-id=grow] .ei-shade{background:rgba(11,16,32,.35)}\
.ei-rise{opacity:0;transform:translateY(22px);transition:opacity .6s ease,transform .7s cubic-bezier(.2,.8,.2,1)}\
.ei-sc.on .ei-rise{opacity:1;transform:none}\
.ei-d1{transition-delay:.25s!important}.ei-d2{transition-delay:.55s!important}.ei-d3{transition-delay:.9s!important}.ei-d4{transition-delay:1.3s!important}\
.ei-logo{position:absolute;left:50%;top:42%;width:34%;aspect-ratio:1;transform:translate(-50%,-50%) scale(.6);border-radius:50%;background:#fff;display:grid;place-items:center;box-shadow:0 0 0 0 rgba(227,16,31,.6),0 20px 60px rgba(0,0,0,.4);opacity:0;transition:transform .9s cubic-bezier(.2,1.4,.3,1),opacity .4s}\
.ei-sc.on .ei-logo{opacity:1;transform:translate(-50%,-50%) scale(1);animation:eiPulse 1.6s .3s ease-out}\
@keyframes eiPulse{from{box-shadow:0 0 0 0 rgba(227,16,31,.7),0 20px 60px rgba(0,0,0,.4)}to{box-shadow:0 0 0 40px rgba(227,16,31,0),0 20px 60px rgba(0,0,0,.4)}}\
.ei-logo img{width:62%;height:auto}\
.ei-word{position:absolute;left:0;right:0;top:58%;text-align:center;font-weight:900;font-size:min(11vw,6.2vh);letter-spacing:.06em;color:#fff}\
.ei-word span{display:inline-block;opacity:0;transform:translateY(30px);transition:all .5s cubic-bezier(.2,.8,.2,1)}\
.ei-sc.on .ei-word span{opacity:1;transform:none}\
.ei-plat{position:absolute;left:0;right:0;top:67%;text-align:center;font-weight:700;font-size:min(4.2vw,2.3vh);letter-spacing:.3em;text-transform:uppercase;color:#ff9aa2}\
.ei-cut{position:absolute;left:50%;bottom:22%;width:88%;transform:translateX(-50%);will-change:transform}\
.ei-cut img{width:100%;display:block;filter:drop-shadow(0 20px 40px rgba(0,0,0,.55));-webkit-mask-image:linear-gradient(180deg,#000 62%,transparent 96%);mask-image:linear-gradient(180deg,#000 62%,transparent 96%)}\
.ei-sc.on .ei-cut{animation:eiCut 4s cubic-bezier(.2,.8,.2,1) forwards}\
@keyframes eiCut{from{transform:translate(-50%,8%) scale(.96);opacity:0}25%{opacity:1}to{transform:translate(-50%,0) scale(1);opacity:1}}\
.ei-card{position:absolute;left:50%;top:13%;width:62%;aspect-ratio:3/4;transform:translateX(-50%);border-radius:28px;overflow:hidden;background:#fff;box-shadow:0 0 0 3px rgba(255,255,255,.9),0 0 60px rgba(227,16,31,.55),0 30px 60px rgba(0,0,0,.5)}\
.ei-card img{width:100%;height:100%;object-fit:cover;display:block}\
.ei-sc.on .ei-card{animation:eiCard 1s cubic-bezier(.2,1.2,.3,1) both}\
@keyframes eiCard{from{transform:translateX(-50%) translateY(40px) rotate(-4deg) scale(.9);opacity:0}to{transform:translateX(-50%);opacity:1}}\
.ei-tag{position:absolute;left:6%;right:6%;bottom:23%;text-align:center}\
.ei-name{font-weight:900;font-size:min(8.4vw,4.6vh);line-height:1.05}\
.ei-role{margin-top:6px;font-size:min(4.2vw,2.3vh);color:#d7dbe6}\
.ei-chips{margin-top:12px;display:flex;gap:8px;justify-content:center;flex-wrap:wrap}\
.ei-chip{padding:7px 14px;border-radius:999px;background:#E3101F;font-weight:800;font-size:min(3.8vw,2.1vh)}\
.ei-chip.l{background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.3)}\
.ei-big{position:absolute;left:7%;right:7%;bottom:24%}\
.ei-num{font-weight:900;font-size:min(5vw,2.8vh);color:#ff5a66;letter-spacing:.2em}\
.ei-h{font-weight:900;font-size:min(10vw,5.6vh);line-height:1.02;margin-top:6px;text-shadow:0 2px 6px rgba(0,0,0,.6),0 4px 30px rgba(0,0,0,.6)}\
.ei-s{margin-top:10px;font-size:min(4.4vw,2.4vh);color:#e3e6ee}\
.ei-bars{position:absolute;left:12%;right:12%;top:20%;height:30%;display:flex;align-items:flex-end;gap:5%}\
.ei-bars i{flex:1;border-radius:10px 10px 4px 4px;background:linear-gradient(180deg,#ff5a66,#E3101F);height:0;transition:height 1s cubic-bezier(.2,.8,.2,1);box-shadow:0 0 30px rgba(227,16,31,.45)}\
.ei-sc.on .ei-bars i{height:var(--h)}\
.ei-bars i:nth-child(1){transition-delay:.2s}.ei-bars i:nth-child(2){transition-delay:.45s}.ei-bars i:nth-child(3){transition-delay:.7s}.ei-bars i:nth-child(4){transition-delay:.95s}.ei-bars i:nth-child(5){transition-delay:1.2s}\
.ei-near{position:absolute;left:50%;top:16%;width:46%;aspect-ratio:1;transform:translateX(-50%);border-radius:50%;overflow:hidden;background:#fff;box-shadow:0 0 0 4px #fff,0 0 70px rgba(227,16,31,.6)}\
.ei-near img{width:100%;height:auto;margin-top:-4%}\
.ei-sc.on .ei-near{animation:eiCard .9s cubic-bezier(.2,1.2,.3,1) both}\
.ei-go{position:absolute;left:0;right:0;top:30%;text-align:center}\
.ei-go .ei-h{font-size:min(12vw,6.6vh)}\
.ei-go .b2{color:#fff;text-shadow:0 0 30px rgba(227,16,31,.9),0 4px 20px rgba(0,0,0,.8);opacity:0;transform:scale(.7);transition:all .5s cubic-bezier(.2,1.4,.3,1)}\
.ei-go.b .b2{opacity:1;transform:none}\
.ei-end{position:absolute;left:7%;right:7%;bottom:8%;display:flex;flex-direction:column;gap:10px;opacity:0;transform:translateY(20px);transition:all .5s;pointer-events:none}\
.ei-end.on{opacity:1;transform:none;pointer-events:auto}\
.ei-btn{appearance:none;border:0;border-radius:18px;padding:18px;font:inherit;font-weight:800;font-size:min(4.8vw,2.6vh);color:#fff;background:#E3101F;box-shadow:0 10px 30px rgba(227,16,31,.45);cursor:pointer;text-align:center;text-decoration:none}\
.ei-btn.l{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.35);box-shadow:none}\
.ei-cap{position:absolute;left:6%;right:6%;bottom:7%;text-align:center;font-weight:700;font-size:min(4.6vw,2.5vh);line-height:1.35;min-height:2.7em;text-shadow:0 2px 10px rgba(0,0,0,.8);transition:opacity .3s}\
.ei-cap b{font-weight:700;color:rgba(255,255,255,.45);transition:color .15s}\
.ei-cap b.s{color:#fff}\
.ei-cap.hide{opacity:0}\
.ei-prog{position:absolute;left:5%;right:5%;top:2.2%;display:flex;gap:4px}\
.ei-prog i{flex:1;height:3px;border-radius:2px;background:rgba(255,255,255,.25);overflow:hidden}\
.ei-prog i:before{content:'';display:block;height:100%;width:var(--p,0%);background:#fff}\
.ei-skip{position:absolute;right:4%;top:4.2%;appearance:none;border:1px solid rgba(255,255,255,.35);background:rgba(11,16,32,.45);color:#fff;border-radius:999px;padding:8px 14px;font:inherit;font-size:min(3.4vw,1.8vh);font-weight:700;cursor:pointer;opacity:0;transition:opacity .4s}\
.ei-skip.on{opacity:1}\
.ei-load{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;background:radial-gradient(circle at 50% 40%,#22304f,#0b1020 70%);transition:opacity .5s;z-index:5}\
.ei-load.gone{opacity:0;pointer-events:none}\
.ei-ring{width:120px;height:120px;position:relative}\
.ei-ring svg{width:100%;height:100%;transform:rotate(-90deg)}\
.ei-ring .lg{position:absolute;inset:22px;border-radius:50%;background:#fff;display:grid;place-items:center}\
.ei-ring .lg img{width:64%}\
.ei-pct{font-weight:800;font-size:15px;color:#cfd5e3;letter-spacing:.08em}\
.ei-start{display:none;flex-direction:column;align-items:center;gap:10px}\
.ei-start.on{display:flex}\
.ei-start .ei-btn{padding:18px 34px;font-size:18px}\
.ei-start small{color:#aab3c6;font-size:13px}\
@media (prefers-reduced-motion:reduce){.ei-sc.on .ei-pl,.ei-sc.on .ei-cut,.ei-sc.on .ei-card,.ei-sc.on .ei-near,.ei-sc.on .ei-logo{animation:none!important}}";

  function $(h) { var d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function src(name) { return (O.assets && O.assets[name]) || (name === 'teacher' ? O.teacher : name === 'logo' ? O.logo : O.base + name); }

  /* download everything first, reporting progress */
  function preload(list, onp) {
    var done = 0, total = list.length, urls = {};
    return Promise.all(list.map(function (it) {
      var u = src(it);
      if (/^data:|^blob:/.test(u)) { done++; onp(done / total); urls[it] = u; return null; }
      return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.blob(); })
        .then(function (b) { urls[it] = URL.createObjectURL(b); done++; onp(done / total); });
    })).then(function () {
      var imgs = list.filter(function (n) { return n !== 'voice.mp3'; }).map(function (n) {
        var im = new Image(); im.src = urls[n]; return im.decode ? im.decode().catch(function () {}) : null;
      });
      var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : null;
      return Promise.all(imgs.concat(fonts ? [fonts] : [])).then(function () { return urls; });
    });
  }

  var playing = false;
  function play(opt) {
    if (playing) return;
    opt = opt || {}; var mode = opt.mode || 'first'; playing = true;
    if (!document.getElementById('ei-css')) { var st = document.createElement('style'); st.id = 'ei-css'; st.textContent = CSS; document.head.appendChild(st); }
    var plat = NAMES[O.platform] || O.platform;
    var cut = (opt.photo || O.photo) === 'cutout';
    var need = ['voice.mp3', 's1.webp', 's2.webp', 's3.webp', 's4.webp', 's5.webp', 'logo', cut ? 'teacher-cutout.webp' : 'teacher', 'teacher'];
    need = need.filter(function (v, i) { return need.indexOf(v) === i; });

    var root = $('<div class="ei" role="dialog" aria-label="EDUNEST tanishuv"><div class="ei-blur"></div><div class="ei-stage"></div></div>');
    var stage = root.querySelector('.ei-stage'), blur = root.querySelector('.ei-blur');
    var load = $('<div class="ei-load"><div class="ei-ring"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="54" fill="none" stroke="rgba(255,255,255,.15)" stroke-width="6"/><circle class="arc" cx="60" cy="60" r="54" fill="none" stroke="#E3101F" stroke-width="6" stroke-linecap="round" stroke-dasharray="339.3" stroke-dashoffset="339.3" style="transition:stroke-dashoffset .3s"/></svg><div class="lg"><img alt="EDUNEST" src="' + src('logo') + '"></div></div><div class="ei-pct">YUKLANMOQDA… 0%</div><div class="ei-start"><button class="ei-btn" type="button">▶ Boshlash</button><small>🔊 Ovozni yoqing</small></div></div>');
    stage.appendChild(load);
    document.body.appendChild(root);
    requestAnimationFrame(function () { root.classList.add('in'); });
    var arc = load.querySelector('.arc'), pct = load.querySelector('.ei-pct');

    function close(markSeen) {
      if (markSeen && mode === 'first') store(KEY + O.platform, '1');
      root.classList.add('out'); playing = false;
      try { audio && audio.pause(); } catch (e) {}
      setTimeout(function () { root.remove(); }, 550);
      if (O.onDone) O.onDone(mode);
    }
    var audio = null;

    preload(need, function (p) {
      arc.style.strokeDashoffset = 339.3 * (1 - p);
      pct.textContent = 'YUKLANMOQDA… ' + Math.round(p * 100) + '%';
    }).then(function (U) {
      build(U);
      pct.style.display = 'none';
      var sb = load.querySelector('.ei-start'); sb.classList.add('on');
      sb.querySelector('button').onclick = function () { start(); };
    }).catch(function () { close(false); }); /* offline or a file missing: never block the student */

    var scEls = {}, capEl, progEls, skip, endEl, goEl;
    function build(U) {
      function plate(n) { return '<div class="ei-pl" style="background-image:url(' + U[n] + ')"></div><div class="ei-shade"></div>'; }
      var html = '';
      html += '<div class="ei-sc" data-id="logo">' + plate('s1.webp') + '<div class="ei-logo"><img alt="" src="' + U.logo + '"></div><div class="ei-word">' + 'EDUNEST'.split('').map(function (c, i) { return '<span style="transition-delay:' + (0.35 + i * 0.06) + 's">' + c + '</span>'; }).join('') + '</div><div class="ei-plat ei-rise ei-d4">' + plat + '</div></div>';
      html += '<div class="ei-sc" data-id="me">' + plate('s2.webp') + (cut ? '<div class="ei-cut"><img alt="A\'zamjon Toxirov" src="' + U['teacher-cutout.webp'] + '"></div>' : '<div class="ei-card"><img alt="A\'zamjon Toxirov" src="' + U.teacher + '"></div>') + '<div class="ei-tag"><div class="ei-name ei-rise ei-d1">A\'zamjon Toxirov</div><div class="ei-role ei-rise ei-d2">Ustozingiz · EDUNEST Academy</div><div class="ei-chips ei-rise ei-d3"><span class="ei-chip">IELTS 7.5</span><span class="ei-chip l">Multi-Level C1</span></div></div></div>';
      html += '<div class="ei-sc" data-id="tests">' + plate('s3.webp') + '<div class="ei-big"><div class="ei-num ei-rise">01</div><div class="ei-h ei-rise ei-d1">Haqiqiy imtihon formati</div><div class="ei-s ei-rise ei-d2">To‘liq testlar · vaqt hisoblagich · ' + plat + '</div></div></div>';
      html += '<div class="ei-sc" data-id="result">' + plate('s4.webp') + '<div class="ei-big"><div class="ei-num ei-rise">02</div><div class="ei-h ei-rise ei-d1">Darhol natija va sertifikat</div><div class="ei-s ei-rise ei-d2">Har bir testdan keyin</div></div></div>';
      html += '<div class="ei-sc" data-id="grow">' + plate('s1.webp') + '<div class="ei-bars"><i style="--h:28%"></i><i style="--h:42%"></i><i style="--h:55%"></i><i style="--h:74%"></i><i style="--h:96%"></i></div><div class="ei-big"><div class="ei-num ei-rise">03</div><div class="ei-h ei-rise ei-d1">Xatolar tahlili, o‘sish kuzatuvi</div><div class="ei-s ei-rise ei-d2">Qayerda xato qilganingizni ko‘rasiz</div></div></div>';
      html += '<div class="ei-sc" data-id="near">' + plate('s2.webp') + '<div class="ei-near"><img alt="" src="' + U.teacher + '"></div><div class="ei-big"><div class="ei-h ei-rise ei-d1">Ustozingiz doim yoningizda</div><div class="ei-s ei-rise ei-d2">@teachertx</div></div></div>';
      html += '<div class="ei-sc" data-id="go">' + plate('s5.webp') + '<div class="ei-go"><div class="ei-h ei-rise">Tayyormisiz?</div><div class="ei-h b2">Boshladik!</div></div></div>';
      stage.insertAdjacentHTML('beforeend', html);
      stage.querySelectorAll('.ei-sc').forEach(function (e) { scEls[e.dataset.id] = e; });
      goEl = stage.querySelector('.ei-go');
      capEl = $('<div class="ei-cap"></div>'); stage.appendChild(capEl);
      var pr = $('<div class="ei-prog">' + SCENES.map(function () { return '<i></i>'; }).join('') + '</div>'); stage.appendChild(pr); progEls = pr.querySelectorAll('i');
      skip = $('<button class="ei-skip" type="button">O‘tkazib yuborish ›</button>'); stage.appendChild(skip);
      skip.onclick = function () { finish(); };
      endEl = mode === 'first'
        ? $('<div class="ei-end"><button class="ei-btn" type="button">Platformaga kirish →</button></div>')
        : $('<div class="ei-end"><a class="ei-btn" href="https://t.me/teachertx" target="_blank" rel="noopener">Darsga yozilish · @teachertx</a><button class="ei-btn l" type="button">Yopish</button></div>');
      stage.appendChild(endEl);
      endEl.querySelector('button').onclick = function () { close(true); };
      audio = new Audio(U['voice.mp3']); audio.preload = 'auto';
      blur.style.backgroundImage = 'url(' + U['s1.webp'] + ')';
      blur._u = U;
    }

    var t0 = 0, raf = 0, curScene = -1, curLine = -1, ended = false;
    function now() { return audio && !audio.paused ? audio.currentTime : (performance.now() - t0) / 1000; }
    function start() {
      load.classList.add('gone');
      t0 = performance.now();
      var p = audio.play();
      if (p && p.catch) p.catch(function () { /* sound blocked: the clock still runs */ });
      setTimeout(function () { skip.classList.add('on'); }, 3000);
      tick();
    }
    var PLATE = { logo: 's1.webp', me: 's2.webp', tests: 's3.webp', result: 's4.webp', grow: 's1.webp', near: 's2.webp', go: 's5.webp' };
    function tick() {
      var t = now();
      var si = 0; for (var i = 0; i < SCENES.length; i++) if (t >= SCENES[i][0]) si = i;
      if (si !== curScene) {
        if (curScene >= 0) scEls[SCENES[curScene][1]].classList.remove('on');
        scEls[SCENES[si][1]].classList.add('on'); curScene = si;
        blur.style.backgroundImage = 'url(' + blur._u[PLATE[SCENES[si][1]]] + ')';
      }
      for (var k = 0; k < progEls.length; k++) {
        var a = SCENES[k][0], b = k + 1 < SCENES.length ? SCENES[k + 1][0] : END;
        progEls[k].style.setProperty('--p', Math.max(0, Math.min(1, (t - a) / (b - a))) * 100 + '%');
      }
      var li = -1; for (var j = 0; j < LINES.length; j++) if (t >= W[LINES[j][0]][1] - 0.15) li = j;
      if (li !== curLine) {
        curLine = li;
        if (li < 0 || li === LINES.length - 1) capEl.classList.add('hide');
        else { capEl.classList.remove('hide'); var ws = []; for (var q = LINES[li][0]; q <= LINES[li][1]; q++) ws.push('<b data-i="' + q + '">' + W[q][0] + '</b>'); capEl.innerHTML = ws.join(' '); }
      }
      capEl.querySelectorAll('b').forEach(function (bb) { bb.classList.toggle('s', t >= W[+bb.dataset.i][1]); });
      if (t >= W[33][1]) goEl.classList.add('b');
      if (t >= END && !ended) { finish(); return; }
      raf = requestAnimationFrame(tick);
    }
    function finish() {
      if (ended) return; ended = true; cancelAnimationFrame(raf);
      SCENES.forEach(function (s) { scEls[s[1]].classList.toggle('on', s[1] === 'go'); });
      goEl.classList.add('b'); capEl.classList.add('hide'); skip.classList.remove('on');
      endEl.classList.add('on');
      if (mode === 'first') store(KEY + O.platform, '1');
    }
  }

  function seen(p) { return store(KEY + (p || O.platform)) === '1'; }
  /* Shows the scene to a first-time visitor. By default "first-time visitor" means:
     the front page (#landing) is on screen after the site has routed (signed-in
     students are sent past it), and this platform's scene was never seen here. */
  function init(opt) {
    for (var k in opt) O[k] = opt[k];
    function check() {
      if (seen()) return;
      var signed = false;
      try {
        if (O.signedIn) signed = !!O.signedIn();
        else { var L = document.getElementById('landing'); signed = !L || L.classList.contains('hide') || L.offsetParent === null; }
      } catch (e) { signed = true; }
      if (!signed) play({ mode: 'first' });
    }
    var go = function () { setTimeout(check, O.delay); };
    if (document.readyState === 'complete') go(); else addEventListener('load', go);
  }
  function maqtanishButton(parent, label) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'ei-maq';
    b.textContent = label || '✨ Maqtanish';
    b.onclick = function () { play({ mode: 'show' }); };
    (parent || document.body).appendChild(b); return b;
  }
  window.EdunestIntro = { init: init, play: play, seen: seen, reset: function (p) { try { localStorage.removeItem(KEY + (p || O.platform)); } catch (e) {} }, maqtanishButton: maqtanishButton, config: function (o) { for (var k in o) O[k] = o[k]; } };
})();
