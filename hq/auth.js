// 网页登入。挡得住一般人；但检查写在网页里、仓库也是公开的，懂技术的人可以绕过，所以敏感资料不要放进网站。
// 每一页都要载入：<script src="（到网站根目录）/hq/auth.js?v=日期"></script>
// 改了 hq/ 里共用的档案（auth.js、gold.css、bus.js、tool-kit.js、company.js），就把各页的 ?v= 换新（日期；同一天第二次加 b、c），
// 不然浏览器拿旧的档案配新的网页，页面会坏掉。
// 首页自己处理登入画面（<script ... data-page="hq">）；其他页没登入就跳回首页登入。
//
// 海外客服每人一个户口：不写在这里（仓库是公开的），由云端核对，看 hq/staff.sql。
// 加公司账号：在 ACCOUNTS 加一项。hash = sha256(SALT + 账号 + ':' + 密码)，用下面的 HQAuth.hash('账号', '密码') 在主控台算。
(function () {
  'use strict';
  var SALT = 'shuyi-hq-v1:';
  var KEY = 'hq-session';
  var TTL = 12 * 60 * 60 * 1000;   // 登入 12 小时后要重新登入

  // role：boss 看全公司；cs 只看国内客服部；os 只看海外客服（两边互相看不到）
  var ACCOUNTS = {
    dongfangcs: { hash: '2d7371e458032390529c11a923d1f89054c2fdd4ccf4deac1793d0fc5df951d2', role: 'cs', name: '国内客服部' },
    martin: { hash: '2b605dbf1dc114eb72c6d72127d1dd708abcd0bb547d064b55460562f459b789', role: 'boss', name: '老板 Martin' }
  };
  // 每个身份能进的页面（网站根目录下的路径开头）
  var ACCESS = {
    boss: ['*'],
    cs: ['', 'index.html', 'cs/', 'name/', 'tech/', 'bjp/', 'wuxing/', 'manual/', 'repair/', 'pack/', 'factory/', 'overdue/', 'rules/', 'guide/', 'numera/', 'docs/'],   // 国内客服不进 3D 办公室（command/），登入直接到国内客服系统首页（cs/）
    os: ['', 'index.html', 'handbook/', 'rules/']   // 海外客服：海外客服门户、规则中心（只看得到海外的规则）
  };

  // ---------- SHA-256（不靠 crypto.subtle，http 网址也能用） ----------
  function sha256(str) {
    var K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
    var bytes = Array.from(new TextEncoder().encode(str));
    var bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (var s = 56; s >= 0; s -= 8) bytes.push(s >= 32 ? Math.floor(bitLen / Math.pow(2, s)) & 0xff : (bitLen >>> s) & 0xff);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var W = new Array(64);
    var rotr = function (x, n) { return (x >>> n) | (x << (32 - n)); };
    for (var i = 0; i < bytes.length; i += 64) {
      for (var t = 0; t < 16; t++) W[t] = (bytes[i + t * 4] << 24) | (bytes[i + t * 4 + 1] << 16) | (bytes[i + t * 4 + 2] << 8) | bytes[i + t * 4 + 3];
      for (t = 16; t < 64; t++) {
        var s0 = rotr(W[t - 15], 7) ^ rotr(W[t - 15], 18) ^ (W[t - 15] >>> 3);
        var s1 = rotr(W[t - 2], 17) ^ rotr(W[t - 2], 19) ^ (W[t - 2] >>> 10);
        W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K[t] + W[t]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var mj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + mj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }

  var me = document.currentScript;
  var ROOT = new URL('..', me.src).href;          // 网站根目录（hq/ 的上一层）
  var isHQ = me.getAttribute('data-page') === 'hq';
  var noBadge = me.hasAttribute('data-nobadge');   // 页面自己有返回按钮、账号栏（例如指挥中心）

  function read() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function session() {
    var s = read();
    var a = s && (ACCOUNTS[s.id] || (s.role === 'os' && s.name ? { role: 'os', name: String(s.name), icon: /^[a-z]{2,12}$/.test(s.icon) ? s.icon : '', staff: true } : null));   // staff：客服自己的户口，资料云端自己把关
    if (!a || s.exp < Date.now()) {
      if (s) { try { localStorage.removeItem(KEY); localStorage.removeItem(CLOUD_TOKEN); localStorage.removeItem(OS_CACHE); } catch (e) {} }   // 过期：网站和云端一起登出，海外手册存的那份也删
      return null;
    }
    return { id: s.id, role: a.role, name: a.name, staff: !!a.staff, icon: a.icon || '' };
  }
  function login(id, pass) {
    id = String(id || '').trim().toLowerCase();
    var acc = ACCOUNTS[id];
    if (!acc || sha256(SALT + id + ':' + String(pass || '')) !== acc.hash) return null;
    try { var was = read(); if (!was || was.id !== id) localStorage.removeItem(OS_CACHE); localStorage.setItem(KEY, JSON.stringify({ id: id, exp: Date.now() + TTL })); } catch (e) {}   // 换账号：前一个账号存的海外手册也删
    return session();
  }
  function logout() {
    var was = session(); if (was && was.staff) try { localStorage.removeItem('shuyi-mail-me'); } catch (e) {}   // 换人登入不会还是前一位的名字
    // 云端也登出（让登入凭证失效），再清掉这台电脑上的
    try {
      var tok = JSON.parse(localStorage.getItem(CLOUD_TOKEN) || 'null');
      // scope=local：账号是大家共用的，只登出这个浏览器；不加的话会把同账号所有人一起踢掉
      if (tok && tok.access_token) fetch(CLOUD_URL + '/auth/v1/logout?scope=local', { method: 'POST', keepalive: true, headers: { apikey: CLOUD_KEY, Authorization: 'Bearer ' + tok.access_token } }).catch(function () {});
    } catch (e) {}
    try { localStorage.removeItem(KEY); localStorage.removeItem(CLOUD_TOKEN); localStorage.removeItem(OS_CACHE); } catch (e) {}
  }

  // ---------- 云端（Supabase）：网站密码对了，顺便登入云端资料库 ----------
  // 第一次登入时，后端用同一套 hash 再验一次密码，才建立云端账号；之后就是普通登入。
  // 云端资料谁能看什么由后端权限把关（客服账号只看得到 2F），跟网页里的检查无关。
  var CLOUD_URL = 'https://xmtljgxdzhrptsazklls.supabase.co';
  var CLOUD_KEY = 'sb_publishable_Z9It450THGdFoj_FItrJOQ_HcWYA0lJ';
  var OS_CACHE = 'os-handbook-cache';   // 海外手册存在这台电脑的那份（handbook/index.html）
  var CLOUD_TOKEN = 'sb-xmtljgxdzhrptsazklls-auth-token';   // 跟 supabase-js 预设的存法一样，指挥中心直接接着用
  function post(path, body) {
    return fetch(CLOUD_URL + path, { method: 'POST', headers: { apikey: CLOUD_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j }; }); });
  }
  // 读云端的内部资料（cs_docs 表：业务手册、店铺名单…）。登入凭证过期就先换新的。拿不到回传 null
  function cloudToken() { try { return JSON.parse(localStorage.getItem(CLOUD_TOKEN) || 'null'); } catch (e) { return null; } }
  function refreshToken(tok) {
    return post('/auth/v1/token?grant_type=refresh_token', { refresh_token: tok.refresh_token }).then(function (r) {
      if (r.status === 429 || r.status >= 500) return null;   // 云端太忙或自己出错：不是凭证被拒，当成连不上
      if (!r.ok || !r.body || !r.body.access_token) return false;   // 云端拒绝换新（false），跟网络不通（null）分开
      var sess = r.body; if (!sess.expires_at) sess.expires_at = Math.floor(Date.now() / 1000) + (sess.expires_in || 3600);
      try { localStorage.setItem(CLOUD_TOKEN, JSON.stringify(sess)); } catch (e) {}
      return sess;
    }).catch(function () { return null; });
  }
  // 读云端并说清楚结果：ok（拿到 data）、denied（没凭证、凭证被拒、没权限或没这一行）、offline（网络或云端出错）
  function cloudRead(key) {
    var tok = cloudToken();
    if (!tok || !tok.access_token) return Promise.resolve({ status: 'denied' });
    var fresh = tok.expires_at && tok.expires_at * 1000 < Date.now() + 60000 ? refreshToken(tok) : Promise.resolve(tok);
    return fresh.then(function (t) {
      if (t === false) return { status: 'denied' };
      if (!t) return { status: 'offline' };
      return fetch(CLOUD_URL + '/rest/v1/cs_docs?select=data&key=eq.' + encodeURIComponent(key), { headers: { apikey: CLOUD_KEY, Authorization: 'Bearer ' + t.access_token } })
        .then(function (r) {
          if (r.status === 401 || r.status === 403) return { status: 'denied' };
          if (!r.ok) return { status: 'offline' };
          return r.json().then(function (rows) { return rows && rows[0] ? { status: 'ok', data: rows[0].data } : { status: 'denied' }; });   // 权限挡掉的行读起来是空的
        });
    }).catch(function () { return { status: 'offline' }; });
  }
  // 读云端的内部资料（cs_docs 表：业务手册、店铺名单…）。拿不到回传 null
  function cloudGet(key) { return cloudRead(key).then(function (r) { return r.status === 'ok' ? r.data : null; }); }
  // 拿一个有效的云端登入凭证（快过期就先换新），给要证明身份的后端用（例如数易助手）。拿不到回传 null
  function cloudAccess() { return accessOrThrow().catch(function () { return null; }); }
  // 同上，但连不上就 reject：没凭证、被拒（要重新登入）才是 null，断网不要叫人退出重登
  function accessOrThrow() {
    var tok = cloudToken();
    if (!tok || !tok.access_token) return Promise.resolve(null);
    var fresh = tok.expires_at && tok.expires_at * 1000 < Date.now() + 60000 ? refreshToken(tok) : Promise.resolve(tok);
    return fresh.then(function (t) { if (t === null) throw new Error('网络不通或云端没回应'); return t ? t.access_token : null; });
  }
  // 读写云端的表（例如 cs_overdue 超期报告）。path 是 /rest/v1/ 后面那段；没登入云端回传 null，连不上就 reject
  function cloudRest(path, init) {
    init = init || {};
    return accessOrThrow().then(function (tok) {
      if (!tok) return null;
      var h = init.headers || {}; h.apikey = CLOUD_KEY; h.Authorization = 'Bearer ' + tok;
      return fetch(CLOUD_URL + '/rest/v1/' + path, { method: init.method || 'GET', headers: h, body: init.body, signal: init.signal });
    });
  }
  // 客服自己的户口：密码只有云端知道，要连得上才能登入。
  // 回传 { sess } 登入了、{ need: 设新密码的函数 } 第一次登入、{ err: 要显示的话 }、{ back: 要显示的话 } 回到普通登入
  function isStaff(id) { id = String(id || '').trim().toLowerCase(); return !ACCOUNTS[id] && /^[a-z][a-z0-9]{1,29}$/.test(id); }
  function within(p) { return Promise.race([p, new Promise(function (ok, no) { setTimeout(function () { no(new Error('timeout')); }, 15000); })]); }   // 云端 15 秒没回应：当作连不上，不要一直转
  function staffLogin(id, pass) {
    id = String(id || '').trim().toLowerCase();
    var OFF = { err: '连不上公司云端，请检查网络再试一次' };
    return within(post('/auth/v1/token?grant_type=password', { email: id + '@shuyi-hq.app', password: String(pass || '') })).then(function (r) {
      var b = r.body || {}, m = b.user && b.user.app_metadata || {};
      if (r.status === 429) return { err: '试太多次了，请等几分钟再试' };
      if (r.status >= 500) return OFF;
      if (b.error_code === 'user_banned') return { err: '这个账号已经停用，请找老板' };
      if (!r.ok || !b.access_token) return { err: '账号或密码不对，请再试一次' };
      if (m.role === 'new') return { need: function (next) {
        // 云端可能已经换好、只是回应掉了：用新密码试一次，进得去就不用再设
        var maybe = function (r) { return staffLogin(id, next).then(function (y) { return y.sess ? y : r; }); }, DONE = { back: '密码可能已经换好了，请用你设的新密码登入。还是不行就请老板重设' };
        return within(fetch(CLOUD_URL + '/rest/v1/rpc/hq_first_password', { method: 'POST', headers: { apikey: CLOUD_KEY, 'Content-Type': 'application/json', Authorization: 'Bearer ' + b.access_token }, body: JSON.stringify({ p_new: next }) }))
          .then(function (x) { return x.ok ? staffLogin(id, next) : x.json().then(function (j) { return /不用改初始密码/.test(j.message) ? maybe(DONE) : x.status >= 500 ? maybe(OFF) : x.status === 401 ? { back: '放太久了，请用初始密码重新登入一次' } : { err: /[\u4e00-\u9fff]/.test(j.message) ? j.message : '没设好，请再试一次' }; }); }).catch(function () { return maybe(OFF); });
      } };
      if (m.role !== 'os' || !m.name) return { err: '这个账号不能登入，请找老板' };
      if (!b.expires_at) b.expires_at = Math.floor(Date.now() / 1000) + (b.expires_in || 3600);
      try {
        var was = read(); if (!was || was.id !== id) localStorage.removeItem(OS_CACHE);
        localStorage.setItem(CLOUD_TOKEN, JSON.stringify(b)); localStorage.setItem(KEY, JSON.stringify({ id: id, role: 'os', name: m.name, icon: m.icon || '', exp: Date.now() + TTL })); localStorage.setItem('shuyi-mail-me', m.name);
      } catch (e) { try { localStorage.removeItem(CLOUD_TOKEN); localStorage.removeItem(KEY); } catch (e2) {} return { err: '这个浏览器不让网站存资料，登入不了' }; }
      return { sess: session() };
    }).catch(function () { return OFF; });
  }
  function cloudLogin(id, pass, timeoutMs) {
    id = String(id || '').trim().toLowerCase();
    var email = id + '@shuyi-hq.app';
    var token = function () { return post('/auth/v1/token?grant_type=password', { email: email, password: String(pass || '') }); };
    var work = token().then(function (r) {
      if (r.ok) return r;
      return post('/rest/v1/rpc/hq_provision', { p_account: id, p_password: String(pass || '') }).then(function (p) { return p.ok && p.body ? token() : r; });
    }).then(function (r) {
      if (!r.ok || !r.body || !r.body.access_token) { try { localStorage.removeItem(CLOUD_TOKEN); } catch (e) {} return false; }
      var sess = r.body;
      if (!sess.expires_at) sess.expires_at = Math.floor(Date.now() / 1000) + (sess.expires_in || 3600);
      try { localStorage.setItem(CLOUD_TOKEN, JSON.stringify(sess)); } catch (e) { return false; }
      return true;
    }).catch(function () { return false; });
    // 国内网络偶尔连不上：最多等几秒，连不上就用本机模式，不挡登入
    var timer;
    var limit = new Promise(function (res) { timer = setTimeout(function () { res(false); }, timeoutMs || 7000); });
    return Promise.race([work, limit]).then(function (v) { clearTimeout(timer); return v; });
  }
  // path：网站根目录下的路径，例如 'name/' 或 'docs/dongfang/'
  function can(path, s) {
    s = s || session();
    if (!s) return false;
    var list = ACCESS[s.role] || [];
    if (list.indexOf('*') >= 0) return true;
    path = String(path || '');
    return list.some(function (p) { return p === '' ? path === '' : path.indexOf(p) === 0; });
  }
  function here() { return location.href.split('#')[0].split('?')[0].replace(ROOT, ''); }

  // 退出前先跳一个确认窗口；按「退出」才登出回首页（Esc、取消都不会登出）
  // 有没做完的内容，在同一个窗口里讲；按了退出就真的走，浏览器不再问（不然已经登出，画面却还留着）
  function confirmLogout() {
    var tip = (unsaved() ? '还有没做完的内容，退出会丢掉。' : '') + '退出后要重新输入账号和密码才能使用。';
    function leave() {
      wins(function (w) { w.hqBye = 1; });
      logout(); turn(ROOT + '?bye=1', { kind: 'bye' });
    }
    if (document.querySelector('link[href*="gold.css"]')) {
      ask(tip, { title: '确定要退出吗？', ok: '退出', door: true, bye: '下次见' }).then(function (yes) { if (yes) leave(); });
      return;
    }
    var d = document.createElement('dialog');
    d.className = 'g-confirm';
    d.innerHTML = '<form method="dialog"><h2>确定要退出吗？</h2><p>' + tip + '</p>' +
      '<div class="g-confirm-acts"><button type="submit" value="no" class="btn" autofocus>取消</button><button type="submit" value="yes" class="btn primary pri">退出</button></div></form>';
    document.body.appendChild(d);
    d.addEventListener('close', function () { var yes = d.returnValue === 'yes'; d.remove(); if (yes) leave(); });   // ?bye：回到登入页时播退出过场
    d.showModal();
  }
  // 系统提醒框（取代浏览器的 alert / confirm）：回传 Promise，'ok' 继续、'back' 返回、'close' 关掉。所有文字都会 esc
  // o = { badge, title, sub, tone:'info', count, countText, desc, peopleTitle, people: [{ name, miss }], peopleNote, impactTitle, impact, ok, download, back, backSub, input }
  // 有 input（输入框的预设字）时，按确定回传输入的字，其他回传 null
  function notice(o) {
    var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var svg = function (d, w) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 1.8) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    var people = o.people || [];
    var id = 'gn' + (notice.n = (notice.n || 0) + 1);   // 同时开两个也不会撞 id
    var d = document.createElement('dialog');
    d.className = 'g-notice' + (people.length || o.count != null ? '' : ' gn-sm');
    d.setAttribute('aria-labelledby', id + 'T');
    d.innerHTML = '<form method="dialog" class="gn-in">' +
      '<svg class="gn-lines" viewBox="0 0 900 120" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' + id + 'G" x1="0" x2="1"><stop offset="0" stop-color="#E8C77F" stop-opacity="0"/><stop offset=".45" stop-color="#C9923A"/><stop offset="1" stop-color="#E8C77F" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="M0 92 C180 62 330 118 520 86 S800 58 900 84" fill="none" stroke="url(#' + id + 'G)" stroke-width="1.6"/><path d="M0 108 C200 82 360 126 560 100 S820 80 900 98" fill="none" stroke="url(#' + id + 'G)" stroke-width="1" opacity=".7"/></svg>' +
      '<button type="button" class="gn-x" aria-label="关闭">×</button>' +
      (o.badge ? '<span class="gn-badge">' + esc(o.badge) + '</span>' : '') +
      '<div class="gn-head"><span class="gn-ic' + (o.door ? ' gn-door' : '') + '">' + (o.door ? '<i class="gn-dl"></i><i class="gn-dp"></i>' + svg('<path d="M4 12h13M12 6.5 17.5 12 12 17.5"/>', 2.4) : o.input != null ? svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', 1.9) : o.tone === 'info' ? svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16 9.8"/>', 1.9) : svg('<path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4.5M12 17h.01"/>', 1.9)) + '</span>' +
        '<div><h2 id="' + id + 'T">' + esc(o.title) + '</h2>' + (o.sub ? '<p>' + esc(o.sub) + '</p>' : '') + '</div></div>' +
      '<hr class="gn-rule">' +
      (o.count != null ? '<p class="gn-count"><b>' + esc(o.count) + '</b>' + esc(o.countText || '') + '</p>' : '') +
      (o.desc ? '<p class="gn-desc">' + esc(o.desc) + '</p>' : '') +
      (o.input != null ? '<input class="gn-input" aria-labelledby="' + id + 'T" value="' + esc(o.input) + '">' : '') +
      (people.length ? '<section class="gn-card gn-people"><span class="gn-cardic">' + svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.6c2.6.1 4.4 1.8 5 5.4"/>') + '</span>' +
        '<div class="gn-body"><h3>' + esc(o.peopleTitle || '涉及名单') + '</h3><p class="gn-names">' + esc(people.slice(0, 5).map(function (x) { return x.name; }).join('、') + (people.length > 5 ? '……' : '')) + '</p>' +
        (o.peopleNote ? '<p class="gn-small">' + esc(o.peopleNote) + '</p>' : '') + '</div>' +
        '<button type="button" class="gn-more" aria-expanded="false" aria-controls="' + id + 'L">查看完整名单 <span class="gn-chev" aria-hidden="true">〉</span></button>' +
        '<ul class="gn-list" id="' + id + 'L" hidden>' + people.map(function (x) { return '<li><b>' + esc(x.name) + '</b>' + (x.miss ? '<span>缺：' + esc(x.miss) + '</span>' : '') + '</li>'; }).join('') + '</ul></section>' : '') +
      (o.impact ? '<section class="gn-card gn-impact"><span class="gn-cardic">' + svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>') + '</span><div><h3>' + esc(o.impactTitle || '') + '</h3><p>' + esc(o.impact) + '</p></div></section>' : '') +
      '<div class="gn-acts"><button type="submit" value="ok" class="gn-ok"' + (o.input != null ? '' : ' autofocus') + '><span>' + (o.download ? svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', 2) : '') + esc(o.ok || '继续') + '</span></button>' +
        (o.back ? '<button type="submit" value="back" class="gn-back"><span>' + (o.backSub ? svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>', 2) : '') + esc(o.back) + '</span>' + (o.backSub ? '<small>' + esc(o.backSub) + '</small>' : '') + '</button>' : '') +
      '</div></form>';
    document.body.appendChild(d);
    d.querySelector('.gn-x').addEventListener('click', function () { d.close('close'); });   // 不是 submit：输入框按 Enter 才会按到「确定」
    var more = d.querySelector('.gn-more');
    if (more) more.addEventListener('click', function () { var l = d.querySelector('.gn-list'); l.hidden = !l.hidden; more.setAttribute('aria-expanded', String(!l.hidden)); });
    return new Promise(function (done) {
      var inp = d.querySelector('.gn-input');
      d.addEventListener('close', function () {
        var v = d.returnValue || 'close'; d.remove();   // Esc 也算关掉
        done(inp ? (v === 'ok' ? inp.value : null) : v === 'ok' || v === 'back' ? v : 'close');
      });
      d.showModal();
      if (inp) inp.select();
      // 退出：门打开、金光出来、箭头走出去，再接金色过场。设了「减少动态」就直接退出
      if (o.door) d.querySelector('form').addEventListener('submit', function (e) {
        if (!e.submitter || e.submitter.value !== 'ok' || vtStill()) return;
        e.preventDefault(); if (d.classList.contains('gn-out')) return;
        d.classList.add('gn-out'); d.querySelector('h2').textContent = o.bye;
        var g = d.querySelector('.gn-door').getBoundingClientRect(), f = document.createElement('i'); f.className = 'gn-flood';   // 金光从门里铺满画面，底色跟过场一样，关掉弹窗时不会闪一下页面
        f.style.setProperty('--x', g.left + g.width / 2 + 'px'); f.style.setProperty('--y', g.top + g.height / 2 + 'px'); d.querySelector('form').appendChild(f);
        setTimeout(function () { if (!d.open) return; vtSet('hold', 'bye'); vtTimer = setTimeout(vtLift, 10000); d.close('ok'); }, 1100);   // 中途按 Esc：已经关掉，算取消
      });
    });
  }
  // 取代 alert：只有一个「知道了」
  function say(msg, o) { o = o || {}; return notice({ title: o.title || '提示', tone: o.tone, desc: msg, ok: o.ok || '知道了' }); }
  // 取代 confirm：回传 true / false
  function ask(msg, o) { o = o || {}; return notice({ title: o.title || '请确认', desc: msg, ok: o.ok || '确定', back: o.cancel || '取消', door: o.door, bye: o.bye }).then(function (a) { return a === 'ok'; }); }
  // 取代 prompt：回传输入的字，取消回传 null
  function input(title, value, o) { o = o || {}; return notice({ title: title, desc: o.desc, input: value == null ? '' : String(value), ok: o.ok || '确定', back: '取消' }); }
  // 换深浅色：一颗玻璃开关滑过去，太阳日食成一圈金环、再变成月亮，灯光跟着暗下来（换回浅色倒着播）；盖满画面时才真的换色
  // 设了「减少动态」、或上一次还没播完：直接换
  var DUSK = 1600;
  window.gSwap = function (fn, dark) {
    if (document.getElementById('gDusk') || matchMedia('(prefers-reduced-motion: reduce)').matches) { fn(); return; }
    if (!document.getElementById('gDuskCss')) { var st = document.createElement('style'); st.id = 'gDuskCss'; st.textContent = duskCss(); document.head.appendChild(st); }
    var d = document.createElement('div'); d.id = 'gDusk'; d.setAttribute('aria-hidden', 'true'); d.setAttribute('data-to', dark ? 'dark' : 'light');
    var L = '<path d="M-20 210C180 380 260 400 420 330S820 190 1020 120"/><path d="M300 620C420 500 430 430 560 372S900 330 1020 250"/>';
    d.innerHTML = '<b></b><svg class="ln" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice"><g class="w">' + L + '</g><g>' + L + '</g></svg>' +
      '<div class="p"><svg class="s1" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.6"/><path d="M12 3v2.2M12 18.8V21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M3 12h2.2M18.8 12H21M5.6 18.4l1.6-1.6M16.8 7.2l1.6-1.6"/></svg><svg class="m1" viewBox="0 0 24 24"><path d="M19 14.4A7.6 7.6 0 1 1 9.6 5a6 6 0 0 0 9.4 9.4z"/></svg>' +
      '<div class="k"><i class="kd"></i><svg class="ry" viewBox="0 0 60 60"><path d="M30 6v7M30 47v7M13 13l5 5M42 42l5 5M6 30h7M47 30h7M13 47l5-5M42 18l5-5"/></svg><i class="sn"></i><i class="mn"><u></u></i><i class="rg"></i></div></div>';
    document.documentElement.appendChild(d);
    var did = false, go = function () { if (!did) { did = true; fn(); } };
    setTimeout(go, DUSK / 2); setTimeout(function () { try { go(); } finally { d.remove(); } }, DUSK + 40);
  };
  // ---------- 等待和上传的动画（全站共用；九款转圈在 hq/ld/，照地方挑不同款） ----------
  // 1 点点圈（清单）2 双弧（连线）3 粗环（上传、审核）4 拖尾弧（整页）5 圈里三点（回答、讨论）6 细弧和星（记录）7 四条棒（合并）8 四段环（检查）9 放射线（按钮）
  // 写在 HTML：<i class="g-w g-w1" aria-hidden="true"></i>；程序里用 gWait（之后再设 textContent 就会一起拿掉）
  window.gWait = function (at, n, text, big) {
    at.textContent = text; var i = document.createElement('i'); i.className = 'g-w g-w' + n + (big ? ' big' : ''); i.setAttribute('aria-hidden', 'true'); at.insertBefore(i, at.firstChild); return at;
  };
  // 右上角的上传卡：文件名、大小、真的做到第几个、好了打勾。只是画面：出错也不能连累读文件、上传
  // gUp(文件, '正在审核') → step(做好几个, 共几个, 说明；不到两个就不写百分比)、ok(说明, 没读到的)、end()（没成功：直接收掉，原因由页面讲）。有没读到的就不打勾，变黄色；这时说明里不要写百分比。step 要 await 一下，画面才来得及动
  function gPaint() { if (document.hidden) return Promise.resolve(); return new Promise(function (ok) { var t = setTimeout(ok, 80); requestAnimationFrame(function () { requestAnimationFrame(function () { clearTimeout(t); ok(); }); }); }); }
  var upNow = null;
  window.gUp = function (files, verb) {
    var none = { step: function () { return Promise.resolve(); }, ok: function () {}, end: function () {} };
    if (!files || !files.length) return none;
    try { return upCard(Array.prototype.slice.call(files || []), verb || '正在读取'); } catch (e) { console.warn('上传动画没播', e); document.querySelectorAll('.g-upc').forEach(function (x) { x.remove(); }); return none; }
  };
  function upCard(fs, verb) {
    if (upNow) upNow.remove();
    var kb = fs.reduce(function (n, f) { return n + (f.size || 0); }, 0) / 1024, name = fs.length ? fs[0].name || '文件' : '文件', ext = (/\.([a-z0-9]{2,4})$/i.exec(name) || [0, 'file'])[1];
    var d = document.createElement('div'); d.className = 'g-upc'; if (d.showPopover) d.setAttribute('popover', 'manual');   // 放到最上层：开着窗口时也看得到
    d.innerHTML = '<span class="f" aria-hidden="true"><b></b><svg viewBox="0 0 24 24"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg></span><span class="m"><b></b><small></small><i class="l"><i></i></i></span><em aria-hidden="true"></em><span class="s" role="status"></span>';
    var $ = function (q) { return d.querySelector(q); }, size = kb >= 1024 ? (kb / 1024).toFixed(1) + ' MB' : kb ? Math.max(1, Math.round(kb)) + ' KB' : '';
    $('.f b').textContent = ext.toUpperCase(); $('.m b').textContent = name + (fs.length > 1 ? ' 等 ' + fs.length + ' 个文件' : '');
    var say = function (t) { $('small').textContent = (size ? size + ' · ' : '') + t; };
    say(verb + '…'); $('.s').textContent = verb; d.classList.add('ind'); document.body.appendChild(d); if (d.showPopover) d.showPopover(); upNow = d;
    var seen = 0, gone = function () { d.remove(); if (upNow === d) upNow = null; };
    return {
      step: function (i, n, t) {
        var p = n > 1 ? Math.max(0, Math.min(100, Math.round(i / n * 100))) : null; d.classList.toggle('ind', p === null); d.style.setProperty('--p', (p || 0) / 100); $('em').textContent = p === null ? '' : p + '%'; say(t);
        if (Date.now() - seen < 60) return Promise.resolve();   // 文件多的时候不要每个都停下来等画面
        return gPaint().then(function () { seen = Date.now(); });
      },
      ok: function (t, left) {
        t = (t || '好了') + (left ? '。' + left : ''); d.classList.remove('ind'); d.style.setProperty('--p', 1); d.classList.add(left ? 'part' : 'ok'); if (left) $('.f b').textContent = '!'; $('em').textContent = ''; $('small').textContent = t; $('.s').textContent = t;
        setTimeout(function () { d.classList.add('bye'); setTimeout(gone, 320); }, left ? 9000 : 3600);
      },
      end: gone
    };
  }
  // 数据动画：一整块裂成一格一格（gData 的 box 是那排格子），格子里的数字往上跳、图自己长出来（gDraw）。
  // 只是画面：真的数字一直在网页里，动画播不了就直接看到结果
  var still = function () { return document.hidden || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); };
  window.gDraw = function (box) {
    if (!box || still()) return;
    try {
      var each = function (q, fn) { Array.prototype.forEach.call(box.querySelectorAll(q), fn); }, ease = 'cubic-bezier(.2,.8,.2,1)';
      each('b', function (b) {
        var v = b.children.length ? '' : b.textContent.trim(), c = getComputedStyle(b);
        if (!/^[1-9]\d{0,5}$/.test(v) || b.classList.contains('g-roll') || /, 0\)$/.test(c.color)) return;
        b.style.setProperty('--gc', c.color); b.style.setProperty('--gv', v); b.classList.add('g-roll'); setTimeout(function () { b.classList.remove('g-roll'); }, 1000);
      });
      each('.track .fill', function (f, i) { f.animate([{ transform: 'scaleX(0)' }, { transform: 'none' }], { duration: 750, delay: i * 45, easing: ease, fill: 'backwards' }).effect.target.style.transformOrigin = '0 50%'; });
      each('svg.chart rect', function (r, i) { r.style.transformBox = 'fill-box'; r.style.transformOrigin = '50% 100%'; r.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(1.08)', offset: .75 }, { transform: 'none' }], { duration: 700, delay: Math.min(i * 14, 700), easing: ease, fill: 'backwards' }); });
      each('svg.g-ring .seg', function (s, i) { s.animate([{ strokeDasharray: '0 100' }, { strokeDasharray: s.getAttribute('stroke-dasharray') }], { duration: 800, delay: i * 120, easing: ease, fill: 'backwards' }); });
    } catch (e) { console.warn('数据动画没播', e); }
  };
  window.gData = function (box) {
    if (!box || !box.offsetWidth || still() || box.classList.contains('g-split')) return;
    var ov = null, done = function () { box.classList.remove('g-split'); if (ov) { ov.classList.add('bye'); setTimeout(function () { ov.remove(); }, 260); } };
    try {
      var R = box.getBoundingClientRect(), tiles = Array.prototype.filter.call(box.children, function (x) { return x.offsetWidth; });
      if (tiles.length < 2) return gDraw(box);
      if (!document.getElementById('gGoo')) document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="gGoo"><feGaussianBlur in="SourceGraphic" stdDeviation="7"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9"/></filter></svg>');
      if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
      ov = document.createElement('div'); ov.className = 'g-blob'; ov.setAttribute('aria-hidden', 'true');
      var goo = ov.appendChild(document.createElement('div'));
      tiles.forEach(function (t, i) {
        var r = t.getBoundingClientRect(), d = document.createElement('i'), x = R.width / 2 - (r.left - R.left + r.width / 2), y = R.height / 2 - (r.top - R.top + r.height / 2), S = 60;
        d.style.cssText = 'left:' + (r.left - R.left - box.clientLeft) + 'px;top:' + (r.top - R.top - box.clientTop) + 'px;width:' + r.width + 'px;height:' + r.height + 'px'; goo.appendChild(d);
        var at = function (w, h, turn) { return 'translate(' + x + 'px,' + y + 'px) rotate(' + turn + 'deg) scale(' + w / r.width + ',' + h / r.height + ')'; };
        d.animate([{ transform: at(S, S, 8), easing: 'cubic-bezier(.4,0,.2,1)' }, { transform: at(Math.min(R.width * .45, 320), Math.min(R.height, 110), 0), offset: .38, easing: 'cubic-bezier(.3,1.25,.45,1)' }, { transform: 'none' }], { duration: 950, delay: Math.abs(i - (tiles.length - 1) / 2) * 22, fill: 'both' });
      });
      box.appendChild(ov); box.classList.add('g-split');
      setTimeout(function () { done(); gDraw(box); }, 960);
    } catch (e) { console.warn('数据动画没播', e); done(); }
  };
  (function () {
    var LD = ROOT + 'hq/ld/', st = document.createElement('style'); st.id = 'gLdCss';
    st.textContent = '.g-w{display:inline-block;flex:none;width:1.45em;height:1.45em;margin-right:.5em;vertical-align:-.36em;background:center/contain no-repeat}.g-w.big{display:block;width:46px;height:46px;margin:0 auto 12px}' +
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) { return '.g-w' + n + '{background-image:url("' + LD + n + '.svg")}'; }).join('') +
      '.g-upc{position:fixed;inset:14px 16px auto auto;z-index:2147483000;margin:0;pointer-events:none;box-sizing:border-box;width:min(380px,calc(100vw - 32px));display:flex;align-items:center;gap:14px;padding:14px 16px;border:1px solid rgba(214,180,112,.4);border-radius:18px;color:#EDE6D8;font:14px/1.45 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;text-align:left;overflow:hidden;' +
      'background:radial-gradient(120% 120% at 10% -30%,rgba(222,186,112,.24),transparent 60%),linear-gradient(180deg,#1D1915,#14110E);box-shadow:0 24px 60px -24px rgba(0,0,0,.65);animation:guIn .45s cubic-bezier(.2,.9,.25,1.15) both}' +
      '.g-upc .f{position:relative;flex:none;display:grid;place-items:center;width:46px;height:46px;border-radius:13px;background:linear-gradient(160deg,#E7C47C,#9A6B22);color:#241805;animation:guDrop .6s .05s cubic-bezier(.3,1.5,.5,1) both}.g-upc .f>b{font-size:12px;letter-spacing:.3px}.g-upc .f svg{position:absolute;width:26px;height:26px;fill:none;stroke:#fff;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;opacity:0}' +
      '.g-upc .f::after{content:"";position:absolute;inset:0;border-radius:inherit;border:1.5px solid #E7C47C;animation:guRing 1.1s .15s ease-out both}' +
      '.g-upc .m{flex:1;min-width:0;display:grid;gap:3px}.g-upc .m>b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-size:14.5px}.g-upc small{color:#BFB29A;font-size:13px;overflow-wrap:anywhere}.g-upc em{flex:none;min-width:2.9em;text-align:right;font:600 16px/1 system-ui,sans-serif;font-variant-numeric:tabular-nums;color:#F0CF8E}.g-upc em:empty{display:none}' +
      '.g-upc .l{position:relative;display:block;height:5px;margin-top:5px;border-radius:9px;background:rgba(231,196,124,.18);overflow:hidden}.g-upc .l i{position:absolute;inset:0;border-radius:inherit;background:linear-gradient(90deg,#B9822F,#F3D59A);transform-origin:left;transform:scaleX(var(--p,0));transition:transform .3s ease-out}' +
      '.g-upc.ind .l i{transform:none;width:38%;animation:guGo 1.15s ease-in-out infinite}.g-upc .s{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}' +
      '.g-upc.ok .f{background:linear-gradient(160deg,#45B783,#23744F)}.g-upc.ok .f>b{opacity:0}.g-upc.ok .f svg{opacity:1}.g-upc.ok .f path{stroke-dasharray:1;animation:guTick .35s .1s ease-out both}.g-upc.ok .f::after{border-color:#6FD9A8;animation:guRing2 .9s ease-out both}.g-upc.part .f{background:linear-gradient(160deg,#FFC857,#C77800)}.g-upc.part .f>b{font-size:26px}.g-upc.part small{color:#FFD68A}.g-upc.bye{opacity:0;transform:translateY(-14px);transition:.3s}' +
      '@property --gn{syntax:"<integer>";initial-value:0;inherits:false}' +
      '.g-roll{position:relative;color:transparent!important}.g-roll::after{position:absolute;inset:0;color:var(--gc);--gn:var(--gv);counter-reset:gn var(--gn);content:counter(gn);animation:gdRoll .85s cubic-bezier(.15,.8,.3,1) both}@keyframes gdRoll{from{--gn:0}}' +
      '.g-split>:not(.g-blob){opacity:0!important}.g-blob{position:absolute;inset:0;pointer-events:none;transition:opacity .24s;filter:drop-shadow(0 8px 14px rgba(110,75,18,.22))}.g-blob.bye{opacity:0}.g-blob>div{position:absolute;inset:0;filter:url(#gGoo)}.g-blob i{position:absolute;border-radius:16px;background:var(--surface,#FFFDF7)}' +
      '@keyframes guIn{from{opacity:0;transform:translateY(-22px) scale(.96)}}@keyframes guDrop{from{opacity:0;transform:translateY(-26px) rotate(-14deg)}}@keyframes guRing{from{opacity:.9;transform:none}to{opacity:0;transform:scale(1.9)}}@keyframes guRing2{from{opacity:.9;transform:none}to{opacity:0;transform:scale(2)}}@keyframes guGo{from{left:-40%}to{left:102%}}@keyframes guTick{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}' +
      '@media (prefers-reduced-motion:reduce){.g-upc,.g-upc *,.g-upc .f::after{animation:none!important;transition:none!important}.g-upc .f::after{opacity:0}.g-upc.ind .l i{width:100%;opacity:.4}}@media print{.g-upc{display:none!important}}';
    document.head.appendChild(st);
  })();
  // 按钮小动画（只是画面，不挡按键）。sent：纸飞机飞走、打勾；solved：信封盖上、跳出勾；pass、merge、link：见下面；load：右上角转圈，回传 end(成功没有)
  var BTN = {
    sent: '<i class="c"><svg viewBox="0 0 24 24"><path pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg></i><svg class="t" viewBox="0 0 200 130"><path pathLength="1" d="M4 126C60 122 120 90 178 22"/></svg><svg class="f" viewBox="0 0 24 24"><path d="M22 2 2 9l9 4 4 9z"/><path d="M22 2 11 13"/></svg>',
    solved: '<svg viewBox="0 0 120 120"><circle class="h" cx="60" cy="62" r="50"/><path class="b" d="M26 50h68v42a5 5 0 0 1-5 5H31a5 5 0 0 1-5-5z"/><path class="u" d="M26 50 60 24l34 26z"/><g class="l"><rect x="34" y="30" width="52" height="44" rx="3"/><path d="M42 40h36M42 48h36M42 56h22"/></g><path class="p" d="M26 50l34 26 34-26v42a5 5 0 0 1-5 5H31a5 5 0 0 1-5-5z"/><path class="d" d="M26 50h68L60 77z"/><g class="k"><circle cx="93" cy="93" r="15"/><path pathLength="1" d="M86 93.5l5 5 9-10"/></g></svg>',
    // 改密码：旧的点点划掉、换成金色的新点点，锁扣上、跳出勾；合并：两张工单靠过来叠成一张；连接：两张中间扣上金环
    pass: '<svg viewBox="0 0 120 120"><circle class="h" cx="60" cy="58" r="50"/><path class="s" d="M45 54V42a15 15 0 0 1 30 0v12"/><rect class="b" x="37" y="52" width="46" height="36" rx="8"/><circle class="o" cx="60" cy="67" r="4.5"/><path class="o" d="M60 69v8"/><g class="n">' + [0, 1, 2, 3, 4, 5].map(function (i) { return '<circle class="n0" style="--i:' + i + '" cx="' + (35 + i * 10) + '" cy="101" r="2.8"/><circle class="n1" style="--i:' + i + '" cx="' + (35 + i * 10) + '" cy="101" r="3.2"/>'; }).join('') + '</g><g class="k"><circle cx="86" cy="81" r="12"/><path pathLength="1" d="M80.5 81.5l4 4 7.5-8.5"/></g></svg>',
    merge: '<svg viewBox="0 0 120 120"><circle class="h" cx="60" cy="62" r="50"/><g class="a"><rect x="10" y="38" width="44" height="54" rx="6"/><path d="M18 64h28M18 72h28M18 80h18"/><text x="32" y="54"></text></g><g class="z"><rect x="66" y="38" width="44" height="54" rx="6"/><path d="M74 64h28M74 72h28M74 80h18"/><text x="88" y="54"></text></g><g class="k"><circle cx="93" cy="93" r="13"/><path pathLength="1" d="M87 93.5l4.5 4.5 8-9"/></g></svg>',
    link: '<svg viewBox="0 0 120 120"><circle class="h" cx="60" cy="62" r="50"/><g class="a"><rect x="8" y="38" width="44" height="54" rx="6"/><path d="M16 64h28M16 72h28M16 80h18"/><text x="30" y="54"></text></g><g class="z"><rect x="68" y="38" width="44" height="54" rx="6"/><path d="M76 64h28M76 72h28M76 80h18"/><text x="90" y="54"></text></g><g class="c"><rect class="c1" x="42" y="59" width="22" height="13" rx="6.5"/><rect class="c2" x="56" y="59" width="22" height="13" rx="6.5"/></g><g class="k"><circle cx="93" cy="93" r="13"/><path pathLength="1" d="M87 93.5l4.5 4.5 8-9"/></g></svg>',
    load: '<svg viewBox="0 0 24 24"><circle class="o" cx="12" cy="12" r="9"/><circle class="a" cx="12" cy="12" r="9" pathLength="1"/><path pathLength="1" d="M7.5 12.4l3 3 6-6.4"/></svg>'
  };
  // 动画出错只记下来，不能连累寄信、下载、改状态
  window.gFx = function (kind, at, words) { try { return btnFx(kind, at, words); } catch (e) { console.warn('小动画没播', e); return function () {}; } };
  function btnFx(kind, at, words) {   // words：写在两张卡上的工单号；回传的 .ms 是要播多久（没播就没有）
    var none = function () {}, r = at && at.getBoundingClientRect();
    if (!r || !r.width || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return none;
    if (!document.getElementById('gFxCss')) { var st = document.createElement('style'); st.id = 'gFxCss'; st.textContent = fxCss(); document.head.appendChild(st); }
    var e = document.createElement('div'), load = kind === 'load'; e.className = 'g-fx ' + kind + (at.closest('dialog') ? ' in' : ''); e.setAttribute('aria-hidden', 'true'); e.innerHTML = BTN[kind];
    if (words) e.querySelectorAll('text').forEach(function (t, i) { t.textContent = words[i] || ''; });
    (load && at.closest('dialog[open]') || document.body).appendChild(e);   // 开着的弹窗在最上层，要放进去才看得到
    if (!load) {
      if (kind === 'sent') { e.style.width = r.width + 'px'; e.style.height = r.height + 'px'; e.style.left = r.left + 'px'; e.style.top = r.top + 'px'; e.style.setProperty('--r', getComputedStyle(at).borderRadius); }
      else { e.style.left = r.left + r.width / 2 + 'px'; e.style.top = innerHeight / 2 + 'px'; }
      none.ms = /pass|merge|link/.test(kind) ? 2600 : 1800; setTimeout(function () { e.remove(); }, none.ms); return none;
    }
    (function follow() {   // 等的时候可能会卷动、按钮可能被重画
      if (!e.isConnected) return;
      if (!at.isConnected) return e.remove();
      var q = at.getBoundingClientRect(); e.style.visibility = q.width ? '' : 'hidden'; e.style.left = q.right + 'px'; e.style.top = q.top + 'px'; requestAnimationFrame(follow);
    })();
    return function (ok) { if (!ok) return e.remove(); e.classList.add('ok'); setTimeout(function () { e.remove(); }, 1400); };
  }
  function fxCss() {
    return '.g-fx{position:fixed;z-index:2147483000;pointer-events:none}.g-fx svg{display:block;overflow:visible;fill:none;stroke-linecap:round;stroke-linejoin:round}' +
      '.g-fx.sent .c{position:absolute;inset:0;display:grid;place-items:center;border-radius:var(--r);background:linear-gradient(180deg,#2A211A,#120E0B);box-shadow:inset 0 0 0 1px #C9A668,0 8px 22px -10px rgba(201,166,104,.9);animation:gfxHold 1.7s both}' +
      '.g-fx.sent .c svg{width:22px;height:22px;stroke:#F3D9A4;stroke-width:2.6}.g-fx.sent .c path{stroke-dasharray:1;animation:gfxDraw .35s .55s both ease-out}' +
      '.g-fx.sent.in .c{display:none}.g-fx.sent .t{position:absolute;left:50%;bottom:50%;width:200px;height:130px;stroke:#D9B36C;stroke-width:2;filter:drop-shadow(0 0 5px rgba(240,200,120,.8))}.g-fx.sent .t path{stroke-dasharray:.4 1.6;animation:gfxTrail .95s .08s both cubic-bezier(.45,0,.7,.6)}' +
      '.g-fx.sent .f{position:absolute;left:calc(50% - 13px);top:calc(50% - 13px);width:26px;height:26px;fill:#E9CB90;stroke:#5A431C;stroke-width:1.2;filter:drop-shadow(0 4px 8px rgba(60,40,10,.45));animation:gfxFly .95s both cubic-bezier(.45,0,.7,.6)}' +
      '.g-fx.solved{width:190px;height:190px;margin:-95px 0 0 -95px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%,#2B2119,#0E0B09 72%);box-shadow:inset 0 0 0 1px rgba(217,179,108,.75),0 30px 70px -24px rgba(0,0,0,.7);animation:gfxPop 1.75s both}' +
      '.g-fx.solved svg{width:142px;height:142px}.g-fx.solved .h{stroke:#D9B36C;stroke-width:1.2;transform-origin:60px 62px;animation:gfxHalo .7s .95s both ease-out}' +
      '.g-fx.solved :is(.b,.u){fill:#8A6A32}.g-fx.solved .p{fill:#D9B36C;stroke:#A98243;stroke-width:1}.g-fx.solved .d{fill:#EFD49C;stroke:#A98243;stroke-width:1}' +
      '.g-fx.solved .l rect{fill:#FFFBF2}.g-fx.solved .l path{stroke:#C9B48C;stroke-width:2}.g-fx.solved .l{animation:gfxLetter .5s .15s both cubic-bezier(.5,0,.3,1)}' +
      '.g-fx.solved .u{transform-origin:60px 50px;animation:gfxUp .16s .62s both linear}.g-fx.solved .d{transform-origin:60px 50px;animation:gfxDown .22s .78s both cubic-bezier(.3,.8,.4,1.2)}' +
      '.g-fx.solved .k{transform-origin:93px 93px;animation:gfxBadge .4s .95s both cubic-bezier(.3,1.6,.5,1)}.g-fx.solved .k circle{fill:#2F9468;stroke:#0E0B09;stroke-width:3}.g-fx.solved .k path{stroke:#fff;stroke-width:3;stroke-dasharray:1;animation:gfxDraw .25s 1.12s both}' +
      '.g-fx.load{width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:#17120E;box-shadow:0 4px 12px -3px rgba(0,0,0,.5);animation:gfxIn .2s both}.g-fx.load svg{width:26px;height:26px;stroke-width:2.2}.g-fx.load .o{stroke:rgba(217,179,108,.28)}.g-fx.load .a{stroke:#EBC983;stroke-dasharray:.28 .72;transform-origin:12px 12px;animation:gfxSpin .8s linear infinite}.g-fx.load path{stroke:#fff;stroke-width:2.6;stroke-dasharray:1;stroke-dashoffset:1}' +
      '.g-fx.load.ok{background:#2F9468;animation:gfxOk 1.4s both}.g-fx.load.ok circle{opacity:0}.g-fx.load.ok path{animation:gfxDraw .3s .1s both}' +
      '@keyframes gfxDraw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes gfxHold{0%,100%{opacity:0}7%,84%{opacity:1}}@keyframes gfxTrail{0%{stroke-dashoffset:.4;opacity:1}75%{opacity:1}100%{stroke-dashoffset:-1;opacity:0}}' +
      '@keyframes gfxFly{0%{transform:rotate(12deg) scale(.7);opacity:0}12%{opacity:1}20%{transform:translate(6px,0) rotate(34deg)}50%{transform:translate(72px,-22px) rotate(20deg)}80%{opacity:1}100%{transform:translate(178px,-108px) rotate(2deg) scale(.7);opacity:0}}' +
      '@keyframes gfxPop{0%{opacity:0;transform:scale(.8)}10%{opacity:1;transform:none}85%{opacity:1;transform:none}100%{opacity:0;transform:scale(.94)}}@keyframes gfxHalo{0%{opacity:0;transform:scale(.7)}30%{opacity:1}100%{opacity:0;transform:scale(1.35)}}' +
      '@keyframes gfxLetter{from{transform:translateY(-16px)}to{transform:translateY(20px)}}@keyframes gfxUp{to{transform:scaleY(0)}}@keyframes gfxDown{from{transform:scaleY(0)}to{transform:none}}@keyframes gfxBadge{from{transform:scale(0)}to{transform:none}}' +
      '.g-fx:is(.pass,.merge,.link){width:220px;height:220px;margin:-110px 0 0 -110px;border-radius:50%;display:grid;place-items:center;background:radial-gradient(circle at 50% 35%,#2B2119,#0E0B09 72%);box-shadow:inset 0 0 0 1px rgba(217,179,108,.75),0 30px 70px -24px rgba(0,0,0,.7);animation:gfxPop 2.6s both}.g-fx:is(.pass,.merge,.link) svg{width:172px;height:172px}' +
      '.g-fx:is(.pass,.merge,.link) .h{stroke:#D9B36C;stroke-width:1.2;transform-origin:60px 60px;animation:gfxHalo .8s 1.55s both ease-out}.g-fx:is(.pass,.merge,.link) .k{transform-box:fill-box;transform-origin:center;animation:gfxBadge .4s 1.6s both cubic-bezier(.3,1.6,.5,1)}.g-fx:is(.pass,.merge,.link) .k circle{fill:#2F9468;stroke:#0E0B09;stroke-width:3}.g-fx:is(.pass,.merge,.link) .k path{stroke:#fff;stroke-width:2.8;stroke-dasharray:1;animation:gfxDraw .25s 1.8s both}' +
      '.g-fx.pass .b{fill:#D9B36C;stroke:#F3DDB0;stroke-width:1}.g-fx.pass .o{fill:#2B2119;stroke:#2B2119;stroke-width:3.4}.g-fx.pass .s{stroke:#EFD49C;stroke-width:6;transform-origin:75px 54px;animation:gfxShut 1.5s both cubic-bezier(.4,0,.2,1)}.g-fx.pass .n0{fill:#7A6E5C;animation:gfxOld .3s calc(.15s + var(--i)*45ms) both}.g-fx.pass .n1{fill:#F0CF8C;transform-box:fill-box;transform-origin:center;animation:gfxBadge .28s calc(.62s + var(--i)*75ms) both cubic-bezier(.3,1.6,.5,1)}' +
      '.g-fx:is(.merge,.link) :is(.a,.z) rect{fill:#FFFBF2;stroke:#D9B36C;stroke-width:1}.g-fx:is(.merge,.link) :is(.a,.z) path{stroke:#CDB98F;stroke-width:2}.g-fx text{fill:#6F5419;stroke:none;font:700 9.5px Inter Variable,system-ui,sans-serif;text-anchor:middle}' +
      '.g-fx.merge :is(.a,.z){transform-box:fill-box;transform-origin:center}.g-fx.merge .a{animation:gfxTuck 1.35s .2s both cubic-bezier(.5,0,.2,1)}.g-fx.merge .z{animation:gfxTake 1.35s .2s both cubic-bezier(.5,0,.2,1)}' +
      '.g-fx.link .a{animation:gfxFromL .6s .1s both cubic-bezier(.2,.8,.3,1)}.g-fx.link .z{animation:gfxFromR .6s .1s both cubic-bezier(.2,.8,.3,1)}.g-fx.link .c rect{stroke:#F0CF8C;stroke-width:4;filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}.g-fx.link .c1{animation:gfxFromL .55s .75s both cubic-bezier(.3,1.5,.5,1)}.g-fx.link .c2{animation:gfxFromR .55s .75s both cubic-bezier(.3,1.5,.5,1)}' +
      '@keyframes gfxShut{0%,45%{transform:translateY(-7px) rotate(26deg)}72%{transform:translateY(-7px) rotate(0)}88%{transform:translateY(2px)}100%{transform:none}}@keyframes gfxOld{to{opacity:0;transform:translateY(5px)}}' +
      '@keyframes gfxTuck{0%{transform:translateX(-14px);opacity:0}22%{transform:none;opacity:1}78%,100%{transform:translate(23px,-7px) rotate(-7deg)}}@keyframes gfxTake{0%{transform:translateX(14px);opacity:0}22%{transform:none;opacity:1}74%{transform:translateX(-28px) scale(1.12)}100%{transform:translateX(-28px) scale(1.06)}}' +
      '@keyframes gfxFromL{from{opacity:0;transform:translateX(-16px)}}@keyframes gfxFromR{from{opacity:0;transform:translateX(16px)}}' +
      '@keyframes gfxIn{from{opacity:0;transform:scale(.5)}}@keyframes gfxSpin{to{transform:rotate(1turn)}}@keyframes gfxOk{0%{transform:scale(.8)}14%{transform:scale(1.18)}24%,82%{transform:none;opacity:1}100%{opacity:0;transform:scale(.8)}}';
  }
  function duskCss() {
    var K = {   // 0% 是白天、100% 是夜晚
      Veil: '0%,100%{opacity:0}24%,76%{opacity:1}', Night: '0%,30%{opacity:0}62%,100%{opacity:1}', Line: '0%,24%{opacity:.35}48%{opacity:.5}78%,100%{opacity:1}',
      Pop: '0%,100%{transform:scale(.92)}24%,76%{transform:none}', Knob: '0%,22%{transform:translateX(0)}76%,100%{transform:translateX(128px)}', KnobIn: '0%,34%{opacity:0}56%,100%{opacity:1}',
      Rays: '0%,26%{opacity:1;transform:none}44%,100%{opacity:0;transform:rotate(40deg) scale(.6)}', Sun: '0%,34%{background:#2A2019}48%,100%{background:#070504}',
      Ring: '0%,36%{opacity:0}48%,58%{opacity:1}72%,100%{opacity:0}', Moon: '0%,50%{opacity:0}56%,100%{opacity:1}', Shade: '0%,54%{transform:none}78%,100%{transform:translate(10px,-8px)}',
      IconSun: '0%,60%{opacity:0}78%,100%{opacity:.75}', IconMoon: '0%,20%{opacity:.75}38%,100%{opacity:0}', Glass: '0%,30%{border-color:rgba(150,120,80,.4);background:rgba(255,255,255,.35)}62%,100%{border-color:rgba(233,205,150,.5);background:rgba(255,236,200,.05)}'
    }, A = [['', 'Veil'], [' b', 'Night'], [' .ln g:not(.w)', 'Line'], [' .p', 'Pop,gDuskGlass'], [' .k', 'Knob'], [' .kd', 'KnobIn'], [' .ry', 'Rays'], [' .sn', 'Sun'], [' .rg', 'Ring'], [' .mn', 'Moon'], [' u', 'Shade'], [' .s1', 'IconSun'], [' .m1', 'IconMoon']];
    return '#gDusk{position:fixed;inset:0;z-index:2147483644;display:grid;place-items:center;overflow:hidden;background:radial-gradient(120% 90% at 50% 0,#FFFDF8,#F1E8DA 60%,#DDD0BC)}' +
      '#gDusk b{position:absolute;inset:0;background:radial-gradient(80% 60% at 50% 55%,#1D1712,#0C0A08 60%,#050403)}' +
      '#gDusk .ln{position:absolute;inset:0;width:100%;height:100%;fill:none;stroke:#F0CF8E;stroke-width:2.2;filter:drop-shadow(0 0 14px rgba(240,200,120,.75))}#gDusk .ln .w{stroke:#F6D79B;stroke-width:54;opacity:.3;filter:blur(24px)}' +
      '#gDusk .p{position:relative;width:248px;height:120px;border-radius:60px;border:1.5px solid;box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 30px 60px -30px rgba(0,0,0,.55)}' +
      '#gDusk .p>svg{position:absolute;top:46px;width:26px;height:26px;fill:none;stroke:#C9A668;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}#gDusk .s1{left:47px}#gDusk .m1{right:47px}' +
      '#gDusk .k{position:absolute;left:6px;top:6px;width:108px;height:105px;border-radius:54px;border:1px solid rgba(255,255,255,.7);background:linear-gradient(160deg,rgba(255,255,255,.95),rgba(255,248,235,.55));box-shadow:0 12px 26px -10px rgba(60,40,10,.5),inset 0 2px 5px #FFF}' +
      '#gDusk .k i{position:absolute;left:50%;top:50%;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%}#gDusk .k .kd{inset:-1px;width:auto;height:auto;margin:0;border-radius:54px;border:1px solid rgba(240,214,160,.55);background:linear-gradient(160deg,#3A3026,#120E0B 60%,#241C14);box-shadow:inset 0 1px 0 rgba(255,240,210,.45),0 0 34px -4px rgba(240,200,120,.35)}' +
      '#gDusk .ry{position:absolute;inset:0;margin:auto;width:74px;height:74px;fill:none;stroke:#2A2019;stroke-width:3;stroke-linecap:round}#gDusk .k .sn{width:32px;height:32px;margin:-16px 0 0 -16px}' +
      '#gDusk .rg{border:2px solid #F3D38E;box-shadow:0 0 18px 3px rgba(243,205,130,.75),inset 0 0 8px rgba(243,205,130,.6)}#gDusk .mn{overflow:hidden;background:#FFF6E2}#gDusk u{position:absolute;inset:-1px;border-radius:50%;background:#17120D}' +
      A.map(function (x) { return '#gDusk' + x[0] + '{animation:gDusk' + x[1].replace(',', ' ' + DUSK + 'ms cubic-bezier(.45,0,.4,1) both,') + ' ' + DUSK + 'ms ' + (x[1] === 'Knob' || x[1] === 'Shade' ? 'cubic-bezier(.45,0,.3,1)' : 'linear') + ' both}'; }).join('') +
      '#gDusk[data-to=light],#gDusk[data-to=light] *{animation-direction:reverse!important}' +
      Object.keys(K).map(function (k) { return '@keyframes gDusk' + k + '{' + K[k] + '}'; }).join('') + '@media print{#gDusk{display:none}}';
  }
  // 深浅色：四个工具（名字、技术单、保健品、手册）共用一个设定，在一页换了别页也跟着
  function theme(mode) {
    try {
      if (mode) localStorage.setItem('hq-theme', mode);
      var v = localStorage.getItem('hq-theme');
      if (!v && (localStorage.getItem('tsr-theme3') === 'dark' || localStorage.getItem('mzys_theme3') === '"dark"')) v = 'dark';   // 以前各页自己记的
      return v === 'dark' ? 'dark' : 'light';
    } catch (e) { return mode === 'dark' ? 'dark' : 'light'; }
  }
  var THEME_ICON = {
    dark: '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    light: '<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };
  // 顶栏的「深色 / 浅色」按钮（html 上 data-theme）
  function themeButton(btn) {
    var apply = function (m) {
      document.documentElement.setAttribute('data-theme', m);
      btn.innerHTML = m === 'dark' ? THEME_ICON.light + '浅色' : THEME_ICON.dark + '深色';
      btn.setAttribute('aria-pressed', m === 'dark' ? 'true' : 'false');
      btn.setAttribute('aria-label', m === 'dark' ? '切换到浅色' : '切换到深色');
    };
    apply(theme());
    // 照画面上的来翻，存不进去也能来回切
    btn.addEventListener('click', function () { var n = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'; theme(n); window.gSwap(function () { apply(n); }, n === 'dark'); });
  }
  // ---------- 个人选单 ----------
  var AVA_KEY = 'hq-avatar', NICK_KEY = 'hq-nick';
  var AVA_CH = ['福', '和', '静', '禾', '月', '山', '竹', '鹤'];   // 预设头像：一个字，跟页面的书法字体同一套
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); return true; } catch (e) { return false; } }
  function avaKey(s) { return s.staff ? AVA_KEY + ':' + s.id : AVA_KEY; }   // 自己的户口：各存各的，换人登入不会看到前一位的照片
  function nick(s) { if (s.staff) return s.name; var n = (lsGet(NICK_KEY) || '').trim(); return n || s.name; }
  function avatar(s) {
    var a = null; try { a = JSON.parse(lsGet(avaKey(s)) || 'null'); } catch (e) {}
    if (a && a.t === 'img' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(a.v)) return a;   // 只收自己裁好的照片
    if (a && a.t === 'ch' && AVA_CH.indexOf(a.v) >= 0) return a;
    if (s.icon) return { t: 'img', v: ROOT + 'hq/brand/ava/' + s.icon + '.webp', dflt: true };   // 公司给每位客服画的头像
    return { t: 'ch', v: Array.from(nick(s))[0] || '客', dflt: true };
  }
  // 头像放进 el（只用 textContent / src 属性，不拼 HTML）
  function paintAva(el, a) {
    el.textContent = ''; el.className = el.className.replace(/\s*g-ava-(img|c\d)/g, '');
    if (a.t === 'img') { var im = new Image(); im.alt = ''; im.src = a.v; el.appendChild(im); el.className += ' g-ava-img'; }
    else { el.textContent = a.v; el.className += ' g-ava-c' + (Math.max(0, AVA_CH.indexOf(a.v)) % 4); }
  }
  // 照片：中间裁成正方形、缩成 160×160 的 jpeg（约 10–20 KB）
  function cropPhoto(file) {
    return new Promise(function (done, fail) {
      if (!file || !/^image\//.test(file.type)) { fail(new Error('请选一张图片（jpg、png、webp）')); return; }
      if (file.size > 15 * 1024 * 1024) { fail(new Error('图片太大了（超过 15 MB），换一张小一点的')); return; }
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var n = Math.min(im.naturalWidth, im.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 160;
        c.getContext('2d').drawImage(im, (im.naturalWidth - n) / 2, (im.naturalHeight - n) / 2, n, n, 0, 0, 160, 160);
        URL.revokeObjectURL(url); done(c.toDataURL('image/jpeg', 0.85));
      };
      im.onerror = function () { URL.revokeObjectURL(url); fail(new Error('这张图片读不出来，换一张试试')); };
      im.src = url;
    });
  }
  // 页面原本的深色按钮（名字审核是 #themeBtn，其他页是 #theme）：选单里的开关按它，各页自己的换色程序照跑
  function themeBtnOf() { return document.getElementById('theme') || document.getElementById('themeBtn'); }
  function isDark() { var b = themeBtnOf(); return b ? b.getAttribute('aria-pressed') === 'true' : document.documentElement.getAttribute('data-theme') === 'dark'; }
  function mountProfile(s) {
    var old = document.getElementById('gUser');
    if (!old || document.querySelector('.g-prof')) return;
    var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var ic = function (d) { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
    var w = document.createElement('div'); w.className = 'g-prof';
    w.innerHTML = '<button type="button" class="g-prof-btn" aria-haspopup="true" aria-expanded="false" aria-controls="gProfMenu" aria-label="个人选单"><span class="g-ava"></span><span class="g-prof-n"></span>' + ic('<path d="M7 10l5 5 5-5"/>') + '</button>' +
      '<div class="g-pm" id="gProfMenu" hidden>' +
        '<div class="g-pm-head"><span class="g-ava g-ava-lg"></span><div><b class="g-pm-n"></b><small>' + esc(s.id) + (s.staff ? '' : ' · ' + esc(s.name)) + '</small></div></div>' +
        '<button type="button" class="g-pm-i" data-pm="ava">' + ic('<circle cx="12" cy="9" r="3.5"/><path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5"/><path d="M17.5 3.5v4M15.5 5.5h4"/>') + '更换头像</button>' +
        (s.staff ? '' : '<button type="button" class="g-pm-i" data-pm="nick">' + ic('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>') + '修改显示名称</button>') +   // 自己的户口：名字固定，不能改成别人的
        (s.staff ? '<button type="button" class="g-pm-i" data-pm="pass">' + ic('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5"/>') + '修改密码</button>' : '') +   // 只有自己的户口：公司账号的密码不在这里改
        '<div class="g-pm-label">设置</div>' +
        '<button type="button" class="g-pm-i" data-pm="theme" role="switch" aria-checked="false">' + ic('<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>') + '深色模式<span class="g-sw" aria-hidden="true"></span></button>' +
        (s.role === 'cs' ? '<a class="g-pm-i" href="' + ROOT + 'cs/">' + ic('<path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5h-5v5H5a1 1 0 0 1-1-1z"/>') + '回到首页</a>' : '') +
        '<hr><button type="button" class="g-pm-i g-pm-out" data-pm="out">' + ic('<path d="M14 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10"/>') + '退出</button>' +
      '</div>';
    old.replaceWith(w);
    // 顶栏原本的深色、退出按钮收进选单（按钮留着但藏起来：页面自己的换色程序还要用）
    var tb = themeBtnOf(); if (tb && tb.closest('header')) tb.hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('header .g-logout'), function (b) { b.hidden = true; });
    var btn = w.querySelector('.g-prof-btn'), menu = w.querySelector('.g-pm'), sw = w.querySelector('[data-pm="theme"]');
    function paint() {
      var a = avatar(s), n = nick(s);
      Array.prototype.forEach.call(w.querySelectorAll('.g-ava'), function (el) { paintAva(el, a); });
      w.querySelector('.g-prof-n').textContent = n; w.querySelector('.g-pm-n').textContent = n;
      btn.setAttribute('title', n + '（' + s.id + '）');
    }
    function open(on) {
      menu.hidden = !on; btn.setAttribute('aria-expanded', String(on));
      if (on) { sw.setAttribute('aria-checked', String(isDark())); menu.querySelector('.g-pm-i').focus(); }
    }
    paint();
    btn.addEventListener('click', function () { open(menu.hidden); });
    document.addEventListener('click', function (e) { if (!menu.hidden && !w.contains(e.target)) open(false); });
    // 按到别的按钮（有的按钮会挡住 click 往上传）或 Tab 出去也关掉
    w.addEventListener('focusout', function (e) { if (!menu.hidden && e.relatedTarget && !w.contains(e.relatedTarget)) open(false); });
    w.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.hidden) { e.stopPropagation(); open(false); btn.focus(); }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !menu.hidden) {   // 上下键在选项之间移动
        var items = Array.prototype.slice.call(menu.querySelectorAll('.g-pm-i')), i = items.indexOf(document.activeElement);
        e.preventDefault(); items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
      }
    });
    window.addEventListener('storage', function (e) { if (e.key === avaKey(s) || e.key === NICK_KEY) paint(); });   // 别的分页换了头像
    menu.addEventListener('click', function (e) {
      var it = e.target.closest('[data-pm]'); if (!it) return;
      var k = it.getAttribute('data-pm');
      if (k === 'theme') {
        var b = themeBtnOf(), want = !isDark();   // 换色有过场时按钮状态晚一点才变：开关直接照要换成的显示
        if (b) b.click();
        else { theme(want ? 'dark' : 'light'); window.gSwap(function () { document.documentElement.setAttribute('data-theme', want ? 'dark' : 'light'); }, want); }
        sw.setAttribute('aria-checked', String(want));
        return;
      }
      open(false); btn.focus();   // 窗口关掉后焦点回到头像按钮
      if (k === 'out') { confirmLogout(); return; }
      if (k === 'nick') {
        input('显示名称', nick(s), { desc: '只改这台电脑上看到的名字（例如自己的名字），账号不变。留空就用回「' + s.name + '」。' }).then(function (v) {
          if (v == null) return;
          v = v.trim().slice(0, 20);
          if (!lsSet(NICK_KEY, v || null)) { say('这个浏览器不让存设定（可能是无痕模式），名字没有改到。'); return; }
          paint();
        });
        return;
      }
      if (k === 'ava') pickAvatar(s, paint);
      if (k === 'pass') changePass(s);
    });
  }
  // 客服自己改密码：云端会先核对现在的密码；改好后别的电脑会登出，这台照旧
  function changePass(s) {
    var d = document.createElement('dialog'), f = function (t, ac) { return '<label class="gn-desc" style="display:block;margin:0 0 10px">' + t + '<input type="password" class="gn-input" autocomplete="' + ac + '" required></label>'; };
    d.className = 'g-notice gn-sm'; d.setAttribute('aria-labelledby', 'gPwT');
    d.innerHTML = '<form method="dialog" class="gn-in"><button type="button" class="gn-x" aria-label="关闭">×</button>' +
      '<div class="gn-head"><div><h2 id="gPwT">修改密码</h2><p>新密码最少 6 个字</p></div></div><hr class="gn-rule">' +
      '<input type="text" autocomplete="username" hidden>' + f('现在的密码', 'current-password') + f('新密码', 'new-password') + f('再输入一次新密码', 'new-password') +
      '<p class="g-avaerr" role="alert" hidden></p>' +
      '<div class="gn-acts"><button type="submit" class="gn-ok"><span>改好</span></button><button type="button" class="gn-back"><span>取消</span></button></div></form>';
    document.body.appendChild(d);
    d.querySelector('[autocomplete=username]').value = s.id;   // 浏览器的密码管理员要知道是哪个账号
    var i = d.querySelectorAll('.gn-input'), err = d.querySelector('.g-avaerr'), go = d.querySelector('.gn-ok'), lost = false, end = function () {}, still = function () { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }, bad = function (t, el) { if (!d.open) { say(t, { title: '修改密码', tone: 'warn' }); return; }   // 送出后关了窗口：结果还是要讲
      err.textContent = t; err.hidden = false; go.disabled = false; end(); if (!still()) d.querySelector('.gn-in').animate([0, -9, 8, -6, 4, 0].map(function (x) { return { transform: 'translateX(' + x + 'px)' }; }), 420); if (el) { el.focus(); el.select(); } };
    d.querySelector('.gn-x').addEventListener('click', function () { d.close(); }); d.querySelector('.gn-back').addEventListener('click', function () { d.close(); });
    d.querySelector('form').addEventListener('submit', function (e) {
      e.preventDefault(); if (go.disabled) return; err.hidden = true;
      if (i[1].value.length < 6) return bad('新密码最少 6 个字', i[1]);
      if (i[1].value !== i[2].value) return bad('两次输入的新密码不一样', i[2]);
      go.disabled = true; end = gFx('load', go);
      within(cloudRest('rpc/hq_change_password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ p_old: i[0].value, p_new: i[1].value }) })).then(function (r) {
        if (!r || r.status === 401) return bad('登入过期了，密码没有改。请退出再登入一次');
        if (r.ok) { end(); d.close(); setTimeout(function () { say('以后用新密码登入。别的电脑最多 1 小时内会登出，要用新密码再登入一次。', { title: '密码改好了' }); }, gFx('pass', document.body).ms || 0); return; }
        return r.json().catch(function () { return {}; }).then(function (j) { j = /[\u4e00-\u9fff]/.test(j.message) ? j.message : ''; bad(/现在的密码/.test(j) && lost ? j + '。刚才断过线，可能已经改好了，请用新密码登入试试' : j || '没改成，请再试一次', /现在的密码/.test(j) ? i[0] : i[1]); });
      }).catch(function () { lost = true; bad('刚才断线了，不确定有没有改好。请先用新密码登入试试，不行就用原来的'); });
    });
    d.addEventListener('close', function () { d.remove(); });
    d.showModal(); i[0].focus();
  }
  // 换头像的窗口：八个预设字、上传照片、用回预设
  function pickAvatar(s, paint) {
    var cur = avatar(s);
    var d = document.createElement('dialog'); d.className = 'g-notice gn-sm g-avadlg'; d.setAttribute('aria-labelledby', 'gAvaT');
    d.innerHTML = '<form method="dialog" class="gn-in"><button type="button" class="gn-x" aria-label="关闭">×</button>' +
      '<div class="gn-head"><span class="g-ava g-ava-lg g-avaprev"></span><div><h2 id="gAvaT">更换头像</h2><p>选一个字，或者上传自己的照片（只存在这台电脑）</p></div></div><hr class="gn-rule">' +
      '<div class="g-avagrid" role="group" aria-label="预设头像">' + AVA_CH.map(function (c, i) { return '<button type="button" class="g-ava g-ava-c' + (i % 4) + '" data-ch="' + c + '" aria-pressed="' + (cur.t === 'ch' && !cur.dflt && cur.v === c) + '" aria-label="头像：' + c + '">' + c + '</button>'; }).join('') + '</div>' +
      '<p class="g-avaerr" role="alert" hidden></p>' +
      '<div class="gn-acts"><button type="button" class="gn-ok" data-up><span>上传照片</span></button><input type="file" accept="image/*" hidden>' +
        '<button type="button" class="gn-back" data-reset><span>用回预设</span></button></div></form>';
    document.body.appendChild(d);
    var prev = d.querySelector('.g-avaprev'), err = d.querySelector('.g-avaerr');
    paintAva(prev, cur);
    function save(a) {
      if (!lsSet(avaKey(s), a ? JSON.stringify(a) : null)) { err.textContent = '这个浏览器不让存设定（可能是无痕模式），头像没有换到。'; err.hidden = false; return; }
      paint(); d.close();
    }
    d.querySelector('.gn-x').addEventListener('click', function () { d.close(); });
    d.querySelector('.g-avagrid').addEventListener('click', function (e) { var b = e.target.closest('[data-ch]'); if (b) save({ t: 'ch', v: b.getAttribute('data-ch') }); });
    d.querySelector('[data-reset]').addEventListener('click', function () { save(null); });
    d.querySelector('[data-up]').addEventListener('click', function () { d.querySelector('input[type=file]').click(); });
    d.querySelector('input[type=file]').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0]; e.target.value = '';
      cropPhoto(f).then(function (url) { save({ t: 'img', v: url }); }, function (x) { err.textContent = x.message; err.hidden = false; });
    });
    d.addEventListener('close', function () { d.remove(); });
    d.showModal();
  }
  // ---------- 顶栏的分页切换（名字审核｜技术单｜文件整理） ----------
  // 金色那块从上一页的位置滑过来（前面的边先到、后面的边跟上，像水滴拉长），图标跟着画一遍；滑鼠移过去有一层淡金跟着走
  function navMove() {
    var KEY = 'hq-nav', ease = 'cubic-bezier(.3,.9,.3,1)';
    Array.prototype.forEach.call(document.querySelectorAll('.g-sysnav'), function (nav) {
      var as = Array.prototype.slice.call(nav.querySelectorAll('a')), cur = nav.querySelector('a[aria-current]'), ghost = document.createElement('i'), was = null;
      var draw = function (a, wait) {
        Array.prototype.forEach.call(a.querySelectorAll('svg *'), function (p, i) {
          if (!p.getTotalLength) return; var n = p.getTotalLength();
          p.animate([{ strokeDasharray: n + ' ' + n, strokeDashoffset: n }, { strokeDasharray: n + ' ' + n, strokeDashoffset: 0 }], { duration: 420, delay: (wait || 0) + i * 110, easing: 'ease-out', fill: 'backwards' });
        });
      };
      ghost.className = 'g-ghost'; ghost.setAttribute('aria-hidden', 'true'); nav.insertBefore(ghost, nav.firstChild); nav.classList.add('g-move');
      if (cur) { var pill = document.createElement('i'); pill.className = 'g-pill'; pill.setAttribute('aria-hidden', 'true'); cur.insertBefore(pill, cur.firstChild); }
      try { was = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
      var from = was && Date.now() - was.t < 20000 ? as[was.i] : null;
      if (cur && from !== cur && cur.offsetWidth) {
        var l = from ? from.offsetLeft - cur.offsetLeft : 0, r = from ? cur.offsetLeft + cur.offsetWidth - from.offsetLeft - from.offsetWidth : 0, wait = root.hasAttribute('data-vt') ? 420 : 60;
        var kf = !from ? [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ left: l + 'px', right: r + 'px' }, l < 0 ? { left: l * .55 + 'px', right: '0px', offset: .45 } : { left: '0px', right: r * .55 + 'px', offset: .45 }, { left: '0px', right: '0px' }];
        pill.animate(kf, { duration: 560, delay: wait, easing: ease, fill: 'backwards' });
        cur.animate([{ color: getComputedStyle(as.filter(function (a) { return a !== cur; })[0] || cur).color }, {}], { duration: 300, delay: wait + 120, fill: 'backwards' });
        draw(cur, wait + 200);
      }
      var mark = function () { if (cur) try { sessionStorage.setItem(KEY, JSON.stringify({ i: as.indexOf(cur), t: Date.now() })); } catch (e) {} };
      mark(); window.addEventListener('pagehide', mark);
      as.forEach(function (a) {
        a.addEventListener('pointerenter', function (e) {
          if (e.pointerType === 'touch') return;
          if (!nav.classList.contains('hov')) { ghost.style.transition = 'opacity .2s'; }   // 第一次出现：直接在那里淡入，不从别处飞来
          ghost.style.left = a.offsetLeft + 'px'; ghost.style.width = a.offsetWidth + 'px'; void ghost.offsetWidth; ghost.style.transition = '';
          nav.classList.toggle('hov', true); ghost.style.opacity = a === cur ? 0 : 1; draw(a);
        });
      });
      nav.addEventListener('pointerleave', function () { nav.classList.remove('hov'); ghost.style.opacity = 0; });
    });
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    // 那一条一读到就接手，不等整页读完：不然会先闪一下新位置，再跳回去滑
    if (document.readyState !== 'loading') navMove();
    else { var navOb = new MutationObserver(function () { var n = document.querySelector('.g-sysnav'); if (n && (n.nextSibling || document.readyState !== 'loading')) { navOb.disconnect(); navMove(); } }); navOb.observe(document, { childList: true, subtree: true }); }
  }
  // ---------- 换页转场（全站同一套） ----------
  // 按下去马上动：一片金、一片墨带着弧形的边流过来，中间浮出金色 logo；下一页在底下载入，好了就继续往同个方向流走。
  // 不用背景图，全部是纯色块在动（只动 transform / clip-path，不用等图、也不卡）；六种动作（FX）洗牌轮流，全部出过一轮才会再出现同一个
  // 不用浏览器内建的 @view-transition：它会停住旧画面、等新页面载完才动，大的页面会觉得卡。
  // 登入、退出用金光（跟登入过场接得上）；设了「减少动态」就直接换页。
  // 页面自己决定什么时候算好：<script data-ready="dom"> 等程序跑完，data-ready="某个class" 等 <html> 有那个 class；没写 = 画面读完就揭开
  var VT = 'hq-vt', COVER = 460, LIFT = 640, SOFT_OUT = 140, SOFT_IN = 280, SOFT_NAV = '.g-side,.g-sysnav,.tabbar', root = document.documentElement, vtKind = 'paper', vtTurned = false, vtTimer = 0, vtLeaving = false;
  var FX = ['up', 'side', 'drop', 'ribbon', 'door', 'slant'], vtF = 'up', vtBox = null, vtXY = null;
  // 洗好的牌放在这个分页里（跨页记得住），抽完再洗；新一轮的第一张不会跟上一张一样
  function vtDraw(name, all) {
    var key = VT + '-' + name, d = {};
    try { d = JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch (e) {}
    var left = (Array.isArray(d.left) ? d.left : []).filter(function (x) { return all.indexOf(x) >= 0; });
    if (!left.length) {
      left = all.slice();
      for (var i = left.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = left[i]; left[i] = left[j]; left[j] = x; }
      if (left[0] === d.last) left.push(left.shift());
    }
    var got = left.shift();
    try { sessionStorage.setItem(key, JSON.stringify({ left: left, last: got })); } catch (e) {}
    return got;
  }
  var vtRM = matchMedia('(prefers-reduced-motion: reduce)').matches;   // 载入时问一次：离开页面的那一刻再问不准
  function vtStill() { return vtRM; }
  function vtSet(s, k) {
    clearTimeout(vtTimer);
    if (!s) { ['data-vt', 'data-vt-k', 'data-vt-d', 'data-vt-f'].forEach(function (a) { root.removeAttribute(a); }); return; }
    root.setAttribute('data-vt-f', vtF);
    if (!vtBox) { vtBox = document.createElement('div'); vtBox.id = 'hqVt'; vtBox.setAttribute('aria-hidden', 'true'); vtBox.innerHTML = '<i></i><i></i><i></i><i></i><i></i>'; root.appendChild(vtBox); }
    if (k) root.setAttribute('data-vt-k', k);
    if (theme() === 'dark' && k !== 'bye') root.setAttribute('data-vt-d', '');
    root.setAttribute('data-vt', s);
  }
  function vtLift() { root.removeAttribute('data-soft'); vtSet('lift'); vtTimer = setTimeout(vtSet, LIFT + 40); }   // 幕布揭开时内容区一定要看得到
  function vtStyle() {
    // 每片色块停在盖满画面的位置；--a 是从哪里来，--b 是往哪里走
    var P = 'html[data-vt]', K = 'html[data-vt-k=paper]', st = document.createElement('style'), css = '', INK = '#0E1626', GOLD = '#D3AC63';
    var fx = function (f, n, box, a, b, bg, late) {   // late：晚多少毫秒进来
      var at = K + '[data-vt-f=' + f + ']', me = ' #hqVt i:nth-child(' + n + ')', out = bg === INK ? 0 : 80;   // 走的时候墨先走，金跟在后面
      if (f === 'ribbon') out = late;
      css += at + me + '{display:block;' + box + ';background:' + bg + ';--a:' + a + ';--b:' + b + '}' +
        at + '[data-vt=cover]' + me + '{animation-delay:' + late + 'ms;animation-duration:' + (COVER - 20 - late) + 'ms}' + at + '[data-vt=lift]' + me + '{animation-delay:' + out + 'ms;animation-duration:' + (LIFT - out) + 'ms}';
    };
    var wave = 'left:-10vw;top:-30vh;width:120vw;height:160vh;border-radius:50%/18%', tide = 'left:-30vw;top:-10vh;width:160vw;height:120vh;border-radius:18%/50%', big = 'left:calc(50vw - 100vmax);top:calc(50vh - 100vmax);width:200vmax;height:200vmax;border-radius:12%';
    [[1, GOLD, 0], [2, INK, 70]].forEach(function (x) {
      fx('up', x[0], wave, 'translateY(132vh)', 'translateY(-132vh)', x[1], x[2]);
      fx('side', x[0], tide, 'translateX(-132vw)', 'translateX(132vw)', x[1], x[2]);
      fx('slant', x[0], big, 'rotate(-24deg) translateX(-88%)', 'rotate(-24deg) translateX(88%)', x[1], x[2]);
      fx('drop', x[0], 'inset:0', 'none', 'none', x[1], x[2]);
      fx('door', x[0] * 2 - 1, 'left:-85vw;top:-10vh;width:160vw;height:120vh;border-radius:18%/50%', 'translateX(-78vw)', 'translateX(-78vw)', x[1], x[2]);
      fx('door', x[0] * 2, 'left:25vw;top:-10vh;width:160vw;height:120vh;border-radius:18%/50%', 'translateX(78vw)', 'translateX(78vw)', x[1], x[2]);
    });
    for (var i = 0; i < 5; i++) fx('ribbon', i + 1, 'left:' + i * 20 + 'vw;top:0;width:20.2vw;height:100vh;box-shadow:0 -12px 0 ' + GOLD + ',0 12px 0 ' + GOLD, 'translateY(104%)', 'translateY(-104%)', INK, i * 45);
    st.textContent =
      P + '::before,' + P + '::after{content:"";position:fixed;z-index:2147483646;pointer-events:none}' +
      '#hqVt{display:none;position:fixed;inset:0;overflow:hidden;z-index:2147483645}' + K + '[data-vt] #hqVt{display:block}#hqVt i{display:none;position:absolute}' + css +
      K + '[data-vt=cover] #hqVt i{animation-name:hqVtIn;animation-timing-function:cubic-bezier(.6,0,.2,1);animation-fill-mode:both}' +
      K + '[data-vt=lift] #hqVt{pointer-events:none}' + K + '[data-vt=lift] #hqVt i{animation-name:hqVtOut;animation-timing-function:cubic-bezier(.65,0,.25,1);animation-fill-mode:both}' +
      K + '[data-vt-f=drop][data-vt=cover] #hqVt i{animation-name:hqVtDrop}' + K + '[data-vt-f=drop][data-vt=lift] #hqVt i{animation-name:hqVtSip}' +
      'html:not([data-vt-k=paper])[data-vt]::before{inset:0;pointer-events:auto}' +
      'html[data-vt-k=gold]::before,html[data-vt-k=bye]::before{background:radial-gradient(circle at 50% 50%,#FFF6DD 0,#F7D58C 38%,#E2AE55 75%,#C98E3A 100%)}' +
      'html[data-vt-k=gold][data-vt-d]::before{background:radial-gradient(circle at 50% 50%,#4A3716 0,#241B10 40%,#0F1217 100%)}' +
      P + '::after{inset:0;margin:auto;width:110px;height:105px;background:url(' + ROOT + 'hq/brand/shuyi-logo-gold.png) center/contain no-repeat;filter:drop-shadow(0 4px 14px rgba(120,70,10,.3))}' +
      P + '[data-vt=cover]::after{animation:hqVtLogo 200ms ' + (COVER - 200) + 'ms ease-out both}' +
      P + '[data-vt=hold]::after{animation:hqVtBreath 1.8s .3s ease-in-out infinite}' +
      P + '[data-vt=lift]::after{animation:hqVtLogoOff 200ms ease-in both}' +
      'html:not([data-vt-k=paper])[data-vt=cover]::before{animation:hqVtFade ' + COVER + 'ms ease reverse both}' +
      'html:not([data-vt-k=paper])[data-vt=lift]::before{animation:hqVtFade ' + LIFT + 'ms ease both}' +
      '@keyframes hqVtIn{from{transform:var(--a)}}@keyframes hqVtOut{to{transform:var(--b)}}@keyframes hqVtFade{to{opacity:0}}' +
      '@keyframes hqVtDrop{from{clip-path:circle(0 at var(--x,50%) var(--y,50%))}to{clip-path:circle(142% at var(--x,50%) var(--y,50%))}}@keyframes hqVtSip{from{clip-path:circle(75%)}to{clip-path:circle(0)}}' +
      '@keyframes hqVtLogo{from{opacity:0;transform:scale(.86)}}@keyframes hqVtLogoOff{to{opacity:0;transform:scale(1.08)}}@keyframes hqVtBreath{50%{opacity:.6}}' +
      '@media print{' + P + '::before,' + P + '::after,#hqVt{display:none!important}}' +
      // 同一个模版里换页（左边导航、上面的系统按钮）：边栏、顶栏不动，只有内容区淡出淡入
      'html[data-soft=out] .g-topbg~*{opacity:0;transform:translateY(6px);transition:opacity ' + SOFT_OUT + 'ms ease,transform ' + SOFT_OUT + 'ms ease}' +
      'html[data-soft=in] .g-topbg~*{opacity:0;transform:translateY(10px);transition:none}' +
      'html[data-soft=show] .g-topbg~*{transition:opacity ' + SOFT_IN + 'ms ease,transform ' + SOFT_IN + 'ms cubic-bezier(.2,.8,.2,1)}';
    document.head.appendChild(st);
  }
  // 已经按了退出：不再问。auth.js 最先载入，这个排在各页自己的前面
  window.addEventListener('beforeunload', function (e) { if (window.hqBye) e.stopImmediatePropagation(); });
  // 这一页，加上门户里那几格（通知服务中心）；别的网站的格子读不到，跳过
  function wins(f) { f(window); Array.prototype.forEach.call(window.frames, function (w) { try { f(w); } catch (e) {} }); }
  function unsaved() { var ask = new Event('beforeunload', { cancelable: true }); wins(function (w) { w.dispatchEvent(ask); }); return ask.defaultPrevented; }
  // 换到站内另一页。o = { replace, kind: 'paper'（预设）| 'gold' | 'bye' }
  function turn(url, o) {
    o = o || {};
    if (vtLeaving) return;
    var go = function () { if (o.replace) location.replace(url); else location.href = url; };
    vtKind = o.kind || 'paper'; vtTurned = true;
    // 有没存的资料：页面会先问要不要离开，不能先盖住
    if (unsaved() || vtStill()) { go(); return; }
    if (root.getAttribute('data-vt') === 'hold') { go(); return; }   // 已经盖着（例如首页马上转走）
    if (vtKind === 'soft') {   // 同一个模版：不盖幕布，内容区淡出就换
      vtLeaving = true; root.setAttribute('data-soft', 'out');
      setTimeout(go, SOFT_OUT);
      vtTimer = setTimeout(function () { vtLeaving = false; vtTurned = false; root.removeAttribute('data-soft'); }, 10000);
      return;
    }
    vtLeaving = true; vtF = vtDraw('fx', FX);
    vtSet('cover', vtKind);
    if (vtXY) { vtBox.style.setProperty('--x', vtXY[0] + 'px'); vtBox.style.setProperty('--y', vtXY[1] + 'px'); }   // 墨滴从按下去的地方晕开
    setTimeout(go, COVER);
    vtTimer = setTimeout(function () { vtLeaving = false; vtTurned = false; vtLift(); }, 10000);   // 十秒还没换过去（网络断了）：揭开，让人能再按
  }
  // 哪些页是同一个模版（有顶栏）：按「上一页」「下一页」时，要知道回去的那一页是不是
  function vtTpl(set) {
    var key = VT + '-tpl', p = location.pathname, d = {};
    try { d = JSON.parse(sessionStorage.getItem(key) || '{}') || {}; if (set) { d[p] = set > 0; sessionStorage.setItem(key, JSON.stringify(d)); } } catch (e) {}
    return d[p] === true;
  }
  var topbar = function () { return !!document.querySelector('.g-topbg'); };
  var backSoft = function (m) { return !!(m && m.g) && vtTpl(); };   // 离开的那页和这一页都是同一个模版
  function softShow() {   // 内容区淡入；边栏、顶栏一直在
    root.setAttribute('data-soft', 'in');
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      root.setAttribute('data-soft', 'show');
      setTimeout(function () { if (root.getAttribute('data-soft') === 'show') root.removeAttribute('data-soft'); }, SOFT_IN + 60);
    }); });
  }
  function vtArrive() {
    var m = null, nav = (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
    try { m = JSON.parse(sessionStorage.getItem(VT) || 'null'); sessionStorage.removeItem(VT); } catch (e) {}
    vtStyle();
    if (!m || Date.now() - m.t > 15000 || vtStill() || nav.type === 'reload' || /[?&]bye=/.test(location.search)) return false;
    if (FX.indexOf(m.f) >= 0) vtF = m.f;
    var soft = m.k === 'soft' || (nav.type === 'back_forward' && backSoft(m));
    if (soft) root.setAttribute('data-soft', 'in'); else vtSet('hold', m.k);
    var ready = me.getAttribute('data-ready'), done = false;
    var lift = function () { if (done) return; done = true; if (vtLeaving) return; if (soft) { softShow(); return; } vtLift(); enter(); };
    var ok = function () { return !ready ? document.readyState !== 'loading' : ready === 'dom' ? vtDom : root.classList.contains(ready); }, vtDom = false;
    document.addEventListener('DOMContentLoaded', function () { vtDom = true; });
    var wait = setInterval(function () { if (ok() || done) { clearInterval(wait); setTimeout(lift, 60); } }, 30);
    setTimeout(lift, 6000);   // 再慢也不能一直盖着
    return true;
  }
  // 放在门户右边那一格里的页面（订购单提醒、通知服务中心）：转场、登入都交给外面那一页
  var framed = window.top !== window;
  // 按的是边栏 / 系统按钮，而且这一页是同一个模版（有顶栏）：换页只动内容区
  // 客服手册、商城教程（docs/）、审核总部首页是别的模版：照样用幕布
  function softLink(e, to) {   // to：真正要去的地方（非老板点 logo 会被改去 cs/）
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || !a.closest(SOFT_NAV) || !document.querySelector('.g-topbg')) return false;
    var p = new URL(to || a.href, location.href).pathname.slice(new URL(ROOT).pathname.length);
    return !!p && !/^(index\.html$|handbook\/|docs\/)/.test(p);
  }
  function vtInit() {
    if (framed) return false;
    var on = vtArrive();
    document.addEventListener('DOMContentLoaded', function () { vtTpl(topbar() ? 1 : -1); });
    window.addEventListener('pagehide', function () {
      var g = topbar();   // g：这页有顶栏。按「上一页」到同一个模版的页，那边只动内容区
      try { sessionStorage.setItem(VT, JSON.stringify({ t: Date.now(), k: vtKind, f: vtF, g: g })); } catch (e) {}
      // 按「上一页」回来时，画面是盖着的，再揭开。同一个模版、没按站内连结（浏览器的上一页）就不盖，免得闪一下幕布
      if (!vtStill() && vtKind !== 'soft' && (vtTurned || !g)) vtSet('hold', vtKind);
    });
    window.addEventListener('pageshow', function (e) {   // 从浏览器的暂存直接拿回来（上一页 / 下一页）
      if (!e.persisted) return;
      var m = null; try { m = JSON.parse(sessionStorage.getItem(VT) || 'null'); sessionStorage.removeItem(VT); } catch (x) {}
      clearTimeout(vtTimer); vtLeaving = false; vtKind = 'paper'; vtTurned = false;
      var fresh = m && Date.now() - m.t < 15000 && !vtStill();
      if (fresh && backSoft(m)) { vtSet(); softShow(); return; }
      root.removeAttribute('data-soft');
      if (fresh && !root.hasAttribute('data-vt')) vtSet('hold', 'paper');   // 从别的模版回来：照样幕布
      if (root.hasAttribute('data-vt')) vtLift();
    });
    var inside = function (e) {   // 这一下会不会换到站内另一页
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return null;
      var to = new URL(a.href, location.href);
      return to.href.indexOf(ROOT) === 0 && (to.pathname !== location.pathname || to.search !== location.search) && /(\/|\.html)$/.test(to.pathname) ? to : null;
    };
    document.addEventListener('pointerdown', function (e) {   // 按下去就先载，放开时已经在路上
      vtXY = [e.clientX, e.clientY];
      var to = e.button === 0 && inside(e); if (!to) return;
      var l = document.createElement('link'); l.rel = 'prefetch'; l.href = to.href.split('#')[0]; document.head.appendChild(l);
    });
    document.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var to = inside(e); if (!to) return;
      e.preventDefault(); turn(to.href, { kind: softLink(e) ? 'soft' : 'paper' });
    });
    return on;
  }
  // 同一页里换画面（门户的首页 / 知识中心、工单总览 / 设定…）：内容小小动一下，几种轮流
  var IN = {
    up: { opacity: 0, transform: 'translateY(18px)' }, left: { opacity: 0, transform: 'translateX(34px)' },
    right: { opacity: 0, transform: 'translateX(-34px)' }, zoom: { opacity: 0, transform: 'scale(.975)' }
  };
  function viewIn(el) {
    if (!el || !el.animate || vtStill()) return;
    el.animate([IN[vtDraw('in', Object.keys(IN))], { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  // 进入动画：刚打开页面时才播（gold.css 的 .g-enter），1.6 秒后拿掉，之后画面重画不会再播
  function enter() { root.classList.add('g-enter'); setTimeout(function () { root.classList.remove('g-enter'); }, 1600); }

  window.HQAuth = { isStaff: isStaff, staffLogin: staffLogin, turn: turn, turnAs: function (k) { vtKind = k; vtTurned = true; }, viewIn: viewIn, theme: theme, themeButton: themeButton, session: session, login: login, logout: logout, confirmLogout: confirmLogout, profile: function () { var s = session(); if (s) mountProfile(s); }, notice: notice, say: say, ask: ask, input: input, cloudLogin: cloudLogin, cloudGet: cloudGet, cloudRead: cloudRead, cloudRest: cloudRest, cloudAccess: cloudAccess, can: can, root: ROOT, hash: function (id, pass) { return sha256(SALT + String(id).toLowerCase() + ':' + pass); } };

  if (isHQ) { vtInit(); return; }
  // 其他页：没登入、或这个身份不能进 → 回首页
  var s = session();
  if (!s || !can(here(), s)) {
    var to = ROOT + (s ? '?denied=' : '?next=') + encodeURIComponent(here());
    // 在门户那一格里：整页回登入。上层是别的网站：读它的网址会报错，改成只转这一页，不能让画面留着
    if (framed) try { window.top.location.href; window.top.location.replace(to); return; } catch (e) {}
    location.replace(to);
    return;
  }
  // 只有老板能看办公室（首页）：其他人点「国内客服系统 / 审核总部」直接回自己的首页（国内：国内客服系统首页 cs/；海外：海外门户），不经过首页
  if (s.role !== 'boss') {
    document.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      var to = new URL(a.getAttribute('href'), location.href), home = new URL(ROOT).pathname;
      if (to.origin === location.origin && (to.pathname === home || to.pathname === home + 'index.html')) {
        var home = ROOT + (s.role === 'os' ? 'handbook/' : 'cs/');
        e.preventDefault(); turn(home, { kind: softLink(e, home) ? 'soft' : 'paper' });
      }
    }, true);
  }
  if (!vtInit()) enter();   // 有转场的，等幕布揭开才播进入动画
  // 顶栏右上角的个人选单（像手机软件）：头像 + 名字，点开有更换头像、显示名称、深色模式、退出
  // 头像、名字只存在这台电脑（localStorage），同一个账号几个人共用时各自的电脑可以不一样
  document.addEventListener('DOMContentLoaded', function () { mountProfile(s); });
  // 左下角小标签：回审核总部、目前身份
  if (noBadge) return;
  document.addEventListener('DOMContentLoaded', function () {
    var a = document.createElement('a');
    a.href = ROOT;
    a.textContent = '← 审核总部 · ' + s.name;
    a.setAttribute('style', 'position:fixed;left:12px;bottom:12px;z-index:2147483000;background:#1D2125;color:#fff;font:500 13px/1 "PingFang SC","Microsoft YaHei",sans-serif;padding:10px 14px;border-radius:999px;text-decoration:none;box-shadow:0 1px 4px rgba(0,0,0,.15);opacity:.92');
    document.body.appendChild(a);
  });
})();
