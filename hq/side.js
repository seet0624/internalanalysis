// 左栏收合：展开有字、收起只剩图标，指到图标就流出名称牌。海外门户、邮件工单、国内客服各页共用，选了哪种大家都记得（shuyi-os-mini）。
// 放在 <head>：画面出来前就决定宽度，不会闪一下。data-min：左栏从多宽的画面开始有（手机是抽屉，不收）。海外门户自己画左栏，只用 HQSide.drip
(function () {
  var KEY = 'shuyi-os-mini', root = document.documentElement, min = Number(document.currentScript.dataset.min), SIDE = '.g-side,#nav.nav';
  var css = '.os-drip{position:fixed;left:0;top:0;width:340px;height:100vh;z-index:60;pointer-events:none;overflow:hidden;visibility:hidden;transition:visibility 0s .4s}' +
    '.os-drip.on{visibility:visible;transition-delay:0s}' +
    '.os-drip .goo{position:absolute;inset:0;filter:url(#osGoo) drop-shadow(0 10px 16px rgba(10,16,30,.28))}' +
    '.os-drip i{position:absolute;left:0;top:0;background:var(--drip,#0E1626)}' +
    '.os-drip .root{width:34px;height:60px;margin:-30px 0 0 -25px;border-radius:50%;transform:translate(-20px,var(--y)) scaleY(.4);transition:transform .42s cubic-bezier(.3,.9,.3,1)}' +
    '.os-drip .drop{width:30px;height:30px;margin:-15px 0 0 -6px;border-radius:50%;transform:translate(-34px,var(--y));transition:transform .62s cubic-bezier(.3,1.3,.45,1)}' +
    '.os-drip .pill{width:var(--w);height:42px;margin-top:-21px;border-radius:21px;transform:translate(calc(-20px - var(--w)),var(--y)) scale(.7,.8);transition:transform .46s cubic-bezier(.3,1.45,.45,1),width .3s cubic-bezier(.3,1.2,.4,1)}' +
    '.os-drip span{position:absolute;left:18px;top:0;height:42px;margin-top:-21px;padding:0 20px;display:flex;align-items:center;white-space:nowrap;font-size:15px;font-weight:600;letter-spacing:.04em;color:#F0D9A6;opacity:0;transform:translate(-26px,var(--y));transition:opacity .14s,transform .46s cubic-bezier(.3,1.3,.45,1)}' +
    '.os-drip.on .root{transform:translate(0,var(--y))}.os-drip.on .drop{transform:translate(8px,var(--y))}.os-drip.on .pill{transform:translate(18px,var(--y))}' +
    '.os-drip.on span{opacity:1;transform:translate(0,var(--y));transition:opacity .22s .12s,transform .46s cubic-bezier(.3,1.3,.45,1)}' +
    '.os-drip.set *{transition:none!important}@media (prefers-reduced-motion:reduce){.os-drip,.os-drip *{transition:none!important}}';

  // 收合以后的样子：字缩成 0（读屏软件还读得到），图标置中，分组标题变一条线
  if (min) css += '.side-fold{display:none}@media (min-width:' + min + 'px){' +
    '.shell{transition:grid-template-columns .22s ease}body:has(>.g-side){transition:padding-left .22s ease}body>.g-side{transition:width .22s ease}' +
    '.side-fold{position:relative;z-index:1;flex:none;display:flex;align-items:center;gap:12px;width:100%;margin:12px 0 0;min-height:44px;padding:0 14px;border:1px solid rgba(233,225,207,.16);border-radius:10px;background:rgba(14,22,38,.45);color:#F4EBD8;font:500 14px/1 inherit;font-family:inherit;text-align:left;cursor:pointer}' +
    '.side-fold:hover{background:rgba(233,225,207,.1)}.side-fold:focus-visible{outline:2px solid #E2BE7A;outline-offset:2px}.side-fold svg{flex:none;width:18px;height:18px}' +
    'html[data-side=mini] .shell{grid-template-columns:76px minmax(0,1fr)}html[data-side=mini] body:has(>.g-side){padding-left:76px}html[data-side=mini] body>.g-side{width:76px}' +
    'html[data-side=mini] :is(' + SIDE + '){padding-left:10px;padding-right:10px;overflow-x:hidden}' +
    'html[data-side=mini] :is(.g-side .g-sys,.g-side .nav,.nav a.it,.side-fold){justify-content:center;gap:0;padding:0;font-size:0;letter-spacing:0}' +
    'html[data-side=mini] .g-side :is(.g-brand){font-size:0;padding:6px 0 14px}html[data-side=mini] .g-brand img{width:40px}' +
    'html[data-side=mini] :is(.g-side .g-label,.nav .nav-h){flex:none;height:1px;margin:12px 8px;padding:0;font-size:0;background:rgba(233,225,207,.16);overflow:hidden}' +
    'html[data-side=mini] .nav .nav-brand{justify-content:center;padding:4px 0 12px}html[data-side=mini] .nav-brand span+span,html[data-side=mini] .nav a.it .nm{display:none}' +
    'html[data-side=mini] .nav a.it[aria-current=page]::before{left:-10px}' +
    'html[data-side=mini] :is(.g-side .nav,.g-side .g-sys){position:relative}html[data-side=mini] :is(.nav a.it .n,.g-side .badge){position:absolute;top:1px;right:2px;min-width:16px;padding:0 4px;font-size:10px;line-height:16px;min-height:0;height:16px}' +
    'html[data-side=mini] .nav-sys{align-items:center;padding:12px 0 0}html[data-side=mini] .nav-sys .chip{flex:none;width:14px;height:14px;min-height:0;padding:0;line-height:0;border:0;border-radius:50%;font-size:0;background:currentColor;overflow:hidden}html[data-side=mini] .nav-mist{width:76px}' +
    '}@media (prefers-reduced-motion:reduce){.shell,body,.g-side{transition:none!important}}@media print{.side-fold{display:none!important}}';
  css += '.side-vid{position:absolute!important;left:0;bottom:0;width:100%;aspect-ratio:560/752;object-fit:cover;z-index:-2!important;pointer-events:none;opacity:0;transition:opacity .8s}.side-vid.on{opacity:1}.g-side{isolation:isolate}@media print{.side-vid{display:none}}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // 收起时，指到（或键盘选到）图标就从左栏流出名称牌；移到下一个图标时整滴滑过去。回传「拿掉」
  function drip(sel, sideSel) {
    var box = document.createElement('div'); box.className = 'os-drip'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = '<svg width="0" height="0" style="position:absolute"><filter id="osGoo" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="6"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -10" result="g"/><feMorphology in="g" operator="dilate" radius="1.2" result="d"/><feFlood flood-color="#D9B66E"/><feComposite in2="d" operator="in"/><feMerge><feMergeNode/><feMergeNode in="g"/></feMerge></filter></svg><div class="goo"><i class="root"></i><i class="drop"></i><i class="pill"></i></div><span></span>';
    document.body.appendChild(box);
    var txt = box.querySelector('span'), cur = null;
    function off() { if (!cur) return; if (cur.dataset.tip) { cur.title = cur.dataset.tip; delete cur.dataset.tip; } if (cur._al) { cur.removeAttribute('aria-label'); cur._al = false; } cur = null; box.classList.remove('on'); }
    function at(e) { var t = e.target.closest && e.target.closest(sel); return t && (e.type === 'focusin' ? t.matches(':focus-visible') : e.pointerType !== 'touch') ? t : null; }
    function nameOf(t) { var n = t.querySelector('.os-t'); if (n) return n.textContent.trim(); n = t.cloneNode(true); n.querySelectorAll('.badge,.n,.av,svg').forEach(function (x) { x.remove(); }); return n.textContent.trim(); }
    function show(e) {
      var t = at(e); if (t === cur) return; var was = box.classList.contains('on'); off(); if (!t) return;
      var name = nameOf(t), badge = t.querySelector('.os-badge'); if (!name) return; cur = t;
      if (t.title) { t.dataset.tip = t.title; t.removeAttribute('title'); } if (!t.hasAttribute('aria-label')) { t._al = true; t.setAttribute('aria-label', name + (badge ? '，' + badge.getAttribute('aria-label') : '')); }   // 浏览器自己的小方块提示先收起来，不要两个一起出现
      txt.textContent = name; var r = t.getBoundingClientRect(), side = t.closest(sideSel).getBoundingClientRect();
      if (!was) box.classList.add('set');   // 第一次出现：先摆到那个高度，再流出来
      box.style.left = side.right + 'px'; box.style.setProperty('--y', (r.top + r.height / 2) + 'px'); box.style.setProperty('--w', txt.offsetWidth + 'px');
      if (!was) { void box.offsetWidth; box.classList.remove('set'); }
      box.classList.add('on');
    }
    var list = [['pointerover', show], ['focusin', show], ['focusout', off], ['click', off], ['scroll', off]];
    list.forEach(function (x) { document.addEventListener(x[0], x[1], true); }); root.addEventListener('pointerleave', off);
    return function () { list.forEach(function (x) { document.removeEventListener(x[0], x[1], true); }); root.removeEventListener('pointerleave', off); box.remove(); };
  }
  // 左栏夜景会动（海面、雾、灯火，8 秒一圈）。静止图一直垫着：手机、设了「减少动态」、省流量、网络慢、影片读不到或不能播，就照旧看静止图
  var brand = new URL('brand/side-night', document.currentScript.src).href;
  function scene(sel) {
    var side = document.querySelector(sel), still = matchMedia('(prefers-reduced-motion:reduce)'), big = matchMedia('(min-width:' + (min || 900) + 'px)'), net = navigator.connection || {}, v = null;
    if (!side) return;
    function run() {
      if (still.matches || !big.matches || net.saveData || /(^|-)(2g|3g)$/.test(net.effectiveType || '')) { if (v) { v.pause(); v.classList.remove('on'); } return; }
      if (!v) {
        v = document.createElement('video'); v.className = 'side-vid'; v.muted = v.loop = v.playsInline = v.disablePictureInPicture = true; v.tabIndex = -1; v.setAttribute('aria-hidden', 'true');
        ['webm', 'mp4'].forEach(function (x) { var s = document.createElement('source'); s.src = brand + '.' + x + '?v=20261225a'; s.type = 'video/' + x; v.appendChild(s); });
        v.addEventListener('playing', function () { v.classList.add('on'); });
        side.addEventListener('scroll', function () { v.style.transform = 'translateY(' + side.scrollTop + 'px)'; }, { passive: true });   // 选单太长要卷动时，夜景留在原地
      }
      if (v.parentNode !== side) side.insertBefore(v, side.firstChild);
      if (document.hidden) v.pause(); else v.play().catch(function () {});   // 不能播就看静止图
    }
    function start() { run(); [still, big].forEach(function (m) { m.addEventListener('change', run); }); document.addEventListener('visibilitychange', run); new MutationObserver(function () { if (v && v.parentNode !== side) run(); }).observe(side, { childList: true }); }
    if (document.readyState === 'complete') start(); else window.addEventListener('load', start);   // 页面先读好，才读影片
  }
  window.HQSide = { drip: drip, scene: scene };
  if (!min) return;

  var wide = matchMedia('(min-width:' + min + 'px)'), btn = null;
  var pick = null;   // 浏览器不让存时，至少这一页记得住
  function saved() { try { return localStorage.getItem(KEY) || pick; } catch (e) { return pick; } }
  function mini() { var v = saved(); return wide.matches && (v === '1' || (v !== '0' && window.innerWidth < 1200)); }
  function apply() {
    var on = mini(); if (on) root.setAttribute('data-side', 'mini'); else root.removeAttribute('data-side');
    if (btn) { btn.lastChild.textContent = on ? '展开左栏' : '收合左栏'; btn.setAttribute('aria-expanded', String(!on)); }
  }
  apply();
  wide.addEventListener('change', apply); window.addEventListener('resize', apply);
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  document.addEventListener('DOMContentLoaded', function () {
    var side = document.querySelector(SIDE); if (!side) return;
    btn = document.createElement('button'); btn.type = 'button'; btn.className = 'side-fold';
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg><span></span>';
    btn.addEventListener('click', function () { var v = pick = mini() ? '0' : '1'; try { localStorage.setItem(KEY, v); } catch (e) {} apply(); });
    function put() { if (side.lastElementChild !== btn) side.appendChild(btn); }   // 技术单的左栏会整个重画：画完再放回去
    apply(); put(); new MutationObserver(put).observe(side, { childList: true });
    var it = ['.g-side .g-sys', '.g-side .nav', '.nav a.it', '.nav-sys .chip', '.side-fold'].map(function (x) { return 'html[data-side=mini] ' + x; }).join(',');
    drip(it, SIDE); scene('.g-side');
  });
})();
