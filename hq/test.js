// 换页转场的考题（浏览器里跑）：node hq/test.js；ONLY=名称 只跑名字有这几个字的。云端全部挡掉，不碰真资料
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.webm': 'video/webm', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const sec = (id, title) => ({ id, num: '', title, intro: '假', blocks: [] });
const gz = zlib.gzipSync(JSON.stringify({ CS: { announcements: [], quicklinks: [], tasks: [], fx: [{ c: 'USD', n: '美金', r: 1 }], leadRegions: [{ id: 'my', n: '马', ship: [1, 2] }], leadTools: [{ id: 'mzys', n: '名', min: 1, max: 2, cfg: 1 }], week: [], modules: [{ id: 'm1', num: '01', title: '假', icon: 'truck', group: '业务', sections: [sec('hq-qam', '会员常问')] }] }, tools: {} })).toString('base64');
let bad = 0;
const tkm = async (p, s) => { await p.locator('#tkMore').click(); await p.locator('#tkMenu ' + s).click(); };   // 工单操作都收在「⋯」里
const ok = (name, pass, got) => { if (!pass) bad++; console.log((pass ? '✓ ' : '✗ ') + name + (pass ? '' : '  → ' + JSON.stringify(got))); };

(async () => {
  let slow = 0, made = new Date(Date.now() - 864e5).toUTCString();
  const srv = http.createServer((q, r) => {
    let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith(path.sep)) p += 'index.html';
    if (!p.startsWith(ROOT + path.sep)) { r.writeHead(403); return r.end(); }
    fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); return r.end(); } setTimeout(() => { r.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Last-Modified': made, 'Cache-Control': 'max-age=600' }); r.end(b); }, p.endsWith('.html') ? slow : 0); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch({ env: Object.assign({}, process.env, { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' }) });
  const mine = new (require('async_hooks').AsyncLocalStorage)();   // 这一题开过的网页，考完一起关：一直开着，测试机后面会越来越慢
  const open = async (url, id = 'shuyics', o = {}) => {
    const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: o.still ? 'reduce' : 'no-preference' }); mine.getStore().push(c);
    await c.addInitScript(({ id, dark }) => {
      sessionStorage.setItem('mail-intro', '1');   // 邮件工单的开场片不播：会盖住画面最多 3 秒，考题点不到
      if (!localStorage.getItem('t-in')) { localStorage.setItem('t-in', '1'); localStorage.setItem('hq-session', JSON.stringify({ id, exp: Date.now() + 9e6 })); localStorage.setItem('hq-theme', dark ? 'dark' : 'light'); }
      localStorage.setItem('sb-xmtljgxdzhrptsazklls-auth-token', JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: Date.now() / 1000 + 1e6 }));
      // 记下每一页的转场经过，跨页留着
      const log = (s) => { const a = JSON.parse(sessionStorage.getItem('t-log') || '[]'); a.push(location.pathname + ' ' + s); sessionStorage.setItem('t-log', JSON.stringify(a)); };
      new MutationObserver(() => { const s = document.documentElement.getAttribute('data-vt'); if (s !== window.tLast) { window.tLast = s; log(s ? s + ':' + document.documentElement.getAttribute('data-vt-k') : 'end'); } }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-vt'] });
    }, { id, dark: o.dark });
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'Content-Range', 'content-range': '*/0' };
    await c.route(u => u.hostname !== '127.0.0.1', r => r.fulfill({ status: 200, headers: h, json: /cs_docs/.test(r.request().url()) ? [{ data: { v: 1, gz } }] : [] }));
    const p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.goto(base + url); await p.waitForTimeout(700); await p.evaluate(() => sessionStorage.removeItem('t-log'));
    return p;
  };
  const vt = (p) => p.evaluate(() => document.documentElement.getAttribute('data-vt'));
  const log = (p) => p.evaluate(() => JSON.parse(sessionStorage.getItem('t-log') || '[]'));
  const done = (p, to) => p.waitForFunction((to) => location.pathname.endsWith(to) && !document.documentElement.hasAttribute('data-vt') && document.readyState === 'complete', to, { timeout: 15000 });
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const full = (from, to, k = 'paper') => ['/' + from + ' cover:' + k, '/' + from + ' hold:' + k, '/' + to + ' hold:' + k, '/' + to + ' lift:' + k, '/' + to + ' end'];
  // 等到那一格的底刚好贴着画面底（机器忙时动画慢），太久没到就照实回报
  const toNotice = p => p.evaluate(() => { location.hash = '#notice'; });
  const fit = async (p, y) => { const l = p.locator('iframe[title="订购单提醒"]'); let b; for (let i = 0; i < 50; i++) { b = await l.boundingBox(); if (Math.abs(b.y + b.height - 900) < 2 && b.y > y) break; await p.waitForTimeout(100); } return b; };
  // 等淡入动画播完再按：还在移动时按，按钮会从滑鼠下面滑走
  const still = p => p.waitForFunction(() => { const m = document.querySelector('main'); return m && !m.getAnimations({ subtree: true }).some(a => a.playState === 'running' && a.effect.getTiming().iterations === 1); });
  const cases = [];
  const test = (name, fn) => cases.push([name, fn]);

  test('邮件工单 ⇄ 海外门户', async () => {
    const p = await open('handbook/mail/');
    await p.locator('a.back, a', { hasText: '海外门户' }).first().click(); await p.locator('dialog.g-notice[open] .gn-ok').click(); await p.waitForTimeout(60);
    await p.waitForFunction(() => document.documentElement.getAttribute('data-vt') === 'cover', null, { timeout: 400, polling: 10 }).catch(() => {}); ok('按「海外门户」、确定后马上有幕布', await vt(p) === 'cover', await vt(p));
    await done(p, '/handbook/'); let v = await log(p); ok('邮件工单 → 海外门户：盖上、换页、揭开', eq(v.filter(x => !/hold:paper$/.test(x) || true), full('handbook/mail/', 'handbook/')), v);
    await p.evaluate(() => sessionStorage.removeItem('t-log'));
    await p.locator('.os-side .os-fn', { hasText: '邮件工单' }).click(); await done(p, '/handbook/mail/'); v = await log(p); ok('海外门户 → 邮件工单', eq(v, full('handbook/', 'handbook/mail/')), v);
    await p.goBack(); await done(p, '/handbook/'); ok('按上一页：画面正常、没有卡在幕布', await p.locator('.hd-hero').isVisible());
    await p.reload(); await p.waitForTimeout(300); ok('重新整理不播转场', !(await vt(p)));
    ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('多种转场', async () => {
    const p = await open('handbook/'), fx = [], pic = []; p.on('request', r => { if (/assets\/img\/vt-/.test(r.url())) pic.push(r.url()); });
    for (let i = 0; i < 7; i++) {
      const to = i % 2 ? 'handbook/' : 'handbook/mail/'; await p.evaluate(u => HQAuth.turn(u), base + to);
      const g = () => p.evaluate(() => document.documentElement.getAttribute('data-vt-f'));
      const a = await g(); fx.push(a);
      await p.waitForURL(base + to); await p.waitForFunction(() => document.documentElement.hasAttribute('data-vt-f') || document.readyState === 'complete'); const b = await g(); if (b) ok('第 ' + (i + 1) + ' 次：下一页接着同一种动作', a === b, [a, b]);
      await done(p, '/' + to);
    }
    ok('前六次是六种不同的动作', new Set(fx.slice(0, 6)).size === 6, fx); ok('不会连续两次一样', fx.every((x, i) => x !== fx[i - 1]), fx); ok('不用背景图', !pic.length, pic);
    // 每一种停住时都要盖满画面：漏一条缝就会看到下一页载到一半（横、直、很宽的画面都试）
    for (const [w, h] of [[1440, 900], [390, 844], [2560, 900]]) {
      await p.setViewportSize({ width: w, height: h });
      const bad = await p.evaluate(() => { const d = document.documentElement, out = [], ink = 'rgb(14, 22, 38)'; d.setAttribute('data-vt-k', 'paper'); d.setAttribute('data-vt', 'hold');
        for (const f of ['up', 'side', 'drop', 'ribbon', 'door', 'slant']) { d.setAttribute('data-vt-f', f);
          for (let x = 0; x <= 20; x++) for (let y = 0; y <= 20; y++) { const e = document.elementFromPoint(Math.min(innerWidth - 1, x * innerWidth / 20), Math.min(innerHeight - 1, y * innerHeight / 20)); if (!e || !e.closest('#hqVt') || getComputedStyle(e).backgroundColor !== ink) out.push([f, x, y]); } }
        ['data-vt', 'data-vt-k', 'data-vt-f'].forEach(a => d.removeAttribute(a)); return out.slice(0, 5); });
      ok('盖住时没有缝 ' + w + '×' + h, !bad.length, bad);
    }
    const q = await open('cs/', 'dongfangcs'); await q.mouse.click(700, 330); await q.evaluate(u => HQAuth.turn(u), base + 'guide/');
    ok('墨滴从按下去的地方晕开', await q.evaluate(() => document.getElementById('hqVt').style.getPropertyValue('--x')) === '700px');
  });
  test('左栏收合（邮件工单、国内各页）', async () => {
    const pages = [['handbook/mail/', 'shuyics', '#nav', '.nav a.it >> nth=1'], ...['cs', 'name', 'tech', 'pack', 'overdue', 'manual', 'repair', 'wuxing'].map(x => [x + '/', 'dongfangcs', '.g-side', '.g-side .g-sys >> nth=1'])];
    for (const [url, id, side, item] of pages) {
      const p = await open(url, id), w = () => p.locator(side).evaluate(e => Math.round(e.getBoundingClientRect().width)), btn = p.locator('.side-fold'), wide = await w(), to = async n => { for (let k = 0; k < 40 && await w() !== n; k++) await p.waitForTimeout(100); return await w() === n; };   // 机器忙时动画慢，等到为止
      ok(url + ' 预设展开、按钮叫收合左栏', wide >= 240 && (await btn.innerText()).trim() === '收合左栏', wide);
      const names = await p.locator(side + ' a').evaluateAll(a => a.map(x => x.textContent.trim()));
      await btn.click(); const small = await to(76), box = await p.locator(item).boundingBox();
      ok(url + ' 收起剩 76', small && box.x >= 0 && box.x + box.width <= 76, [await w(), box]);
      ok(url + ' 功能一个没少', eq(names, await p.locator(side + ' a').evaluateAll(a => a.map(x => x.textContent.trim()))));
      ok(url + ' 画面没有左右卷动', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await p.locator(item).hover(); await p.waitForTimeout(550); const tip = await p.locator('.os-drip').evaluate(e => [e.classList.contains('on'), e.querySelector('span').textContent]);
      ok(url + ' 指到图标流出名称', tip[0] && tip[1].length > 1 && !/\d/.test(tip[1]), tip);
      await p.reload(); await p.waitForTimeout(300); ok(url + ' 重开还是收起', await w() === 76);
      await btn.click(); ok(url + ' 再按展开', await to(wide)); await p.locator(item).hover(); ok(url + ' 展开时不出现名称牌', !(await p.locator('.os-drip').evaluate(e => e.classList.contains('on'))));
      await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(150); ok(url + ' 手机没有收合按钮', !(await btn.isVisible()));
      ok(url + ' 没有程序错误', !p.errs.length, p.errs); await p.context().close();
    }
    const p = await open('cs/', 'dongfangcs'); await p.locator('.side-fold').click(); await p.locator('.g-side a', { hasText: '技术单' }).first().click(); await done(p, '/tech/');
    ok('收起后换页还是收起', await p.locator('.g-side').evaluate(e => e.getBoundingClientRect().width) === 76); ok('技术单左栏重画后按钮还在', await p.locator('.side-fold').count() === 1);
  });
  test('工单三栏', async () => {
    const p = await open('handbook/mail/'), now = Date.now(), iso = h => new Date(now - h * 36e5).toISOString(), J = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'Content-Range', 'content-range': '0-29/30' };
    const T = [...Array(30)].map((_, i) => ({ id: 201 + i, thread_id: 't' + i, subject: '假主旨' + i, counterpart: 'fake' + i + '@example.com', counterpart_name: '假学员' + i, status: 'new', category: '订单查询', assignee: '假甲', priority: 'medium', source: 'email', created_at: iso(i + 1), updated_at: iso(i), last_msg_at: iso(i), unread: i === 2 }));
    const M = [...Array(12)].map((_, i) => ({ id: i + 1, direction: i % 2 ? 'out' : 'in', from_addr: 'fake0@example.com', to_addr: 'x@example.com', body: '假内容第' + i + '封\n\n一\n\n二\n\n三', sent_at: iso(50 - i), files: 0 })), sent = [];
    await p.context().route(u => /\/rest\/v1\//.test(u.pathname), r => {
      const u = decodeURIComponent(r.request().url()), id = +(u.match(/[?&]id=eq\.(\d+)/) || [])[1]; let j = [];
      if (/mail_reply_send/.test(u)) { sent.push(r.request().postDataJSON()); j = 1; } else if (/mail_tickets\?/.test(u)) j = id ? T.filter(x => x.id === id) : T; else if (/mail_messages\?/.test(u)) j = M; else if (/mail_templates\?/.test(u)) j = [{ id: 1, title: '假模版', kind: 'reply', active: true, body: '请补 [订单编号]' }]; else if (/mail_agents\?/.test(u)) j = [{ id: 1, name: '假甲', active: true }];
      r.fulfill({ status: 200, headers: J, json: j });
    });
    await p.goto(base + 'handbook/mail/#t/201'); await p.reload(); await p.locator('.msgs .msg, .msgs > *').nth(5).waitFor(); await p.waitForTimeout(500);
    await p.locator('button', { hasText: '知道了' }).click({ timeout: 3000 }).catch(() => {});   // 假工单会跳出原本就有的逾期提醒
    const inView = s => p.locator(s).evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1 && r.width > 0; });
    ok('左边列表看得到、这张有标出来', await p.locator('#tl a').count() === 30 && await p.locator('#tl a[aria-current]').getAttribute('href') === '#t/201');
    ok('回信框和寄出按钮不用往下卷', await inView('#reply') && await inView('#send') && await inView('.tk-list'));
    ok('对话停在最新一封', await p.locator('#msgs').evaluate(e => e.scrollHeight > e.clientHeight && e.scrollHeight - e.scrollTop - e.clientHeight < 3));
    ok('整页不会卷', await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth));
    await p.fill('#reply', '写到一半'); await p.setInputFiles('#rFile', { name: '假.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    await p.locator('#tl a[href="#t/203"]').click(); await p.waitForFunction(() => document.querySelector('#tl a[aria-current]').getAttribute('href') === '#t/203'); await p.waitForTimeout(400);
    ok('换工单：回信框是空的，不会把 A 的字寄给 B', await p.$eval('#reply', e => e.value) === ''); ok('列表标出有草稿', /有草稿/.test(await p.locator('#tl a[href="#t/201"]').innerText()));
    await p.locator('#tl a[href="#t/201"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === '写到一半', null, { timeout: 5000 }).catch(() => {}); ok('切回来字还在', await p.$eval('#reply', e => e.value) === '写到一半');
    // 改 A 没成功、但已经切到 B：A 的草稿不能跑进 B
    let slow = null; await p.context().route(u => /mail_tickets/.test(u.pathname), async r => { if (r.request().method() !== 'PATCH') return r.fallback(); await new Promise(k => slow = k); r.fulfill({ status: 500, headers: J, json: { message: '假故障' } }); });
    await p.selectOption('#tkPri', 'high'); await p.locator('#tl a[href="#t/203"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === ''); slow(); await p.locator('dialog[open], .toast, [role=alert]').first().waitFor({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(500);
    ok('A 改不成时已经切到 B：回信框还是 B 的', await p.$eval('#reply', e => e.value) === '' && /0203$/.test((await p.locator('#tkNo').innerText()).trim()), await p.locator('#tkNo').innerText());
    await p.locator('dialog[open] button').first().click({ timeout: 1000 }).catch(() => {});
    await p.selectOption('#meSel', '假甲'); await p.fill('#reply', '给 203 的'); await p.locator('#send').click(); await p.waitForFunction(() => document.getElementById('reply').value === ''); ok('寄到对的工单', sent.length === 1 && sent[0].p_ticket === 203 && sent[0].p_body === '给 203 的' && !sent[0].p_files.length, sent);
    await p.locator('#tl a[href="#t/201"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === '写到一半'); ok('A 的草稿和附件还在', await p.locator('#rFiles button').count() === 1);
    // 寄出中接着写：寄好后只清掉寄出的那段
    let go = null; await p.context().route(u => /mail_reply_send/.test(u.pathname), async r => { if (r.request().method() !== 'POST') return r.fallback(); await new Promise(k => go = k); r.fulfill({ status: 200, headers: J, json: 2 }); });
    await p.fill('#reply', '第一封'); await p.locator('#send').click(); while (!go) await p.waitForTimeout(30);
    await p.fill('#reply', '第一封\n第二封'); await p.setInputFiles('#rFile', { name: '后来加的.txt', mimeType: 'text/plain', buffer: Buffer.from('y') }); go(); await p.waitForFunction(() => document.getElementById('reply').value === '第二封', null, { timeout: 5000 }).catch(() => {});
    ok('寄出中接着写的字和附件不会不见', await p.$eval('#reply', e => e.value) === '第二封' && /后来加的/.test(await p.locator('#rFiles').innerText()) && !/假\.txt/.test(await p.locator('#rFiles').innerText()), [await p.$eval('#reply', e => e.value), await p.locator('#rFiles').innerText()]);
    // 寄出中套了模版：寄好后 [ ] 没换掉还是要挡
    go = null; await p.fill('#reply', '甲'); await p.locator('#send').click(); while (!go) await p.waitForTimeout(30);
    await p.selectOption('#tpl', '1'); await p.locator('dialog[open] button', { hasText: '换成模版' }).first().click(); await p.waitForFunction(() => /订单编号/.test(document.getElementById('reply').value)); let again = go; go = null; again(); await p.waitForFunction(() => !document.getElementById('send').disabled);
    await p.locator('#send').click(); await p.waitForTimeout(400); ok('寄出中套的模版没填好，不会寄出去', go === null && /还没换成真的内容/.test(await p.locator('dialog[open]').innerText())); await p.locator('dialog[open] button').last().click(); await p.locator('dialog[open]').waitFor({ state: 'detached' }).catch(() => {});
    // 往上翻旧信时来了新信：先提示，不直接算已读
    let reads = 0; await p.context().route(u => /mail_tickets/.test(u.pathname), r => { if (r.request().method() === 'PATCH' && /"unread":false/.test(r.request().postData())) reads++; return r.fallback(); });
    await p.locator('#msgs').evaluate(e => { e.scrollTop = 0; }); await p.waitForTimeout(100); M.push({ id: 99, direction: 'in', from_addr: 'fake0@example.com', to_addr: 'x@example.com', body: '最新一封', sent_at: new Date().toISOString(), files: 0 }); T[0].unread = true; T[0].last_at = T[0].updated_at = new Date().toISOString();
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.locator('#newMail').waitFor({ timeout: 5000 }); ok('有新信先提示、没拉走、没标已读', reads === 0 && await p.locator('#msgs').evaluate(e => e.scrollTop) < 5);
    await p.locator('#newMail').click(); await p.locator('#newMail').waitFor({ state: 'hidden' }); await p.waitForTimeout(150); ok('看到了才标已读', reads === 1, reads);
    await p.fill('#tlQ', '假学员7'); await p.waitForTimeout(200); ok('列表里可以找', await p.locator('#tl a').count() === 1); await p.fill('#tlQ', '');
    await p.locator('.side-fold').click(); await p.waitForTimeout(400); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    ok('没有提醒服务中心的入口', !/提醒服务中心/.test(await p.locator('body').innerText()));
    for (const [w, h, list] of [[1280, 720, true], [1101, 700, false], [1000, 700, false], [390, 844, false]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(250); const o = await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, getComputedStyle(document.querySelector('.tk-list')).display !== 'none', document.getElementById('msgs').clientHeight, document.getElementById('back2').offsetWidth > 0]); ok('画面 ' + w + '：没有左右卷动、对话看得到' + (list ? '、有列表' : '、没列表时有返回'), o[0] && o[1] === list && o[2] > 150 && (list || o[3]), o); }
    await p.evaluate(() => location.hash = '#all'); await p.waitForTimeout(400); ok('回到列表页照旧', await p.evaluate(() => !document.body.classList.contains('tkv')));
    ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('工单里封锁、解封寄件人', async () => {
    const p = await open('handbook/mail/'), J = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'Content-Range', 'content-range': '0-1/2' }, iso = new Date().toISOString();
    const T = ['ads@spam.example', 'ok@good.example'].map((c, i) => ({ id: 201 + i, thread_id: 't' + i, subject: '假' + i, counterpart: c, counterpart_name: '假' + i, status: 'closed', priority: 'medium', source: 'email', created_at: iso, updated_at: iso, last_at: iso }));
    let BL = [{ id: 7, pattern: 'ads@spam.example', note: '', agent: '假客服', created_at: iso }], down = false;
    await p.context().route(u => /\/rest\/v1\//.test(u.pathname), r => {
      const u = decodeURIComponent(r.request().url()), m = r.request().method(), id = +(u.match(/[?&]id=eq\.(\d+)/) || [])[1]; let j = [];
      if (/mail_block_add/.test(u)) { BL.push({ id: 8, pattern: r.request().postDataJSON().p_pattern, note: '', agent: null, created_at: iso }); j = 0; }
      else if (/mail_blocked/.test(u)) { if (down && m === 'GET') return r.fulfill({ status: 500, headers: J, json: { message: '坏了' } }); if (m === 'DELETE') { j = BL.filter(b => b.id === id); BL = BL.filter(b => b.id !== id); } else j = BL; }
      else if (/prev_id=eq/.test(u)) j = []; else if (/mail_tickets\?/.test(u)) j = id ? T.filter(x => x.id === id) : T;
      r.fulfill({ status: 200, headers: J, json: j });
    });
    const see = s => p.locator(s).isVisible(), hit = t => p.locator('dialog[open] button', { hasText: t }).first().click();
    await p.goto(base + 'handbook/mail/#t/201'); await p.reload(); await p.locator('#tkBlocked').waitFor();
    ok('已封锁：说已封锁、可以解封，不再叫人封锁', /已封锁这个寄件人/.test(await p.locator('#tkBlocked').innerText()) && !(await p.locator('#tkBlock:not([hidden])').count())); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
    ok('已封锁不能回信', !(await see('#reply')) && !(await see('#send')) && await see('.lock'));
    ok('状态固定已关闭、不能换', await p.locator('#tkStatus').isDisabled() && await p.locator('#tkStatus').inputValue() === 'closed');
    ok('有水印、不挡点选', await p.locator('.conv').evaluate(e => { const c = getComputedStyle(e, '::after'); return /已封锁/.test(c.content) && c.pointerEvents === 'none'; })); ok('左边列表标已封锁', await p.locator('#tl .blk').count() === 1);
    ok('内部备注照样可以写', await see('#ntNew')); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '2.png') });
    await p.locator('.lock [data-tkunblock]').click(); await hit('解除'); await p.locator('#tkBlock:not([hidden])').waitFor({ state: 'attached' }); ok('解封后可以换状态', await p.locator('#tkStatus').isEnabled()); ok('解封后水印拿掉；还是已关闭，改回处理中才能回信', !BL.length && !(await see('#tkBlocked')) && await see('#undo') && !(await see('#reply')) && await p.locator('.blocked').count() === 0);
    await tkm(p, '#tkBlock'); await hit('封锁'); await p.locator('#tkBlocked').waitFor(); ok('封锁后马上变成已封锁', BL.length === 1 && !(await p.locator('#tkBlock:not([hidden])').count()));
    const keep = BL; BL = []; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.locator('#tkBlock:not([hidden])').waitFor({ state: 'attached', timeout: 5000 }); ok('同事解封后，开着的工单跟着变', await see('#undo') && !(await see('#tkBlocked')));
    BL = keep; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.locator('#tkBlocked').waitFor({ timeout: 5000 }); ok('同事封锁后，开着的工单跟着变', !(await see('#undo')) && await see('.lock'));
    await p.evaluate(() => location.hash = '#t/202'); await p.locator('#tkBlock:not([hidden])').waitFor({ state: 'attached' }); ok('别的寄件人照旧可以封锁', !(await see('#tkBlocked')));
    BL = [{ id: 9, pattern: '@good.example', note: '', agent: null, created_at: iso }]; await p.reload(); await p.locator('#tkBlocked').waitFor(); ok('整个网域封锁的讲清楚', /整个网域 @good\.example/.test(await p.locator('#tkBlocked').innerText()));
    BL = keep; await p.evaluate(() => location.hash = '#all'); await p.locator('#list input[type=checkbox], tbody input[type=checkbox]').first().waitFor(); for (const c of await p.locator('tbody input[type=checkbox]:visible').all()) await c.check(); let ids = ''; p.on('request', r => { if (r.method() === 'PATCH') ids = decodeURIComponent(r.url()); });
    await p.selectOption('#bStatus', 'doing'); ok('批量改状态：说有一张已封锁不会改', /1 张的寄件人已封锁/.test(await p.locator('dialog[open]').innerText())); await hit('修改'); await p.waitForTimeout(300); ok('只改没封锁的那张', /in\.\(202\)/.test(ids), ids);
    await p.evaluate(() => location.hash = '#t/202'); await p.waitForTimeout(200);
    down = true; await p.reload(); await p.locator('#tkBlock:not([hidden])').waitFor({ state: 'attached' }); ok('名单读不到：不会乱说已封锁', !(await see('#tkBlocked'))); ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('订购单提醒、未提交订单提醒在门户里面', async () => {
    const p = await open('handbook/'), nav = t => p.locator('.os-side .os-fn', { hasText: t });
    await nav('提醒服务中心').click(); const f = p.frameLocator('iframe[title="订购单提醒"]'); await f.locator('h1').waitFor();
    ok('左边选单还在、选中的是提醒服务中心', await nav('首页').isVisible() && await nav('提醒服务中心').getAttribute('aria-current') === 'page' && /handbook\/#orders$/.test(p.url()), p.url());
    ok('里面没有第二条顶栏，按钮在', !(await f.locator('.back').isVisible()) && await f.locator('label[for=file]').isVisible());
    const box = await fit(p, 0); ok('那一格刚好填满，外面不用再卷', Math.abs(box.y + box.height - 900) < 2 && await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), [box, await p.evaluate(() => document.documentElement.scrollHeight)]);
    await p.evaluate(() => { document.querySelector('main').previousElementSibling.style.paddingBottom = '40px'; }); const b2 = await fit(p, box.y + 10); ok('顶栏变高，那一格跟着变矮', Math.abs(b2.y + b2.height - 900) < 2 && b2.y > box.y + 10, [box, b2]);
    if (process.env.SHOT) { await p.waitForTimeout(600); await p.screenshot({ path: process.env.SHOT.replace('.png', '-orders.png') }); }
    await p.frames().find(x => /orders\/$/.test(x.url())).evaluate(() => { window.keep = 1; });
    await toNotice(p); await p.frameLocator('iframe[title="未提交订单提醒"]').locator('#subj').waitFor(); if (process.env.SHOT) { await p.waitForTimeout(600); await p.screenshot({ path: process.env.SHOT.replace('.png', '-notice.png') }); }
    const g = p.frameLocator('iframe[title="未提交订单提醒"]'), tab = (x, s) => x.locator('.in-tabs a', { hasText: s }); ok('两页同一个标题、各亮自己那格、左栏还是亮着', await f.locator('h1').textContent() === '提醒服务中心' && await g.locator('h1').innerText() === '提醒服务中心' && await tab(g, '未提交订单提醒').getAttribute('aria-current') === 'page' && !(await tab(g, '订购单提醒').getAttribute('aria-current')) && await nav('提醒服务中心').getAttribute('aria-current') === 'page');
    const ff = x => x.locator('body').evaluate(b => { const n = e => getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, ''), s = {}; b.querySelectorAll('*').forEach(e => { if ([...e.childNodes].some(t => t.nodeType === 3 && t.data.trim()) && !/^(SCRIPT|STYLE)$/.test(e.tagName)) s[n(e)] = 1; }); return { all: Object.keys(s).sort(), h1: n(b.querySelector('h1')), body: n(b), btn: [...b.querySelectorAll('.btn.primary,.btn.pri')].map(n) }; });
    for (const x of [f, g]) { const w = x.locator('body'), ask = w.evaluate(() => { HQAuth.ask('假内容', { title: '假标题', ok: '寄出', cancel: '取消' }); }); await ask; await x.locator('.gn-acts button').first().waitFor({ state: 'attached' }); const d = await w.evaluate(() => { const n = e => getComputedStyle(e).fontFamily; return [n(document.querySelector('.gn-head h2')), ...[...document.querySelectorAll('.gn-acts button')].map(n)].map(z => /^"?Noto Serif/.test(z) ? '宋' : /^"?Noto Sans/.test(z) ? '黑' : z); }); ok('确认框：标题宋体、按钮黑体', d[0] === '宋' && d.length > 2 && d.slice(1).every(z => z === '黑'), d); await x.locator('.gn-acts button').last().evaluate(e => e.click()); await x.locator('.gn-acts').waitFor({ state: 'detached' }); }   // 有一页藏在后面，所以只看有没有、不看得不看得见
    ok('设置视窗：标题宋体', /^"?Noto Serif/.test(await g.locator('#set-h').evaluate(e => getComputedStyle(e).fontFamily)));
    const fo = await ff(f), fn = await ff(g), main = await p.evaluate(() => getComputedStyle(document.body).fontFamily.split(',')[0].replace(/["']/g, '')); ok('两页字体统一：只有宋体标题和黑体内文、跟门户同一套', eq(fo.all, ['Noto Sans SC Variable', 'Noto Serif SC Web']) && eq(fn.all, fo.all) && fo.h1 === 'Noto Serif SC Web' && fn.h1 === fo.h1 && fo.body === main && fn.body === main && [...fo.btn, ...fn.btn].every(x => x === main), [fo, fn, main]);
    await g.locator('#subj').fill('假主旨'); await tab(g, '订购单提醒').click(); await tab(f, '订购单提醒').waitFor(); ok('按分页换过去：同一页、没有重新载入', /#orders$/.test(p.url()) && await p.frames().find(x => /orders\/$/.test(x.url())).evaluate(() => window.keep === 1), p.url());
    await tab(f, '未提交订单提醒').click(); await g.locator('#subj').waitFor(); ok('换回来：写的字还在', /#notice$/.test(p.url()) && await g.locator('#subj').inputValue() === '假主旨'); await g.locator('#subj').fill('');
    await nav('首页').click(); await p.locator('.hd-hero').waitFor(); ok('回首页：网址的 # 拿掉', !/#/.test(p.url()), p.url());
    await nav('提醒服务中心').click(); await p.waitForTimeout(200); ok('切走再回来，已选的文件还在', await p.frames().find(x => /orders\/$/.test(x.url())).evaluate(() => window.keep === 1));
    await p.evaluate(() => { localStorage.setItem('hq-theme', 'dark'); }); await p.reload(); await f.locator('h1').waitFor(); ok('重新整理还在同一页，深色也跟着', /#orders$/.test(p.url()) && await p.frames().find(x => /orders\/$/.test(x.url())).evaluate(() => document.documentElement.getAttribute('data-theme') === 'dark'));
    if (process.env.SHOT) { await p.waitForTimeout(600); await p.screenshot({ path: process.env.SHOT.replace('.png', '-orders-dark.png') }); }
    await p.goto(base + 'handbook/notice/'); await p.waitForURL(/handbook\/#notice$/); await p.frameLocator('iframe[title="未提交订单提醒"]').locator('#subj').waitFor(); ok('旧网址转回门户的同一个位置', true);
    ok('没有程序错误', !p.errs.length, p.errs);
    const o = await p.context().newPage(); await o.goto(base + 'handbook/'); await o.locator('.hd-hero').waitFor(); await o.evaluate(() => { localStorage.removeItem('hq-session'); location.hash = '#orders'; }); await o.waitForURL(/next=/); ok('登入过期：整页回到登入，不是只有那一格', /next=handbook/.test(o.url()), o.url());
  });
  test('订购单提醒：放文件、看结果', async () => {
    const X = require('../vendor/xlsx.full.min.js'), day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['服务中心（团）', '学员', '创建时间', '是否新增工具'], ['假中心甲/A100001', '假一', day(12), '否'], ['假中心甲/A100001', '假二', day(2), '否'], ['假中心乙/A100002', '假三', day(5), '否'], ['假中心乙/A100002', '假四', day(9), '是'], ['假中心丙/A100003', '假五', day(1), '否']]), '列表');
    const p = await open('handbook/#orders'), f = p.frameLocator('iframe[title="订购单提醒"]'); await f.locator('#file').setInputFiles({ name: '假.xlsx', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'array', bookType: 'xlsx' })) });
    await f.locator('#result').waitFor(); const k = await f.locator('#kpis').innerText(), t = await f.locator('#rows tr').allInnerTexts();
    ok('四个数字对', /要提醒的学员\s*4/.test(k) && /服务中心\s*3/.test(k) && /最久超期\s*12/.test(k) && /不用提醒\s*1/.test(k), k); ok('超期颜色：红、橘、一般', eq(await f.locator('#rows .tag').evaluateAll(a => a.map(e => e.className.trim())), ['tag bad', 'tag warn', 'tag']), t);
    if (process.env.SHOT) { await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT.replace('.png', '-result.png') }); }
    const [d] = await Promise.all([p.waitForEvent('download'), f.locator('#dl').click()]); ok('下载 zip', /^订购单提醒_.*\.zip$/.test(d.suggestedFilename()), d.suggestedFilename());
  });
  test('门户那一格：断网后再点会重新载入', async () => {
    const p = await open('handbook/'), nav = t => p.locator('.os-side .os-fn', { hasText: t }), h1 = p.frameLocator('iframe[title="订购单提醒"]').locator('h1');
    await p.route('**/handbook/orders/', r => r.abort()); await nav('提醒服务中心').click(); await p.waitForTimeout(800); await p.unroute('**/handbook/orders/');
    await nav('首页').click(); await nav('提醒服务中心').click(); await h1.waitFor({ timeout: 8000 }).catch(() => {}); ok('网络恢复后，切回来就好了', await h1.isVisible());
    await p.route('**/handbook/orders/', r => r.abort()); await p.reload(); await p.waitForTimeout(1500); await p.unroute('**/handbook/orders/'); await nav('提醒服务中心').click(); await h1.waitFor({ timeout: 8000 }).catch(() => {}); ok('停在错误页，再按同一项也会重新载', await h1.isVisible());
    const fold = p.locator('.os-fold'); await fold.click(); await p.mouse.move(700, 400); await fold.hover(); await p.waitForTimeout(100); await p.mouse.move(700, 400); await p.waitForTimeout(100); ok('指过收合键，读屏名称还在', !!(await fold.getAttribute('aria-label')));
  });
  test('通知写到一半：离开门户会先问', async () => {
    const p = await open('handbook/'), nav = t => p.locator('.os-side .os-fn', { hasText: t }), asked = []; p.on('dialog', d => { asked.push(d.type()); d.dismiss(); });
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'); await f.locator('#subj').click(); await f.locator('#subj').pressSequentially('假主旨');
    await nav('首页').click(); await nav('邮件工单').click(); await p.waitForTimeout(900);
    ok('先问、没盖幕布、按取消就留着', eq(asked, ['beforeunload']) && !(await vt(p)) && /handbook\/$/.test(p.url()), [asked, await vt(p), p.url()]);
    await toNotice(p); ok('写的东西还在', await f.locator('#subj').inputValue() === '假主旨');
    await f.locator('#subj').fill(''); await nav('邮件工单').click(); await done(p, '/handbook/mail/'); ok('没写东西就不问，照常转场', asked.length === 1 && (await log(p)).length > 0, asked);
  });
  test('别的网站嵌入：没登入只看到登入页', async () => {
    const out = base.replace('127.0.0.1', 'localhost') + 'hq/gold.css', c = await browser.newContext(); await c.route(u => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), r => r.fulfill({ status: 200, json: [] }));   // localhost 当外站
    for (const box of ['', ' sandbox="allow-scripts allow-same-origin"']) for (const u of ['name/', 'handbook/notice/', 'handbook/orders/', 'handbook/']) {
      const p = await c.newPage(); await p.goto(out); await p.evaluate(h => { document.body.innerHTML = h; }, '<iframe src="' + base + u + '"' + box + '></iframe>');
      let at = ''; for (let i = 0; i < 60 && !/next=/.test(at); i++) { await p.waitForTimeout(100); at = p.frames()[1].url(); }
      ok('外站嵌入 ' + u + (box && '（sandbox）'), at.startsWith(base + '?next=') && p.url() === out, [at, p.url()]); await p.close();
    }
  });
  test('未提交订单提醒：选中心、写信、寄出', async () => {
    const p = await open('handbook/'), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, now = new Date().toISOString(); let sent = null;
    const cs = ['甲', '乙', '丙', '丁', '戊', '己', '庚'].map((n, i) => ({ id: i + 1, code: 'A10000' + (i + 1), name: '假中心' + n, email: 'c' + (i + 1) + '@example.com' }));
    const reply = (re, json) => p.context().route(re, r => r.fulfill({ status: 200, headers: h, json }));
    await reply(/mail_centers\?/, cs); await reply(/mail_templates/, [{ id: 1, title: '假格式', subject: '提醒 [Student Name]', body: 'Dear [Service Center Name],\n\n假内容：[Student Name]' }]);
    await reply(/mail_bridge_status/, { last_seen: now, notice_pull_at: now }); await reply(/mail_notice_files/, [{ notice_id: 9, name: '假附件.pdf', size: 20480 }]);
    await reply(/mail_outbox/, ['sent', 'sent', 'queued', 'failed'].map((status, i) => ({ id: i, notice_id: 9, status, error: status === 'failed' ? '假错误' : null, mail_centers: cs[i], mail_notices: { subject: '假通知', created_by: '假客服', created_at: now } })));
    await p.context().route(/rpc\/mail_notice_queue/, r => { if (r.request().method() === 'POST') sent = r.request().postDataJSON(); return r.fulfill({ status: 200, headers: h, json: 1 }); });
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'), on = () => f.locator('#steps .on').count(); await f.locator('#clist label').first().waitFor();
    ok('没选格式时是空的', await f.locator('#tpl').inputValue() === '' && await f.locator('#subj').inputValue() === ''); await f.locator('#tpl').selectOption('1');
    ok('一开始只亮第一步、不能寄', await on() === 1 && await f.locator('#send').isDisabled());
    await f.locator('#clist label', { hasText: '假中心甲' }).click(); await f.locator('#clist label', { hasText: '假中心丙' }).click(); ok('勾了中心，亮到第二步', await on() === 2 && await f.locator('#picked').innerText() === '已勾 2 个', await on());
    await f.locator('#fields input').fill('学员假'); await f.locator('#file').setInputFiles({ name: '假.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1') }); ok('写好了，三步都亮、可以寄', await on() === 3 && /寄给 2 个服务中心/.test(await f.locator('#send').innerText()));
    const v = await f.locator('#preview').innerText(); ok('信的样子：主旨、收件人、称呼、附件都在', /提醒 学员假/.test(v) && /c1@example\.com/.test(v) && /Dear 假中心甲/.test(v) && /假\.pdf/.test(v), v);
    ok('寄出纪录：一条四封、没寄出的写原因', /假通知/.test(await f.locator('#hist').innerText()) && /假错误/.test(await f.locator('#hist').innerText()) && await f.locator('#hist .bar i').count() === 3);
    if (process.env.SHOT) { await p.setViewportSize({ width: 1440, height: 2050 }); await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT.replace('.png', '-n1.png') }); await p.evaluate(() => { localStorage.setItem('hq-theme', 'dark'); }); await p.frames().find(x => /notice\/$/.test(x.url())).evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await p.waitForTimeout(300); await p.screenshot({ path: process.env.SHOT.replace('.png', '-n2.png') }); await p.setViewportSize({ width: 390, height: 2050 }); await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT.replace('.png', '-n3.png') }); await p.setViewportSize({ width: 1440, height: 900 }); }
    await f.locator('#hist b').first().evaluate(b => { const w = 'W'.repeat(60); b.textContent = w; document.querySelector('#hist .chip').textContent = w; document.querySelector('#hist .msg').textContent = w; document.querySelector('#clist b').textContent = w; });
    await p.setViewportSize({ width: 320, height: 900 }); await p.waitForTimeout(200); ok('手机上超长的名字不会撑宽', await f.locator('html').evaluate(e => e.scrollWidth <= innerWidth), await f.locator('html').evaluate(e => e.scrollWidth)); await p.setViewportSize({ width: 1440, height: 900 });
    await f.locator('#send').click(); await f.locator('dialog[open] .gn-ok').click(); await p.waitForTimeout(500);
    ok('寄出去的内容：两封、各自称呼、附件一个', sent && sent.p_title === '提醒 [Student Name]' && sent.p_items.length === 2 && /Dear 假中心甲/.test(sent.p_items[0].body) && /Dear 假中心丙/.test(sent.p_items[1].body) && sent.p_files.length === 1 && sent.p_files[0].name === '假.pdf', sent);
    ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('左栏夜景会动', async () => {
    for (const [url, id, side] of [['handbook/', 'shuyics', '.os-side'], ...['cs', 'name', 'tech', 'pack', 'overdue', 'manual', 'repair', 'wuxing'].map(x => [x + '/', 'dongfangcs', '.g-side'])]) {
      const p = await open(url, id), v = p.locator(side + ' > .side-vid'); await p.locator(side + ' > .side-vid.on').waitFor({ timeout: 15000 }).catch(() => {});
      const t = () => v.evaluate(e => e.currentTime), a = await t(); await p.waitForTimeout(400); ok(url + ' 影片在动、没声音、读屏软件略过', await t() !== a && await v.evaluate(e => e.muted && e.loop && e.getAttribute('aria-hidden') === 'true'));
      ok(url + ' 垫在后面，不挡选单', await v.evaluate((e, s) => { const b = document.querySelector(s).getBoundingClientRect(), r = e.getBoundingClientRect(), h = document.elementsFromPoint(b.x + b.width / 2, b.bottom - 60); return !h.includes(e) && getComputedStyle(e).zIndex === '-2' && Math.abs(r.width - document.querySelector(s).clientWidth) < 2 && Math.abs(r.bottom - b.bottom) < 2; }, side));
      if (process.env.SHOT && /handbook|cs|tech/.test(url)) { await p.waitForTimeout(900); await p.screenshot({ path: process.env.SHOT.replace('.png', '-' + url.replace('/', '') + '.png') }); }
      if (url === 'tech/') { await p.evaluate(() => { const s = document.getElementById('side'); s.innerHTML = s.innerHTML.replace(/<video.*?<\/video>/, ''); }); await p.waitForTimeout(500); ok('技术单左栏重画：影片放回去继续动、只有一支', await v.count() === 1 && !(await v.evaluate(e => e.paused))); }
      if (url === 'name/') { await p.setViewportSize({ width: 1440, height: 420 }); await p.locator(side).evaluate(e => { e.scrollTop = 150; }); await p.waitForTimeout(200); ok('左栏往下卷：夜景留在原地', await v.evaluate((e, s) => { const b = document.querySelector(s); return b.scrollTop > 0 && Math.abs(e.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom) < 2; }, side)); }
      if (url === 'cs/') { await p.emulateMedia({ reducedMotion: 'reduce' }); const off = () => v.evaluate(e => e.paused && !e.classList.contains('on')); for (let i = 0; i < 30 && !await off(); i++) await p.waitForTimeout(100); ok('中途改成减少动态：停下来', await off()); }   // 机器忙时慢一点，等到为止
      ok(url + ' 没有程序错误', !p.errs.length, p.errs); await p.context().close();
    }
    { const p = await open('handbook/', 'shuyics', { still: true }), pad = () => p.locator('.os-side').evaluate(e => getComputedStyle([...e.children].find(x => x.tagName === 'DIV')).padding); await p.setViewportSize({ width: 1440, height: 720 });
      const a = await pad(); await p.locator('.os-side .os-fold').click(); const b = await pad(); await p.emulateMedia({ reducedMotion: 'no-preference' }); await p.locator('.os-side > .side-vid.on').waitFor(); ok('影片出来：收起时标题边距不变', await pad() === b, [b, await pad()]);
      await p.locator('.os-side .os-fold').click(); ok('影片出来：矮画面标题边距不变，选单不会往下跳', await pad() === a && a.startsWith('16px'), [a, await pad()]); await p.context().close(); }
    for (const [name, o, f] of [['减少动态', { still: true }], ['影片读不到', {}, p => p.context().route(/side-night\.(webm|mp4)/, r => r.fulfill({ status: 404, body: '' }))], ['手机', {}, p => p.setViewportSize({ width: 390, height: 844 })], ['左栏藏着的宽度', {}, p => p.setViewportSize({ width: 950, height: 800 })]]) {
      const p = await open('cs/', 'dongfangcs', o); if (f) { await f(p); await p.reload(); } await p.waitForTimeout(900);
      ok(name + '：看静止图、没有错误', !(await p.locator('.side-vid.on').count()) && /side-night\.webp/.test(await p.locator('.g-side').evaluate(e => getComputedStyle(e).backgroundImage)) && !p.errs.length, p.errs); await p.context().close();
    }
  });
  test('邮件工单：返回', async () => {
    const p = await open('handbook/mail/'), at = h => p.evaluate(h => { location.hash = h; }, h), back = () => p.locator('#back').click(), hash = () => p.evaluate(() => location.hash);
    await at('#p/' + encodeURIComponent('假甲')); await p.waitForTimeout(150); await at('#t/201'); await p.waitForTimeout(150); await back(); await p.waitForTimeout(150); ok('工单 → 回到刚才看的列表', decodeURIComponent(await hash()) === '#p/假甲', await hash());
    await back(); await p.waitForTimeout(150); ok('列表 → 工单总览', await hash() === '#overview', await hash());
    await at('#reports'); await p.waitForTimeout(150); await back(); await p.waitForTimeout(150); ok('报表 → 列表', await hash() === '#overview', await hash());
    ok('海外门户搬到左栏，上面只剩返回', await p.locator('#nav a.it', { hasText: '海外门户' }).isVisible() && !(await p.locator('header.top a', { hasText: '海外门户' }).count()));
    await p.setViewportSize({ width: 390, height: 844 }); await at('#t/201'); await p.waitForTimeout(150); await p.locator('#menuBtn').click(); ok('手机打开左栏：焦点在工单总览，不会误按离开', await p.evaluate(() => document.activeElement.dataset.r) === 'overview'); await p.keyboard.press('Escape'); await p.setViewportSize({ width: 1440, height: 900 }); await at('#overview'); await p.waitForTimeout(150);
    const dlg = p.locator('dialog.g-notice[open]');
    await back(); ok('总览按返回：先问', /离开邮件工单/.test(await dlg.innerText())); await dlg.locator('.gn-back').click(); await p.waitForTimeout(500); ok('留在这里：没有走', /handbook\/mail\//.test(p.url()) && await vt(p) === null && !(await dlg.count()));
    await p.locator('#navPortal').click(); ok('左栏海外门户：也先问', /离开邮件工单/.test(await dlg.innerText())); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await back(); await dlg.locator('.gn-ok').click(); await p.waitForURL(/handbook\/$/); ok('确定才去海外门户', true); ok('没有程序错误', !p.errs.length, p.errs); await p.context().close();
  });
  test('新按钮：选中的颜色看得见', async () => {
    for (const dark of [false, true]) { const p = await open('tech/', 'dongfangcs', { dark }), c = await p.evaluate(() => { const f = document.createElement('div'); f.innerHTML = '<button class="btn small red-out pick-red" aria-pressed="true">标红</button><button class="btn small pick-on" aria-pressed="true">放行</button><button class="btn small">普通</button>'; document.body.appendChild(f); const v = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), x = document.createElement('i'); document.body.appendChild(x); x.style.backgroundColor = v('--crit'); const s = [...f.children].map(b => getComputedStyle(b)); return { red: s[0].backgroundColor === getComputedStyle(x).backgroundColor && s[0].backgroundImage === 'none', on: s[1].backgroundImage === 'none', plain: s[2].backgroundImage !== 'none' }; }); ok((dark ? '夜光' : '白天') + '：选中的红按钮是红底', c.red && c.on && c.plain, c); await p.context().close(); }
  });
  test('节日装饰', async () => {
    { const p = await open('cs/?fest=none', 'dongfangcs'); await p.waitForFunction(() => window.HQFest);
      const want = { '2026-12-21': '', '2026-12-22': 'xmas', '2026-12-25': 'xmas', '2026-12-26': '', '2026-12-28': '', '2026-12-29': 'newyear', '2027-01-01': 'newyear', '2027-01-02': '', '2027-02-02': '', '2027-02-03': 'cny', '2027-02-07': 'cny', '2027-02-08': '', '2027-03-06': '', '2027-03-07': 'raya', '2027-03-11': 'raya', '2027-03-12': '', '2027-05-13': '', '2027-05-14': 'raya', '2027-05-17': 'raya', '2027-05-18': 'wesak', '2027-05-20': 'wesak', '2027-05-21': '', '2027-08-27': '', '2027-08-28': 'merdeka', '2027-08-31': 'merdeka', '2027-09-01': '', '2027-09-12': '', '2027-09-13': 'merdeka', '2027-09-16': 'merdeka', '2027-09-17': '', '2027-10-24': '', '2027-10-25': 'deepavali', '2027-10-28': 'deepavali', '2027-10-29': '', '2028-01-26': 'cny', '2028-02-27': 'raya', '2028-05-05': 'raya', '2028-05-09': 'wesak', '2028-10-17': 'deepavali', '2028-10-18': '' };
      const got = await p.evaluate(ds => Object.fromEntries(ds.map(d => [d, HQFest.on(d)])), Object.keys(want)); ok('?fest=none 真的不放', !(await p.locator('.fest').count())); ok('日期表还够用半年以上（不够就到 hq/festive.js 的 MOVE 补下一年）', await p.evaluate(() => Date.parse(HQFest.until) - Date.now() > 183 * 864e5)); ok('每个节日都落在对的日子', JSON.stringify(got) === JSON.stringify(want), got); await p.context().close(); }
    for (const [when, n] of [['2027-02-05T16:30:00Z', 1], ['2027-02-02T15:59:00Z', 0], ['2027-02-02T16:30:00Z', 1], ['2027-02-07T16:30:00Z', 0], ['2027-06-15T04:00:00Z', 0]]) { const p = await open('cs/', 'dongfangcs'); await p.clock.setFixedTime(new Date(when)); await p.reload(); await p.waitForTimeout(700); ok(when + '：照马来西亚日期' + (n ? '出现灯笼' : '什么都不放'), await p.locator('.fest-cny').count() === n && await p.locator('.fest').count() === n); await p.context().close(); }
    for (const k of ['xmas', 'newyear', 'cny', 'raya', 'merdeka', 'wesak', 'deepavali']) { const p = await open('cs/?fest=' + k, 'dongfangcs'), f = p.locator('.g-side > .fest-' + k); await f.waitFor({ state: 'attached' }); if (!/newyear|merdeka/.test(k)) await p.locator('.fest-in').waitFor({ state: 'attached' }); const pic = () => f.locator('canvas').evaluate(c => c.toDataURL()); await p.waitForTimeout(500); const a = await pic(); await p.waitForTimeout(400); ok(k + ' 出来、天空在动、东西也在动、没有错误', a !== await pic() && (k === 'newyear' || await f.evaluate(e => e.getAnimations({ subtree: true }).some(x => x.animationName))) && !p.errs.length, p.errs); await p.context().close(); }
    for (const [url, id, side] of [['handbook/', 'shuyics', '.os-side'], ['handbook/mail/', 'shuyics', '#nav'], ...['name', 'tech', 'pack', 'overdue', 'manual', 'repair', 'wuxing'].map(x => [x + '/', 'dongfangcs', '.g-side'])]) {
      const p = await open(url + '?fest=xmas', id), f = p.locator(side + ' > .fest'); await f.waitFor({ state: 'attached' });
      ok(url + ' 在左栏里、点不到、读屏软件略过', await f.count() === 1 && await f.evaluate(e => getComputedStyle(e).pointerEvents === 'none' && e.getAttribute('aria-hidden') === 'true'));
      if (/mail/.test(url)) { await p.locator('#nav > .fest-in').waitFor({ state: 'attached' }); await p.setViewportSize({ width: 1440, height: 900 }); const top = (await p.locator('#bridge').boundingBox()).y, b = await p.locator('#nav > .fest .fest-o').boundingBox(); ok('邮件工单：圣诞树不会被底部的提示条盖住', b.y + b.height <= top + 1, [b, top]); }
      if (url === 'tech/') { await p.evaluate(() => { const s = document.getElementById('side'), c = s.cloneNode(true); c.querySelector('.fest').remove(); s.innerHTML = c.innerHTML; }); await p.waitForTimeout(300); ok('技术单左栏重画：放回去、只有一份', await p.locator('.fest').count() === 1); }
      await p.context().close();
    }
    { const p = await open('handbook/mail/'), iso = h => new Date(Date.now() - h * 36e5).toISOString(), J = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'Content-Range', 'content-range': '0-0/1' }; let n = 2;
      await p.context().route(u => /\/rest\/v1\//.test(u.pathname), r => { const u = decodeURIComponent(r.request().url()); r.fulfill({ status: 200, headers: J, json: /mail_tickets\?/.test(u) ? [{ id: 201, thread_id: 't', subject: '假主旨', counterpart: 'fake@example.com', counterpart_name: '假学员', status: 'doing', priority: 'medium', source: 'email', assignee: '假甲', created_at: iso(2), updated_at: iso(1), last_msg_at: iso(1), unread: false }] : /mail_messages\?/.test(u) ? Array.from({ length: n }, (_, i) => ({ id: i + 1, direction: i % 2 ? 'out' : 'in', from_addr: 'fake@example.com', to_addr: 'x@example.com', body: '假内容' + i, status: 'sent', sent_at: iso(90 - i), created_at: iso(90 - i) })) : [] }); });
      const go = async () => { await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(base + 'handbook/mail/?fest=cny&n=' + n + '#t/201'); await p.locator('.chat').nth(n - 1).waitFor(); await p.locator('.fest-chat.fest-in').waitFor({ state: 'attached' }); await p.waitForTimeout(500); }, c = p.locator('.conv > .fest-chat'), box = q => p.locator(q).boundingBox();
      await go(); const pic = () => c.locator('canvas').evaluate(x => x.toDataURL()), a = await pic(); await p.waitForTimeout(400); const m = await box('#msgs'), f = await c.boundingBox(), w = await box('#replyForm');
      ok('工单对话区：有动画、垫在对话后面、不进回信框', a !== await pic() && await c.count() === 1 && Math.abs(m.y - f.y) < 1.5 && Math.abs(m.height - f.height) < 1.5 && f.y + f.height <= w.y + 1 && await c.evaluate(e => getComputedStyle(e).zIndex === '-1' && getComputedStyle(e).pointerEvents === 'none' && e.getAttribute('aria-hidden') === 'true'), [m, f, w]);
      ok('对话少：颜色清楚', !(await c.evaluate(e => e.classList.contains('fest-busy')))); n = 14; await go(); ok('对话很长：自动变淡，不影响看字', await c.evaluate(e => e.classList.contains('fest-busy'))); n = 2; await go(); await p.locator('.msgs').evaluate(m => { const i = new Image(); i.style.cssText = 'display:block;height:1200px;flex:none'; m.querySelector('.bubble').appendChild(i); i.src = '../../hq/fest/lantern.webp'; }); await p.waitForTimeout(600); ok('附件图晚读到、对话变长：也会变淡', await c.evaluate(e => e.classList.contains('fest-busy'))); n = 2; await p.setViewportSize({ width: 1440, height: 900 }); await p.goto(base + 'handbook/mail/?fest=newyear&z=1#t/201'); await p.locator('.chat').nth(1).waitFor(); await p.waitForTimeout(600);
      const stars = () => c.locator('canvas').evaluate(async x => { const g = x.getContext('2d'), seen = new Set(); for (let k = 0; k < 24; k++) { const h = x.height >> 1, d = g.getImageData(0, h, x.width, x.height - h).data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60 && Math.abs(d[i] - 213) < 5 && Math.abs(d[i + 1] - 154) < 5 && Math.abs(d[i + 2] - 43) < 6) seen.add(((i / 4 % x.width) >> 4) + ',' + ((i / 4 / x.width | 0) >> 4)); await new Promise(r => setTimeout(r, 90)); } return seen.size; });
      const s1 = await stars(); await p.locator('#reply').click(); for (let i = 0; i < 14; i++) await p.keyboard.press('Enter'); await p.waitForTimeout(300); await p.keyboard.press('ControlOrMeta+a'); await p.keyboard.press('Delete'); await p.waitForTimeout(400); const s2 = await stars(); ok('打很多行再删掉：星星还在', s1 > 5 && s2 >= s1 * .6, [s1, s2]); ok('对话区没有程序错误', !p.errs.length, p.errs);
      if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-chat.png') }); await p.context().close(); }
    { const p = await open('?fest=xmas', ''); await p.locator('#login .fest-full.fest-in').waitFor({ timeout: 5000 }).catch(() => {}); const b = await p.locator('#login .fest-full canvas').boundingBox(); ok('登录页铺满整个画面，不只一角', b && b.width === 1440 && b.height === 900, b); ok('不挡登录框', await p.evaluate(() => { const r = document.getElementById('loginId').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).id; }) === 'loginId'); await p.context().close(); }
    for (const [when, want] of [['2026-12-30T15:59:50Z', /距离 2027 新年[\s\S]*1\s*天[\s\S]*00\s*时[\s\S]*00\s*分[\s\S]*10\s*秒/], ['2026-12-31T16:00:01Z', /2027\s*新年快乐/]]) { const p = await open('', ''); await p.clock.setFixedTime(new Date(when)); await p.goto(base + '?fest=newyear'); await p.locator('.fest-cds').waitFor(); ok('倒数照马来西亚时间：' + when, want.test(await p.locator('.fest-cds').innerText()), await p.locator('.fest-cds').innerText()); await p.context().close(); }
    { const p = await open('cs/', 'dongfangcs'); await p.clock.install({ time: new Date('2027-01-01T15:58:00Z') }); await p.reload(); await p.locator('.fest-newyear').waitFor({ state: 'attached' }); await p.clock.runFor(60000); ok('元旦晚上：还在', await p.locator('.fest').count() === 1); await p.clock.runFor(90000); ok('页面一直开着，一过 12 点自己收掉', !(await p.locator('.fest').count()) && !p.errs.length, p.errs); await p.context().close(); }
    { const p = await open('cs/?fest=none', 'dongfangcs'); await p.evaluate(() => { const f = document.createElement('iframe'); f.id = 'fx'; f.src = '../cs/?fest=xmas'; document.body.appendChild(f); }); const f = await (await p.waitForSelector('#fx', { state: 'attached' })).contentFrame(); await f.waitForLoadState('load'); await p.waitForTimeout(500); ok('嵌在别页里：不重复放', !(await f.locator('.fest').count())); await p.context().close(); }
    { const p = await open('cs/?fest=xmas', 'dongfangcs', { still: true }); await p.waitForTimeout(700); ok('减少动态：放着不动', await p.locator('.fest .fest-o img').isVisible() && !(await p.locator('.fest canvas').isVisible()) && await p.locator('.fest').evaluate(e => !e.getAnimations({ subtree: true }).some(a => a.animationName))); await p.context().close(); }
    { const p = await open('cs/', 'dongfangcs'); await p.context().route(/fest\/xmas\.webp/, r => r.fulfill({ status: 404, body: '' })); await p.goto(p.url().split('?')[0] + '?fest=xmas'); await p.waitForTimeout(900); ok('图读不到：整个收掉、不留破图', !(await p.locator('.fest').count())); await p.context().close(); }
  });
  test('左栏收起：名称牌', async () => {
    const p = await open('handbook/'); await p.locator('.os-side .os-fold').click(); await p.waitForTimeout(400); const box = p.locator('.os-drip'), at = t => p.locator('.os-side .os-fn[data-tip*="' + t + '"], .os-side .os-fn[title*="' + t + '"]').first();
    await p.mouse.move(700, 500); await at('邮件工单').hover();
    if (process.env.SHOT) for (let i = 0; i < 6; i++) await p.screenshot({ path: process.env.SHOT.replace('.png', '-drip' + i + '.png'), clip: { x: 0, y: 90, width: 330, height: 240 } });
    await p.waitForTimeout(500); ok('指到图标：流出名称', await box.evaluate(e => e.classList.contains('on') && e.querySelector('span').textContent) === '邮件工单'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-drip6.png'), clip: { x: 0, y: 90, width: 330, height: 240 } });
    const a = p.locator('.os-side .os-fn[data-tip]'); ok('浏览器自己的提示收起来、读屏软件念得到', !(await a.getAttribute('title')) && /邮件工单/.test(await a.getAttribute('aria-label')));
    await at('提醒服务中心').hover(); if (process.env.SHOT) { await p.waitForTimeout(60); await p.screenshot({ path: process.env.SHOT.replace('.png', '-drip7.png'), clip: { x: 0, y: 90, width: 330, height: 240 } }); }
    ok('移到下一个：换名称', await box.locator('span').textContent() === '提醒服务中心');
    await p.mouse.move(700, 500); await p.waitForTimeout(100); ok('移开就收、提示还原', !(await box.evaluate(e => e.classList.contains('on'))) && !(await p.locator('[data-tip]').count()));
    await p.locator('.os-side .os-fold').click(); await p.waitForTimeout(400); await at('邮件工单').hover(); ok('左栏打开时不出现', !(await box.evaluate(e => e.classList.contains('on'))));
  });
  test('同一页里切换', async () => {
    const p = await open('handbook/');
    await p.evaluate(() => { window.tIn = 0; const f = HQAuth.viewIn; HQAuth.viewIn = el => { window.tIn++; f(el); }; });
    const count = () => p.evaluate(() => window.tIn);
    await p.locator('.os-side .os-fn', { hasText: '手册与指引' }).click(); await p.locator('h1', { hasText: '客服知识中心' }).waitFor(); await p.waitForTimeout(100); const n1 = await count(); ok('门户：首页 → 知识中心淡入一次', n1 === 1, n1);
    await p.fill('header input', '假'); await p.waitForTimeout(200); await p.fill('header input', '假内'); await p.waitForTimeout(200); ok('门户：打字搜索不会一直闪', await count() === 1, await count());
    const m = await open('handbook/mail/'); await m.evaluate(() => { location.hash = '#settings'; }); await m.waitForTimeout(60);
    ok('邮件工单：总览 → 设定有淡入', await m.evaluate(() => document.getAnimations().some(a => a.effect.getTiming().duration === 380)));
  });
  test('不该拦的不拦', async () => {
    const p = await open('handbook/mail/');
    await still(p); await p.waitForTimeout(800); const tab = p.context().waitForEvent('page', { timeout: 60000 }).catch(() => null); let n; for (let i = 0; i < 2 && !n; i++) { await p.locator('a', { hasText: '海外门户' }).first().click({ modifiers: ['Control'] }); n = await Promise.race([tab, p.waitForTimeout(10000)]); }   // 自动检查的机器忙的时候按键偶尔会漏：再按一次；点不到、点了没开，要分得出来
    if (!n) throw new Error('点到了，但没有开新分页：' + p.url());
    ok('按住 Ctrl 开新分页照旧', !(await vt(p)) && /handbook\/$/.test(n.url() === 'about:blank' ? (await n.waitForURL(/handbook\/$/), n.url()) : n.url()));
    const s = await open('handbook/mail/', 'shuyics', { still: true }); await s.locator('a', { hasText: '海外门户' }).first().click(); await s.locator('dialog.g-notice[open] .gn-ok').click(); await s.waitForURL(/handbook\/$/); await s.waitForTimeout(300);
    ok('设了「减少动态」：直接换页', !(await log(s)).length, await log(s));
    const w = await open('name/', 'dongfangcs'); await w.evaluate(() => { window.addEventListener('beforeunload', e => { e.preventDefault(); }); });
    w.on('dialog', d => d.dismiss()); await w.locator('a[href="../cs/"], a[href="../tech/"]').first().click(); await w.waitForTimeout(500);
    ok('有没存的资料：先问，不盖幕布；取消就留在原页', !(await vt(w)) && /name\/$/.test(w.url()), [await vt(w), w.url()]);
  });
  test('网络断了', async () => {
    const p = await open('handbook/mail/'); await p.context().route(/\/handbook\/$/, r => r.fulfill({ status: 204 }));   // 按了却没换过去
    await p.locator('a', { hasText: '海外门户' }).first().click(); await p.locator('dialog.g-notice[open] .gn-ok').click({ noWaitAfter: true }); await p.waitForTimeout(2000); const a = await vt(p);
    await p.waitForTimeout(9500); ok('下一页一直不来：十秒后揭开，还能操作', a === 'cover' && !(await vt(p)), [a, await vt(p)]);
  });
  test('未提交订单提醒：名单读得慢时按重新整理，选好的格式不会跳掉', async () => {
    const p = await open('handbook/'), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }; let n = 0;
    await p.context().route(/mail_templates/, async r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: h }); await new Promise(k => setTimeout(k, n++ ? 2500 : 1200)); return r.fulfill({ status: 200, headers: h, json: [{ id: 1, title: '假一', subject: '一', body: '一' }, { id: 2, title: '假二', subject: '二', body: '二' }] }); });
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'); for (let i = 0; i < 80 && !n; i++) await p.waitForTimeout(50); await still(p); await f.locator('#reload').click();
    await f.locator('#tpl option', { hasText: '假二' }).waitFor({ state: 'attached' }); await f.locator('#tpl').selectOption('2'); await p.waitForTimeout(3000);
    ok('重读完，格式还是选的那个', await f.locator('#tpl').inputValue() === '2' && await f.locator('#subj').inputValue() === '二', [n, await f.locator('#tpl').inputValue()]);
  });
  test('未提交订单提醒：放订单列表，自动写邮件和 WhatsApp', async () => {
    const X = require('../vendor/xlsx.full.min.js'), ago = n => { const d = new Date(Date.now() - n * 864e5), z = v => ('0' + v).slice(-2); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' 09:00:00.0'; };
    const file = rows => { const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), '订单'); return { name: '订单列表.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'buffer', bookType: 'biff8' })) }; };
    const o = (no, name, code, tool, wrong, date) => ['2026-01-01', no, name, '假身份证', code, code && '假中心' + code, tool, '1', wrong, name, date], HD = ['订单时间', '订单编号', '会员姓名', '身份证', '服务中心编号', '服务中心名称', '商品标题', '购买数量', '提交订单超期', '客户姓名', '财务审核时间'];
    const p = await open('handbook/'), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }; let mail1 = 'c1@example.com', sent = null; await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.slice(0, -1) });
    await p.context().route(/mail_centers\?/, r => r.fulfill({ status: 200, headers: h, json: ['A100001', 'A100002', 'A100009'].map((code, i) => ({ id: i + 1, code, name: '云端' + code, email: i === 1 ? mail1 : 'c' + i + '@example.com' })) }));
    await p.context().route(/mail_templates/, r => r.fulfill({ status: 200, headers: h, json: [{ id: 1, title: '假格式', subject: '平常主旨', body: '平常内容' }] }));
    await p.context().route(/rpc\/mail_notice_queue/, r => { if (r.request().method() === 'POST') sent = r.request().postDataJSON(); return r.fulfill({ status: 200, headers: h, json: 1 }); });
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'); await f.locator('#clist label').first().waitFor(); await still(p);
    await f.locator('#odFile').setInputFiles(file([['姓名', '电话']])); await f.locator('dialog[open]', { hasText: '订单列表' }).waitFor({ timeout: 5000 }).catch(() => {}); ok('不对的文件：讲清楚', /订单编号/.test(await f.locator('dialog[open]').innerText())); await p.keyboard.press('Escape');
    await f.locator('#odFile').setInputFiles(file([['全部订单列表'], HD, o('T1', '学员甲', 'A100001', '假工具一', '超1天', ago(20)), o('T2', '学员乙', 'A100001', '假工具二', '超9天', ago(40)), o('T3', '学员丙', 'A100002', '假工具三', '超9天', ago(8)), o('T4', '学员丁', 'A100002', '假工具四', '超246天', ago(5)), o('T5', '学员戊', 'A100003', '假工具五', '超9天', ago(30)), o('T6', '学员己', 'A100002', '假工具六', '超9天', '')]));
    await f.locator('#od').waitFor(); ok('数字：3 个中心、4 单超期、1 单没到、1 单算不出', eq(await f.locator('#odN b').allInnerTexts(), ['3', '4', '1', '1']), await f.locator('#odN b').allInnerTexts());
    const w = await f.locator('#odWarn').innerText(); ok('没有邮箱的、算不出的都列出来', /A100003/.test(w) && /T6/.test(w), w);
    ok('自动勾好两个中心、用超期格式', await f.locator('#picked').innerText() === '已勾 2 个' && await f.locator('#tpl').inputValue() === 'file' && !(await f.locator('#fields input').count()));
    const v = await f.locator('#preview').innerText(); ok('第一封：两单、久的在上、超期 33 天（不是文件写的 9 天）', /T2[\s\S]*Overdue: 33 days[\s\S]*T1[\s\S]*Overdue: 13 days/.test(v) && !/T3|T4/.test(v), v);
    await f.locator('#pvSel').selectOption('2'); ok('可以换看另一个中心', /T3[\s\S]*Overdue: 1 day\n/.test(await f.locator('#preview').innerText()) && !/T1|T4/.test(await f.locator('#preview').innerText()));
    if (process.env.SHOT) { await p.setViewportSize({ width: 1440, height: 2500 }); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT.replace('.png', '-o1.png') }); await p.setViewportSize({ width: 390, height: 3400 }); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT.replace('.png', '-o2.png') }); await p.setViewportSize({ width: 1440, height: 900 }); }
    await f.locator('#wa .btn').first().click(); await p.waitForTimeout(200); const clip = (await p.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, ''); ok('WhatsApp：复制到一条，两单都在', /\*T2\*[\s\S]*\*T1\*/.test(clip) && clip.split('Dear ').length === 2, clip);
const rd = async d => { const wb = X.read(fs.readFileSync(await d.path())); return wb.SheetNames.map(n => X.utils.sheet_to_json(wb.Sheets[n], { header: 1 })); }, get = async l => { const [d] = await Promise.all([p.waitForEvent('download'), l.click()]); return [d.suggestedFilename(), await rd(d)]; };
    const li = c => f.locator('#wa > li', { hasText: c }), [an, all] = await get(f.locator('#waSave')); ok('全部下载：是 Excel，三个中心的 WhatsApp 和 4 单都在，没有身份证', /^服务中心超期提醒_.*\.xlsx$/.test(an) && eq(all[0].slice(1).map(r => r[0]), ['A100001', 'A100002', 'A100003']) && /T2/.test(all[0][1][4]) && all[1].length === 5 && !/假身份证/.test(JSON.stringify(all)), an);
    const [on1, one] = await get(li('A100003').locator('button', { hasText: '下载 Excel' })); ok('单独下载：只有那个中心的单', /^Overdue_Orders_A100003_.*\.xlsx$/.test(on1) && one[0].length === 2 && one[0][1][0] === 'T5', [on1, one]);
    ok('没有邮箱的中心：没有寄邮件，改成「填邮箱」', await li('A100003').locator('button', { hasText: '填邮箱' }).isEnabled() && !(await li('A100003').locator('button', { hasText: '寄邮件' }).count()) && !(await li('A100001').locator('button', { hasText: /填邮箱|改邮箱/ }).count()));
    if (process.env.SHOT) { await p.setViewportSize({ width: 1440, height: 1500 }); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT.replace('.png', '-x1.png') }); await p.setViewportSize({ width: 390, height: 1700 }); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT.replace('.png', '-x2.png') }); await p.setViewportSize({ width: 1440, height: 900 }); }
    await f.locator('#clist label', { hasText: 'A100009' }).click(); ok('多勾了文件里没有的中心：挡下来', /没有超期订单/.test(await f.locator('#problems').innerText()) && await f.locator('#send').isDisabled()); await f.locator('#clist label', { hasText: 'A100009' }).click();
    await f.locator('#grace').fill('4'); ok('天数改成 4，多一单', eq((await f.locator('#odN b').allInnerTexts()).slice(0, 3), ['3', '5', '0'])); await f.locator('#grace').fill('7');
    // 只寄一个中心：一封、附他自己的 Excel；下面写到一半的、勾好的都不动
    await f.locator('#subj').fill('改过 [Order Count]'); await li('A100002').locator('button', { hasText: '寄邮件' }).click(); await f.locator('dialog[open]').waitFor(); const say = await f.locator('dialog[open]').innerText(); ok('单独寄：先问，写明寄给谁、哪几单、附件', /c1@example\.com/.test(say) && /改过 1/.test(say) && /T3/.test(say) && /Overdue_Orders_A100002/.test(say) && !/T1/.test(say) && !sent, say);
    await f.locator('dialog[open] .gn-ok').click(); await p.waitForTimeout(600); const bk = sent && X.read(Buffer.from(sent.p_files[0].data, 'base64'));
    ok('单独寄：只有一封、附的 Excel 只有他的单', sent && sent.p_items.length === 1 && sent.p_items[0].center_id === 2 && sent.p_files.length === 1 && eq(X.utils.sheet_to_json(bk.Sheets[bk.SheetNames[0]], { header: 1 }).slice(1).map(r => r[0]), ['T3']), sent && sent.p_items);
    await p.keyboard.press('Escape'); await p.waitForTimeout(400); ok('单独寄完：标示已寄、别的中心还勾着、改过的字还在', /邮件已排队寄出/.test(await li('A100002').innerText()) && await li('A100002').locator('button', { hasText: '再寄一次' }).count() === 1 && await f.locator('#picked').innerText() === '已勾 1 个' && await f.locator('#subj').inputValue() === '改过 [Order Count]', await f.locator('#picked').innerText());
    await f.locator('#subj').fill('Reminder: [Order Count] Overdue Order(s)'); await f.locator('#clist label', { hasText: 'A100002' }).click(); sent = null; ok('一次寄给全部：不看勾了谁，寄过的不算', /全部 1 个/.test(await f.locator('#odMail').innerText()));
    for (const n of [on1, an, '订单列表.xls', '学员订购单列表.xls', '订购单提醒_2026-12-01.zip']) { await f.locator('#file').setInputFiles({ name: n, mimeType: 'application/octet-stream', buffer: Buffer.from('x') }); await p.waitForTimeout(300); ok('附件不能放有别的中心订单的档案：' + n.replace(/[\d_-]+/g, '_'), /每个中心都会收到/.test(await f.locator('dialog[open]').innerText()) && !(await f.locator('#files li').count())); await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
    await f.locator('#file').setInputFiles({ name: '说明.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') }); await f.locator('#send').click(); await f.locator('dialog[open]').waitFor(); ok('寄勾好的：确认框写出档名', /说明\.pdf/.test(await f.locator('dialog[open]').innerText())); await p.keyboard.press('Escape'); await p.waitForTimeout(400); await f.locator('#files button').click();
    await f.locator('#file').setInputFiles({ name: 'A100002_假中心_未新增订单_2026-12-01.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') }); await f.locator('#send').click(); await f.locator('dialog[open]').waitFor(); ok('一个中心自己的 Excel：不能寄给别的中心', /一个中心自己的订单/.test(await f.locator('dialog[open]').innerText()) && !sent); await p.keyboard.press('Escape'); await p.waitForTimeout(400); await f.locator('#files button').click();
    mail1 = 'new@example.com'; for (const b of [li('A100002').locator('button', { hasText: '寄一次' }), f.locator('#send')]) { await b.click(); await p.waitForTimeout(500); ok('邮箱刚换过：不寄，叫人重新整理', /刚改过/.test(await f.locator('dialog[open]').innerText()) && !sent); await p.keyboard.press('Escape'); await p.waitForTimeout(400); } mail1 = 'c1@example.com';
    await f.locator('#send').click(); await f.locator('dialog[open] .gn-ok').click(); await p.waitForTimeout(600);
    ok('寄出去：两封，各自只有自己的订单', sent && sent.p_items.length === 2 && /T1/.test(sent.p_items[0].body) && !/T3/.test(sent.p_items[0].body) && /T3/.test(sent.p_items[1].body) && !/T1|T2|T4|T5|\[/.test(sent.p_items[1].body) && !/\[/.test(sent.p_title + sent.p_items[0].subject), sent);
    await p.keyboard.press('Escape'); ok('寄完：标示已寄、没有再勾、内容回到原样', await f.locator('#clist .late.ok').count() === 2 && await f.locator('#picked').innerText() === '还没勾' && await f.locator('#send').isDisabled() && /请勾选/.test(await f.locator('#problems').innerText()));
    ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('未提交订单提醒：一次寄给全部、没有邮箱的当场填', async () => {
    const X = require('../vendor/xlsx.full.min.js'), d = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10), o = (no, c) => [no, '学员假', c, '假中心' + c, '假工具', d];
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['订单编号', '会员姓名', '服务中心编号', '服务中心名称', '商品标题', '财务审核时间'], o('T1', 'A300001'), o('T2', 'A300002'), o('T3', 'A300003'), o('T4', 'A300004')]), '订单');
    const p = await open('handbook/'), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, sent = [], saved = []; let bad = 'A300002', refuse = '', rows = [], histDown = false, slow = null;
    const cs = ['A300001', 'A300002', 'A300003'].map((code, i) => ({ id: i + 1, code, name: i === 1 ? code : '云端' + code, email: 'c' + (i + 1) + '@example.com', added_by: null }));   // 第 2 个名单上只有编号
    await p.context().route(/mail_centers\?/, r => r.fulfill({ status: 200, headers: h, json: cs }));
    await p.context().route(/rpc\/mail_notice_queue/, r => { if (r.request().method() !== 'POST') return r.fulfill({ status: 200, headers: h }); const b = r.request().postDataJSON(); if (b.p_items[0].center_id === 2 && bad === 'hang') return; if (b.p_items[0].center_id === 2 && bad === 'drop') { sent.push(b); return r.abort(); } if (b.p_items[0].center_id === 2 && bad) return r.fulfill({ status: 400, headers: h, json: { message: '假的失败' } }); sent.push(b); return r.fulfill({ status: 200, headers: h, json: sent.length }); });
    await p.context().route(/mail_outbox\?/, r => histDown ? r.abort() : r.fulfill({ status: 200, headers: h, json: rows })); await p.context().route(/exceljs/, async r => { if (slow) await slow; return r.fallback(); });
    await p.context().route(/rpc\/mail_center_email/, r => { if (r.request().method() !== 'POST') return r.fulfill({ status: 200, headers: h }); const b = r.request().postDataJSON(); if (refuse) return r.fulfill({ status: 400, headers: h, json: { message: refuse } }); saved.push(b); const row = { id: 9, code: b.p_code, name: b.p_name, email: b.p_email, added_by: '假客服' }; cs[3] = row; return r.fulfill({ status: 200, headers: h, json: row }); });
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'), dlg = f.locator('dialog[open]'), all = f.locator('#odMail'), li = c => f.locator('#wa > li', { hasText: c }), esc = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }; await f.locator('#clist label').first().waitFor(); await still(p);
    await f.locator('#odFile').setInputFiles({ name: '订单列表.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'buffer', bookType: 'biff8' })) }); await f.locator('#od').waitFor();
    ok('放好文件：上传区写档名、收小', await f.locator('#odName').innerText() === '订单列表.xls' && /has/.test(await f.locator('#odDrop').getAttribute('class')) && await f.locator('#odPick').innerText() === '换一个文件');
    ok('名单上只有编号的中心：不会挡住整批', !(await f.locator('#send').isDisabled()), await f.locator('#problems').innerText());
    await f.locator('#clist label', { hasText: 'A300001' }).click(); ok('按钮写 3 个，没勾的也算', /全部 3 个/.test(await all.innerText()) && await all.isEnabled(), await all.innerText());
    const today = { id: 5, notice_id: 5, center_id: 3, status: 'sent', mail_centers: { code: 'A300003', name: '假' }, mail_notices: { subject: '超期订单提醒（照订单列表，1 个中心）', created_by: '同事', created_at: new Date().toISOString() } };
    let go; slow = new Promise(g => { go = g; }); await all.click(); await p.waitForTimeout(300); ok('准备时写「正在准备」、不能再按', /正在准备/.test(await all.innerText()) && await all.isDisabled()); await f.locator('#subj').fill('改到一半'); go(); await dlg.waitFor(); ok('准备途中改信：停下来，不会各中心不一样', /改过了/.test(await dlg.innerText()) && !sent.length, await dlg.innerText()); slow = null; await esc(); await f.locator('#subj').fill('Reminder: [Order Count]');
    await f.locator('#clist label', { hasText: 'A300003' }).click(); await f.locator('#send').click(); await dlg.locator('.gn-ok').click(); await f.locator('dialog[open]', { hasText: '没排进去' }).waitFor(); await esc(); ok('寄勾好的失败：一次寄给全部还能按', await all.isEnabled() && /全部 3 个/.test(await all.innerText()));
    await f.locator('#file').setInputFiles({ name: 'A300001_假中心_未新增订单_2026-12-01.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('x') }); await all.click(); await dlg.waitFor(); ok('附件是一个中心自己的 Excel：一次寄全部也挡', /一个中心自己的订单/.test(await dlg.innerText()) && !(await dlg.locator('.gn-ok', { hasText: '寄出' }).count()) && !sent.length, await dlg.innerText()); await esc(); await f.locator('#files button').click();
    await f.locator('#file').setInputFiles({ name: '说明.pdf', mimeType: 'application/pdf', buffer: Buffer.from('x') }); await all.click(); await dlg.waitFor(); ok('大家都会收到的附件：先问时写出来', /每个中心都会收到：说明\.pdf/.test(await dlg.innerText())); await esc(); await f.locator('#files button').click();
    await all.click(); await dlg.waitFor(); const say = await dlg.innerText(); ok('先问：写明哪几个中心、几单、各附 Excel', /3 个/.test(say) && /A300001（1 单）/.test(say) && /自己的 Excel/.test(say) && !/A300004/.test(say) && !sent.length, say); await esc(); ok('按取消就不寄', !sent.length && await all.isEnabled());
    await all.click(); await dlg.locator('.gn-ok').click(); await f.locator('dialog[open]', { hasText: '停下来' }).waitFor(); const stop = await dlg.innerText(); ok('中间失败：停下来，讲清楚寄了几个、剩哪些', sent.length === 1 && /排好了 1 封/.test(stop) && /A300002、A300003/.test(stop) && /假的失败/.test(stop), stop); await esc();
    rows = [today]; await all.click(); await dlg.waitFor(); ok('同事刚寄过的：跳过，讲清楚', /寄给这 1 个/.test(await dlg.innerText()) && /不再寄：A300003/.test(await dlg.innerText()), await dlg.innerText()); await esc(); rows = [];
    await f.locator('#reload').click(); await p.waitForTimeout(500);
    // 卡住 2 分钟（这里缩成 0.3 秒）：停下来，还没传完的取消掉，不会晚点才到
    const fr = p.frames().find(x => /handbook\/notice\//.test(x.url())); await fr.evaluate(() => { const st = window.setTimeout; window.setTimeout = (fn, ms, ...a) => st(fn, ms === 120000 ? 300 : ms, ...a); }); let cut = 0; p.on('requestfailed', q => { if (/mail_notice_queue/.test(q.url())) cut++; }); bad = 'hang';
    await all.click(); await dlg.locator('.gn-ok').click(); await f.locator('dialog[open]', { hasText: '停下来' }).waitFor({ timeout: 8000 }).catch(() => {}); ok('网络卡住：停下来讲不确定，那封取消掉', /可能已经排进去/.test(await dlg.innerText().catch(() => '')) && cut === 1 && sent.length === 1, cut); await esc();
    bad = ''; ok('剩下的才算', /全部 2 个/.test(await all.innerText()), await all.innerText()); await all.click(); await dlg.locator('.gn-ok').click(); await f.locator('dialog[open]', { hasText: '都排队了' }).waitFor(); await esc();
    const nos = sent.map(b => { const w = X.read(Buffer.from(b.p_files[0].data, 'base64')); return X.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1 }).slice(1).map(r => r[0]).join(); });
    ok('每个中心一封、不重寄、各附自己的 Excel', eq(sent.map(b => b.p_items.map(x => x.center_id).join()), ['1', '2', '3']) && eq(nos, ['T1', 'T2', 'T3']) && sent.every((b, i) => b.p_files.length === 1 && b.p_items[0].body.indexOf('T' + (i + 1)) > 0 && /^超期订单提醒/.test(b.p_title)), [sent.map(b => b.p_items), nos]);
    ok('只有编号的：称呼用文件里的名称', /假中心A300002/.test(sent[1].p_items[0].body), sent[1].p_items[0].body);
    ok('寄完：按不了，写「没有要寄的了」', await all.isDisabled() && /没有要寄的了/.test(await all.innerText()));
    const put = async (b, v) => { await b.click(); await dlg.locator('input').fill(v); await dlg.locator('.gn-ok').click(); await p.waitForTimeout(500); }, add = li('A300004').locator('button', { hasText: '填邮箱' });
    await put(add, 'not-an-email'); ok('填错格式：不存', /不是完整的邮箱/.test(await dlg.innerText()) && !saved.length); await esc();
    refuse = '这个邮箱已经封锁，不能加进名单'; await put(add, 'x@example.com'); ok('云端不给存：讲原因', /已经封锁/.test(await dlg.innerText()) && !saved.length); await esc(); refuse = '';
    await put(add, 'C1@example.com'); ok('填成别的中心的邮箱：先问，取消就不存', /A300001/.test(await dlg.innerText()) && /别的中心在用/.test(await dlg.innerText())); await esc(); ok('没存', !saved.length && !(await dlg.count()));
    await put(add, ' c4@example.com '); ok('填好：存进名单、说还没寄', saved.length === 1 && saved[0].p_code === 'A300004' && saved[0].p_name === '假中心A300004' && saved[0].p_email === 'c4@example.com' && /还没有寄信/.test(await dlg.innerText()) && sent.length === 3, saved); await esc();
    ok('存好就能寄、也算进一次寄、下面名单也有', await li('A300004').locator('button', { hasText: '寄邮件' }).isEnabled() && /全部 1 个/.test(await all.innerText()) && await f.locator('#clist label', { hasText: 'c4@example.com' }).count() === 1 && !(await add.count()));
    ok('只有客服自己填的可以改', await f.locator('#wa button', { hasText: '改邮箱' }).count() === 1); await put(li('A300004').locator('button', { hasText: '改邮箱' }), 'c5@example.com'); await esc();
    ok('改好：只留新的那个', await f.locator('#clist label', { hasText: 'A300004' }).count() === 1 && await f.locator('#clist label', { hasText: 'c5@example.com' }).count() === 1);
    // 断线：可能已经寄了。纪录读不到就不寄，读到了就跳过
    rows = []; sent.length = 0; bad = 'drop'; await p.reload(); await p.waitForTimeout(500); if (!(await f.locator('#odPick').count())) await toNotice(p); await f.locator('#clist label').first().waitFor(); await still(p);
    await f.locator('#odFile').setInputFiles({ name: '订单列表.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'buffer', bookType: 'biff8' })) }); await f.locator('#od').waitFor(); await all.click(); await dlg.waitFor(); histDown = true; await dlg.locator('.gn-ok').click(); await f.locator('dialog[open]', { hasText: '停下来' }).waitFor();
    const un = await dlg.innerText(); ok('断线：说不确定，不把它算在「还没寄」', sent.length === 2 && /可能已经排进去/.test(un) && /还没寄的：A300003、A300004/.test(un), un); await esc();
    await all.click(); await dlg.waitFor(); ok('纪录读不到：不寄', /还没有寄/.test(await dlg.innerText()) && sent.length === 2, await dlg.innerText()); await esc();
    histDown = false; bad = ''; rows = [1, 2].map(i => Object.assign({}, today, { id: i, notice_id: i, center_id: i })); await all.click(); await dlg.waitFor(); await dlg.locator('.gn-ok').click(); await f.locator('dialog[open]', { hasText: '都排队了' }).waitFor(); ok('断线那封其实寄了：不会再寄', eq(sent.map(b => b.p_items[0].center_id), [1, 2, 3, 9]), sent.map(b => b.p_items[0].center_id)); await esc();
    await f.locator('#odClear').click(); ok('拿掉文件：上传区变回原样', /放进来/.test(await f.locator('#odName').innerText()) && !/has/.test(await f.locator('#odDrop').getAttribute('class')) && await f.locator('#odPick').isVisible());
    ok('齿轮会转；怕晕动的不转', await f.locator('#setOpen svg').evaluate(e => getComputedStyle(e).animationName) === 'g-gear'); await p.emulateMedia({ reducedMotion: 'reduce' }); ok('减少动态：齿轮停', await f.locator('#setOpen svg').evaluate(e => getComputedStyle(e).animationName) === 'none');
    ok('没有程序错误', !p.errs.length, p.errs);
    // 寄到一半登入过期：跳出来讲寄了几封
    rows = []; sent.length = 0; await p.reload(); await p.waitForTimeout(500); if (!(await f.locator('#odPick').count())) await toNotice(p); await f.locator('#clist label').first().waitFor(); await still(p);
    await p.context().route(/rpc\/mail_notice_queue/, async r => { if (r.request().method() === 'POST') { await p.evaluate(() => localStorage.removeItem('sb-xmtljgxdzhrptsazklls-auth-token')); } return r.fallback(); });
    await f.locator('#odFile').setInputFiles({ name: '订单列表.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'buffer', bookType: 'biff8' })) }); await f.locator('#od').waitFor(); await all.click(); await dlg.locator('.gn-ok').click(); await f.locator('dialog[open]', { hasText: '停下来' }).waitFor({ timeout: 8000 }).catch(() => {}); const ex = await dlg.innerText().catch(() => ''); ok('寄到一半登入过期：讲寄了几封、剩哪些', /排好了 1 封/.test(ex) && /重新登入/.test(ex) && /A300002、A300003/.test(ex), ex);
  });
  test('等待和上传的动画：真的做到第几个、没成功不说好了', async () => {
    const p = await open('tech/', 'dongfangcs'), card = p.locator('.g-upc'), txt = () => card.locator('small').innerText(), pct = () => card.locator('em').innerText();
    for (let n = 1; n <= 9; n++) { ok('第 ' + n + ' 款转圈：图档在、会跟「减少动态」停', /prefers-reduced-motion/.test(await p.evaluate(u => fetch(u).then(r => r.ok ? r.text() : ''), '../hq/ld/' + n + '.svg'))); }
    await p.evaluate(() => { const f = (n, k) => new File([new Uint8Array(k)], n); window.J = gUp([f('<b>假.xlsx', 2048), f('b.xlsx', 1024)], '正在审核'); });
    ok('文件名只当文字、写大小、还不知道进度就不写百分比', /<b>假\.xlsx 等 2 个文件/.test(await card.locator('.m > b').innerText()) && /3 KB · 正在审核/.test(await txt()) && await pct() === '');
    await p.evaluate(() => J.step(1, 2, '第 2 / 2 个')); ok('做完一个：50%', await pct() === '50%' && /第 2 \/ 2 个/.test(await txt()), await pct()); await p.evaluate(() => J.step(0, 1, '只有一个')); ok('只有一个文件：不写 0%', await pct() === '');
    ok('不挡按钮', await card.evaluate(e => getComputedStyle(e).pointerEvents) === 'none'); await p.evaluate(() => J.end()); ok('没成功：直接收掉', await card.count() === 0); ok('没有文件：不跳', await p.evaluate(() => { gUp([], 'x').ok('x'); return !document.querySelector('.g-upc'); }));
    const wb = new (require('../vendor/exceljs.min.js').Workbook)(), bad = Buffer.from('不是 Excel'), up = () => p.locator('#pick'); wb.addWorksheet('Sheet1').addRows([['序号', '订单编号', '会员姓名', '使用人姓名', '商品标题', '备注'], [1, 'F1', '假甲', '假甲', '假商品', ''], [2, 'F2', '假乙', '假乙', '假商品', '']]);
    const good = Buffer.from(await wb.xlsx.writeBuffer()), X = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'; await p.evaluate(() => { window.seen = []; new MutationObserver(() => { const e = document.querySelector('.g-upc em'), t = document.querySelector('.g-upc small'); if (t) seen.push((e.textContent || '-') + ' ' + t.textContent); }).observe(document.body, { subtree: true, childList: true, characterData: true }); });
    await up().setInputFiles([1, 2, 3, 4].map(i => ({ name: '假技术单 ' + i + '.12.2026.xlsx', mimeType: X, buffer: good }))); await p.locator('.g-upc.ok').waitFor({ timeout: 20000 }); const seen = await p.evaluate(() => seen);
    ok('技术单：照真的第几个算', ['0%', '25%', '50%', '75%'].every((x, i) => seen.some(t => t.startsWith(x) && t.includes('正在审核第 ' + (i + 1) + ' / 4 个'))), [...new Set(seen)]); ok('技术单：最后说几张里几张没问题', /审核完成：\d+ 张里 \d+ 张没问题（\d+%）/.test(await txt()), await txt());
    await p.locator('.g-upc').waitFor({ state: 'detached', timeout: 8000 }); ok('过几秒自己收掉', true);
    const o = await open('handbook/#orders'), f = o.frameLocator('iframe[src*="orders"]'), c2 = f.locator('.g-upc'), dlg = f.locator('dialog.g-notice[open]'), bad2 = () => f.locator('#file').setInputFiles({ name: '假.xlsx', mimeType: X, buffer: bad });
    await bad2(); await dlg.waitFor(); ok('读不懂的文件：收掉、只讲原因，不会打勾', await c2.count() === 0);
    await o.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached' }); await f.locator('body').evaluate(() => { HTMLElement.prototype.showPopover = () => { throw new Error('假的坏掉'); }; }); await bad2(); await dlg.waitFor(); ok('动画坏掉：文件照样读，也不会留一张卡在画面上', /读不懂|找不到/.test(await dlg.innerText()) && await c2.count() === 0);
  });

  test('上传卡：有没读到的不打勾、不写 100%；读不到不会一直转', async () => {
    const XL = require('../vendor/exceljs.min.js'), X = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', book = async rows => { const w = new XL.Workbook(); w.addWorksheet('Sheet1').addRows(rows); return Buffer.from(await w.xlsx.writeBuffer()); }, fl = (name, buffer) => ({ name, mimeType: X, buffer }), junk = Buffer.from('不是 Excel');
    const H = ['序号', '订单编号', '会员姓名', '使用人姓名', '商品标题', '备注'], tech = await book([H, [1, 'F1', '假甲', '假甲', '假商品', ''], [2, 'F2', '假乙', '假乙', '假商品', '']]);
    const card = p => p.locator('.g-upc'), part = async (p, re) => { await p.locator('.g-upc.part').waitFor({ timeout: 15000 }); const t = await card(p).locator('small').innerText(); return re.test(t) && !/%/.test(t) ? true : (console.log('    卡片写：' + t), false); }, none = async p => { await p.waitForTimeout(300); await card(p).waitFor({ state: 'detached', timeout: 15000 }); return true; };
    let p = await open('tech/', 'dongfangcs'); await p.locator('#pick').setInputFiles([fl('假一 1.12.2026.xlsx', tech), fl('假坏 2.12.2026.xlsx', junk), { name: '旧版.xls', mimeType: 'application/vnd.ms-excel', buffer: junk }]); ok('技术单：一好、一坏、一个旧版：说几个没审到，不打勾', await part(p, /审到 2 张，\d 张没问题。2 个文件没审到/));
    ok('旧版 .xls 没审：页面上讲', /这些没有审核：旧版\.xls/.test(await p.locator('#app').innerText()));
    p = await open('tech/', 'dongfangcs'); await p.locator('#pick').setInputFiles(fl('假坏 2.12.2026.xlsx', junk)); ok('技术单：一张都没审到：不打勾', await none(p) && !(await p.locator('.g-upc.ok').count()));
    p = await open('wuxing/', 'dongfangcs'); const pair = [['订单基本信息', '', '', '使用人信息', '', '配制信息'], ['', '', '', '', '', '大门'], ['序号', '订单编号', '商品标题', '使用人姓名', '大门方向', '数字', '数字', '数字', '数字', '数字', '数字', '数字', '数字', '数字', '配制人', '审核人'], [1, 'F1', '假商品', '假甲', '东', 1, 2, 3, 4, 5, 6, 7, 8, 9, '假', '']];
    await p.locator('input[type=file]').first().setInputFiles([fl('假五行.xlsx', await book(pair)), fl('假坏.xlsx', junk)]); ok('五行：一好一坏：不写百分比', await part(p, /审到 1 单，\d 单没问题。1 个文件没审到/));
    p = await open('wuxing/', 'dongfangcs'); const one = await book(pair), pick = p.locator('input[type=file]').first(); await pick.setInputFiles(Array.from({ length: 12 }, (_, i) => fl('大批' + i + '.xlsx', one))); await pick.setInputFiles(fl('小批.xlsx', one)); await p.locator('.g-upc.ok').waitFor({ timeout: 20000 }); await p.waitForTimeout(1500);
    ok('五行：中途换一批：页面留后来那批', await p.evaluate(() => /小批/.test(document.querySelector('#out').innerText) && !/大批/.test(document.querySelector('#out').innerText)));
    p = await open('pack/#factory', 'dongfangcs'); await p.locator('#factory-pick').setInputFiles(fl('假坏.xlsx', junk)); ok('外加工：读不出来：不打勾', await none(p) && /读不出来/.test(await p.locator('body').innerText()));
    // 整包 zip：里面的旧版 .xls 没审，也要讲
    const ZIP = require('../vendor/jszip.min.js'), pack = async o => { const z = new ZIP(); for (const k in o) z.file(k, o[k]); return z.generateAsync({ type: 'nodebuffer' }); }, zf = (name, buffer) => ({ name, mimeType: 'application/zip', buffer });
    const mix = await pack({ '假一 1.12.2026.xlsx': tech, '里面旧版.xls': junk, '__MACOSX/里面旧版.xls': junk, '说明.txt': 'x' }), has = (q, re) => async x => re.test(await x.locator(q).innerText());
    p = await open('tech/', 'dongfangcs'); await p.locator('#pick').setInputFiles([zf('整包.zip', mix), zf('空包.zip', await pack({ 'a.txt': 'x' }))]); ok('技术单：zip 里的旧版 .xls 和空的 zip：都讲是哪个', await part(p, /审到 2 张，\d 张没问题。2 个文件没审到/) && await has('#app', /里面旧版\.xls（在「整包\.zip」里）、空包\.zip（zip 里：a\.txt）/)(p));
    await p.getByText('检查员工的单').first().click(); await p.locator('#cpick').setInputFiles(zf('整包.zip', mix)); ok('检查员工的单：同样的 zip 也讲', await part(p, /检查了 1 份，\d 份全对。1 个文件没检查/) && await has('#app', /没有检查：里面旧版\.xls/)(p));
    p = await open('wuxing/', 'dongfangcs'); await p.locator('input[type=file]').first().setInputFiles(zf('整包.zip', await pack({ '假五行.xlsx': one, '里面旧版.xls': junk }))); ok('五行：zip 里的旧版 .xls 也讲', await part(p, /1 个文件没审到/) && await has('#out', /里面旧版\.xls（在「整包\.zip」里/)(p));
    p = await open('pack/#factory', 'dongfangcs'); await p.evaluate(() => { FactoryUrgent.processFile = async () => ({ outputs: [{ name: '假.xlsx', count: 1, buffer: new ArrayBuffer(0) }], problems: [] }); }); await p.locator('#factory-pick').setInputFiles([fl('假外加工.xlsx', tech), { name: '旧版.xls', mimeType: 'application/vnd.ms-excel', buffer: junk }]); ok('外加工：旧版 .xls 没整理：讲出来', await part(p, /1 个要看/) && await has('#factory-out', /旧版\.xls：没有整理/)(p));
    p = await open('pack/', 'dongfangcs'); await p.locator('#mpick').setInputFiles(fl('名册（图）1.12.2026.xlsx', tech)); await p.locator('.g-upc.ok').waitFor({ timeout: 15000 }); ok('文件整理：一个文件不写百分比、打勾', /一共 1 个文件/.test(await card(p).locator('small').innerText()));
    await p.locator('#mpick').setInputFiles(fl('名册（图）1.12.2026.xlsx', tech)); await p.locator('.g-upc.ok').waitFor({ timeout: 15000 }); ok('同一份再放一次：不吵', !(await p.locator('.g-upc.part').count())); await p.locator('#mpick').setInputFiles(fl('名册（图）1.12.2026.xlsx', await book([H, [1, 'F9', '假丙', '假丙', '假商品', '']]))); await p.locator('.g-upc small', { hasText: '换成新的' }).waitFor({ timeout: 15000 }); ok('同名、内容改过：自动换成新的，也讲是哪个', (await p.locator('.g-upc.ok').count()) === 1 && /同名的已经换成新的：名册/.test(await p.locator('#toast').innerText()) && await p.evaluate(() => /一共 1 个文件/.test(document.querySelector('.g-upc small').textContent)));
    const inZip = async (q, name) => { const [d] = await Promise.all([p.waitForEvent('download'), q.locator('[data-zip="roster"]').click()]), z = await ZIP.loadAsync(require('fs').readFileSync(await d.path())), w = new XL.Workbook(); await w.xlsx.load(await z.file(name).async('nodebuffer')); return [Object.keys(z.files).length, w.worksheets[0].getCell('B2').value]; };
    ok('下载的 zip：只有一份，是新的内容', JSON.stringify(await inZip(p, '名册（图）1.12.2026.xlsx')) === '[1,"F9"]');
    const v = n => book([H, [1, n, '假丙', '假丙', '假商品', '']]), RN = '名册（图）3.12.2026.xlsx';
    await p.locator('#mpick').setInputFiles(zf('两边.zip', await pack({ ['国内/' + RN]: await v('甲1'), ['海外/' + RN]: await v('乙2') }))); ok('同一次放进来两份同名：不自动换，页面写留了哪份、没加哪份', await part(p, /1 个跟这次放的另一份同名，没加/) && await has('main', /留了「国内\/名册（图）3\.12\.2026\.xlsx」，没加「海外\/名册（图）3\.12\.2026\.xlsx」/)(p));
    await p.locator('#mpick').setInputFiles([zf('坏.zip', junk), fl('名册（图）1.12.2026.xlsx', Buffer.alloc(0)), fl(RN, await v('丙3')), fl('名册（图）5.12.2026.xlsx', await v('丁4'))]); ok('夹着坏的：后面照样读、照样换；坏的不会换掉好的；页面写哪几个', await part(p, /一共 3 个文件，1 个换成新的。2 个读不出来，没加/) && await has('main', /读不出来，没有加进来：坏\.zip、名册（图）1\.12\.2026\.xlsx/)(p) && JSON.stringify(await inZip(p, RN)) === '[3,"丙3"]');
    await p.evaluate(async ([a, b, n]) => { const mk = (t, ms, k) => { const u = Uint8Array.from(atob(t), c => c.charCodeAt(0)), f = new File([u], k); f.arrayBuffer = () => new Promise(r => setTimeout(() => r(u.buffer), ms)); return f; }, drop = fs => { const e = new Event('drop', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'dataTransfer', { value: { files: fs, types: ['Files'] } }); document.querySelector('#mdrop').dispatchEvent(e); }; drop([mk(btoa('xx'), 300, '坏二.zip'), mk(a, 500, '名册（图）6.12.2026.xlsx')]); await new Promise(r => setTimeout(r, 400)); drop([mk(b, 0, n)]); await new Promise(r => setTimeout(r, 2500)); }, [(await v('戊')).toString('base64'), (await v('己')).toString('base64'), RN]);
    ok('两批叠在一起：前一批坏的还是看得到', await has('main', /没有加进来：坏二\.zip/)(p) && /4 份/.test(await p.locator('.pk-panel .pk-count').first().innerText()));
    await p.locator('[data-clear]').click(); await p.evaluate(async ([a, b, n]) => { const mk = (t, ms) => { const u = Uint8Array.from(atob(t), c => c.charCodeAt(0)), f = new File([u], n); f.arrayBuffer = () => new Promise(r => setTimeout(() => r(u.buffer), ms)); return f; }, drop = f => { const e = new Event('drop', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'dataTransfer', { value: { files: [f], types: ['Files'] } }); document.querySelector('#mdrop').dispatchEvent(e); }; drop(mk(a, 900)); await new Promise(r => setTimeout(r, 150)); drop(mk(b, 0)); await new Promise(r => setTimeout(r, 2500)); }, [(await v('旧')).toString('base64'), (await v('新')).toString('base64'), RN]);
    ok('先放的读得慢：不会把后来那份盖回去', JSON.stringify(await inZip(p, RN)) === '[1,"新"]');
    p = await open('name/', 'dongfangcs'); await p.waitForTimeout(500); const say = p.locator('dialog.g-notice[open]'), run = p.evaluate(() => { const f = new File([new Uint8Array(20)], '假技术单.xlsx'); f.arrayBuffer = () => Promise.reject(new Error('假的读不到')); return loadWithBuffers([f]); }); await say.first().waitFor({ timeout: 15000 }); ok('名字审核：读不到：讲出来，卡片收掉', /假技术单\.xlsx/.test(await say.first().innerText()) && (await run, await none(p)));
    await p.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); window.requestAnimationFrame = () => 0; }); ok('分页在背景：不会等画面', await p.evaluate(async () => { const J = gUp([new File(['x'], 'a.xlsx')], 'x'), t = performance.now(); for (let i = 0; i < 20; i++) await J.step(i, 20, 'x'); J.end(); return performance.now() - t < 500; }));
  });

  test('未提交订单提醒：订单列表，人手勾的不被盖掉、不漏不重寄', async () => {
    const X = require('../vendor/xlsx.full.min.js'), ago = n => { const d = new Date(Date.now() - n * 864e5), z = v => ('0' + v).slice(-2); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' 09:00:00'; };
    const HD = ['订单编号', '会员姓名', '服务中心编号', '服务中心名称', '商品标题', '财务审核时间'], code = i => 'A2000' + ('0' + i).slice(-2);
    const file = rows => { const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([HD].concat(rows)), '订单'); return { name: '订单列表.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'buffer', bookType: 'biff8' })) }; };
    const o = (no, c, d) => [no, '学员假', c, '假中心' + c, '假工具', ago(d)];
    const p = await open('handbook/'), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }; let sent = null, hist = [], drop = false, hold = null, nid = 1;
    const cs = []; for (let i = 1; i <= 35; i++) cs.push({ id: i, code: code(i), name: '假中心' + i, email: 'c' + i + '@example.com' }); cs.push({ id: 90, code: 'A200090', name: '假双', email: 'x@example.com' }, { id: 91, code: 'A200090', name: '假双', email: 'y@example.com' });
    let late; const gate = new Promise(g => { late = g; });   // 名单比文件晚到
    await p.context().route(/mail_centers\?/, async r => { await gate; return r.fulfill({ status: 200, headers: h, json: cs }); });
    await p.context().route(/mail_templates/, r => r.fulfill({ status: 200, headers: h, json: [{ id: 1, title: '假格式', subject: '平常主旨', body: '平常内容' }] }));
    await p.context().route(/mail_outbox/, r => r.fulfill(hist ? { status: 200, headers: h, json: hist } : { status: 500, headers: h, body: '' })); await p.context().route(/mail_notice_files/, r => r.fulfill({ status: 200, headers: h, json: [] }));
    await p.context().route(/rpc\/mail_notice_queue/, async r => { if (r.request().method() !== 'POST') return r.fulfill({ status: 200, headers: h }); if (drop) return r.abort(); sent = r.request().postDataJSON(); if (hold) await hold; return r.fulfill({ status: 200, headers: h, json: nid }); });
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'), $ = (s, o) => f.locator(s, o), picked = () => $('#picked').innerText(), row = c => $('#clist li', { hasText: c + ' ·' });
    const yes = async () => { await $('dialog[open] .gn-ok').click(); await p.waitForTimeout(500); }, close = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }, put = async x => { await $('#odFile').setInputFiles(x); await p.waitForTimeout(500); };
    await $('#odPick').waitFor(); await still(p); await p.waitForTimeout(500);
    await put({ name: '假.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from('<table><tr><td>订单编号</td></tr></table>') }); ok('网页改名的假文件：挡下来', /不是真的 Excel/.test(await $('dialog[open]').innerText())); await close();
    const many = []; for (let i = 1; i <= 35; i++) many.push(o('N' + i + '.', code(i), 20 + i)); many.push(o('D1.', 'A200090', 30), o('E1.', code(2), 6));
    await put(file(many)); ok('名单还没到：讲清楚', /名单还没读到[^]*模版也还没读到/.test(await $('#odWarn').innerText())); late(); await $('#picked', { hasText: '已勾' }).waitFor({ timeout: 8000 }).catch(() => {});   // 名单和寄出纪录都到了才会勾
    ok('名单后到也会勾，最多 30 个；两个邮箱的不自动勾', await picked() === '已勾 30 个' && !(await row('A200090').first().locator('input').isChecked()) && /几个邮箱.*x@example.com/.test(await $('#odWarn').innerText()), await picked());
    await row(code(1)).locator('label').click(); await $('#grace').fill('8'); ok('取消的中心，改天数不会勾回来', !(await row(code(1)).locator('input').isChecked()) && await picked() === '已勾 30 个'); await $('#grace').fill('7');
    await $('#subj').fill('改过的主旨 [Order Count]'); await $('#send').click(); await yes();
    ok('寄完第一批：剩下 4 个自动勾、改过的字还在、取消的没勾', sent.p_items.length === 30 && await picked() === '已勾 4 个' && /^改过的主旨/.test(await $('#subj').inputValue()) && !(await row(code(1)).locator('input').isChecked()) && /还有 4 个中心没寄/.test(await $('dialog[open]').innerText()), await picked()); await close();
    await $('#grace').fill('4'); ok('多出来的单：说还没寄、会再勾', /另有 1 单没寄/.test(await row(code(2)).innerText()) && await picked() === '已勾 5 个', await picked()); await $('#pickNone').click(); await $('#grace').fill('5'); await $('#grace').fill('4');
    ok('按过「全部取消」就不自动勾', await picked() === '还没勾', await picked()); await row(code(2)).locator('label').click(); ok('只寄没寄过的那一单', /E1\./.test(await $('#preview').innerText()) && !/N2\./.test(await $('#preview').innerText()));
    await $('#grace').fill(''); ok('天数清空：说还照几天算', /还是照 4 天/.test(await $('#odWarn').innerText())); await $('#grace').fill('4');
    drop = true; await $('#send').click(); await yes(); ok('断线：叫人先看寄出纪录，不当成已寄', /可能已经排进去/.test(await $('dialog[open]').innerText()) && /另有 1 单/.test(await row(code(2)).innerText())); await close(); drop = false;
    let go; hold = new Promise(g => { go = g; }); await $('#send').click(); await yes(); ok('上传中：订单列表那块锁住', await $('#odCard').evaluate(e => e.inert)); go(); hold = null; await p.waitForTimeout(500); await close();
    await $('#tpl').selectOption('1'); await $('#pickNone').click(); await row(code(3)).locator('label').click(); await $('#body').fill('给三号的通知'); await $('#grace').fill('6');
    ok('写平常通知时改天数：勾的、写的都不动', await picked() === '已勾 1 个' && await row(code(3)).locator('input').isChecked() && await $('#body').inputValue() === '给三号的通知');
    await put(file([o('Z1.', code(3), 30), o('N4.', code(4), 24)])); ok('写到一半放文件：先问', /换成超期提醒/.test(await $('dialog[open]').innerText())); await close(); ok('不要：原样', await $('#body').inputValue() === '给三号的通知' && await $('#tpl').inputValue() === '1');
    await put(file([o('Z1.', code(3), 30), o('N4.', code(4), 24)])); await yes(); ok('换掉：寄过的单不再勾，新的单才勾', await picked() === '已勾 1 个' && await row(code(3)).locator('input').isChecked() && /已排队寄出/.test(await row(code(4)).innerText()), await picked());
    const at = new Date().toISOString(), H = l => { hist = l.map(([status, i, nid], k) => ({ id: k, notice_id: nid, center_id: i, status, error: null, mail_centers: { code: code(i), name: '假' }, mail_notices: { subject: '超期订单提醒（假）', created_by: '假客服', created_at: at } })); }, re = async () => { await $('#reload').click(); await p.waitForTimeout(700); }, tag = c => row(c).innerText();
    // 同一个中心寄两封：先寄旧单（通知 101），多出来的单再寄（通知 102）
    const two = file([o('P20.', code(6), 20), o('P6.', code(6), 6)]), send = async () => { await $('#send').click(); await yes(); await $('dialog[open]', { hasText: '排队' }).waitFor(); await close(); };
    const fresh = async () => { hist = []; await p.reload(); await p.waitForTimeout(500); if (!(await $('#odPick').count())) await toNotice(p); await $('#clist label').first().waitFor(); await still(p); await p.waitForTimeout(500); };
    const both = async () => { await fresh(); await put(two); nid = 101; await send(); await $('#grace').fill('5'); nid = 102; await send(); };
    await both(); ok('两封都寄了：已排队', /已排队寄出/.test(await tag(code(6))));
    H([['cancelled', 6, 101], ['sent', 6, 102]]); await re(); ok('第一封取消：只有那一单变回没寄', /另有 1 单没寄 · 最久 15 天/.test(await tag(code(6))), await tag(code(6)));
    await both(); H([['sent', 6, 101], ['failed', 6, 102]]); await re(); ok('第二封没寄出：只有第二单没寄，讲出来', /另有 1 单没寄 · 最久 1 天 · 上次没寄出/.test(await tag(code(6))), await tag(code(6)));
    await fresh(); H([['sent', 6, 101], ['cancelled', 6, 102]]); await re(); await put(two); ok('重开页面：有一封寄过，标今天寄过、不自动勾', /今天寄过/.test(await tag(code(6))) && await picked() === '还没勾', await tag(code(6)));
    await fresh(); await put(file([o('Q1.', code(7), 30), o('Q2.', code(8), 30)])); ok('两个中心勾好', await picked() === '已勾 2 个'); sent = null; H([['queued', 7, 200]]); await $('#send').click(); await p.waitForTimeout(600);
    ok('同事刚寄过：拿掉、叫人再看，没有寄', /刚刚寄过/.test(await $('dialog[open]').innerText()) && await picked() === '已勾 1 个' && !sent); await close();
    await $('#body').fill('Dear [Service Center Name], 没有单'); ok('订单清单被删掉：不能寄', await $('#send').isDisabled() && /Order List/.test(await $('#problems').innerText()));
    await row(code(9)).locator('label').click(); await $('#tpl').selectOption('1'); ok('换成平常格式：自动勾的拿掉，自己勾的留着', await picked() === '已勾 1 个' && await row(code(9)).locator('input').isChecked(), await picked());
    hist = null; await p.reload(); await p.waitForTimeout(500); if (!(await $('#odPick').count())) await toNotice(p); await $('#clist label').first().waitFor(); await still(p); await p.waitForTimeout(500);
    await put(two); ok('纪录读不到：讲出来、不自动勾', /不知道今天寄过/.test(await $('#odWarn').innerText()) && await picked() === '还没勾', await picked());
    ok('没有程序错误', !p.errs.filter(e => !/Failed to load|ERR_FAILED/.test(e)).length, p.errs);
  });
  test('未提交订单提醒：换语言、设置信息模版', async () => {
    const X = require('../vendor/xlsx.full.min.js'), O = require('../handbook/notice/overdue.js').TPL, h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, p = await open('handbook/');
    const d = new Date(Date.now() - 20 * 864e5), z = v => ('0' + v).slice(-2), wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['订单编号', '会员姓名', '服务中心编号', '服务中心名称', '商品标题', '财务审核时间'], ['T1', '学员甲', 'A100001', '假中心', '假工具', d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate())]]), '订单');
    let T = [Object.assign({ id: 11, kind: 'overdue_mail', title: '邮件', updated_at: 'v1' }, O.overdue_mail), Object.assign({ id: 12, kind: 'overdue_wa', title: 'WhatsApp', updated_at: 'v1' }, O.overdue_wa), { id: 2, kind: 'notice', title: '只有英文的', subject: 'Hi', body: 'Hello', subject_zh: '', body_zh: '', updated_at: 'v1' }], taken = false, saved = null, sent = null, locked = false;
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base.slice(0, -1) });
    await p.context().route(/mail_centers\?/, r => r.fulfill({ status: 200, headers: h, json: [{ id: 1, code: 'A100001', name: '假中心', email: 'c@example.com' }] }));
    await p.context().route(/mail_templates/, async r => { const m = r.request().method(), u = decodeURIComponent(r.request().url()); if (m === 'PATCH') { saved = [u, r.request().postDataJSON()]; locked = await $('#setForm').evaluate(e => e.inert); if (taken) return r.fulfill({ status: 200, headers: h, json: [] }); const x = T.find(y => u.includes('id=eq.' + y.id + '&')); Object.assign(x, saved[1], { updated_at: 'v2' }); return r.fulfill({ status: 200, headers: h, json: [x] }); } return r.fulfill({ status: 200, headers: h, json: T }); });
    await p.context().route(/rpc\/mail_notice_queue/, r => { if (r.request().method() === 'POST') sent = r.request().postDataJSON(); return r.fulfill({ status: 200, headers: h, json: 1 }); });
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'), $ = (s, o) => f.locator(s, o), esc = async () => { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }, say = () => $('dialog.g-notice[open]').innerText(); await $('#clist label').first().waitFor(); await still(p);
    await $('#odFile').setInputFiles({ name: '假.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'buffer', bookType: 'biff8' })) }); await $('#wa pre').first().waitFor({ state: 'attached' });
    ok('一开始是英文', /^Reminder/.test(await $('#preview b').innerText()) && /Overdue: 13 days/.test(await $('#preview').innerText()));
    await $('[data-lang=zh]').click(); await p.waitForTimeout(200); const v = await $('#preview').innerText(); ok('换成中文：邮件、WhatsApp 都换', /提醒：有 1 张订单还没提交/.test(v) && /超期：13 天/.test(v) && !/Overdue|\[/.test(v) && /有订单还没提交/.test(await $('#wa pre').first().textContent()), v);
    ok('没有中文版的格式：写明只有英文', /只有英文的（只有英文）/.test(await $('#tpl').innerText()));
    const [dl] = await Promise.all([p.waitForEvent('download'), $('#wa button', { hasText: '下载 Excel' }).click()]), x1 = X.read(fs.readFileSync(await dl.path())); ok('Excel 栏名也是中文', x1.SheetNames[0] === '未提交订单' && X.utils.sheet_to_json(x1.Sheets[x1.SheetNames[0]], { header: 1 })[0][0] === '订单编号');
    await $('#setOpen').click(); await $('#set[open]').waitFor(); ok('设置：中英文并排、有原本的内容', /^Dear/.test(await $('#bEn').inputValue()) && /您好/.test(await $('#bZh').inputValue()) && await $('#setTpl option').count() === 3);
    if (process.env.SHOT) { await p.waitForTimeout(300); await p.screenshot({ path: process.env.SHOT.replace('.png', '-set.png') }); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400); await p.screenshot({ path: process.env.SHOT.replace('.png', '-set2.png') }); await p.setViewportSize({ width: 1440, height: 900 }); }
    const zh = await $('#bZh').inputValue(); await $('#bZh').fill('给 A100001 [Order List]'); await $('#setSave').click(); ok('模版写死某个中心：不给存', /不能写某一个中心/.test(await $('#setErr').innerText()) && !saved); await $('#bZh').fill('没有清单'); await $('#setSave').click(); ok('漏了订单清单：不给存', /中文版少了 \[Order List\]/.test(await $('#setErr').innerText()) && !saved);
    await esc(); ok('没存就关：先问', /还没存/.test(await say())); await $('dialog.g-notice[open] button', { hasText: '继续改' }).click(); await p.waitForTimeout(300); ok('继续改：字还在', await $('#bZh').inputValue() === '没有清单');
    await $('#bZh').fill('新的中文 [Service Center Name]\n'); await $('#setKeys button', { hasText: '订单清单' }).click(); ok('可以按钮插入订单清单', /新的中文[^]*\[Order List\]/.test(await $('#bZh').inputValue()), await $('#bZh').inputValue());
    taken = true; await $('#setSave').click(); await p.waitForTimeout(300); ok('同事刚改过：不盖掉，写的字还在', /同事刚改过/.test(await $('#setErr').innerText()) && /新的中文/.test(await $('#bZh').inputValue()) && await $('#set').evaluate(e => e.open)); taken = false;
    await $('#setSave').click(); ok('存的时候锁住，不能换模版', locked); await p.waitForTimeout(400); ok('存好：带修改时间、信马上换成新的', 'updated_by' in saved[1] && /id=eq\.11&updated_at=eq\.v1/.test(saved[0]) && /存好了/.test(await say()) && /新的中文 假中心/.test(await $('#preview').innerText()), saved[0]); await esc();
    await $('#setOpen').click(); await $('#set[open]').waitFor(); await $('#setTpl').selectOption('12'); ok('WhatsApp 没有主旨', !(await $('#sEn').isVisible())); await $('#bZh').fill('微信版 [Order List]'); await $('#setSave').click(); await p.waitForTimeout(400); await esc();
    await $('#wa button', { hasText: '复制 WhatsApp' }).click(); await p.waitForTimeout(200); ok('复制到的是改过的', /^微信版 1\. 订单编号：\*T1\*/.test(await p.evaluate(() => navigator.clipboard.readText())));
    await $('#wa button', { hasText: '寄邮件' }).click(); await $('dialog.g-notice[open] .gn-ok').click(); await p.waitForTimeout(500); ok('寄出的是改过的中文版', sent && /^新的中文 假中心[^]*学员甲/.test(sent.p_items[0].body) && /有 1 张订单/.test(sent.p_items[0].subject), sent && sent.p_items); await esc();
    // 同事在别台改了模版：旧的不寄；按重新整理就换成新的
    Object.assign(T[0], { body_zh: '同事的版本 [Order List]', updated_at: 'v9' }); sent = null; await $('#wa button', { hasText: '再寄一次邮件' }).click(); await p.waitForTimeout(600); ok('同事改过模版：先不寄，请他重新整理', /同事刚改过/.test(await say()) && !sent, await say()); await esc();
    await $('#reload').click(); await p.waitForTimeout(500); ok('重新整理：信换成同事的版本', /^同事的版本/.test(await $('#body').inputValue()), await $('#body').inputValue());
    await $('#wa button', { hasText: '再寄一次邮件' }).click(); await p.waitForTimeout(600); ok('再按就可以寄', /寄邮件给这个中心/.test(await say())); await esc();
    await $('#body').fill('自己写的 [Order List]'); Object.assign(T[0], { body_zh: '又改了 [Order List]', updated_at: 'v10' }); await $('#reload').click(); await p.waitForTimeout(500); ok('自己改过的信：重新整理不会盖掉', await $('#body').inputValue() === '自己写的 [Order List]' && await $('#tpl').inputValue() === 'file');
    await $('#body').fill('自己改过 [Order List]'); await $('[data-lang=en]').click(); await p.waitForTimeout(300); ok('信改过再换语言：先问', /改过的字会不见/.test(await say())); await esc(); ok('先不要：都没动', await $('#body').inputValue() === '自己改过 [Order List]' && await $('[data-lang=zh]').getAttribute('aria-pressed') === 'true');
    ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('未提交订单提醒：Excel 组件卡住、载错', async () => {
    const X = require('../vendor/xlsx.full.min.js'), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, p = await open('handbook/'); let how = 'hang';
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['订单编号', '会员姓名', '服务中心编号', '服务中心名称', '商品标题', '财务审核时间'], ['T1', '学员甲', 'A100001', '假中心', '假工具', '2026-01-01']]), '订单');
    await p.context().route(/mail_centers\?/, r => r.fulfill({ status: 200, headers: h, json: [{ id: 1, code: 'A100001', name: '假中心', email: 'c@example.com' }] }));
    await p.context().route(/exceljs\.min/, r => how === 'hang' ? undefined : how === 'page' ? r.fulfill({ status: 200, contentType: 'text/javascript', body: '/* 登入页 */' }) : r.continue());
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'), mail = f.locator('#wa button').nth(1), say = () => f.locator('dialog.g-notice[open]'); await f.locator('#clist label').first().waitFor(); await still(p);
    await p.frames().find(x => /handbook\/notice\//.test(x.url())).evaluate(() => { const t = window.setTimeout; window.setTimeout = (g, ms, ...a) => t(g, ms === 30000 ? 2500 : ms, ...a); });   // 不用真的等 30 秒
    await f.locator('#odFile').setInputFiles({ name: '假.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'buffer', bookType: 'biff8' })) }); await mail.click(); await p.waitForTimeout(1200);
    ok('等组件时：按钮写正在准备、不能再按', await mail.innerText() === '正在准备…' && await mail.isDisabled(), await mail.innerText());
    await say().waitFor(); ok('一直没回应：会讲，按钮恢复', /没载到/.test(await say().innerText()) && await mail.innerText() === '寄邮件' && await mail.isEnabled(), await mail.innerText()); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    how = 'page'; await mail.click(); await say().waitFor(); ok('载到的是别的东西：也讲没载到', /没载到/.test(await say().innerText())); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    how = 'ok'; await mail.click(); await f.locator('dialog[open]', { hasText: 'c@example.com' }).waitFor({ timeout: 15000 }); ok('网络好了，再按就行', true); ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('有新版自己换', async () => {
    const old = made, later = () => { made = new Date(Date.parse(made) + 6e4).toUTCString(); }, p = await open('handbook/mail/'), bar = () => p.locator('#hqUpdate'), mark = () => p.evaluate(() => { window.tOld = 1; }), still = () => p.evaluate(() => window.tOld === 1), idle = () => p.evaluate(() => { window.hqActive = 0; });
    const poke = () => p.evaluate(() => { const n = Date.now; Date.now = () => n() + 4e4; document.dispatchEvent(new Event('visibilitychange')); });   // 当作过了一阵子才切回来
    const gone = () => p.waitForFunction(() => window.tOld !== 1, null, { timeout: 8000 }).then(() => true, () => false);
    await p.waitForTimeout(3500); await mark(); await poke(); await p.waitForTimeout(800); ok('没有新版：不动', await still() && !(await bar().count()));
    later(); await idle(); await poke(); ok('有新版、没在写：自己换', await gone()); await p.waitForTimeout(4500); ok('换好就不再跳', !(await bar().count()) && await p.evaluate(() => Date.parse(document.lastModified)) === Date.parse(made), [made, await p.evaluate(() => document.lastModified)]);
    await mark(); await p.evaluate(() => { document.getElementById('reply').value = '写到一半'; }); later(); await idle(); await poke(); await bar().waitFor(); await p.waitForTimeout(500); ok('写到一半：只提醒，不换', await still() && /写完/.test(await bar().innerText())); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-u.png') });
    await p.evaluate(() => { document.getElementById('reply').value = ''; window.hqActive = 0; document.dispatchEvent(new Event('visibilitychange')); }); ok('写完停下来：自己换', await gone());
    const X = require('../vendor/xlsx.full.min.js'), q = await open('handbook/#notice'); await q.frameLocator('iframe[title="未提交订单提醒"]').locator('#odFile').waitFor({ state: 'attached' }); await q.waitForTimeout(3500); await q.evaluate(() => { window.tOld = 1; });
    const fr = q.frames().find(x => /handbook\/notice\//.test(x.url())), wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['订单编号', '会员姓名', '服务中心编号', '服务中心名称', '商品标题', '财务审核时间'], ['T1', '学员甲', 'A100001', '假中心', '假工具', '2026-01-01']]), '订单');
    await fr.locator('#odFile').setInputFiles({ name: '假.xls', mimeType: 'application/vnd.ms-excel', buffer: Buffer.from(X.write(wb, { type: 'buffer', bookType: 'biff8' })) }); await fr.locator('#wa pre').first().waitFor({ state: 'attached' }); later();
    await q.evaluate(() => { window.hqActive = 0; const n = Date.now; Date.now = () => n() + 4e4; document.dispatchEvent(new Event('visibilitychange')); }); await q.locator('#hqUpdate').waitFor(); ok('门户里放了订单列表：只提醒，不换', await q.evaluate(() => window.tOld === 1));
    // 设定页写到一半，切去别的分页：不能换
    const t = await open('handbook/mail/#settings/categories'); await t.context().route(/mail_categories/, x => x.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: [{ id: 1, name: '假类型', keywords: '旧字', sort: 1, active: true }] })); await t.reload(); await t.locator('#tBody').waitFor({ state: 'attached' }); await t.waitForTimeout(3500); await t.evaluate(() => { window.tOld = 1; document.getElementById('tBody').value = '写到一半的模版'; }); later();
    await t.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => window.tHid, configurable: true }); window.tHid = false; const n = Date.now; Date.now = () => n() + 4e4; document.dispatchEvent(new Event('visibilitychange')); }); await t.locator('#hqUpdate').waitFor(); await t.evaluate(() => { window.tHid = true; window.hqActive = 0; document.dispatchEvent(new Event('visibilitychange')); }); await t.waitForTimeout(1500);
    ok('设定写到一半、切去别的分页：字还在', await t.evaluate(() => window.tOld === 1 && document.getElementById('tBody').value === '写到一半的模版'));
    await t.locator('#hqUpdate button').click(); await t.locator('dialog.g-notice[open]').waitFor(); const askT = await t.locator('dialog.g-notice[open]').innerText(); await t.keyboard.press('Escape'); await t.waitForTimeout(500); ok('设定没存就按现在更新：先问，不要就留着', /会不见/.test(askT) && await t.evaluate(() => window.tOld === 1 && !!document.getElementById('tBody').value));
    await t.evaluate(() => { document.getElementById('tBody').value = ''; }); const heldBy = () => t.evaluate(() => { const e = new Event('hq-update', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });
    await t.locator('#catList [data-f=active]').waitFor(); const c0 = await heldBy(); await t.evaluate(() => { document.querySelector('#catList [data-f=keywords]').value = '改到一半'; }); const c1 = await heldBy(); await t.evaluate(() => { document.querySelector('#catList [data-f=keywords]').value = '旧字'; document.querySelector('#catList [data-f=active]').click(); }); const c2 = await heldBy(); await t.evaluate(() => { document.querySelector('#catList [data-f=active]').click(); }); ok('服务类型那几行改到一半也算没存，没动不算', eq([c0, c1, c2], [false, true, true]), [c0, c1, c2]);
    // 断线：等一下自己再试。按「现在更新」又取消：之后照样会换
    let cut = true; await t.route('**/handbook/mail/', x => cut && x.request().method() === 'GET' ? x.abort() : x.continue()); await t.evaluate(() => { const s = window.setTimeout; window.setTimeout = (g, ms, ...a) => s(g, ms === 30000 ? 1200 : ms, ...a); document.getElementById('tBody').value = ''; document.dispatchEvent(new Event('visibilitychange')); }); await t.waitForTimeout(600); const stay = await t.evaluate(() => window.tOld === 1); cut = false;
    ok('更新时断线：网络好了自己再试', stay && await t.waitForFunction(() => window.tOld !== 1, null, { timeout: 8000 }).then(() => true, () => false));
    await t.waitForTimeout(3500); await t.locator('body').click({ position: { x: 700, y: 5 } }); await t.evaluate(() => { window.tOld = 1; location.hash = '#t/1'; document.getElementById('reply').value = '半封信'; }); later(); await t.evaluate(() => { const n = Date.now; Date.now = () => n() + 4e4; document.dispatchEvent(new Event('visibilitychange')); });
    t.once('dialog', d => d.dismiss()); await t.locator('#hqUpdate button').click(); await t.waitForTimeout(6000); ok('按了现在更新又取消：留在原页', await t.evaluate(() => window.tOld === 1)); await t.evaluate(() => { document.getElementById('reply').value = ''; window.hqActive = -1e15; }); ok('取消过，写完还是会自己换', await t.waitForFunction(() => window.tOld !== 1, null, { timeout: 25000 }).then(() => true, () => false));
    // 抓新版的那几秒里开始写：不换
    const y = await open('handbook/mail/#settings/tpl'); await y.waitForTimeout(3500); later(); await y.route('**/handbook/mail/', async x => { if (x.request().method() === 'GET') await new Promise(k => setTimeout(k, 1200)); await x.continue(); }); await y.evaluate(() => { window.tOld = 1; window.hqActive = 0; const n = Date.now; Date.now = () => n() + 4e4; document.dispatchEvent(new Event('visibilitychange')); }); await y.waitForTimeout(600); await y.evaluate(() => { document.getElementById('tBody').value = '刚开始写'; }); await y.waitForTimeout(2500); ok('抓新版时开始写：不换', await y.evaluate(() => window.tOld === 1 && document.getElementById('tBody').value === '刚开始写'));
    // 正在看手册：只提醒
    const g = await open('handbook/'); await g.locator('.os-side .os-fn', { hasText: '手册与指引' }).click(); await g.waitForTimeout(3500); later(); await g.evaluate(() => { window.tOld = 1; window.hqActive = Date.now() - 12e4; const n = Date.now; Date.now = () => n() + 4e4; document.dispatchEvent(new Event('visibilitychange')); }); await g.locator('#hqUpdate').waitFor(); await g.waitForTimeout(500); ok('正在看手册：只提醒，不带回首页', await g.evaluate(() => window.tOld === 1));
    const tmp = path.join(require('os').tmpdir(), 'oss-' + process.pid), fd = fs.openSync(tmp, 'w'); require('child_process').execFileSync('node', [path.join(ROOT, 'deploy/upload-oss.mjs')], { env: Object.assign({}, process.env, { DRY_RUN: '1' }), stdio: ['ignore', fd, 'inherit'] }); fs.closeSync(fd); const up = fs.readFileSync(tmp, 'utf8').split('\n').filter(l => /\t/.test(l)).map(l => l.split('\t')[0]); ok('上传：网页排最后', up.length > 50 && up.findIndex(x => /\.html$/.test(x)) > up.findLastIndex(x => !/\.html$/.test(x)), up.slice(-3)); fs.unlinkSync(tmp);
    // 换过一次还是旧的（中间有人存着旧档）：说怎么办，不会一直重新整理
    const r = await open('handbook/mail/'); await r.waitForTimeout(3500); const was = made; later(); const fresh = made; await r.evaluate(t => { sessionStorage.setItem('hq-updated', t); window.tOld = 1; window.hqActive = 0; const n = Date.now; Date.now = () => n() + 4e4; document.dispatchEvent(new Event('visibilitychange')); }, fresh); await r.locator('#hqUpdate').waitFor(); ok('换不过去：不会一直跳，教他按 Ctrl+F5', /Ctrl/.test(await r.locator('#hqUpdate').innerText()) && await r.evaluate(() => window.tOld === 1));
    made = old; ok('没有程序错误', !p.errs.length && !q.errs.length, [p.errs, q.errs]);
  });
  test('邮件工单：已解决、重新开单、负责人和服务类型', async () => {
    let down = false; const p = await open('handbook/mail/'), iso = h => new Date(Date.now() - h * 36e5).toISOString(), sent = [], dlg = p.locator('dialog.g-notice[open]');
    const mk = (id, o) => Object.assign({ id, subject: '假主旨' + id, counterpart: 'fake@example.com', counterpart_name: '假学员', status: 'doing', category: '订单查询', priority: 'medium', source: 'email', assignee: '假甲', created_at: iso(200), updated_at: iso(5), last_at: iso(5), unread: false, snippet: '', first_reply_at: null, solved_at: null, prev_id: null }, o);
    const T = [mk(201, { status: 'done', solved_at: iso(1) }), mk(202, { prev_id: 201 }), mk(203, { assignee: null, category: '', status: 'new' }), mk(204, { status: 'done', solved_at: iso(71) }), mk(205, { status: 'closed', solved_at: iso(73) }), mk(206, { assignee: '假乙' }), mk(207, { status: 'done' }), mk(209, { source: 'manual', status: 'done', solved_at: iso(96) }), mk(210, { status: 'done', solved_at: iso(1) })];
    await p.context().route(u => /\/rest\/v1\//.test(u.pathname), r => { const q = r.request(), u = decodeURIComponent(q.url()), id = +(u.match(/[?&]id=eq\.(\d+)/) || [])[1], ids = (u.match(/id=in\.\(([\d,]+)\)/) || [])[1], pv = +(u.match(/prev_id=eq\.(\d+)/) || [])[1], tid = +(u.match(/ticket_id=eq\.(\d+)/) || [])[1]; let j = [];
      if (q.method() !== 'GET' && !/mail_bridge_status/.test(u) && !/unread/.test(q.postData() || '')) sent.push([u.split('/rest/v1/')[1], q.postDataJSON()]);
      if (down && /select=agent,picked|ticket_id=eq\.201/.test(u)) return r.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' }, json: { message: '坏了' } });
      if (q.method() === 'PATCH') { j = T.filter(x => ids ? ids.split(',').includes(String(x.id)) : x.id === id); const b = q.postDataJSON(); j.forEach(x => { Object.assign(x, b); if (b.status) x.solved_at = /done|closed/.test(b.status) ? iso(0) : null; }); }
      else if (/rpc\/mail_ticket_reopen/.test(u)) { T.push(mk(208, { prev_id: q.postDataJSON().p_ticket })); j = 208; } else if (/rpc\//.test(u)) j = null;
      else if (/mail_tickets\?/.test(u)) j = pv ? T.filter(x => x.prev_id === pv) : id ? T.filter(x => x.id === id) : T.filter(x => /in\.\(new/.test(u) !== /done|closed/.test(x.status));
      else if (/mail_categories\?/.test(u)) j = [{ id: 1, name: '订单查询', keywords: '', active: true, sort: 1 }]; else if (/mail_agents\?/.test(u)) j = [{ id: 1, name: '假甲', active: true }, { id: 2, name: '假乙', active: true }];
      else if (/mail_notes\?/.test(u)) j = tid === 209 ? [{ id: 5, body: '电话说好了', agent: '假甲', created_by: 'x', created_at: iso(97) }] : [];
      else if (/mail_messages\?/.test(u)) j = tid >= 202 && tid !== 206 ? [] : [{ id: 1, direction: 'in', from_addr: '假学员 <real@example.com>', to_addr: 'x@example.com', body: '旧的来信', sent_at: iso(9), files: 0 }, { id: 2, direction: 'out', from_addr: 'x@example.com', to_addr: 'fake@example.com', body: '旧的回信', sent_at: iso(8), files: 1 }, { id: 3, direction: 'out', from_addr: 'x@example.com', to_addr: 'fake@example.com', body: '补过名字', sent_at: iso(7), files: 0, agent: '假乙' }];
      r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, json: j }); });
    await p.evaluate(() => localStorage.setItem('shuyi-mail-me', '假甲'));
    const at = async id => { await p.evaluate(h => { location.hash = h; }, '#t/' + id); await p.waitForFunction(n => document.getElementById('tkNo').textContent.includes('-0' + n), id); await p.waitForTimeout(400); }, say = () => dlg.innerText(), yes = async () => { await dlg.locator('.gn-ok').click(); await p.waitForTimeout(500); };
    await p.goto(base + 'handbook/mail/#t/203'); await p.reload(); await at(203);
    ok('选了我是谁：只缺服务类型', /寄信前要先选：服务类型/.test(await p.locator('#needBox').innerText())); await p.fill('#reply', '内容'); await p.locator('#send').click(); ok('缺了就不能寄', /还没选服务类型/.test(await say()) && !sent.length, sent); await yes();
    ok('客服不能改负责，只写着会跟着谁', !(await p.locator('#tkAsg').isVisible()) && await p.locator('#tkOwn').innerText() === '未指派' && /换成 假甲 负责/.test(await p.locator('#tkOwnH').innerText()));
    await p.locator('#send').click(); ok('只缺服务类型也不能寄', /还没选服务类型/.test(await say())); await yes(); await p.selectOption('#tkCat', '订单查询'); await p.waitForTimeout(400); ok('都选了：提醒消失', !(await p.locator('#needBox').isVisible())); sent.length = 0; await p.locator('#send').click(); await p.waitForTimeout(500); ok('寄得出，带着是谁回的', sent.length === 1 && sent[0][1].p_agent === '假甲', sent);
    await at(206); sent.length = 0; await tkm(p, '#mine'); ok('别人负责的：接手先问', /现在由 假乙 负责/.test(await say()) && !sent.length); await dlg.locator('.gn-back').click(); await p.waitForTimeout(300); ok('先不要：没有换', !sent.length && await p.locator('#tkOwn').innerText() === '假乙'); await tkm(p, '#mine'); T.find(x => x.id === 206).updated_at = iso(0); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); await yes(); ok('问的时候刚好自动更新：照样换成我', sent[0] && sent[0][1].assignee === '假甲' && /假甲（我）/.test(await p.locator('#tkOwn').innerText()), sent);
    await at(206); ok('没登记的可以补、补过的写名字', /没有登记是谁回的/.test(await p.locator('#msgs').innerText()) && /假乙 回复/.test(await p.locator('#msgs').innerText()) && !/我们/.test(await p.locator('#msgs .h').allInnerTexts().then(a => a.join())) && await p.locator('.whosel').count() === 1);
    sent.length = 0; await p.selectOption('.whosel', '假甲'); await p.waitForTimeout(400); ok('补上是谁回的', sent[0] && /mail_message_by/.test(sent[0][0]) && sent[0][1].p_id === 2 && sent[0][1].p_agent === '假甲', sent);
    sent.length = 0; await tkm(p, '#solve'); ok('标成已解决：先问', /标成「已解决」/.test(await say()) && /3 天内还能改回来/.test(await say()) && !sent.length); await dlg.locator('.gn-back').click(); await p.waitForTimeout(400); ok('还没：什么都没改', !sent.length && await p.inputValue('#tkStatus') === 'doing');
    await p.selectOption('#tkStatus', 'closed'); await dlg.waitFor(); await p.keyboard.press('Escape'); await p.waitForTimeout(400); ok('从选单改也先问，取消就跳回来', !sent.length && await p.inputValue('#tkStatus') === 'doing');
    await tkm(p, '#solve'); await yes(); ok('确定才改', sent[0] && sent[0][1].status === 'done' && await p.locator('#solvedBox').isVisible() && !(await p.locator('#reply').isVisible()) && !(await p.locator('#solve:not([hidden])').count()), sent); await p.locator('#undo').click(); await p.waitForTimeout(400); ok('刚解决：改得回来', sent[1] && sent[1][1].status === 'doing' && await p.locator('#reply').isVisible(), sent);
    await at(204); ok('差一小时满 3 天：还能换状态', !(await p.locator('#tkStatus').isDisabled()) && /剩 1 小时|剩 60 分钟|剩 59 分钟/.test(await p.locator('#svP').innerText()), await p.locator('#svP').innerText());
    await at(205); ok('过了 3 天：不能换状态，只能重新开单', await p.locator('#tkStatus').isDisabled() && !(await p.locator('#undo').isVisible()) && await p.locator('#reopen').isVisible()); ok('内部备注照样能写', await p.locator('#ntNew').isVisible());
    await at(207); ok('没有解决时间的（通知服务中心）不锁', !(await p.locator('#tkStatus').isDisabled()) && !/剩/.test(await p.locator('#svP').innerText()));
    await at(201); ok('已经有新工单接着：3 天内也锁住，指去新的', await p.locator('#tkStatus').isDisabled() && await p.locator('#svNext').getAttribute('href') === '#t/202' && !(await p.locator('#reopen').isVisible()));
    await at(202); ok('新工单看得到上一张的对话', await p.locator('.prev[open] .chat').count() === 3 && /TK-\d+-0201/.test(await p.locator('.prev summary').innerText()) && await p.locator('#tkLinks a').getAttribute('href') === '#t/201'); ok('回给上一张里最后来信的人', /回信给 real@example\.com/.test(await p.locator('#cHint').innerText()), await p.locator('#cHint').innerText());
    down = true; await at(206); await at(202); ok('上一张读不到：这一张照样打开，并说明', /之前或重复的工单读不到/.test(await p.locator('#msgs').innerText()) && await p.locator('#reply').isVisible()); down = false; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.locator('.prev').waitFor({ timeout: 8000 }); ok('云端好了会自己补回来', !/读不到/.test(await p.locator('#msgs').innerText()));
    sent.length = 0; await at(205); await p.locator('#reopen').click(); ok('重新开单：先问', /重新开单/.test(await say()) && !sent.length); await yes(); await p.waitForFunction(() => location.hash === '#t/208'); await p.waitForTimeout(400); ok('开好就到新工单，接着旧的', eq(sent[0][1], { p_ticket: 205, p_agent: '假甲' }) && await p.locator('#tkLinks a').getAttribute('href') === '#t/205', sent);
    await at(206); await p.fill('#reply', '还没寄的'); await tkm(p, '#solve'); ok('有草稿：标成已解决会提醒', /还有没寄出的内容/.test(await say())); await yes(); await p.locator('#reopen').click(); T.pop(); await yes(); await p.waitForFunction(() => location.hash === '#t/208'); await p.waitForTimeout(400); ok('草稿跟着去新工单', await p.$eval('#reply', e => e.value) === '还没寄的');
    await at(209); ok('手动工单锁住：也看得到重新开单，备注照样能写', await p.locator('#reopen').isVisible() && await p.locator('#ntNew').isVisible() && !(await p.locator('#reply').isVisible()) && await p.locator('#tkStatus').isDisabled() && !/学员再来信/.test(await p.locator('#svP').innerText())); await p.locator('#reopen').click(); T.splice(T.findIndex(x => x.id === 208), 1); await yes(); await p.waitForFunction(() => location.hash === '#t/208'); await p.waitForTimeout(400); ok('手动工单重开：看得到之前的备注', /电话说好了[\s\S]*来自 .*-0209/.test(await p.locator('#ntList').innerText()));
    await at(202); await p.fill('#reply', ''); await at(210); T.push(mk(211, { prev_id: 210 })); await p.evaluate(() => { document.getElementById('reply').value = '写到一半'; }); await p.reload(); await at(210); await p.evaluate(() => { document.getElementById('reply').value = '写到一半'; }); await p.locator('#svNext').click(); await p.waitForFunction(() => location.hash === '#t/211'); await p.waitForTimeout(400); ok('学员自动开了新工单：草稿跟过去', await p.$eval('#reply', e => e.value) === '写到一半');
    const put = async (id, text, name) => { await at(id); await p.evaluate(v => { const e = document.getElementById('reply'); e.html = v; }, '<b>' + text + '</b>'); await p.evaluate(n => { const d = new DataTransfer(); d.items.add(new File(['x'], n, { type: 'text/plain' })); const f = document.getElementById('rFile'); f.files = d.files; f.dispatchEvent(new Event('change', { bubbles: true })); }, name); };
    await put(210, '旧的字', '旧.txt'); await at(211); await p.fill('#reply', ''); await put(211, '新的字', '新.txt'); await at(210); await p.locator('#svNext').click(); await p.waitForFunction(() => location.hash === '#t/211'); await p.waitForTimeout(400);
    ok('两张都有草稿：合在一起，粗体和附件都在', /^新的字\s+旧的字$/.test(await p.$eval('#reply', e => e.value.trim())) && await p.locator('#reply b').count() === 2 && await p.locator('#rFiles button').count() === 2, [await p.$eval('#reply', e => e.value), await p.locator('#rFiles button').count()]);
    await at(210); ok('旧工单不再留着草稿', !/草稿会跟着过去/.test(await p.locator('#svP').innerText()));
    await p.locator('#navPortal').click(); ok('有草稿要离开：说会不见', /离开就会不见/.test(await say())); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.evaluate(() => { location.hash = '#all'; }); await p.waitForTimeout(400); for (const id of [205, 203]) await p.locator('#list input[data-sel="' + id + '"]').check(); sent.length = 0; await p.selectOption('#bStatus', 'doing'); await dlg.waitFor(); ok('批次改状态：锁住的跳过并说明', /选取的 1 张/.test(await say()) && /1 张已经锁住/.test(await say()), await say()); await yes(); ok('只改没锁的', sent.length === 1 && /id=in\.\(203\)/.test(sent[0][0]) && eq(sent[0][1], { status: 'doing' }), sent);
    await p.locator('#newBtn').click(); await p.fill('#nEmail', 'a@example.com'); await p.fill('#nSubj', '假'); await p.fill('#nNote', '内容'); sent.length = 0; await p.locator('#newOk').click(); ok('写新邮件：没选服务类型不能寄', /请选服务类型/.test(await say()) && !sent.length); await p.keyboard.press('Escape');
    ok('没有程序错误', !p.errs.length, p.errs); await p.context().close();
  });
  test('邮件工单：自动称呼、更多颜色和字体、光标', async () => {
    const p = await open('handbook/mail/'), J = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'Content-Range', 'content-range': '0-1/2' }, sent = [], now = new Date().toISOString(), notes = [], manual = []; let hold = null;
    const T = [['假学员', 'a@example.com'], ['', 'b@example.com']].map((x, i) => ({ id: 301 + i, thread_id: 't' + i, subject: '假主旨' + i, counterpart: x[1], counterpart_name: x[0], status: 'doing', category: '订单查询', priority: 'medium', source: 'email', assignee: '假甲', created_at: now, updated_at: now, last_msg_at: now, unread: false }));
    await p.context().route(u => /\/rest\/v1\//.test(u.pathname), async r => { const u = decodeURIComponent(r.request().url()), id = +(u.match(/id=eq\.(\d+)/) || [])[1]; let j = [];
      if (/rpc\/mail_(reply|compose)_send/.test(u) && r.request().method() === 'POST') { sent.push(r.request().postDataJSON()); j = 301; } else if (/mail_tickets\?/.test(u)) j = id ? T.filter(x => x.id === id) : T; else if (/mail_categories\?/.test(u)) j = [{ id: 1, name: '订单查询', keywords: '', active: true, sort: 1 }]; else if (/mail_agents\?/.test(u)) j = [{ id: 1, name: '假甲', active: true }]; else if (/mail_notes/.test(u) && r.request().method() === 'POST') notes.push(r.request().postDataJSON()); else if (/rpc\/mail_ticket_create/.test(u) && r.request().method() === 'POST') { manual.push(r.request().postDataJSON()); j = 301; } else if (/mail_messages\?/.test(u) && u.includes('ticket_id=eq.') && hold) { await hold; j = [{ id: 1, direction: 'in', from_addr: T[0].counterpart, to_addr: 'x@example.com', body: '假内容', sent_at: now, files: 0 }]; } else if (/mail_messages\?/.test(u)) j = [{ id: id, direction: 'in', from_addr: T[id - 301].counterpart, to_addr: 'x@example.com', body: '假内容', sent_at: now, files: 0 }];
      r.fulfill({ status: 200, headers: J, json: j }); });
    await p.goto(base + 'handbook/mail/#t/301'); await p.reload(); await p.locator('#tl a').nth(1).waitFor(); await p.locator('button', { hasText: '知道了' }).click({ timeout: 2000 }).catch(() => {}); await p.selectOption('#meSel', '假甲');
    const R = p.locator('#reply'), hi = p.locator('#rHiL'), done = () => p.waitForFunction(() => !document.getElementById('reply').value && !document.getElementById('send').disabled), html = () => p.$eval('#reply', e => e.html);
    await hi.locator('b').waitFor(); ok('空的回信框：光标在最左边，不在中间', await R.evaluate(e => { const c = getComputedStyle(e); return c.textAlign !== 'center' && parseFloat(c.paddingTop) < 20; }) && await p.evaluate(() => getComputedStyle(document.getElementById('reply'), '::before').content !== 'none'));
    ok('看得到会加什么称呼', /假学员你好/.test(await hi.innerText())); await R.click(); await p.keyboard.type('已收到您的资料'); await p.locator('#send').click(); await done(); ok('直接打内容：开头自动加学员名字', sent[0].p_body === '假学员你好\n\n已收到您的资料' && sent[0].p_html === null, sent[0]);
    await R.click(); await p.keyboard.type('We got it'); ok('全英文：用 Dear', /Dear 假学员,/.test(await hi.innerText())); await p.fill('#reply', ''); await R.click(); await p.keyboard.type('您好，已收到'); ok('自己写了称呼：不重复加，写明', /已经写了称呼/.test(await hi.innerText())); await p.locator('#send').click(); await done(); ok('寄出去也没有重复', sent[1].p_body === '您好，已收到');
    await R.click(); await p.keyboard.type('不要称呼'); await p.locator('#rHi').uncheck(); await p.locator('#tl a[href="#t/302"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === ''); await p.waitForTimeout(400); ok('没有名字：讲明要自己写，不乱加', /没有学员名字/.test(await hi.innerText()));
    await p.locator('#tl a[href="#t/301"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === '不要称呼'); await p.waitForTimeout(400); ok('换工单再回来：不加的还是不加', !(await p.locator('#rHi').isChecked())); await p.locator('#send').click(); await done(); ok('拿掉勾就不加', sent[2].p_body === '不要称呼'); ok('下一封又会加', await p.locator('#rHi').isChecked());
    await p.fill('#ntNew', '备注内容'); await p.locator('#ntAdd').click(); await p.waitForFunction(() => !document.getElementById('ntNew').value); ok('备注存进去的没有称呼', notes.length === 1 && notes[0].body === '备注内容', notes);
    await p.locator('#rTools [data-t=fmt]').click(); await p.locator('#rFmt [data-more]').click(); ok('颜色 50 种、字体 20 种以上', await p.locator('#rFmt .pal button').count() === 50 && await p.locator('#rFmt [data-font] option').count() > 20);
    await R.click(); await p.keyboard.type('彩色'); await R.press('ControlOrMeta+a'); await p.locator('#rFmt .pal [data-color="#6a3ab2"]').click(); await p.locator('#rFmt [data-font]').selectOption({ label: 'Comic Sans' }); ok('调色盘和新字体都会寄出', /color:#6a3ab2/.test(await html()) && /font-family:Comic Sans MS/.test(await html()), await html());
    await p.evaluate(() => { const r = document.getElementById('reply'), e = document.querySelector('#rFmt .pal input'); r.value = '彩色'; r.focus(); getSelection().selectAllChildren(r); e.dispatchEvent(new Event('pointerdown')); e.focus(); e.value = '#12ab9e'; e.dispatchEvent(new Event('change', { bubbles: true })); }); ok('全选后马上选颜色：放在选起来的字上', /color:#12ab9e/.test(await html()), await html()); await R.press('ControlOrMeta+a'); await p.waitForTimeout(100);
    await p.locator('#rFmt .pal input').evaluate(e => { e.dispatchEvent(new Event('pointerdown')); e.focus(); e.value = '#12ab9f'; e.dispatchEvent(new Event('change', { bubbles: true })); }); const h = await html(); ok('自己选的颜色：放在选起来的字上', /color:#12ab9f/.test(h) && await p.evaluate(x => Rich.safe(x), h), h);
    await R.evaluate(e => { const s = document.createElement('span'); s.style.color = '#e8eaed'; s.textContent = '混进来的'; e.appendChild(s); }); ok('不是自己选的颜色不会混进信里', !/e8eaed/.test(await html())); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-hi.png') });
    await p.locator('#send').click(); await done(); ok('有格式的：称呼两份都有', /^假学员你好\n\n彩色/.test(sent[3].p_body) && /^<div>假学员你好<\/div><div><br><\/div>/.test(sent[3].p_html) && await p.evaluate(x => Rich.safe(x), sent[3].p_html), sent[3]);
    // 信还没读完：不悄悄寄没有称呼的
    let go; hold = new Promise(g => { go = g; }); await p.reload(); await p.locator('#tl a').nth(1).waitFor(); await R.click(); await p.keyboard.type('已收到'); ok('信还没读完：写明', /还不知道名字/.test(await hi.innerText()), await hi.innerText()); await p.locator('#send').click(); ok('信还没读完：先不寄，讲清楚', /还没读完/.test(await p.locator('dialog[open]').innerText()) && sent.length === 4); await p.keyboard.press('Escape'); await p.waitForTimeout(400); go(); hold = null; await hi.locator('b').waitFor(); await p.locator('#send').click(); await done(); ok('读完就有称呼', sent[4].p_body === '假学员你好\n\n已收到', sent[4]); sent.pop();
    await p.locator('#newBtn').click(); await p.locator('#nModeManual').click(); await p.fill('#nName', 'Maria'); await p.fill('#nSubj', '假'); await p.selectOption('#nCat', '订单查询'); await p.locator('#nNote').click(); await p.keyboard.type('电话内容'); ok('手动工单没有称呼', !(await p.locator('#nHiL').isVisible())); await p.locator('#newOk').click(); await p.waitForTimeout(600); ok('手动工单存进去的也没有', manual.length === 1 && manual[0].p_note === '电话内容', manual);
    await p.locator('#newBtn').click(); await p.fill('#nEmail', 'new@example.com'); await p.fill('#nName', 'Maria'); await p.fill('#nSubj', '假'); await p.selectOption('#nCat', '订单查询'); await p.locator('#nNote').click(); await p.keyboard.type('内容'); ok('写新邮件也有称呼', /Maria 你好/.test(await p.locator('#nHiL').innerText())); await p.locator('#newOk').click(); await p.locator('dialog.g-notice[open] .gn-ok, dialog[open] .gn-ok').last().click(); await p.waitForTimeout(600); ok('新邮件寄出：开头有名字', sent[4] && sent[4].p_body === 'Maria 你好\n\n内容', sent[4]);
    ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('邮件工单：文字格式、负责人', async () => {
    const p = await open('handbook/mail/'), iso = h => new Date(Date.now() - h * 36e5).toISOString(), J = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'Content-Range', 'content-range': '0-3/4' }, sent = [];
    const T = ['假甲', '假乙', null, '假甲'].map((as, i) => ({ id: 201 + i, thread_id: 't' + i, subject: '假主旨' + i, counterpart: 'fake' + i + '@example.com', counterpart_name: '假学员' + i, status: 'doing', category: '订单查询', priority: 'medium', source: 'email', assignee: as, created_at: iso(i + 1), updated_at: iso(i), last_msg_at: iso(i), unread: false }));
    await p.context().route(u => /\/rest\/v1\//.test(u.pathname), r => { const u = decodeURIComponent(r.request().url()), id = +(u.match(/[?&]id=eq\.(\d+)/) || [])[1]; let j = [];
      if (/rpc\/mail_(reply|compose)_send/.test(u) && r.request().method() === 'POST') { sent.push([u.split('/rpc/')[1], r.request().postDataJSON()]); j = 201; } else if (/mail_tickets\?/.test(u)) j = id ? T.filter(x => x.id === id) : T; else if (/mail_categories\?/.test(u)) j = [{ id: 1, name: '订单查询', keywords: '', active: true, sort: 1 }]; else if (/mail_agents\?/.test(u)) j = [{ id: 1, name: '假甲', active: true }, { id: 2, name: '假乙', active: true }]; else if (/mail_messages\?/.test(u)) j = [{ id: 1, direction: 'in', from_addr: 'fake0@example.com', to_addr: 'x@example.com', body: '假内容', sent_at: iso(5), files: 0 }, { id: 2, direction: 'out', from_addr: 'x@example.com', to_addr: '假学员0 <fake0@example.com>', body: '假回信', sent_at: iso(4), files: 0 }, { id: 3, direction: 'out', from_addr: 'x@example.com', to_addr: 'fake0@example.com', body: '在 Gmail 回的', sent_at: iso(3), files: 0 }]; else if (/mail_outbox\?select=agent/.test(u)) j = [{ agent: '假甲', picked_at: iso(4.01), sent_at: iso(3.999) }];
      r.fulfill({ status: 200, headers: J, json: j }); });
    await p.goto(base + 'handbook/mail/#t/201'); await p.reload(); await p.locator('#tl a').nth(3).waitFor(); await p.locator('button', { hasText: '知道了' }).click({ timeout: 2000 }).catch(() => {});
    ok('写出是哪位同事回的，对不上就写没有登记、不写我们', (await p.locator('.chat.out .h b').allInnerTexts()).join() === '假甲 回复 → 假学员0,没有登记是谁回的 → fake0@example.com', await p.locator('.chat.out .h').allInnerTexts());
    ok('每张工单标出负责人', (await p.locator('#tl .who').allInnerTexts()).join() === '假甲,假乙,未指派,假甲', await p.locator('#tl .who').allInnerTexts());
    await p.selectOption('#tlAsg', '假乙'); await p.evaluate(() => { location.hash = '#p/' + encodeURIComponent('假甲'); }); await p.waitForTimeout(400); const mineH = await p.evaluate(() => location.hash); await p.evaluate(() => { location.hash = '#t/201'; }); await p.waitForTimeout(500); ok('看某个人的工单：筛选不会偷偷留着', await p.locator('#tl a').count() === 2 && !(await p.locator('#tlAsgL').isVisible()), [mineH, await p.locator('#tl a').count()]); await p.evaluate(() => { location.hash = '#overview'; }); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = '#t/201'; }); await p.waitForTimeout(500);
    await p.selectOption('#tlAsg', '假甲'); ok('选负责人：只剩他的', await p.locator('#tl a').count() === 2 && /2$/.test(await p.locator('#tlH').innerText())); await p.selectOption('#tlAsg', '-'); ok('可以只看未指派', (await p.locator('#tl .who').allInnerTexts()).join() === '未指派'); await p.selectOption('#tlAsg', '');
    const html = () => p.$eval('#reply', e => e.html), val = () => p.$eval('#reply', e => e.value), all = () => p.locator('#reply').press('ControlOrMeta+a'), done = async () => { await p.waitForFunction(() => !document.getElementById('reply').value && !document.getElementById('send').disabled); };
    await p.locator('#reply').click(); await p.keyboard.type('你好'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.type('第二段'); ok('换行照样算', await val() === '你好\n\n第二段', await val());
    await p.locator('#send').click(); ok('没选我是谁：先问，不寄', /「我是」/.test(await p.locator('dialog[open]').innerText()) && !sent.length); await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.selectOption('#meSel', '假乙');
    await p.locator('#send').click(); await done(); ok('没有格式：照旧寄纯文字', sent.length === 1 && sent[0][0] === 'mail_reply_send' && sent[0][1].p_html === null, sent);
    await p.locator('#rTools [data-t=fmt]').click(); await p.locator('#reply').click(); await p.keyboard.type('重点'); await all(); await p.locator('#rFmt [data-c=bold]').click(); await p.locator('#rFmt [data-size]').selectOption('18px'); await p.locator('#rFmt [data-font]').selectOption({ label: '楷体' }); await p.locator('#rFmt .sws [data-color="#b3261e"]').click();
    let h = await html(); ok('粗体、大小、字体、颜色都有', /<b>/.test(h) && /font-size:18px/.test(h) && /font-family:KaiTi/.test(h) && /color:#b3261e/.test(h) && await p.evaluate(x => Rich.safe(x), h), h);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-r1.png') });
    await p.locator('#tl a[href="#t/202"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === ''); await p.locator('#tl a[href="#t/201"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === '重点'); ok('换工单再回来，格式还在', await html() === h, [h, await html()]);
    await p.locator('#rTools [data-t=emo]').click(); await p.locator('#reply').press('End'); await p.locator('#rEmo button').first().click(); await p.locator('#rTools [data-t=link]').click(); await p.locator('dialog[open] .gn-input').fill('javascript:alert(1)'); await p.locator('dialog[open] .gn-ok').click(); await p.waitForTimeout(500); ok('不正常的网址挡下来', /网址不对/.test(await p.locator('dialog[open]').innerText()) && !/<a/.test(await html())); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    const keepH = await html(), link = async v => { await p.locator('#rTools [data-t=link]').click(); await p.locator('dialog[open] .gn-input').fill(v); await p.keyboard.press('Enter'); await p.waitForTimeout(500); };
    // 没选字，先选大小再打字
    await p.fill('#reply', ''); await p.locator('#reply').click(); await p.keyboard.type('前面'); await p.selectOption('#rFmt [data-size]', '18px'); await p.keyboard.type('大字'); const big = [await html(), await p.evaluate(() => { const w = document.createTreeWalker(document.getElementById('reply'), 4); let n, o = ''; while ((n = w.nextNode())) if (/大/.test(n.data)) o = getComputedStyle(n.parentElement).fontSize; return o; })];
    ok('先选大小再打字：看到的跟寄出的一样', big[1] === '18px' && /font-size:18px">大字<\/span>/.test(big[0]), big); await p.selectOption('#rFmt [data-size]', ''); await p.keyboard.type('小'); ok('选回标准再打字', /<span style="font-size:14px">小<\/span>|大字<\/span>小/.test(await html()), await html());
    await p.fill('#reply', ''); await p.locator('#reply').click(); await p.keyboard.type('Please see '); await link('Https://example.com/a'); ok('放链接按 Enter：放在光标那里', /^<?.*Please see(&nbsp;| )<a href="https:\/\/example\.com\/a">/.test(await html()), await html());
    await p.locator('#tl a[href="#t/202"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === ''); await p.locator('#tl a[href="#t/201"]').click(); await p.waitForFunction(() => /Please/.test(document.getElementById('reply').value)); ok('大写开头的网址：换工单草稿还在', /<a href="https:/.test(await html()));
    await p.fill('#reply', ''); await p.locator('#reply').click(); await p.keyboard.type('go here'); for (let i = 0; i < 4; i++) await p.keyboard.press('Shift+ArrowLeft'); await link('example.com/b'); ok('选起来的字变成链接', /go (<a[^>]*>here|here)/.test(await html()) && /<a href="https:\/\/example\.com\/b">here<\/a>/.test(await html()), await html());
    await p.fill('#reply', ''); await p.evaluate(x => { document.getElementById('reply').html = x; }, keepH); await p.locator('#reply').click(); await p.keyboard.press('End');
    await p.locator('#rTools [data-t=link]').click(); await p.locator('dialog[open] .gn-input').fill('example.com/a?b=1&c=2'); await p.locator('dialog[open] .gn-ok').click(); await p.waitForTimeout(500); h = await html(); ok('放进链接和表情', /<a href="https:\/\/example\.com\/a\?b=1&amp;c=2">/.test(h) && /😊/.test(h), h);
    await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '贴上的'); d.setData('text/html', '<img src=x onerror=alert(1)><h1 style="color:pink">贴上的</h1>'); document.getElementById('reply').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); h = await html(); ok('贴上来的只收文字', /贴上的/.test(h) && !/img|h1|pink/.test(h), h);
    await p.locator('#send').click(); await done(); ok('有格式：两份一起寄', sent.length === 2 && sent[1][0] === 'mail_reply_send' && sent[1][1].p_html === '<div>假学员0 你好</div><div><br></div>' + h && sent[1][1].p_agent === '假乙' && /^假学员0 你好\n\n重点/.test(sent[1][1].p_body), sent[1]);
    await p.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { const c = new AudioContext(), d = c.createMediaStreamDestination(), o = c.createOscillator(); o.connect(d); o.start(); return d.stream; }; });
    await p.fill('#reply', '有录音'); await p.locator('#rTools [data-t=mic]').click(); await p.locator('#rTools .on').waitFor(); await p.waitForTimeout(700); await p.locator('#send').click(); ok('还在录音：先不寄', /还在录音/.test(await p.locator('dialog[open]').innerText()) && sent.length === 2); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.locator('#tl a[href="#t/202"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === ''); await p.locator('#rTools [data-t=mic]').click(); await p.waitForTimeout(500); ok('录音时换工单：录音回到原来那张', await p.locator('#rFiles .chip').count() === 0); await p.locator('#tl a[href="#t/201"]').click(); await p.locator('#rFiles audio').waitFor(); ok('录音变成附件，可以先听', /录音-.*\.(m4a|webm)/.test(await p.locator('#rFiles').innerText()));
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-r2.png') });
    // 麦克风：离开工单页、录音程序坏了、先按停止后来才被拒，都要真的关掉
    await p.evaluate(() => { window.tMic = []; window.tGum = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async () => { const s = await tGum(); tMic.push(...s.getTracks()); return s; }; });
    const live = () => p.evaluate(() => tMic.filter(t => t.readyState === 'live').length), mic = p.locator('#rTools [data-t=mic]');
    await mic.click(); await p.locator('#rTools .on').waitFor(); await p.waitForTimeout(500); await p.evaluate(() => { location.hash = '#overview'; }); await p.waitForTimeout(500); ok('录音中离开工单页：麦克风关掉', await live() === 0); await p.evaluate(() => { location.hash = '#t/201'; }); await p.locator('#rFiles audio').nth(1).waitFor(); ok('录到的留在原来那张', true);
    await p.evaluate(() => { window.tMR = MediaRecorder; window.MediaRecorder = function () { throw new Error('假坏'); }; window.MediaRecorder.isTypeSupported = () => false; }); await mic.click(); await p.locator('dialog[open]').waitFor(); ok('录音程序坏了：麦克风照样关掉', await live() === 0 && /不能录音/.test(await p.locator('dialog[open]').innerText())); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.evaluate(() => { window.MediaRecorder = tMR; let n = 0; const g = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = () => n++ ? g() : new Promise((_, no) => { window.tNo = () => no(new DOMException('x', 'NotAllowedError')); }); }); await mic.click(); await mic.click(); await mic.click(); await p.locator('#rTools .on').waitFor(); await p.evaluate(() => tNo()); await p.waitForTimeout(300); ok('前一次被拒，不影响正在录的', await live() === 1 && await p.locator('#rTools .on').count() === 1); await p.waitForTimeout(400); await mic.click(); await p.locator('#rFiles audio').nth(2).waitFor(); ok('按停止就关掉', await live() === 0);
    // 等允许的时候换工单：录音还是放回按的那一张
    await p.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { await new Promise(g => { window.tYes = g; }); return tGum(); }; }); await mic.click(); await p.locator('#tl a[href="#t/202"]').click(); await p.waitForFunction(() => document.getElementById('reply').value === ''); await p.evaluate(() => tYes()); await p.locator('#rTools .on').waitFor(); await p.waitForTimeout(500); await mic.click(); await p.waitForTimeout(500); ok('允许以前换了工单：不会放错', await p.locator('#rFiles .chip').count() === 0); await p.locator('#tl a[href="#t/201"]').click(); await p.locator('#rFiles audio').nth(3).waitFor();
    await p.evaluate(() => { const d = new DataTransfer(); d.setData('text/html', '<img src="https://track.example/x.png">'); document.getElementById('reply').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); ok('贴上外站的图：不收、不连出去', await p.locator('#reply img').count() === 0);
    await p.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('x', 'NotAllowedError'); }; }); await p.locator('#rTools [data-t=mic]').click(); await p.locator('dialog[open]').waitFor(); ok('没有麦克风权限：讲怎么办', /允许使用麦克风/.test(await p.locator('dialog[open]').innerText())); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.locator('#newBtn').first().click(); await p.fill('#nEmail', 'a@example.com'); await p.fill('#nSubj', '假主旨'); await p.selectOption('#nCat', '订单查询'); await p.locator('#newOk').click(); ok('写新邮件：没写内容不寄', /请写内容/.test(await p.locator('dialog.g-notice[open]').innerText())); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.locator('#nNote').click(); await p.keyboard.type('一'); await p.locator('#nTools [data-t=fmt]').click(); await p.locator('#nFmt [data-c=insertUnorderedList]').click(); await p.keyboard.type('二'); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '-r3.png') }); await p.locator('#newOk').click(); await p.locator('dialog.g-notice[open] .gn-ok').click(); for (let i = 0; i < 100 && sent.length < 3; i++) await p.waitForTimeout(100);
    ok('写新邮件也可以有格式', sent.length === 3 && sent[2][0] === 'mail_compose_send' && /<ul><li>一二<\/li><\/ul>/.test(sent[2][1].p_html) && sent[2][1].p_body === '• 一二', sent[2]);
    if (process.env.SHOT) { await p.setViewportSize({ width: 390, height: 844 }); await p.goto(base + 'handbook/mail/#t/203'); await p.waitForTimeout(900); await p.locator('#rTools [data-t=fmt]').click().catch(() => {}); await p.screenshot({ path: process.env.SHOT.replace('.png', '-r4.png') }); }
    ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('未提交订单提醒：云端出错会讲', async () => {
    const p = await open('handbook/'), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }; let down = true;
    await p.context().route(/mail_centers\?|mail_templates|mail_notice_queue/, r => down && r.request().method() !== 'OPTIONS' ? r.fulfill({ status: 500, headers: h, json: { message: '假故障' } }) : r.fulfill({ status: 200, headers: h, json: /centers/.test(r.request().url()) ? [{ id: 1, code: 'A1', name: '假中心甲', email: 'a@example.com' }] : [] }));
    await toNotice(p); const f = p.frameLocator('iframe[title="未提交订单提醒"]'); await f.locator('#off').waitFor(); await still(p);
    await f.locator('#q').fill('甲'); ok('名单没读到：不会说成没登记', /假故障/.test(await f.locator('#off').innerText()) && /没读到/.test(await f.locator('#clist').innerText()));
    await f.locator('#body').fill('先写的'); down = false; await f.locator('#reload').click(); await f.locator('#clist label').waitFor({ timeout: 5000 }).catch(() => {}); await p.waitForTimeout(300); ok('按重新整理：名单回来、提示收掉、先写的还在', await f.locator('#body').inputValue() === '先写的' && await f.locator('#clist label').count() === 1 && !(await f.locator('#off').isVisible()));
    await f.locator('#clist label').click(); await f.locator('#subj').fill('假主旨'); await f.locator('#body').fill('假内容'); await f.locator('#reload').click(); await p.waitForTimeout(400); ok('写到一半按重新整理，写的还在', await f.locator('#body').inputValue() === '假内容');
    down = true; await f.locator('#send').click(); await f.locator('dialog[open] .gn-ok').click(); const d = f.locator('dialog[open]', { hasText: '没排进去' }); await d.waitFor({ timeout: 5000 }).catch(() => {}); ok('寄不出去：讲原因，写的还在', /假故障/.test(await d.innerText()) && await f.locator('#body').inputValue() === '假内容');
  });
  test('通知写到一半按退出：只问一次', async () => {
    const p = await open('handbook/'), asked = []; p.on('dialog', d => { asked.push(d.type()); d.dismiss(); }); const signed = () => p.evaluate(() => !!localStorage.getItem('hq-session')), out = () => p.evaluate(() => { HQAuth.confirmLogout(); });
    await toNotice(p); const s = p.frameLocator('iframe[title="未提交订单提醒"]').locator('#subj'); await s.click(); await s.pressSequentially('假主旨');
    await out(); const box = p.locator('dialog[open]'); ok('会说没做完的会丢掉', /会丢掉/.test(await box.innerText()), await box.innerText());
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok('取消：还登入着、写的还在', await signed() && await s.inputValue() === '假主旨');
    await out(); await box.locator('.gn-ok').click(); await p.waitForFunction(() => document.getElementById('loginForm'), null, { timeout: 15000 }).catch(() => {}); ok('退出：真的回到登入页，浏览器没有再问', !(await signed()) && !asked.length && !/handbook/.test(p.url()), [asked, p.url()]);
  });
  test('换深浅色：日食', async () => {
    const p = await open('handbook/mail/'), mode = () => p.evaluate(() => document.documentElement.getAttribute('data-theme')), n = () => p.locator('#gDusk').count(), hit = async () => { await p.locator('.g-prof-btn').click(); await p.locator('[data-pm=theme]').click(); };
    await hit(); await p.waitForTimeout(300); ok('盖上来，还没换色', await n() === 1 && await mode() !== 'dark'); await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark'); ok('盖满的时候才换', await p.locator('#gDusk').evaluate(e => +getComputedStyle(e).opacity) > .95);
    await p.waitForFunction(() => !document.getElementById('gDusk')); ok('播完拿掉、记住深色', await mode() === 'dark' && await p.evaluate(() => localStorage.getItem('hq-theme')) === 'dark');
    await p.evaluate(() => { gSwap(() => { window.a1 = 1; }, false); gSwap(() => { window.a2 = 1; }, true); }); ok('播到一半再换：第二次马上换，不叠两层', await n() === 1 && await p.evaluate(() => window.a2 === 1 && !window.a1)); await p.waitForFunction(() => !document.getElementById('gDusk')); ok('第一次的也有换到', await p.evaluate(() => window.a1 === 1)); ok('没有程序错误', !p.errs.length, p.errs);
    const s = await open('handbook/mail/', 'shuyics', { still: true }); await s.locator('.g-prof-btn').click(); await s.locator('[data-pm=theme]').click(); ok('减少动态：直接换', await s.evaluate(() => !document.getElementById('gDusk') && document.documentElement.getAttribute('data-theme') === 'dark'));
    const w = await open('name/', 'dongfangcs'); await w.locator('.g-prof-btn').click(); const was = await w.evaluate(() => document.body.classList.contains('light')); await w.locator('[data-pm=theme]').click(); await w.waitForFunction(b => document.body.classList.contains('light') !== b, was); ok('名字审核也有，方向对', await w.locator('#gDusk').getAttribute('data-to') === (was ? 'dark' : 'light'));
  });
  test('内部备注：在工单资料里，可以随时改', async () => {
    const p = await open('handbook/mail/'), iso = h => new Date(Date.now() - h * 36e5).toISOString(), log = [], slow = {}; let N = [{ id: 1, ticket_id: 201, body: '符合资格，等付款', agent: '假乙', created_by: 'x', created_at: iso(3), edited_by: null, edited_at: null }, { id: 2, ticket_id: 201, body: '<b>第二条</b>', agent: '假甲', created_by: 'x', created_at: iso(2), edited_by: '假乙', edited_at: iso(1) }];
    const T = [201, 202].map(id => ({ id, subject: '假主旨' + id, counterpart: 'fake@example.com', counterpart_name: '假学员', status: 'doing', category: '订单查询', priority: 'medium', source: id === 202 ? 'manual' : 'email', assignee: '假甲', created_at: iso(9), updated_at: iso(1), last_msg_at: iso(1), unread: false, solved_at: null, prev_id: null }));
    await p.context().route(u => /\/rest\/v1\//.test(u.pathname), async r => {
      const q = r.request(), u = decodeURIComponent(q.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, id = +(u.match(/[?&]id=eq\.(\d+)/) || [])[1], tid = +(u.match(/ticket_id=eq\.(\d+)/) || [])[1]; let j = [];
      if (q.method() === 'POST' && /mail_note/.test(u)) { log.push(q.postDataJSON()); const b = q.postDataJSON(), o = b.p_id && N.find(n => n.id === b.p_id); if (o && o.body !== b.p_was) return r.fulfill({ status: 400, headers: H, json: { message: '同事刚改过这条备注，请先看过新的内容再改' } }); if (slow.on) await new Promise(s => setTimeout(s, 700)); }
      if (slow.cut && q.method() === 'POST' && /mail_note/.test(u)) return r.abort(); if (slow.prev && /mail_notes\?/.test(u) && tid === 201) return r.fulfill({ status: 500, headers: H, json: { message: '假故障' } });
      if (/rpc\/mail_note_edit/.test(u) && q.method() === 'POST') { const b = q.postDataJSON(); N = N.map(n => n.id === b.p_id ? { ...n, body: b.p_body, edited_by: b.p_agent, edited_at: iso(0) } : n); T[0].updated_at = iso(0); }
      else if (/mail_notes/.test(u) && q.method() === 'POST') { N = N.concat({ id: 9, created_by: 'x', created_at: iso(0), edited_by: null, edited_at: null, ...q.postDataJSON() }); T[0].updated_at = iso(0); }
      else if (/mail_notes\?/.test(u)) j = N.filter(n => n.ticket_id === tid); else if (/prev_id=eq/.test(u)) j = []; else if (/mail_tickets\?/.test(u)) j = id ? T.filter(x => x.id === id) : /in\.\(new/.test(u) ? T : []; else if (/mail_agents\?/.test(u)) j = [{ id: 1, name: '假甲', active: true }, { id: 2, name: '假乙', active: true }];
      else if (/mail_messages\?/.test(u) && tid === 201) j = [{ id: 1, direction: 'in', from_addr: 'fake@example.com', to_addr: 'x@example.com', body: '假内容', sent_at: iso(3), files: 0 }];
      r.fulfill({ status: 200, headers: H, json: j });
    });
    await p.evaluate(() => localStorage.removeItem('shuyi-mail-me')); await p.goto(base + 'handbook/mail/#t/201'); await p.reload(); await p.locator('#ntList li').nth(1).waitFor(); await p.waitForTimeout(400);
    const li = i => p.locator('#ntList li').nth(i), shut = async () => { await p.locator('dialog.g-notice[open] .gn-ok').click(); await p.waitForTimeout(400); }, beat = async () => { await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(700); };
    ok('在工单资料里、新的在上面、写明谁写谁改', await p.locator('.props #ntList li').count() === 2 && /^<b>第二条<\/b>[\s\S]*假甲 · .* · 假乙 改过/.test(await li(0).innerText()) && /假乙 · /.test(await li(1).innerText()), await p.locator('#ntList').innerText());
    ok('对话区和回信框都没有备注', !/符合资格/.test(await p.locator('#msgs').innerText()) && !/备注/.test(await p.locator('#replyForm').innerText()), await p.locator('#replyForm').innerText());
    await p.fill('#ntNew', '新的一条'); await p.locator('#ntAdd').click(); ok('没选我是谁：先问，字留着', /我是/.test(await p.locator('dialog.g-notice[open]').innerText()) && !log.length && await p.inputValue('#ntNew') === '新的一条'); await shut(); await p.selectOption('#meSel', '假甲');
    await p.locator('#ntAdd').click(); await p.waitForFunction(() => document.querySelectorAll('#ntList li').length === 3); ok('存得进去', log[0].body === '新的一条' && log[0].agent === '假甲' && await p.inputValue('#ntNew') === '', log); log.length = 0;
    await li(2).getByRole('button').click(); await p.keyboard.type('（已付）'); N.push({ id: 10, ticket_id: 201, body: '同事刚加的', agent: '假乙', created_by: 'x', created_at: iso(0), edited_by: null, edited_at: null }); T[0].updated_at = iso(-1); await beat();
    ok('改到一半同事加了一条：看得到，我的字和光标都在', /同事刚加的/.test(await p.locator('#ntList').innerText()) && await p.evaluate(() => document.activeElement.dataset.ed === '1' && document.activeElement.value === '符合资格，等付款（已付）'));
    await p.evaluate(() => { location.hash = '#t/202'; }); await p.waitForFunction(() => /0202/.test(document.getElementById('tkNo').textContent)); await p.waitForTimeout(500); ok('手动工单：没有回信框，备注照写', !(await p.locator('#reply').isVisible()) && /不能回信/.test(await p.locator('#cHint').innerText()) && await p.locator('#ntNew').isVisible() && await p.locator('#ntList').innerText() === '还没有备注。');
    await p.locator('#navPortal').click(); ok('没存的备注：离开会提醒', /没存的备注/.test(await p.locator('dialog.g-notice[open]').innerText())); await p.keyboard.press('Escape'); await p.waitForTimeout(400);
    await p.evaluate(() => { location.hash = '#t/201'; }); await p.locator('#ntList textarea').waitFor(); ok('换工单再回来：改到一半的还在', await p.locator('#ntList textarea').inputValue() === '符合资格，等付款（已付）');
    N = N.map(n => n.id === 1 ? { ...n, body: '同事的新内容', edited_by: '假乙', edited_at: iso(0) } : n); const save = () => p.locator('#ntList').getByRole('button', { name: '存', exact: true }).click(); await save(); await p.locator('dialog.g-notice[open]').waitFor(); ok('同事先改了：讲明，我的字不丢', /同事刚改过/.test(await p.locator('dialog.g-notice[open]').innerText()) && await p.locator('#ntList textarea').inputValue() === '符合资格，等付款（已付）'); await shut(); log.length = 0;
    ok('同事改了什么：摆在旁边看得到', /假乙 刚改成：同事的新内容/.test(await p.locator('#ntList').innerText())); await p.selectOption('#meSel', '假乙'); await p.locator('dialog.g-notice[open]').waitFor(); ok('换「我是」：提醒有没存的备注', /没存的备注/.test(await p.locator('dialog.g-notice[open]').innerText())); await shut(); await p.selectOption('#meSel', '假甲'); await shut();
    slow.on = 1; await save(); await p.waitForTimeout(200); ok('存的时候锁住，不会打了又不见', await p.locator('#ntList textarea').evaluate(e => e.readOnly)); await p.waitForFunction(() => !document.querySelector('#ntList textarea')); ok('看过以后再存就进去，写明谁改的', log[0].p_was === '同事的新内容' && log[0].p_body === '符合资格，等付款（已付）' && log[0].p_agent === '假甲' && /（已付）[\s\S]*假甲 改过/.test(await p.locator('#ntList').innerText()), log);
    slow.cut = 1; await p.fill('#ntNew', '断线时写的'); await p.locator('#ntAdd').click(); await p.locator('dialog.g-notice[open]').waitFor(); ok('断线：说不确定，不说没存，字还在', /不确定/.test(await p.locator('dialog.g-notice[open]').innerText()) && await p.inputValue('#ntNew') === '断线时写的'); await shut(); slow.cut = 0;
    T[1].prev_id = 201; slow.prev = 1; await p.evaluate(() => { location.hash = '#t/202'; }); await p.reload(); await p.waitForFunction(() => /读不到/.test(document.getElementById('ntList').textContent), null, { timeout: 5000 }).catch(() => {}); ok('旧工单的备注读不到：讲明，不是空白', /之前或重复工单的备注读不到/.test(await p.locator('#ntList').innerText()), await p.locator('#ntList').innerText()); ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('处理工单选单、重复和相关的工单', async () => {
    const p = await open('handbook/mail/'), iso = h => new Date(Date.now() - h * 36e5).toISOString(), log = [], f = {}; let L = [], nid = 1;
    const mk = (id, o) => ({ id, subject: '假主旨', counterpart: 'fake@example.com', counterpart_name: '假学员', status: 'doing', category: '订单查询', priority: 'medium', source: 'email', assignee: '假甲', created_at: iso(9), updated_at: iso(1), last_at: iso(1), last_msg_at: iso(1), unread: false, solved_at: null, prev_id: null, snippet: '', ...o });
    const T = [mk(201), mk(202, { subject: 'Re: 假主旨', assignee: null }), mk(203, { subject: '别的事', counterpart: 'other@example.com', counterpart_name: '假别人', snippet: '订单 2026122600001' }), mk(204, { subject: '很久以前', counterpart: 'old@example.com' })];
    await p.context().route(u => /\/rest\/v1\//.test(u.pathname), r => {
      const q = r.request(), u = decodeURIComponent(q.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, ids = ((u.match(/[?&](?:ticket_)?id=(?:eq\.|in\.\()([\d,]+)/) || [])[1] || '').split(',').filter(Boolean).map(Number); let j = [];
      if (q.method() === 'POST' && /mail_link/.test(u)) log.push([u.split('/').pop(), q.postDataJSON()]);
      if (q.method() === 'POST' && f.bad) return r.fulfill({ status: 400, headers: H, json: { message: f.bad } });
      if (/rpc\/mail_link_add/.test(u) && q.method() === 'POST') { const b = q.postDataJSON(); L = L.filter(l => ![b.p_ticket, b.p_to].includes(l.ticket_id) || ![b.p_ticket, b.p_to].includes(l.to_id)).concat({ id: nid, ticket_id: b.p_ticket, to_id: b.p_to, kind: b.p_kind, was: 'doing', agent: b.p_agent, created_at: iso(0) }); if (b.p_kind === 'dup') Object.assign(T.find(t => t.id === b.p_ticket), { status: 'closed', solved_at: iso(0) }); j = nid++; }
      else if (/rpc\/mail_link_remove/.test(u) && q.method() === 'POST') { const l = L.find(x => x.id === q.postDataJSON().p_id); L = L.filter(x => x !== l); if (l.kind === 'dup') Object.assign(T.find(t => t.id === l.ticket_id), { status: 'doing', solved_at: null }); j = l.kind === 'dup'; }
      else if (/mail_links\?/.test(u)) { if (f.links) return r.fulfill({ status: 500, headers: H, json: { message: '假故障' } }); j = L; }
      else if (/prev_id=eq/.test(u)) j = []; else if (/mail_tickets\?/.test(u)) j = ids.length ? T.filter(x => ids.includes(x.id)) : T.filter(x => x.id !== 204 && /in\.\(new/.test(u) !== (x.status === 'closed')); else if (/mail_agents\?/.test(u)) j = [{ id: 1, name: '假甲', active: true }];
      else if (/mail_messages\?/.test(u)) j = ids.map(i => ({ id: i, ticket_id: i, direction: 'in', from_addr: 'fake@example.com', to_addr: 'x@example.com', body: '信' + i + (i === 201 ? ' 单号2026122600001' : ''), sent_at: iso(3), files: 0 })); else if (/mail_notes\?/.test(u) && ids.includes(202)) j = [{ id: 7, ticket_id: 202, body: '重复那张的备注', agent: '假甲', created_by: 'x', created_at: iso(2), edited_by: null, edited_at: null }];
      r.fulfill({ status: 200, headers: H, json: j });
    });
    const at = async id => { await p.evaluate(i => { location.hash = '#t/' + i; }, id); await p.waitForFunction(i => new RegExp('0' + i + '( |$)').test(document.getElementById('tkNo').textContent), id); await p.waitForTimeout(500); }, items = () => p.locator('#tkMenu button:visible').evaluateAll(l => l.map(b => b.id)), say = () => p.locator('dialog.g-notice[open]'), focus = () => p.evaluate(() => document.activeElement.id);
    await p.evaluate(() => localStorage.setItem('shuyi-mail-me', '假甲')); await p.goto(base + 'handbook/mail/#t/201'); await p.reload(); await p.locator('#lkSug a').waitFor();
    ok('平常收着', !(await p.locator('#tkMenu').isVisible())); await p.locator('#tkMore').click(); ok('按下去才展开，处理中的有这几样', eq(await items(), ['solve', 'mDup', 'mRel', 'tkBlock']) && await focus() === 'solve' && await p.locator('#tkMore').getAttribute('aria-expanded') === 'true', await items()); if (process.env.SHOT) await p.waitForTimeout(400), await p.screenshot({ path: process.env.SHOT });
    await p.keyboard.press('ArrowDown'); ok('方向键可以选', await focus() === 'mDup'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowUp'); ok('绕回最后一个', await focus() === 'tkBlock'); await p.keyboard.press('Escape'); ok('Esc 收起，焦点回到按钮', !(await p.locator('#tkMenu').isVisible()) && await focus() === 'tkMore'); await p.locator('#tkMore').click(); await p.locator('#tkSubj').click(); ok('按别的地方就收起', !(await p.locator('#tkMenu').isVisible()));
    ok('同一个邮箱、同一个主旨：提示可能重复', /可能是同一件事[\s\S]*0202[\s\S]*主旨一样/.test(await p.locator('#lkSug').innerText()), await p.locator('#lkSug').innerText()); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '1.png') });
    await tkm(p, '#mDup'); const pick = () => p.locator('#lkPick label').allInnerTexts(); ok('标成重复：只列同一个邮箱的', (await pick()).length === 1 && /0202/.test((await pick())[0]) && await p.locator('#lkGo').isDisabled(), await pick()); await p.locator('#lkPick label').click(); ok('选了才能按，讲清楚哪张会关', !(await p.locator('#lkGo').isDisabled()) && /0202 会关闭[\s\S]*0201 都看得到/.test(await p.locator('#lkK3').innerText())); await p.locator('#lkKeep label').nth(1).click(); ok('可以换留另一张', /0201 会关闭/.test(await p.locator('#lkK3').innerText())); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '2.png') });
    await p.evaluate(() => { document.getElementById('reply').value = '还没寄的'; }); await p.locator('#lkGo').click(); ok('要关的这张有没寄出的字：先挡下', /没寄出的内容/.test(await say().innerText()) && !log.length); await say().locator('.gn-ok').click(); await p.waitForTimeout(300); await p.evaluate(() => { document.getElementById('reply').value = ''; }); await p.locator('#lkKeep label').nth(0).click();
    f.bad = '还有信没寄出去'; await p.locator('#lkGo').click(); await say().waitFor(); ok('云端说不行：讲原因，视窗留着', /还有信没寄出去/.test(await say().innerText()) && await p.locator('#lkDlg').evaluate(e => e.open)); await say().locator('.gn-ok').click(); await p.waitForTimeout(300); f.bad = ''; log.length = 0;
    await p.locator('#lkGo').click(); await p.locator('#lkList .k-dup').waitFor(); await p.locator('.prev').waitFor(); ok('标成重复', eq(log[0], ['mail_link_add', { p_ticket: 202, p_to: 201, p_kind: 'dup', p_agent: '假甲' }]) && !(await p.locator('#lkDlg').evaluate(e => e.open)), log); ok('主工单看得到那张的信和备注', /重复的工单[\s\S]*信202/.test(await p.locator('#msgs').innerText().then(async x => x + await p.locator('.prev').textContent())) && /重复那张的备注[\s\S]*0202/.test(await p.locator('#ntList').innerText()));
    ok('接着提示同一个号码的别人：只能连接，不能并', /不同的人[\s\S]*2026122600001/.test(await p.locator('#lkSug').innerText()) && !(await p.locator('#lkSug button', { hasText: '标成重复' }).count()), await p.locator('#lkSug').innerText()); await p.locator('#lkSug button', { hasText: '连接' }).click(); await p.locator('#lkList .k-rel').waitFor(); ok('连接好：两种都列出来，提示收掉', await p.locator('#lkList li').count() === 2 && !(await p.locator('#lkSug').isVisible())); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '3.png') });
    await at(203); ok('对方那张也看得到', /相关[\s\S]*0201/.test(await p.locator('#lkList').innerText())); await at(202); ok('重复那张：指去主工单，不能自己改状态', /标成重复/.test(await p.locator('#solvedBox').innerText()) && await p.locator('#svNext').getAttribute('href') === '#t/201' && !(await p.locator('#undo').isVisible()) && !(await p.locator('#reopen').isVisible()) && await p.locator('#tkStatus').isDisabled()); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT.replace('.png', '4.png') });
    log.length = 0; await tkm(p, '#mUndup'); ok('取消重复：先问', /取消重复/.test(await say().innerText()) && !log.length); await say().locator('.gn-ok').click(); await p.waitForFunction(() => !document.querySelector('.tk-main').classList.contains('solved')); ok('取消以后可以继续处理', log[0][0] === 'mail_link_remove' && await p.locator('#reply').isVisible());
    await at(201); await p.locator('#lkSug button', { hasText: '不是' }).click(); await p.waitForFunction(() => document.getElementById('lkSug').hidden); ok('说了不是：不再提示', L.some(l => l.kind === 'not')); await tkm(p, '#mRel'); await p.fill('#lkQ', 'TK-0204'); await p.locator('#lkPick label', { hasText: '很久以前' }).waitFor(); ok('很久以前的打编号找得到', true); await p.locator('#lkNo').click();
    T.push(mk(205, { source: 'manual', subject: '电话问的' })); await p.reload(); await at(205); await tkm(p, '#mDup'); await p.locator('#lkPick label', { hasText: '0202' }).click(); ok('手动和邮件：固定留邮件那张', await p.$eval('#lkForm', x => x.elements.keep.value) === 'that' && await p.locator('#lkKeep input:disabled').count() === 1 && /0205 会关闭[\s\S]*邮件那张一定要留着/.test(await p.locator('#lkK3').innerText()), await p.locator('#lkK3').innerText()); log.length = 0; await p.locator('#lkGo').click(); await p.locator('#solvedBox').waitFor(); ok('关的是手动那张', log[0] && log[0][1].p_ticket === 205 && log[0][1].p_to === 202, log);
    T.push(mk(206, { prev_id: 202 })); T.find(x => x.id === 202).status = 'closed'; T.find(x => x.id === 202).solved_at = iso(1); await p.reload(); await at(205); ok('主工单又开了新的：指去最后那张', await p.locator('#svNext').getAttribute('href') === '#t/206'); await at(206); ok('新的那张看得到重复那张的信', /信205/.test((await p.locator('.prev').allTextContents()).join())); T.pop(); T.find(x => x.id === 202).status = 'doing'; L = L.filter(l => l.ticket_id !== 205);
    await p.reload(); await at(202); await p.fill('#reply', '写一半'); await at(201); await tkm(p, '#mDup'); await p.locator('#lkPick label', { hasText: '0202' }).click(); log.length = 0; await p.locator('#lkGo').click(); ok('要关的那张有草稿：先挡下', /0202 的回信框还有没寄出/.test(await say().innerText()) && !log.length); await say().locator('.gn-ok').click(); await p.locator('#lkNo').click(); await at(202); await p.fill('#reply', '');
    await at(202); await p.fill('#reply', '同事标的时候写一半'); L.push({ id: 90, ticket_id: 202, to_id: 201, kind: 'dup', was: 'doing', agent: '假乙', created_at: iso(0) }); Object.assign(T.find(x => x.id === 202), { status: 'closed', solved_at: iso(0), updated_at: iso(0) }); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.locator('#solvedBox').waitFor(); ok('同事标了重复：讲明草稿会跟过去', /草稿会跟着过去/.test(await p.locator('#svP').innerText())); await p.locator('#svNext').click(); await p.waitForFunction(() => location.hash === '#t/201'); await p.waitForTimeout(500); ok('去主工单：草稿跟着去，没回的信展开着', await p.$eval('#reply', e => e.value) === '同事标的时候写一半' && await p.locator('.prev[open]').count() === 1); await p.fill('#reply', ''); L = L.filter(l => l.id !== 90); Object.assign(T.find(x => x.id === 202), { status: 'doing', solved_at: null });
    await p.evaluate(() => { location.hash = '#t/999'; }); await p.locator('#tkMissing').waitFor(); ok('找不到的工单：没有「⋯」', !(await p.locator('#tkMore').isVisible())); await at(201);
    f.links = 1; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.locator('#lkErr').waitFor(); ok('连接读不到：讲明，工单照样能用', await p.locator('#reply').isVisible()); f.links = 0;
    await at(202); await tkm(p, '#solve'); await say().locator('.gn-ok').click(); await p.locator('#solvedBox').waitFor().catch(() => {}); if (process.env.SHOT) { await at(201); await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await p.locator('#tkMore').click(); await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT.replace('.png', '5.png') }); await p.keyboard.press('Escape'); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400); await p.locator('#tkMore').click(); await p.waitForTimeout(500); await p.screenshot({ path: process.env.SHOT.replace('.png', '6.png') }); } ok('没有程序错误', !p.errs.length, p.errs);
  });
  test('按钮小动画：寄出、下载、已解决', async () => {
    const go = async (o) => {
      const p = await open('handbook/mail/', 'shuyics', o), bad = {}, iso = h => new Date(Date.now() - h * 36e5).toISOString(), fx = k => p.locator('.g-fx.' + k).count();
      const T = [{ id: 201, subject: '假主旨', counterpart: 'fake@example.com', counterpart_name: '假学员', status: 'doing', category: '订单查询', priority: 'medium', source: 'email', assignee: '假甲', created_at: iso(9), updated_at: iso(1), last_msg_at: iso(1), unread: false, solved_at: null, prev_id: null }];
      await p.context().route(u => /\/rest\/v1\//.test(u.pathname), async r => {
        const q = r.request(), u = decodeURIComponent(q.url()), H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }; let j = [];
        for (const k of ['mail_file_get', 'mail_reply_send', 'PATCH']) if (q.method() !== 'OPTIONS' && (u.includes(k) || q.method() === k)) { await new Promise(s => setTimeout(s, 400)); if (bad[k]) return r.fulfill({ status: 500, headers: H, json: { message: '假故障' } }); }
        if (q.method() === 'PATCH') { Object.assign(T[0], q.postDataJSON()); j = T; } else if (/mail_file_get/.test(u)) j = { name: '假资料.xlsx', data: Buffer.from('fake').toString('base64') }; else if (/rpc\//.test(u)) j = 1;
        else if (/mail_tickets\?/.test(u)) j = /prev_id=eq/.test(u) || (!/[?&]id=eq/.test(u) && /in\.\(new/.test(u) === (T[0].status === 'done')) ? [] : T; else if (/mail_agents\?/.test(u)) j = [{ id: 1, name: '假甲', active: true }]; else if (/mail_categories\?/.test(u)) j = [{ id: 1, name: '订单查询', keywords: '', active: true, sort: 1 }];
        else if (/mail_files\?/.test(u)) j = [{ id: 9, message_id: 1, name: '假资料.xlsx', size: 20480 }]; else if (/mail_messages\?/.test(u)) j = [{ id: 1, direction: 'in', from_addr: '假学员 <fake@example.com>', to_addr: 'x@example.com', body: '假内容', sent_at: iso(3), files: 1 }];
        r.fulfill({ status: 200, headers: H, json: j });
      });
      await p.evaluate(() => localStorage.setItem('shuyi-mail-me', '假甲')); await p.goto(base + 'handbook/mail/#t/201'); await p.reload(); await p.locator('.att').waitFor(); await p.waitForTimeout(400);
      return { p, bad, fx, shut: async () => { await p.locator('dialog.g-notice[open] .gn-ok').click(); await p.waitForTimeout(400); } };
    };
    const { p, bad, fx, shut } = await go({});
    bad.mail_file_get = 1; await p.locator('.att').click(); await p.waitForTimeout(150); ok('下载中：转圈', await fx('load') === 1 && await fx('ok') === 0); await p.locator('dialog.g-notice[open]').waitFor(); ok('下载失败：不打勾', await fx('load') === 0); await shut();
    bad.mail_file_get = 0; const dl = p.waitForEvent('download'); await p.locator('.att').click(); await dl; await p.waitForTimeout(100); ok('下载好了：打勾，然后自己拿掉', await fx('ok') === 1); await p.waitForFunction(() => !document.querySelector('.g-fx'), null, { timeout: 4000 });
    bad.mail_reply_send = 1; await p.fill('#reply', '您好，内容'); await p.locator('#send').click(); await p.locator('dialog.g-notice[open]').waitFor(); ok('没寄成：纸飞机不飞', await fx('sent') === 0); await shut();
    await p.evaluate(() => { window.qs = Element.prototype.closest; Element.prototype.closest = function (s) { if (s === 'dialog' && this.id === 'send') throw new Error('假故障'); return window.qs.call(this, s); }; });
    bad.mail_reply_send = 0; await p.locator('#send').click(); await p.waitForFunction(() => document.getElementById('reply').value === '' && !document.getElementById('send').disabled, null, { timeout: 4000 }).catch(() => {}); ok('动画坏了：信照寄，画面照样收好', await p.$eval('#reply', e => e.value) === '' && await fx('sent') === 0); await p.evaluate(() => { Element.prototype.closest = window.qs; }); await p.waitForTimeout(600);
    await p.fill('#reply', '您好，内容'); await p.locator('#send').click(); ok('还没排进去：不飞', await fx('sent') === 0); await p.locator('.g-fx.sent').waitFor({ timeout: 3000 }); ok('排进去了才飞，不挡按键', await p.locator('.g-fx.sent').evaluate(e => getComputedStyle(e).pointerEvents === 'none' && !!e.querySelector('svg.f') && !e.textContent)); await p.waitForFunction(() => !document.querySelector('.g-fx'), null, { timeout: 4000 });
    bad.PATCH = 1; await tkm(p, '#solve'); await p.locator('dialog.g-notice[open] .gn-ok').click(); await p.waitForFunction(() => /改不了/.test((document.querySelector('dialog.g-notice[open]') || {}).innerText || '')); ok('改不成：信封不盖', await fx('solved') === 0); await shut();
    bad.PATCH = 0; await tkm(p, '#solve'); await p.locator('dialog.g-notice[open] .gn-ok').click(); await p.locator('.g-fx.solved').waitFor({ timeout: 3000 }); ok('标成已解决：信封盖上', true); await p.waitForFunction(() => !document.querySelector('.g-fx'), null, { timeout: 4000 }); ok('没有程序错误', !p.errs.length, p.errs);
    const s = await go({ still: true }); await s.p.fill('#reply', '您好，内容'); await s.p.locator('#send').click(); await s.p.waitForFunction(() => document.getElementById('reply').value === ''); ok('减少动态：照样寄出，不播', await s.fx('sent') === 0);
  });
  test('退出的门', async () => {
    const p = await open('handbook/mail/'), d = p.locator('dialog.g-notice[open]'), out = () => p.evaluate(() => { HQAuth.confirmLogout(); }), on = () => p.evaluate(() => !!localStorage.getItem('hq-session')), turned = () => p.locator('.gn-dp').evaluate(e => getComputedStyle(e).transform !== 'none');
    await out(); ok('门先关着', !(await turned())); await d.locator('.gn-ok').hover(); await p.waitForTimeout(450); ok('指到退出：开一条缝', await turned());
    await d.locator('.gn-ok').click(); await p.waitForTimeout(150); ok('按下去：下次见，还没退出', await d.locator('h2').innerText() === '下次见' && await on()); await p.keyboard.press('Escape'); await p.waitForTimeout(1300); ok('门开到一半按 Esc：不退出', await on() && !(await vt(p)) && /mail/.test(p.url()) && !(await d.count()));
    await out(); await d.locator('.gn-back').click(); await p.waitForTimeout(400); ok('取消：马上关，不播开门', !(await d.count()) && await on());
    await p.locator('#back').click(); ok('离开邮件工单不用这扇门', !(await d.locator('.gn-door').count())); ok('没有程序错误', !p.errs.length, p.errs);
    const s = await open('handbook/mail/', 'shuyics', { still: true }); await s.evaluate(() => { HQAuth.confirmLogout(); }); await s.locator('.gn-ok').click(); await s.waitForFunction(() => document.getElementById('loginForm')); ok('减少动态：直接退出', !(await s.evaluate(() => localStorage.getItem('hq-session'))));
  });
  test('退出', async () => {
    const p = await open('handbook/mail/'); await p.evaluate(() => { HQAuth.confirmLogout(); }); await p.locator('.gn-ok').click();
    await p.waitForFunction(() => document.getElementById('loginForm') && document.getElementById('loginForm').offsetParent, null, { timeout: 15000 }); const v = await log(p);
    ok('退出：金光接到登入页的过场，登入页不再盖一次', eq(v, ['/handbook/mail/ hold:bye']), v);
  });
  test('同一个模版（左边导航）：不盖幕布，边栏不动，只有内容区淡入', async () => {
    const p = await open('cs/', 'dongfangcs');
    const b0 = await p.locator('.g-side').boundingBox();
    await p.click('.g-side a[href="../pack/"]');
    await done(p, '/pack/').catch(() => {});
    await p.waitForFunction(() => !document.documentElement.hasAttribute('data-soft'), null, { timeout: 8000 }).catch(() => {});
    const b1 = await p.locator('.g-side').boundingBox(), v = await log(p);
    ok('左边导航换页：真的到了文件整理', p.url().endsWith('/pack/'), p.url());
    ok('左边导航换页：没有幕布', v.length === 0, v);
    ok('左边导航换页：边栏位置不变', JSON.stringify(b0) === JSON.stringify(b1), [b0, b1]);
    await p.waitForFunction(() => getComputedStyle(document.querySelector('.g-topbg~*')).opacity === '1', null, { timeout: 3000 }).catch(() => {});   // 淡入还在跑（测试机忙）就等它跑完
    const st = await p.evaluate(() => ({ soft: document.documentElement.getAttribute('data-soft'), op: getComputedStyle(document.querySelector('.g-topbg~*')).opacity, el: document.querySelector('.g-topbg~*').className }));
    ok('左边导航换页：内容区淡入完成', st.op === '1' && st.soft === null, st);
    await p.click('.g-side a[href="../docs/dongfang/"]'); await p.waitForTimeout(60);
    ok('左边导航到别的模版（商城教程）：照样有幕布', (await vt(p)) === 'cover', await vt(p));
    ok('没有错误', !p.errs.length, p.errs);
  });
  test('浏览器的上一页、下一页：同一个模版也只动内容区', async () => {
    const p = await open('cs/', 'dongfangcs');
    await p.click('.g-side a[href="../pack/"]'); await done(p, '/pack/').catch(() => {});
    const settle = (to) => p.waitForFunction((to) => location.pathname.endsWith(to) && !document.documentElement.hasAttribute('data-soft') && !document.documentElement.hasAttribute('data-vt') && getComputedStyle(document.querySelector('.g-topbg~*')).opacity === '1', to, { timeout: 8000 }).then(() => true, () => false);
    await p.evaluate(() => sessionStorage.removeItem('t-log'));
    const b0 = await p.locator('.g-side').boundingBox();
    await p.goBack(); const back = await settle('/cs/');
    ok('上一页：回到首页，内容区看得到', back, p.url());
    ok('上一页：没有幕布', !(await log(p)).length, await log(p));
    ok('上一页：边栏位置不变', JSON.stringify(b0) === JSON.stringify(await p.locator('.g-side').boundingBox()));
    await p.evaluate(() => sessionStorage.removeItem('t-log'));
    await p.goForward(); const fwd = await settle('/pack/');
    ok('下一页：回到文件整理，内容区看得到', fwd, p.url());
    ok('下一页：没有幕布', !(await log(p)).length, await log(p));
    await p.click('.g-side a[href="../docs/dongfang/"]'); await p.waitForURL(/docs\/dongfang\/$/);
    await p.waitForFunction(() => !document.documentElement.hasAttribute('data-vt'), null, { timeout: 8000 }).catch(() => {});
    await p.evaluate(() => sessionStorage.removeItem('t-log'));
    await p.goBack(); await settle('/pack/');
    ok('从商城教程（别的模版）按上一页：照样有幕布', (await log(p)).some((x) => /lift|hold/.test(x)), await log(p));
    // 真的浏览器多半从暂存直接拿回那一页（这里的测试浏览器不会），用同样的事件模拟
    const restore = (g) => p.evaluate((g) => {
      sessionStorage.removeItem('t-log');
      sessionStorage.setItem('hq-vt', JSON.stringify({ t: Date.now(), k: 'paper', f: 'side', b: 'a', g }));
      dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      const r = document.documentElement; return [r.getAttribute('data-soft'), r.getAttribute('data-vt')];
    }, g);
    ok('暂存拿回、从同一个模版回来：只动内容区', JSON.stringify(await restore(true)) === '["in",null]', await restore(true));
    ok('暂存拿回：内容区淡入完成', await settle('/pack/'), null);
    const far = await restore(false);
    ok('暂存拿回、从别的模版回来：照样有幕布', far[0] === null && far[1] === 'lift', far);
    ok('没有错误', !p.errs.length, p.errs);
  });
  test('国内客服点左上角 logo（改去 cs/）：也是同一个模版，不盖幕布', async () => {
    const p = await open('pack/', 'dongfangcs');
    await p.click('.g-side a.g-brand');
    await done(p, '/cs/').catch(() => {});
    const v = await log(p);
    ok('logo 换页：到了国内客服系统首页', p.url().endsWith('/cs/'), p.url());
    ok('logo 换页：没有幕布', v.length === 0, v);
    ok('没有错误', !p.errs.length, p.errs);
  });
  test('老板首页 AI 中枢', async () => {
    const p = await open('command/', 'martin', { dark: true }), node = n => p.locator('.hub-node', { hasText: n }), card = p.locator('.hub-card'), said = [], posts = [];
    p.on('dialog', d => { said.push(d.message()); d.accept(); });
    const send = card.getByRole('button', { name: '交代下去' }), box = card.locator('#agent-in');
    ok('本机模式：写明 AI 看不到，不能交代', /没连上云端，AI 看不到/.test(await card.innerText()) && await box.fill('假字').then(() => send.isDisabled())); await box.fill('');
    // 假云端：真的存、真的回；deny = 拒绝哪一种，slow = 慢多久
    const at = m => new Date(Date.now() - m * 6e4).toISOString(); let deny = '', slow = 0, late = 0, gate = false, hold = null;
    const M = (id, no, title, status, assignees, x) => Object.assign({ id, no, title, brief: title, kind: 'general', priority: 'medium', status, scope: 'company', teams: [], assignees, plan: null, result: null, links: [], review_round: 0, created_by: 'ceo-01', created_at: at(60), updated_at: at(10) }, x), E = (id, mission_id, actor, kind, m) => ({ id, mission_id, actor, kind, body: '假内容 ' + id, at: at(m), author_role: actor === 'ceo-01' ? 'boss' : 'worker' });
    const db = { missions: [M('a', 'M-001', '假任务甲', 'executing', ['dev-22']), M('b', 'M-002', '假任务乙', 'done', ['dev-22'], { result: '假成果乙', links: [{ label: '好连结', url: 'https://example.com/' }, { label: '坏连结', url: 'javascript:alert(1)' }] }), M('c', 'M-003', '假任务丙', 'new', []), M('d', 'M-005', '假任务丁', 'new', ['uiux-70'])],
      mission_events: [E('q', 'c', 'ceo-02', 'comment', 5), E('j', 'a', 'review-02', 'review', 8)].concat(Array.from({ length: 28 }, (_, i) => E('p' + i, 'a', 'dev-22', 'progress', 60 + i * 40))), chat: [], tickets: [], tasks: [], ceo_reports: [] };
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    await p.context().route(u => /supabase\.co$/.test(u.hostname), async r => {
      const q = r.request(), u = new URL(q.url()), t = u.pathname.split('/').pop(), w = q.method(), one = /vnd\.pgrst\.object/.test(q.headers().accept || '');
      if (w === 'OPTIONS') return r.fulfill({ status: 204, headers: h }); if (!db[t]) return r.fulfill({ headers: h, json: {} }); if (w === 'GET' && late) await new Promise(f => setTimeout(f, late)); if (w === 'GET') return r.fulfill({ headers: h, json: db[t] });
      const x = q.postDataJSON(); posts.push([w, t, x]); if (hold) await hold; if (slow) await new Promise(f => setTimeout(f, slow)); if (gate) return r.fulfill({ status: 504, headers: h, body: '' }); if (deny === w + t) return r.fulfill({ status: 403, headers: h, json: { message: '假拒绝' } }); if (deny === '0' + t) return r.fulfill({ headers: h, json: [] });
      let row; if (w === 'POST') { row = t === 'missions' ? M(x.id, 'M-006', x.title, 'new', x.assignees, x) : Object.assign(E('n' + posts.length, x.mission_id, x.actor, x.kind, 0), { body: x.body }); db[t].push(row); } else { row = db[t].find(y => 'eq.' + y.id === u.searchParams.get('id')); Object.assign(row, x, { updated_at: at(0) }); }
      return r.fulfill({ status: w === 'POST' ? 201 : 200, headers: h, json: one ? row : [row] });
    });
    await p.context().addInitScript(() => { const J = o => btoa(JSON.stringify(o)).replace(/=+$/, ''), exp = Math.floor(Date.now() / 1000) + 9000, user = { id: 'u', aud: 'authenticated', email: 'martin@shuyi-hq.app', app_metadata: { role: 'boss', account: 'martin' }, user_metadata: {} }; localStorage.setItem('sb-xmtljgxdzhrptsazklls-auth-token', JSON.stringify({ access_token: J({ alg: 'HS256', typ: 'JWT' }) + '.' + J({ sub: 'u', exp, app_metadata: user.app_metadata }) + '.x', refresh_token: 'r', token_type: 'bearer', expires_in: 9000, expires_at: exp, user })); });
    await p.reload(); await p.locator('.hub-node').first().waitFor(); await card.getByText('M-001').waitFor(); const text = () => card.innerText(), job = n => card.locator('li', { hasText: n }), posted = (w, t) => posts.filter(x => x[0] === w && x[1] === t);
    ok('核心循环 8 位、不再有 3D 办公室', await p.locator('.hub-node').count() === 8 && await p.locator('.hub canvas').count() === 1 && await p.locator('#scene canvas').count() === 1);
    ok('一进来是 Aria，看得到全公司的任务；她问的那件只写「等你回话」，不写几分钟后开工', /全公司的任务和成果\s*4/.test(await text()) && /M-003 · 等你回话 · (?!\d+ 分钟后)/.test(await text()), await text());
    ok('时间线数全部动作，菱形只画 12 个', /30 个任务动作/.test(await p.getByLabel('过去 24 小时').innerText()) && await p.getByLabel('过去 24 小时').locator('i').count() === 12, await p.getByLabel('过去 24 小时').innerText());
    for (const [n, st] of [['Forge', '工作中'], ['Judge', '待命'], ['Canvas', '等开工']]) { await node(n).click(); ok(n + '：圆圈和工作台写的一样（' + st + '）', (await node(n).innerText()).includes(st) && (await card.locator('header').innerText()).includes(st), [await node(n).innerText(), await card.locator('header').innerText()]); }
    const pic = () => p.locator('.hub canvas').evaluate(c => c.toDataURL().length + c.toDataURL().slice(-400)); const a = await pic(); await p.waitForTimeout(300); ok('中间的光一直在动', a !== await pic());
    await node('Forge').click(); ok('点 Forge：换成他的工作台，只有他的任务', /M-001/.test(await text()) && /M-002/.test(await text()) && !/M-003/.test(await text()) && !/国内客服看得到/.test(await text()));
    await card.getByRole('button', { name: /假任务乙/ }).click(); ok('看得到成果；只有 https 连结能点', await card.getByText('假成果乙').isVisible() && await card.getByText('好连结').isVisible() && !(await card.getByText('坏连结').count()));
    ok('没写字不能送', await send.isDisabled()); await box.fill('假工作：第一行\n第二行'); await node('Judge').click(); ok('换人：不会看到别人的字', await box.inputValue() === ''); await box.fill('给 Judge 的'); await node('Forge').click(); ok('换回来：字还在', await box.inputValue() === '假工作：第一行\n第二行');
    gate = true; await send.click(); await p.waitForTimeout(500); ok('云端回 504：不确定，不叫人直接重送', /不确定有没有送到/.test(await text()) && !/请再送一次/.test(await text()) && await box.inputValue() === '假工作：第一行\n第二行', await text()); gate = false; const n2 = posted('POST', 'missions').length;
    deny = 'POSTmissions'; await send.click(); await p.waitForTimeout(400); ok('派任务被拒：字还在，没有多一件', await box.inputValue() === '假工作：第一行\n第二行' && !/M-006/.test(await text())); deny = '';
    slow = 700; await send.click(); await node('Judge').click(); await p.waitForTimeout(1100); slow = 0; ok('还在送就换人：不会清掉别人的字', await box.inputValue() === '给 Judge 的'); await node('Forge').click();
    const got = posted('POST', 'missions')[n2 + 1][2]; ok('交代 = 派任务，指定由 Forge 负责', got.title === '假工作：第一行' && /第二行[\s\S]*老板指定：由 Forge 负责/.test(got.brief) && eq(got.assignees, ['dev-22']) && eq(got.teams, ['tech']) && got.kind === 'code' && got.scope === 'company', got);
    ok('交代好：写几分钟后开工，输入框清空', /M-006 · 你派任务 · \d+ 分钟后开工/.test(await text()) && await box.inputValue() === '', await text());
    await node('小回').click(); ok('客服部的 AI：提醒国内客服看得到', /国内客服看得到这个任务/.test(await text()));
    await node('Aria').click(); const say = card.getByLabel('对 M-003 补充一句'), go = job('M-003').getByRole('button', { name: '送出' }); await say.fill('假回答'); deny = 'POSTmission_events'; await go.click(); await p.waitForTimeout(400); ok('留言没存到：字还在、写明没送到、还是等你', await say.inputValue() === '假回答' && /没有送到/.test(await text()) && /等你回话/.test(await text()));
    deny = ''; let free; hold = new Promise(f => { free = f; }); const n0 = posted('POST', 'mission_events').length; await go.click(); await node('Forge').click(); await node('Aria').click(); ok('留言还在送、换人再回来：还锁着，不会送两次', await say.evaluate(e => e.readOnly) && await job('M-003').getByRole('button', { name: '处理中…' }).isDisabled()); hold = null; free(); await p.waitForTimeout(500); ok('只送了一次', posted('POST', 'mission_events').length === n0 + 1);
    ok('留言存到：清空，不再等你', await say.inputValue() === '' && !/等你回话/.test(await text()), await text());
    await node('Forge').click(); const halt = job('M-001').getByRole('button', { name: '停止这个任务' }); deny = '0missions'; await halt.click(); await p.waitForTimeout(400); ok('停止没写到（云端回 0 笔）：不标已取消，写明没停到', said.length === 1 && !/已取消/.test(await text()) && /停止：没有改到/.test(await text()), await text());
    deny = ''; await halt.click(); await p.waitForTimeout(400); ok('停止：会先问，停到了才标已取消', said.length === 2 && /M-001 · 已取消/.test(await text()), said);
    const nav = p.getByRole('navigation', { name: '部门' }); await nav.getByRole('button', { name: /审核部/ }).click(); await p.waitForTimeout(300); ok('换审核部：审核部的 AI', await node('Judge').count() === 1 && await node('Aria').count() === 0);
    await nav.locator('select').selectOption({ label: '软件开发部' }); await p.waitForTimeout(200); ok('没有 AI 的部门：不会留着上一位的工作台', await card.count() === 0 && await p.getByText('要交代工作，请回「核心循环」找 Aria').isVisible()); await nav.getByRole('button', { name: '核心循环' }).click();
    await p.locator('header button[aria-label="选单"]').click(); await p.getByRole('button', { name: /派任务给 AI 团队/ }).first().click(); await p.waitForTimeout(500); const b = await pic(); await p.waitForTimeout(400); ok('打开别的页面：底下的动画停住', b === await pic());
    const memo = p.getByLabel('留言', { exact: true }), pickM = n => p.locator('.glass aside button', { hasText: n }).first().click(); await pickM('假任务丁'); await memo.fill('写到一半'); await pickM('假任务丙'); const other = await memo.inputValue(); await pickM('假任务丁'); ok('派任务页：换任务再回来，留言草稿还在，不会跑到别的任务', other === '' && await memo.inputValue() === '写到一半', other); await memo.fill('');
    await p.locator('.glass', { hasText: 'AI 团队帮你做事' }).getByRole('button', { name: '关闭' }).click(); await p.waitForTimeout(500); const b2 = await pic(); await p.waitForTimeout(400); ok('按 X 回首页：动画继续', b2 !== await pic());
    late = 3000; const n1 = posted('POST', 'missions').length; await p.reload(); await p.locator('.hub-node').first().waitFor(); ok('连线中：写连线中，不会叫人重新登入', await card.getByRole('button', { name: '连线中…' }).isVisible() && !/本机模式|请登出再登入/.test(await p.locator('body').innerText()));
    await p.locator('header button[aria-label="选单"]').click(); await p.getByRole('button', { name: /派任务给 AI 团队/ }).first().click(); await p.getByRole('button', { name: '新任务' }).click(); await p.getByLabel('要做什么').fill('假早到'); await p.getByRole('button', { name: '派给 AI CEO' }).click(); await p.waitForTimeout(4500); late = 0; ok('连线中就派任务：连好后云端刚好一笔', posted('POST', 'missions').length === n1 + 1, posts.slice(-3));
    await p.reload(); await card.getByText('M-003').waitFor(); await p.evaluate(() => { const r = window.setTimeout; window.setTimeout = (f, ms, ...a) => r(f, ms === 15000 || ms === 16000 ? 300 : ms, ...a); });   // 15 秒的上限缩成 0.3 秒来考
    slow = 1500; await box.fill('假慢件'); await send.click(); await p.waitForTimeout(900); ok('云端很久没回、资料里也找不到：说不确定，不叫人直接重送', /不确定有没有送到/.test(await text()) && await box.inputValue() === '假慢件' && await send.isEnabled(), await text());
    await p.context().route(/rest\/v1\/missions/, async r => { if (r.request().method() !== 'POST') return r.fallback(); const x = r.request().postDataJSON(); db.missions.push(M(x.id, 'M-009', x.title, 'new', x.assignees, x)); await new Promise(f => setTimeout(f, 1500)); await r.abort().catch(() => {}); });
    await send.click(); await p.waitForTimeout(1200); ok('很久没回、其实已经存到：找得到就算派出，不会变两件', /M-009/.test(await text()) && await box.inputValue() === '', await text()); slow = 0;
    await p.evaluate(() => { const k = 'sb-xmtljgxdzhrptsazklls-auth-token', s = JSON.parse(localStorage.getItem(k)); s.expires_at = 1; localStorage.setItem(k, JSON.stringify(s)); }); await p.context().route(/auth\/v1\/token/, () => {}); const n3 = posted('POST', 'missions').length;
    await box.fill('假凭证过期'); await send.click(); await p.waitForTimeout(400); const locked = await box.evaluate(e => e.readOnly); await p.waitForTimeout(12000); ok('登入凭证更新没有回应：也会放开、写不确定', locked && !(await box.evaluate(e => e.readOnly)) && /不确定有没有送到/.test(await text()) && posted('POST', 'missions').length === n3, await text());
    ok('没有错误', !p.errs.length, p.errs);
    await p.context().unroute(/auth\/v1\/token/); await p.setViewportSize({ width: 390, height: 844 }); await p.reload(); await p.locator('.hub-node').first().waitFor(); await p.waitForTimeout(400); ok('手机不会左右滑', await p.evaluate(() => document.documentElement.scrollWidth) <= 390);
    await node('Forge').click(); await p.waitForTimeout(1200); ok('手机点 AI：移到他的工作台', (await card.boundingBox()).y < 300, await card.boundingBox());
  });
  const CS = ['cs/', 'name/', 'tech/', 'pack/', 'wuxing/', 'manual/', 'repair/', 'overdue/', 'guide/', 'numera/', 'docs/dongfang/'], OS = ['handbook/', 'handbook/mail/'];
  for (const [id, list] of [['dongfangcs', CS], ['shuyics', OS], ['martin', ['command/', 'cs/', 'handbook/']]]) test('每一页都有：' + id, async () => {
    const p = await open(list[0], id, { dark: id === 'martin' });
    for (const to of list.slice(1).concat(list[0])) {
      const from = new URL(p.url()).pathname.slice(1); await p.evaluate((u) => { sessionStorage.removeItem('t-log'); HQAuth.turn(u); }, base + to);
      await done(p, '/' + to).catch(() => {}); const v = await log(p); ok(from + ' → ' + to, eq(v, full(from, to)), v);
    }
  });
  const todo = cases.filter(([n]) => !process.env.ONLY || n.includes(process.env.ONLY)), run = ([n, f]) => { const t0 = Date.now(); const opened = []; return mine.run(opened, f).then(() => process.env.T && console.log('  ' + n + ' ' + (Date.now() - t0) + 'ms')).catch(e => ok(n + ' 跑不完', false, String(e.message).slice(0, 200))).then(() => Promise.all(opened.map(c => c.close().catch(() => {})))); };
  await Promise.all([0, 1].map(async () => { while (todo.length) await run(todo.shift()); }));   // 一次两题：全部一起跑，测试机跟不上会误报
  await browser.close(); srv.close();
  console.log(bad ? '\n' + bad + ' 题不对' : '\n全部通过'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
