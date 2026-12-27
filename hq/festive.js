// 节日装饰：照马来西亚的日期，左栏夜景自动加上会动的圣诞树、灯笼、ketupat、油灯…，过了就收起来。没有左栏的页面放在左下角。
// 只是装饰：不挡按钮、读屏软件略过、读不到图就什么都不放。手机、「减少动态」不动或不放。先看样子：网址后面加 ?fest=xmas（newyear cny raya merdeka wesak deepavali）
// 每年日期不同的（农历新年、开斋节、哈芝节、卫塞节、屠妖节）要排在 MOVE 里：日期看 https://www.mef.org.my/PublicHoliday.aspx。开斋节、哈芝节以官方看新月为准，公布的日期不同就要改这里。2028 年的官方还没公布，公布后要对一次。
// 注意：MOVE 只排到 2028 年 10 月，2029 年起要补，不然这几个节日会静静地不出现（圣诞、跨年、国庆照常）；剩不到半年时 hq/test.js 会红
(function () {
  'use strict';
  var me = document.currentScript, base = new URL('fest/', me.src).href, V = '?v=20261226a';
  // 老板的规定：节日前 3 天才出现，节日当天（有连假的到假期最后一天）过完就关。两个节日靠得近时，先到的过完才换下一个
  var MOVE = [   // 从哪天到哪天（含）
    ['2027-02-03', '2027-02-07', 'cny'], ['2027-03-07', '2027-03-11', 'raya'], ['2027-05-14', '2027-05-17', 'raya'], ['2027-05-18', '2027-05-20', 'wesak'], ['2027-10-25', '2027-10-28', 'deepavali'],
    ['2028-01-23', '2028-01-27', 'cny'], ['2028-02-24', '2028-02-28', 'raya'], ['2028-05-02', '2028-05-05', 'raya'], ['2028-05-06', '2028-05-09', 'wesak'], ['2028-10-14', '2028-10-17', 'deepavali']];
  var FIX = [['12-22', '12-25', 'xmas'], ['12-29', '12-31', 'newyear'], ['01-01', '01-01', 'newyear'], ['08-28', '08-31', 'merdeka'], ['09-13', '09-16', 'merdeka']];   // 每年一样：圣诞、跨年、国庆、马来西亚日
  // count：倒数到元旦；p：一件一件的东西 [图, 离左边, 离上面, 宽, 高, 怎么动, 几秒一圈]；lit：灯火 [左, 上, 大小]；air：飘的东西和数量；fire：几秒放一次烟花；fly：飞过去的图
  var KIND = {
    xmas: { p: [['xmas', 24, 22, 106, 160, 'lean', 6]], lit: [[77, 30, 46], [62, 62, 14], [90, 74, 14], [70, 98, 16], [98, 114, 15], [52, 120, 14], [79, 140, 16], [111, 148, 14], [40, 148, 14], [66, 78, 12], [84, 122, 12]], air: ['snow', 34], fly: 'sleigh' },
    newyear: { p: [], count: 1, fire: 3.6, air: ['star', 14] },
    cny: { hang: 1, p: [['branch', 14, 0, 124, 58, 'lean', 7], ['lantern', 72, 26, 50, 149, 'swing', 3.4], ['lantern', 30, 38, 34, 101, 'swing', 2.7]], air: ['petal', 16], fire: 2.4 },
    raya: { hang: 1, p: [['raya1', 6, 0, 42, 154, 'swing', 3.4], ['raya2', 48, 0, 27, 140, 'swing', 2.8], ['raya-moon', 72, 0, 24, 85, 'swing', 2.3], ['raya-lamp', 94, 0, 34, 133, 'swing', 3.9]], air: ['star', 18], fire: 3 },
    deepavali: { p: [['deepavali', 34, 34, 90, 148, 'still', 0]], flame: [[35.5, 85, 7], [48, 84, 10], [111, 84, 10], [123, 85, 7], [78, 98, 7], [44, 172, 7], [78, 169, 10], [106, 172, 7]], air: ['ember', 16], fire: 2.6 },
    wesak: { p: [['wesak', 40, 26, 54, 39, 'drift', 9], ['wesak', 10, 88, 118, 86, 'bob', 5]], air: ['ember', 16] },
    merdeka: { p: [], flag: 1, fire: 3.6 }
  };
  function kindOn(day) {
    var hit = MOVE.filter(function (x) { return day >= x[0] && day <= x[1]; })[0] || FIX.filter(function (x) { return day.slice(5) >= x[0] && day.slice(5) <= x[1]; })[0];
    return hit ? hit[2] : '';
  }
  function today() { return new Date(Date.now() + 288e5).toISOString().slice(0, 10); }   // 马来西亚时间，不看电脑设在哪一区
  window.HQFest = { on: kindOn, until: MOVE[MOVE.length - 1][1] };
  var ask = new URLSearchParams(location.search).get('fest'), kind = ask === 'none' ? '' : Object.prototype.hasOwnProperty.call(KIND, ask || '') ? ask : kindOn(today()), K = KIND[kind], boxes = [];
  if (!K || window.top !== window) return;   // 嵌在门户里的页面不放，外面已经有了

  var css = '.fest{position:absolute!important;left:0;right:0;bottom:0;height:100vh;overflow:hidden;pointer-events:none;z-index:-1!important;--z:1}.g-side>.fest{z-index:0!important}.fest canvas{position:absolute;inset:0;width:100%;height:100%}' +
    '.fest-o{position:absolute;right:0;bottom:66px;width:134px;height:182px;transform:scale(var(--z));transform-origin:100% 100%}.fest-hang .fest-o{bottom:150px}#nav>.fest:not(.fest-hang) .fest-o{bottom:104px}.fest-o>*{position:absolute}.fest-o img{opacity:0;transition:opacity .8s}.fest-in .fest-o img{opacity:1}' +
    '.fest-swing{transform-origin:50% 0;animation:festSwing var(--d) ease-in-out var(--w) infinite}.fest-lean{transform-origin:50% 100%;animation:festLean var(--d) ease-in-out infinite}.fest-bob{animation:festBob var(--d) ease-in-out infinite}.fest-drift{animation:festDrift var(--d) ease-in-out infinite}' +
    '.fest-o b{aspect-ratio:1;border-radius:50%;margin:calc(var(--s)/-2) 0 0 calc(var(--s)/-2);width:var(--s);background:radial-gradient(circle,#FFF6DC 0,var(--c,#FFCF6B) 22%,transparent 68%);mix-blend-mode:screen;opacity:0}.fest-in b{animation:festLit var(--d) ease-in-out var(--w) infinite}' +
    '.fest-o u{width:var(--s);height:calc(var(--s)*2.1);margin:calc(var(--s)*-2.1) 0 0 calc(var(--s)/-2);transform-origin:50% 100%;border-radius:50% 50% 50% 50%/72% 72% 28% 28%;background:radial-gradient(ellipse at 50% 78%,#FFFDF0 0 22%,#FFD35C 48%,#FF8A1E 78%,rgba(255,90,0,.2));box-shadow:0 0 9px 2px rgba(255,160,50,.75);opacity:0}.fest-in u{opacity:1;animation:festFlame var(--d) ease-in-out var(--w) infinite}' +
    '.fest-pole{left:20px;top:52px;bottom:0;width:3px;border-radius:2px;background:linear-gradient(90deg,#F4DDA6,#A87B32)}.fest-pole::before{content:"";position:absolute;left:-2px;top:-5px;width:7px;height:7px;border-radius:50%;background:#F4DDA6}.fest-flag{left:23px;top:56px;width:104px;height:52px;display:flex}' +
    '.fest-flag s{flex:1;background-size:2600% 100%;margin-right:-.4px;animation:festWave 1.5s ease-in-out infinite}' +
    '.fest-corner{position:fixed!important;left:10px;right:auto;bottom:56px;width:106px;height:300px;z-index:5!important;--z:.78}.fest-corner .fest-o,.fest-corner.fest-hang .fest-o{bottom:0}'
    + '.fest-full{position:fixed!important;height:auto;top:0;z-index:0!important}.fest-full .fest-o,.fest-full.fest-hang .fest-o{right:auto;left:clamp(16px,3vw,56px);bottom:24px;transform:scale(1.25);transform-origin:0 100%}.fest-newyear.fest-full .fest-o{width:auto;height:auto;left:clamp(20px,7vw,130px);bottom:clamp(20px,7vh,72px);transform:none}'
    + '.fest-cd{position:absolute;right:2px;bottom:0;width:128px;height:128px;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#F6E3B4;font:600 13px/1.25 Inter,"Noto Sans SC",sans-serif;font-variant-numeric:tabular-nums;background:radial-gradient(circle at 50% 38%,#24304A,#0D1424 72%);box-shadow:0 0 26px rgba(255,205,110,.38),inset 0 0 0 1px rgba(255,226,160,.25)}.fest-cd::before{content:"";position:absolute;inset:-4px;border-radius:50%;background:conic-gradient(#FFE6A6 calc(var(--p)*1%),rgba(217,168,76,.28) 0);-webkit-mask:radial-gradient(closest-side,transparent calc(100% - 4px),#000 calc(100% - 3.5px));mask:radial-gradient(closest-side,transparent calc(100% - 4px),#000 calc(100% - 3.5px))}'
    + '.fest-cd strong{font:800 38px/1.05 Inter,"Noto Sans SC",sans-serif;color:#FFE9B4;text-shadow:0 0 16px rgba(255,200,90,.6)}.fest-cd strong.w{font-size:22px;margin:6px 0}.fest-cd strong small{font-size:14px;margin-left:3px}.fest-cd em{font:600 16px/1.3 Inter,sans-serif;color:#fff;letter-spacing:.5px}'
    + '.fest-cds{position:static!important;color:#FFF3D2;font:700 clamp(15px,1.3vw,20px)/1.2 "ShuyiSerif","Noto Serif SC Web","Songti SC",serif;letter-spacing:.12em;text-align:center;white-space:nowrap;padding:18px 26px 20px;border-radius:20px;background:rgba(13,20,36,.72);box-shadow:0 18px 50px -18px rgba(0,0,0,.6),inset 0 0 0 1px rgba(255,220,150,.38)}.fest-cds div{display:flex;gap:12px;margin-top:12px;justify-content:center}.fest-cds div:empty{display:none}.fest-cds i{font:800 clamp(26px,2.5vw,38px)/1 Inter,sans-serif;font-style:normal;font-variant-numeric:tabular-nums;letter-spacing:0;min-width:1.9em;padding:12px 8px 9px;border-radius:12px;color:#FFE9B4;background:linear-gradient(180deg,rgba(255,226,160,.2),rgba(255,226,160,.06));box-shadow:inset 0 0 0 1px rgba(255,220,150,.28)}.fest-cds i small{display:block;margin-top:7px;font:500 13px/1 "Noto Sans SC",sans-serif;color:#F1DFB9}.fest-right{left:auto;right:22px}.fest.fest-chat{height:auto;--z:1!important}.fest-chat .fest-o,.fest-chat.fest-hang .fest-o{right:14px;bottom:6px;opacity:.8}.fest-chat canvas{opacity:.85}.fest-chat .fest-o,.fest-chat canvas{transition:opacity .8s .3s}.fest-chat.fest-busy .fest-o{opacity:.3}.fest-chat.fest-busy canvas{opacity:.45}' +
    'html[data-side=mini] .fest:not(.fest-corner),.os-side.mini .fest{--z:.46!important}@media (max-height:860px){.fest:not(.fest-corner){--z:.6}}' +
    'html .fest-newyear:not(.fest-corner):not(.fest-chat){--z:.76!important}html[data-side=mini] .fest-newyear:not(.fest-corner):not(.fest-chat),.os-side.mini .fest-newyear{--z:.42!important}html[data-side=mini] .g-side .fest-cd>:not(strong),html[data-side=mini] #nav .fest-cd>:not(strong),.os-side.mini .fest-cd>:not(strong){display:none}html[data-side=mini] .g-side .fest-cd strong,html[data-side=mini] #nav .fest-cd strong,.os-side.mini .fest-cd strong{font-size:52px}@media (max-width:900px){.fest-newyear.fest-full .fest-o{display:none}}@media (max-width:1100px),(max-height:599px){.fest-chat{display:none}}@media (max-width:1100px),(max-height:660px){.fest-corner{display:none}}@media (max-width:1400px){body>.fest-corner:not(.fest-right){display:none}}@media (max-width:700px),print{.fest{display:none}}' +
    '@keyframes festSwing{0%,100%{transform:rotate(-8deg)}50%{transform:rotate(8deg)}}@keyframes festLean{0%,100%{transform:rotate(-1.6deg)}50%{transform:rotate(1.6deg)}}@keyframes festLit{0%,100%{opacity:.08}45%,60%{opacity:1}}' +
    '@keyframes festBob{0%,100%{transform:translate(-5px,3px) rotate(-2.5deg)}50%{transform:translate(5px,-6px) rotate(2.5deg)}}@keyframes festDrift{0%,100%{transform:translate(-34px,4px) rotate(-3deg)}25%{transform:translate(-14px,-3px) rotate(3deg)}50%{transform:translate(0,4px) rotate(-3deg)}75%{transform:translate(-14px,-3px) rotate(3deg)}}' +
    '@keyframes festFlame{0%,100%{transform:scale(1) skewX(0)}20%{transform:scale(.86,1.22) skewX(6deg)}45%{transform:scale(1.1,.84) skewX(-7deg)}70%{transform:scale(.92,1.16) skewX(-3deg)}85%{transform:scale(1.05,.92) skewX(8deg)}}@keyframes festWave{0%,100%{transform:translateY(-4px)}50%{transform:translateY(4px)}}' +
    '@media (prefers-reduced-motion:reduce){.fest *{animation:none!important}.fest canvas{display:none}.fest-in b{opacity:.5}}';
  var still = matchMedia('(prefers-reduced-motion:reduce)');

  function el(tag, cls, st) { var e = document.createElement(tag); if (cls) e.className = cls; for (var k in st || {}) if (k[0] === '-') e.style.setProperty(k, st[k]); else e.style[k] = st[k]; return e; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  // 天空：烟花（升空、炸开、落下）、雪、花瓣、火星、星星、飞过去的雪橇。一秒 30 格；切到别的分页时浏览器自己会停
  function sky(box, chat, full) {
    var c = box.appendChild(el('canvas')), g = c.getContext('2d'), W = 0, H = 0, last = 0, T = 0, next = .4, air = [], ups = [], bits = [], ship = null, COL = ['#FFD977', '#FF8E72', '#8FD0FF', '#FFB6E1', '#B9F2A1', '#FFFFFF'], DAY = ['#C98A12', '#D8432B', '#2F7FC4', '#C93F86', '#3E9A45', '#7A4FC0'], day = false;   // day：对话区白天是浅底，换深一点的颜色才看得见
    if (K.fly) { ship = new Image(); ship.src = base + K.fly + '.webp' + V; }
    function fresh(a, top) {
      var k = K.air[0]; a.x = Math.random() * W; a.s = rnd(1, k === 'petal' ? 4.5 : 2.6); a.p = rnd(0, 6.3); a.vy = k === 'ember' ? -rnd(16, 38) : k === 'star' ? 0 : rnd(22, 52);
      a.y = k === 'ember' ? (top ? H - rnd(60, 110) : rnd(H * .6, H)) : top ? -8 : Math.random() * H; return a;
    }
    function draw(dt) {
      day = full ? document.documentElement.classList.contains('lg-day') : !!chat && document.documentElement.dataset.theme !== 'dark'; g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'source-over';
      air.forEach(function (a) {
        var k = K.air[0], x; a.y += a.vy * dt; a.p += dt * (k === 'star' ? 2.2 : 1.6); if (a.y > H + 8 || a.y < H * .45 && k === 'ember') fresh(a, true); x = a.x + Math.sin(a.p) * 12;
        g.globalAlpha = k === 'star' ? .15 + .75 * Math.pow(Math.sin(a.p), 2) : k === 'ember' ? .85 * Math.min(1, (a.y - H * .45) / 120) : .85; g.fillStyle = k === 'snow' ? (day ? '#8FB0CF' : '#fff') : k === 'petal' ? '#F2657A' : day ? '#D59A2B' : '#FFD27A';
        g.beginPath(); if (k === 'petal') g.ellipse(x, a.y, a.s, a.s * Math.abs(Math.cos(a.p * 1.3)) * .7 + .6, a.p, 0, 7); else g.arc(k === 'star' ? a.x : x, a.y, a.s * (k === 'star' ? .7 : .8), 0, 7); g.fill();
      });
      if (K.fire && (next -= dt) < 0) { next = K.fire * rnd(.6, 1.4) * (full ? .7 : 1); ups.push({ x: (full && W > 900 ? rnd(.06, .5) : rnd(.15, .85)) * W, y: chat || full ? H : H * .8, top: H * (full ? rnd(.1, .45) : chat ? rnd(.2, .55) : rnd(.5, .66)), c: (day ? DAY : COL)[Math.random() * COL.length | 0] }); }
      g.globalCompositeOperation = day ? 'source-over' : 'lighter'; g.lineCap = 'round';
      ups = ups.filter(function (u) {
        var v = Math.max(60, (u.y - u.top) * 1.7); u.y -= v * dt; g.globalAlpha = .9; g.strokeStyle = day ? '#C98A12' : '#FFE9B0'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(u.x, u.y + 14); g.stroke();
        if (u.y > u.top + 2) return true;
        bits.push({ x: u.x, y: u.y, vx: 0, vy: 0, t: 0, n: .4, c: '#FFF3CF', f: 1 });
        for (var i = 0, n = 70, R = Math.min(1, W / 230) * rnd(62, 98) * (full ? 2.3 : 1); i < n; i++) { var r = R * Math.sqrt(rnd(.12, 1)), a = rnd(0, 6.283); bits.push({ x: u.x, y: u.y, vx: Math.cos(a) * r, vy: Math.sin(a) * r, t: 0, n: rnd(2, 3.6), c: i % 4 ? u.c : day ? '#E0A93A' : '#FFF3CF' }); }
        return false;
      });
      bits = bits.filter(function (b) {
        var d = Math.pow(.32, dt), x = b.x, y = b.y; b.t += dt; b.vx *= d; b.vy = b.vy * d + 20 * dt; b.x += b.vx * dt; b.y += b.vy * dt; if (b.t > b.n) return false;
        if (b.f) { var z = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, 46); z.addColorStop(0, 'rgba(255,240,200,.75)'); z.addColorStop(1, 'rgba(255,200,120,0)'); g.globalAlpha = 1 - b.t / b.n; g.fillStyle = z; g.fillRect(b.x - 46, b.y - 46, 92, 92); return true; }
        g.globalAlpha = Math.pow(1 - b.t / b.n, .7) * (b.t / b.n > .6 && Math.random() < .35 ? .25 : 1); g.strokeStyle = b.c; g.lineWidth = 1.7; g.beginPath(); g.moveTo(x - b.vx * .13, y - b.vy * .13 - 2); g.lineTo(b.x, b.y); g.stroke(); return true;
      });
      if (ship && ship.complete && ship.naturalWidth) {   // 14 秒飞一趟，右边进、左边出，后面拖着金粉
        var w = Math.min(full ? 260 : 150, W * .95), h = w * ship.naturalHeight / ship.naturalWidth, q = T % 14 / 8; if (q < 1) {
          var sx = W + 10 - q * (W + w + 20), sy = H * (full ? .2 : chat ? .66 : .56) - Math.sin(q * 3.14) * 46 + Math.sin(T * 5) * 3;
          if (bits.length < 90) bits.push({ x: sx + w * .95, y: sy + h * .7, vx: rnd(8, 40), vy: rnd(-10, 16), t: 0, n: rnd(.7, 1.5), c: day ? '#C98A12' : '#FFD977' });
          g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.save(); g.translate(sx + w / 2, sy + h / 2); g.rotate(Math.cos(q * 3.14) * .14 + Math.sin(T * 5) * .02); g.drawImage(ship, -w / 2, -h / 2, w, h); g.restore();
        }
      }
    }
    function step(now) {
      if (box.gone) return; requestAnimationFrame(step); if (now - last < 30) return; var dt = Math.min(.05, (now - last) / 1000); last = now;
      if (still.matches || !c.clientWidth) return;
      if (c.clientWidth !== W || c.clientHeight !== H) { var r = Math.min(2, window.devicePixelRatio || 1), old = W, oh = H; W = c.clientWidth; H = c.clientHeight; c.width = W * r; c.height = H * r; g.setTransform(r, 0, 0, r, 0, 0); if (!oh) air = []; air.forEach(function (a) { a.x *= W / old; a.y *= H / oh; }); if (K.air && !air.length) for (var i = 0; i < K.air[1] * (full ? 4 : chat ? 2 : 1); i++) air.push(fresh({})); }
      T += dt; draw(dt);
    }
    requestAnimationFrame(step);
  }
  // 倒数到马来西亚时间的元旦；过了 12 点自己变成新年快乐。左栏是圆钟，登录页是一条
  function count(o, wide, box) {
    var d = o.appendChild(el('div', wide ? 'fest-cds' : 'fest-cd')), two = function (n) { return (n < 10 ? '0' : '') + n; };
    function put(tag, text, p, cls) { var e = (p || d).appendChild(el(tag, cls)); e.textContent = text; return e; }
    function tick() {
      if (box.gone) return clearInterval(id);
      var n = new Date(Date.now() + 288e5), y = n.getUTCFullYear(), jan = n.getUTCMonth() === 0, s = Math.max(0, Math.ceil((Date.UTC(y + 1, 0, 1) - n) / 1000)), dd = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; s %= 60; d.textContent = '';
      if (jan) { d.style.setProperty('--p', 100); put('span', y); put('strong', '新年快乐', d, 'w'); return; }
      if (wide) { put('span', '距离 ' + (y + 1) + ' 新年'); var r = d.appendChild(el('div')); [[dd, '天'], [two(h), '时'], [two(m), '分'], [two(s), '秒']].forEach(function (x) { put('small', x[1], put('i', x[0], r)); }); return; }
      d.style.setProperty('--p', (60 - s) / 60 * 100); put('span', '倒数 ' + (y + 1)); if (dd) put('small', '天', put('strong', dd)); else put('strong', '跨年夜', d, 'w'); put('em', two(h) + ':' + two(m) + ':' + two(s));
    }
    var id = setInterval(tick, 1000); tick();
  }
  function make(corner, chat, full) {
    var box = el('div', 'fest fest-' + kind + (K.hang ? ' fest-hang' : '') + (full ? ' fest-full' : '') + (corner ? ' fest-corner' + (me.hasAttribute('data-right') ? ' fest-right' : '') : '') + (chat ? ' fest-chat' : '')), o, left = K.p.length;
    boxes.push(box); box.setAttribute('aria-hidden', 'true'); sky(box, chat, full); o = box.appendChild(el('div', 'fest-o')); if (K.count && !chat) count(o, full, box);
    K.p.forEach(function (x, n) {
      var img = new Image(); img.alt = ''; img.className = 'fest-' + x[5]; [['left', x[1]], ['top', x[2]], ['width', x[3]], ['height', x[4]]].forEach(function (y) { img.style[y[0]] = y[1] + 'px'; }); img.style.setProperty('--d', x[6] + 's'); img.style.setProperty('--w', -n * .9 + 's');
      img.onload = function () { if (!--left) box.classList.add('fest-in'); }; img.onerror = function () { box.gone = true; box.remove(); }; img.src = base + x[0] + '.webp' + V; o.appendChild(img);
    });
    function light(tag, l, n) { o.appendChild(el(tag, '', { left: l[0] + 'px', top: l[1] + 'px', '--s': l[2] + 'px', '--d': (tag === 'u' ? .55 + n * .13 % .4 : 1.1 + n * .37 % 1.3) + 's', '--w': -(n * .61 % 2) + 's', '--c': n ? ['#FFCF6B', '#FF6B5E', '#7FE08A', '#6FC3FF'][n % 4] : '#FFCF6B' })); }
    (K.lit || []).forEach(light.bind(null, 'b')); (K.flame || []).forEach(light.bind(null, 'u'));
    if (K.flag) { o.appendChild(el('span', 'fest-pole')); var f = o.appendChild(el('div', 'fest-flag')); for (var i = 0; i < 26; i++) f.appendChild(el('s', '', { backgroundImage: 'url(' + base + 'flag-my.svg' + V + ')', backgroundPosition: i / 25 * 100 + '% 0', animationDelay: i * .055 - 1.5 + 's' })); }
    return box;
  }
  function start() {
    if (kind !== ask) var off = setInterval(function () { if (kindOn(today()) === kind) return; clearInterval(off); boxes.forEach(function (b) { b.gone = true; b.remove(); }); }, 20000);   // 页面一直开着：节日一过也自己收掉
    var st = el('style'); st.textContent = css; document.head.appendChild(st);
    var talk = me.dataset.chat && document.querySelector(me.dataset.chat);
    if (talk) {   // 邮件工单的对话区：垫在对话后面，只盖到对话那一块，不进回信框
      var cb = make(false, true), fit = function () { cb.style.top = talk.offsetTop + 'px'; cb.style.bottom = 'auto'; cb.style.height = talk.offsetHeight + 'px'; cb.classList.toggle('fest-busy', talk.scrollHeight > talk.clientHeight + 2); };
      talk.parentNode.insertBefore(cb, talk); fit(); new ResizeObserver(fit).observe(talk); new MutationObserver(fit).observe(talk, { childList: true }); talk.addEventListener('load', fit, true);   // 附件图晚一点读到，对话才变长
    }
    var sel = me.dataset.side; if (!sel) { var lg = document.documentElement.classList.contains('hq-anon') && document.getElementById('login'), bg = lg && lg.querySelector('.lg-fx'), b = make(!lg, false, !!lg); if (bg) bg.after(b); else (lg || document.body).appendChild(b); return; }   // 没登入时，登录框以外的都藏着
    var box = make(false), side = null;
    function put() {   // 有的页面左栏晚一点才画、或会整个重画：不见了就放回去
      var s = document.querySelector(sel); if (!s || box.gone) return;
      if (s !== side) { side = s; s.addEventListener('scroll', function () { box.style.transform = 'translateY(' + s.scrollTop + 'px)'; }, { passive: true }); new MutationObserver(put).observe(s, { childList: true }); }
      if (box.parentNode !== s) s.appendChild(box);
    }
    put(); if (!side) { var w = new MutationObserver(function () { put(); if (side) w.disconnect(); }); w.observe(document.body, { childList: true, subtree: true }); }
  }
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);   // 页面先读好，才放装饰
})();
