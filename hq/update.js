// 网站上了新版，开着的页面自己换过去（海外门户、邮件工单、提醒服务中心）。
// 每 3 分钟、切回这一页时问一次：网站上的档案比打开的这份新，就是有新版。没有在写东西就直接换；写到一半先提醒，写完再换
(function () {
  'use strict';
  function act() { try { window.top.hqActive = Date.now(); } catch (e) {} }
  ['keydown', 'pointerdown', 'input', 'pointermove', 'wheel', 'touchmove'].forEach(function (n) { window.addEventListener(n, act, true); });
  if (window.top !== window || !/^https?:$/.test(location.protocol)) return;   // 门户里那几格只回报「有人在用」，由外面那页一起换
  var KEY = 'hq-updated', QUIET = 60000, found = '', busy = false, asked = 0, bar = null, wait = 0, gone = '', tries = 0;
  function wins() { return [window].concat(Array.prototype.filter.call(window.frames, function (w) { try { return w.location.origin === location.origin; } catch (e) { return false; } })); }
  function path(w) { return w.location.pathname + w.location.search; }
  // 放好的文件、写到一半的设定：浏览器不会问的，由那几页自己说
  function held() { return wins().some(function (w) { var e = new w.Event('hq-update', { cancelable: true }); w.dispatchEvent(e); return e.defaultPrevented; }); }
  // 还不能换：没存的字、附件，开着的视窗，正在打字，或一分钟内还在用（切到别的分页就不算）
  function working() {
    return held() || wins().some(function (w) {
      var un = new w.Event('beforeunload', { cancelable: true }), a = w.document.activeElement;
      w.dispatchEvent(un);
      return un.defaultPrevented || w.document.querySelector('dialog[open]') || (a && a.matches('textarea,input:not([type=checkbox],[type=radio],[type=file],[type=button],[type=submit])') && a.value);
    }) || (!document.hidden && Date.now() - (window.hqActive || 0) < QUIET);
  }
  function show(text, btn) {
    if (!bar) {
      bar = document.createElement('div'); bar.id = 'hqUpdate'; bar.setAttribute('role', 'status');
      bar.style.cssText = 'position:fixed;left:50%;top:74px;transform:translateX(-50%);z-index:2147483000;display:flex;align-items:center;gap:14px;max-width:calc(100vw - 32px);padding:12px 14px 12px 20px;border:1px solid #C9923A;border-radius:14px;background:#14110F;color:#FBF1DC;font:500 15px/1.5 "Noto Sans SC","Microsoft YaHei",sans-serif;box-shadow:0 14px 34px -12px rgba(0,0,0,.6)';
      document.body.appendChild(bar);
    }
    bar.textContent = ''; bar.appendChild(document.createTextNode(text));
    if (btn) { var b = document.createElement('button'); b.type = 'button'; b.textContent = '现在更新'; b.style.cssText = 'flex:none;min-height:38px;padding:0 16px;border:0;border-radius:10px;background:#C9923A;color:#14110F;font:inherit;font-weight:700;cursor:pointer'; b.addEventListener('click', function () {
      if (!held()) return go(true);
      window.HQAuth.ask('更新会重新整理这一页，还没存的内容、放好的文件会不见。', { title: '现在就更新？', ok: '更新', cancel: '先不要' }).then(function (yes) { if (yes) go(true); });
    }); bar.appendChild(b); }
  }
  // 浏览器会把网页存 10 分钟：先把这几页强制重抓，再重新整理，才不会又拿到旧的
  function go(asked) {
    if (busy) return; busy = true;
    Promise.all(wins().map(function (w) { return fetch(path(w), { cache: 'reload' }); })).then(function (r) {
      if (r.some(function (x) { return !x.ok; })) throw new Error('HTTP');
      if (asked !== true && working()) { busy = false; return step(); }   // 抓的那几秒里开始写了东西
      try { sessionStorage.setItem(KEY, found); } catch (e) {}
      gone = found; location.reload();
      setTimeout(function () { busy = false; try { sessionStorage.removeItem(KEY); } catch (e) {} }, 5000);   // 还在这一页：浏览器问「要离开吗」时按了取消，不算换过
    }).catch(function (e) {
      busy = false; clearTimeout(wait); wait = setTimeout(step, 30000); console.warn('新版抓不到，30 秒后再试', e);
      if (++tries >= 4) show('有新版本，但一直抓不到，请检查网络。会继续自动再试。', true);
    });   // 网络断了：等一下再试
  }
  function step() {
    clearTimeout(wait); if (!found) return;
    var again = ''; try { again = sessionStorage.getItem(KEY) || ''; } catch (e) {}
    if (busy) { wait = setTimeout(step, 10000); return; }
    if (again === found) return show('有新版本，但自动更新没成功。请按 Ctrl + F5（Mac 是 Command + Shift + R）。');   // 换过一次还是旧的：不要一直重新整理
    if (!working()) return go();
    show('有新版本了。写完、停下来就会自动更新。', true); wait = setTimeout(step, 10000);
  }
  function check() {
    if (found || busy || Date.now() - asked < 30000) return;
    asked = Date.now();
    Promise.all(wins().map(function (w) {
      var mine = Date.parse(w.document.lastModified);
      return fetch(path(w), { method: 'HEAD', cache: 'no-store' }).then(function (r) { var t = r.ok ? r.headers.get('last-modified') : ''; return t && Date.parse(t) - mine > 1500 ? t : ''; });
    })).then(function (r) { found = r.filter(Boolean)[0] || ''; step(); }).catch(function (e) { console.warn('有没有新版问不到，等一下再问', e); });
  }
  // 网络慢，过了 5 秒才真的换页：把「换过了」记回去，不然拿到旧的会一直重新整理
  window.addEventListener('pagehide', function () { if (gone) try { sessionStorage.setItem(KEY, gone); } catch (e) {} });
  window.addEventListener('load', function () { setTimeout(check, 3000); });
  setInterval(check, 180000);
  document.addEventListener('visibilitychange', function () { if (found) step(); else if (!document.hidden) check(); });
})();
