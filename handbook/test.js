// 海外门户首页的考题（浏览器里跑）：node handbook/test.js
// 只用假内容、假工单数。要拿真的手册内容试：OS_HANDBOOK=/tmp/os_handbook.b64 node handbook/test.js（用 cshandbook 的 build_os_handbook.mjs 生成，不要放进仓库）
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const sec = (id, title, blocks = []) => ({ id, num: '', title, intro: '假内容 ' + title, blocks });
const FAKE = {
  CS: {
    announcements: [{ tag: '更新 · 01.01.2026', text: '假公告', go: 'hq-qam' }], quicklinks: [], tasks: [], fx: [{ c: 'USD', n: '美金', r: 1 }, { c: 'MYR', n: '马币', r: 4 }, { c: 'MMK', n: '缅甸', r: 4333.5 }], leadRegions: [{ id: 'my', n: '马', ship: [1, 2] }], leadTools: [{ id: 'mzys', n: '名', min: 1, max: 2, cfg: 1 }],
    week: [{ id: 'hq-qam', t: '第一课', d: '', why: '' }],
    modules: [{ id: 'm0', num: '00', title: '假入门', icon: 'truck', group: '入门', sections: [sec('st-x', '假第一节')] }, { id: 'm1', num: '01', title: '假模块', icon: 'truck', group: '业务', sections: [['hq-qam', '会员常问'], ['bd-sc', '服务中心判定器'], ['rl-rule', '改线判定器'], ['bd-logi', '物流速查'], ['bd-fx', '后台汇率转换器'], ['bd-team', '停运编号对照']].map(x => sec(x[0], x[1], x[0] === 'bd-fx' ? [{ k: 'fx' }] : [])) }]
  },
  tools: { 改线判定器: '<x-dc><div>假</div></x-dc>', 服务中心判定器: '<x-dc><div>假</div></x-dc>' }
};
if (process.env.CI && process.env.OS_HANDBOOK) throw new Error('CI 的纪录是公开的，不可以用真手册');
const gz = process.env.OS_HANDBOOK ? fs.readFileSync(process.env.OS_HANDBOOK, 'utf8') : zlib.gzipSync(JSON.stringify(FAKE)).toString('base64');

// 每种条件回不同的数，接错栏位就会被抓到
const N = { total: 128, doing: 7, fresh: 4, waiting: 6, solved: 5, overdue: 3 };
const near = (iso, ms) => Math.abs(Date.parse(iso) - ms) < 120000;
// 条件要一字不差才给数，写错就回 -1（网页会显示「—」或不对的数）
const countFor = (u) => {
  const q = decodeURIComponent(u).split('select=id&')[1] || '', m3 = Date.now() - 3 * 864e5; let m;
  const plain = { 'id=gt.0': 'total', 'status=eq.doing': 'doing', 'status=eq.new': 'fresh', 'status=eq.waiting': 'waiting' }[q];
  if (plain) return N[plain];
  if ((m = /^status=in\.\(done,closed\)&solved_at=gte\."([^"]+)"$/.exec(q)) && Date.parse(m[1]) === new Date().setHours(0, 0, 0, 0)) return N.solved;
  if ((m = /^or=\(and\(status\.in\.\(new,waiting\),last_at\.lt\."([^"]+)"\),and\(status\.eq\.doing,updated_at\.lt\."([^"]+)"\)\)$/.exec(q)) && near(m[1], m3) && near(m[2], m3)) return N.overdue;
  return -1;
};
const WEEK = JSON.parse(zlib.gunzipSync(Buffer.from(gz, 'base64'))).CS.week;

let bad = 0;
const ok = (name, pass, got) => { if (!pass) bad++; console.log((pass ? '✓ ' : '✗ ') + name + (pass ? '' : '  → ' + JSON.stringify(got))); };

(async () => {
  const srv = http.createServer((q, r) => {
    let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith(path.sep)) p += 'index.html';
    if (!p.startsWith(ROOT + path.sep)) { r.writeHead(403); return r.end(); }
    fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(b); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = 'http://localhost:' + srv.address().port + '/handbook/';
  const browser = await chromium.launch();

  async function open(w, h, opt = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    await ctx.addInitScript(({ dark, week }) => {
      if (week) localStorage.setItem('shuyi-cs-week', JSON.stringify(week));
      localStorage.setItem('hq-session', JSON.stringify({ id: 'fakecs', role: 'os', name: '假甲', exp: Date.now() + 9e6 }));
      localStorage.setItem('sb-xmtljgxdzhrptsazklls-auth-token', JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: Date.now() / 1000 + 1e6 }));
      localStorage.setItem('hq-theme', dark ? 'dark' : 'light');
    }, { dark: !!opt.dark, week: opt.weekDone && Object.fromEntries(WEEK.map(w => [w.id, true])) });
    const p = await ctx.newPage(); p.errs = []; if (opt.clock) await p.clock.install();
    p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('pageerror', e => p.errs.push(e.message));
    p.on('response', r => { if (r.status() >= 400) p.errs.push(r.status() + ' ' + r.url()); });
    await ctx.route(u => u.hostname !== 'localhost', r => {
      const u = decodeURIComponent(r.request().url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'Content-Range' };
      if (/cs_docs/.test(u)) return r.fulfill({ status: 200, headers: h, json: [{ data: { v: 1, gz: opt.gz || gz } }] });
      if (/auth\/v1\/token/.test(u)) return opt.auth ? r.fulfill({ status: opt.auth, headers: h, json: {} }) : r.abort();
      if (/mail_tickets/.test(u)) { p.asked = (p.asked || 0) + 1; if (opt.hang) return; }
      if (/mail_tickets/.test(u)) return r.fulfill(opt.fail && opt.fail(u) ? { headers: h, status: 500, ...opt.fail(u) } : { status: 200, headers: { ...h, 'content-range': '*/' + (opt.zero ? 0 : countFor(u)) } });
      return r.fulfill({ status: 200, headers: h, json: [] });
    });
    await p.goto(url); await p.waitForSelector('.hd-stat');
    await p.waitForFunction(() => !/正在读取工单/.test(document.querySelector('.hd-home').innerText)); await p.waitForTimeout(100);
    return p;
  }
  const nums = (p) => p.$$eval('.hd-stat', a => a.map(e => e.querySelector('.hd-stat-l').textContent + ' ' + e.querySelector('.hd-stat-n').textContent));
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const p = await open(1586, 992);
  let v = await nums(p);
  ok('四个数字来自云端，各接各的条件', eq(v, ['工单总数 128', '处理中 7', '今日解决 5', '逾期工单 3']), v);
  ok('数字卡片都通到邮件工单', (await p.$$eval('.hd-stat', a => a.every(e => e.getAttribute('href') === 'mail/'))));

  const FN = ['邮件工单', '提醒服务中心', '服务中心判定器', '改线判定器', '物流速查', '后台汇率转换器', '停运编号对照', '规则中心'];
  v = await p.$$eval('.hd-fn .hd-fn-t', a => a.map(e => e.textContent)); ok('八个业务功能都在', eq(v, FN), v);
  const KEY = { 服务中心判定器: '判定', 改线判定器: '判定', 物流速查: '速查', 后台汇率转换器: '汇率转换器', 停运编号对照: '停运编号' };   // 真手册的章节标题跟按钮名字略有不同
  for (const where of ['.hd-grid .hd-fn', '.os-side .os-fn']) for (const t of FN) {
    const el = p.locator(where, { hasText: t }).first(), href = await el.getAttribute('href');
    if (/^#\w/.test(href)) {   // 提醒服务中心：开在右边那一格，左栏留着
      await el.click(); await p.frameLocator('iframe[title="订购单提醒"]').locator('h1', { hasText: t }).waitFor(); ok(where + ' ' + t + ' 开在门户里', await p.locator('iframe[title="订购单提醒"]').isVisible() && await p.locator('.os-side').isVisible());
      await p.locator('.os-side .os-fn', { hasText: '首页' }).click(); await p.waitForSelector('.hd-hero'); continue;
    }
    if (href !== '#') { ok(where + ' ' + t + ' → ' + href, fs.existsSync(path.join(__dirname, href, 'index.html')), href); continue; }
    await el.click(); await p.waitForTimeout(120);
    const got = await p.locator('main h1').first().textContent().catch(() => ''); ok(where + ' ' + t + ' 打得开', got.includes(KEY[t]), got);
    if (t === '后台汇率转换器') ok('汇率照原数写，不四舍五入', (await p.locator('main').innerText()).includes('4,333.5'));
    await p.locator('.os-side .os-fn', { hasText: '首页' }).click(); await p.waitForSelector('.hd-hero');
  }

  const quick = (t) => p.locator('.hd-q', { hasText: t });
  const back = async () => { await p.locator('.os-brand').click(); await p.waitForSelector('.hd-hero'); };
  await quick('业务流程总览').click(); await p.waitForTimeout(300);
  ok('快捷：业务流程总览 → 流程入口', await p.evaluate(() => { const b = document.activeElement; const r = b.getBoundingClientRect(); return b.id === 'hd-flow' && r.top >= 0 && r.top < innerHeight - 100; }));
  await quick('员工操作手册').click(); ok('快捷：员工操作手册 → 知识中心', await p.locator('h1', { hasText: '客服知识中心' }).isVisible()); await back();
  await quick('常见问题').click(); await p.waitForTimeout(120); ok('快捷：常见问题 → 会员常问', !(await p.locator('.hd-hero').count()) && /会员常问/.test(await p.locator('main h1').first().textContent()), await p.locator('main h1').first().textContent()); await back();
  await quick('公告与资讯').click(); ok('快捷：公告与资讯', await p.locator('h1', { hasText: '公告与资讯' }).isVisible()); await back();
  await p.locator('.os-bell').click(); ok('铃铛 → 工单提醒和公告', await p.locator('h2', { hasText: '工单提醒' }).isVisible()); await back();
  for (const [t, h] of [['手册与指引', '客服知识中心'], ['公告与资讯', '公告与资讯'], ['系统设置', '系统设置']]) { await p.locator('.os-side .os-fn', { hasText: t }).click(); ok('左栏 ' + t, await p.locator('h1', { hasText: h }).isVisible()); }
  await back();
  const flowTitle = JSON.parse(zlib.gunzipSync(Buffer.from(gz, 'base64'))).CS.modules.find(m => m.sections.length && !/入门|速查/.test(m.group || '')).sections[0].title;
  await p.locator('.hd-flow').first().click(); await p.waitForTimeout(120); v = await p.locator('main h1').first().textContent(); ok('流程入口打得开、是那一节', v.includes(flowTitle), v); await back();
  ok('工具网站另开分页', (await p.locator('#hd-flow a[target=_blank]').count()) === 1);
  v = await p.$$eval('.hd-todo', a => a.map(e => [...e.children].map(c => c.textContent).join('|') + '|' + e.getAttribute('href')));
  ok('今日待办：逾期、来信、新工单、新手课', eq(v, ['有工单超过 3 天没回复，请尽快处理（3）|高|mail/', '回复学员来信（6）|中|mail/', '处理新工单（4）|中|mail/', '新手第一周：还有 ' + WEEK.length + ' 课|低|#']), v);
  await p.locator('.hd-todo', { hasText: '新手第一周' }).click(); ok('待办：新手第一周 → 知识中心', await p.locator('h1', { hasText: '客服知识中心' }).isVisible()); await back();
  await p.fill('header input', '判定器'); await p.waitForTimeout(200);
  ok('搜索找得到功能', (await p.locator('.hd-fn').count()) === 2, await p.locator('.hd-fn').count());
  await p.locator('header button[aria-label="清除"]').click(); await p.waitForSelector('.hd-hero');
  await p.locator('.hd-ai').click(); ok('AI 助手打得开', await p.locator('.chatpanel').isVisible());
  { const asked = [], H = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; await p.context().route(/shuyi-assistant/, r => { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: H }); asked.push(r.request().postDataJSON()); r.fulfill({ status: 200, headers: H, json: asked.length === 1 ? { answer: '陪你一步步看。', askBack: '买过工具吗？', options: ['买过', '没买过', 5, ''], reply: '', sources: [] } : { answer: '可以申请。', askBack: '', options: ['怎么回学员？'], reply: '您好，可以申请。', sources: [] } }); });
    await p.locator('#chat-input').fill('怎么转团队'); await p.keyboard.press('Enter'); const opt = p.locator('.chat-opts button'); await opt.first().waitFor(); ok('助手反问：给按钮，只收文字', (await p.locator('.chatpanel').innerText()).includes('买过工具吗？') && eq(await opt.allInnerTexts(), ['买过', '没买过']));
    await opt.first().click(); await p.getByText('您好，可以申请。').waitFor(); ok('按了就等于回答；反问的话也带给助手', asked[1].question === '买过' && /买过工具吗？/.test(asked[1].history[1].content), asked[1]); ok('按过的收起来，只留最新的', eq(await opt.allInnerTexts(), ['怎么回学员？'])); await p.context().unroute(/shuyi-assistant/); }
  await p.keyboard.press('Escape');
  await p.locator('.g-prof-btn').click(); ok('个人选单打得开', await p.locator('#gProfMenu').isVisible()); await p.keyboard.press('Escape');
  await p.locator('.os-fold').click(); ok('左栏收得起来', (await p.locator('.os-side').boundingBox()).width < 100);
  ok('没有错误、没有破图', p.errs.length === 0, p.errs);

  const todo = (q) => q.locator('.hd-todo-sec').innerText();
  const z = await open(1586, 992, { zero: true, weekDone: true }); v = await nums(z); ok('没有工单就显示 0', eq(v.map(x => x.split(' ')[1]), ['0', '0', '0', '0']), v);
  v = await todo(z); ok('没有工单、课也上完：待办说没有', /今日待办（0）/.test(v) && /没有要跟进的工单/.test(v), v);
  { const h = JSON.parse(zlib.gunzipSync(Buffer.from(gz, 'base64'))); h.CS.fx.forEach(x => { if (x.c === 'MYR') delete x.r; if (x.c === 'MMK') x.r = null; }); const m = await open(1586, 992, { gz: zlib.gzipSync(JSON.stringify(h)).toString('base64') });
    await m.locator('.hd-grid .hd-fn', { hasText: '后台汇率转换器' }).click(); await m.waitForTimeout(300); ok('云端漏了汇率：首页、转换器照样打得开，那格写「—」', /固定汇率表/.test(await m.locator('main').innerText()) && !m.errs.length, m.errs); await m.context().close(); }
  // 读不到的各种情况：一律「—」加说明，也不能说「没有要跟进的工单」
  await Promise.all(Object.entries({
    '全部 500': () => ({ status: 500 }), '只有总数坏掉': u => /id=gt\.0/.test(u) && { status: 500 }, '登入过期 401': () => ({ status: 401 }), '云端没给数字': () => ({ status: 200 })
  }).map(async ([t, fail]) => {
    const d = await open(1586, 992, { fail, weekDone: true }), n = await nums(d), note = await d.locator('.hd-note[role=status]').textContent({ timeout: 2000 }).catch(() => ''), td = await todo(d);
    ok('云端读不到（' + t + '）：数字「—」并说明', eq(n.map(x => x.split(' ')[1]), ['—', '—', '—', '—']) && /读不到|看不到/.test(note), [n, note]);
    ok('云端读不到（' + t + '）：待办不说没有工单', /今日待办（—）/.test(td) && /读不到|看不到/.test(td) && !/没有要跟进/.test(td), td);
  }));
  // 先读到 0，一分钟后刷新失败：要说清楚是几点的旧数字
  await Promise.all(['云端 500', '没登入云端'].map(async (t, i) => {
    const opt = { zero: true, weekDone: true, clock: true }, d = await open(1586, 992, opt);
    if (i) await d.evaluate(() => { HQAuth.cloudRest = () => Promise.resolve(null); }); else opt.fail = () => ({ status: 500 });
    await d.clock.fastForward(61000); await d.waitForTimeout(400);
    const td = await todo(d); ok('旧数字是 0、刷新失败（' + t + '）：待办写明是旧数字', /现在显示的是 \d\d:\d\d 的数字/.test(td) && !/没有要跟进/.test(td), td);
  }));

  // 登入凭证要换新的时候：断网、云端太忙或出错不能叫人退出；真的被拒才要重新登入
  await Promise.all([[0, false], [429, false], [500, false], [400, true]].map(async ([auth, relog]) => {
    const d = await open(1586, 992, { auth, clock: true });
    await d.evaluate(() => { const k = 'sb-xmtljgxdzhrptsazklls-auth-token', t = JSON.parse(localStorage.getItem(k)); t.expires_at = 1; localStorage.setItem(k, JSON.stringify(t)); });
    await d.clock.fastForward(61000); await d.waitForTimeout(400);
    const n = await d.locator('.hd-note[role=status]').textContent({ timeout: 2000 }).catch(() => '');
    ok('换凭证时' + (auth ? '云端回 ' + auth : '断网') + (relog ? '：请重新登入' : '：不叫人退出'), relog ? /退出再登入/.test(n) : /自动再试/.test(n) && !/退出/.test(n), n);
  }));

  // 手册拿掉一节：明说找不到，不打开别节
  const cut = JSON.parse(zlib.gunzipSync(Buffer.from(gz, 'base64'))); cut.CS.modules.forEach(m => { m.sections = m.sections.filter(s => s.id !== 'hq-qam'); });
  const c = await open(1586, 992, { gz: zlib.gzipSync(JSON.stringify(cut)).toString('base64') });
  await c.locator('.hd-q', { hasText: '常见问题' }).click(); await c.waitForTimeout(120);
  v = await c.locator('main article').innerText(); ok('手册少了一节：说明找不到，不打开别节', /这一节不在手册里/.test(v) && /hq-qam/.test(v) && !c.errs.length, [v, c.errs]);

  // 分页在背景不刷新，切回来马上重读；过了一夜，昨天的数字不能当今天的
  const nightOpt = { clock: true }, g = await open(1586, 992, nightOpt);
  const hide = (x) => g.evaluate((x) => { Object.defineProperty(document, 'hidden', { value: x, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, x);
  await hide(true); g.asked = 0; await g.clock.fastForward(300000); await g.waitForTimeout(200); const idle = g.asked;
  await hide(false); await g.waitForTimeout(200); ok('切回来马上重读工单数字', idle === 0 && g.asked === 6, [idle, g.asked]);
  await hide(true); nightOpt.hang = true; await g.clock.fastForward(24 * 3600e3); await hide(false); await g.waitForTimeout(200);
  v = [await nums(g), await todo(g)]; ok('过了一夜：不显示昨天的数字', v[0].every(x => / —$/.test(x)) && /正在读取/.test(v[1]), v);
  nightOpt.hang = false; nightOpt.fail = () => ({ status: 500 }); await g.clock.fastForward(90000); await g.waitForTimeout(300);
  v = [await nums(g), await todo(g)]; ok('过了一夜又读不到：说明原因，不拿昨天的数字', v[0].every(x => / —$/.test(x)) && /读不到/.test(v[1]) && !/现在显示的是/.test(v[1]), v);

  // 邮件工单：按「立即同步」，好了跳出小卡
  {
    const p = await open(1440, 900), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }; let synced = false;
    const tk = (id, status, at) => ({ id, status, last_at: at, created_at: at, updated_at: at, subject: '假', counterpart: 'a@example.com', priority: 'medium' }), t0 = new Date(Date.now() - 6e5).toISOString(), t1 = new Date().toISOString();
    await p.context().route(/script\.google\.com/, r => { setTimeout(() => { synced = true; }, 1500); return r.fulfill({ status: 200, body: '' }); });
    let auto = false, broken = false; const tm = new Date(Date.now() - 6e4).toISOString();
    await p.context().route(/rpc\/mail_bridge_status/, r => r.fulfill({ status: 200, headers: h, json: { last_seen: synced ? t1 : auto ? tm : t0, web_url: 'https://script.google.com/macros/s/fake/exec' } }));
    await p.context().route(/mail_tickets/, r => r.fulfill({ status: broken ? 500 : 200, headers: h, json: /status=in\.\(new/.test(decodeURIComponent(r.request().url())) ? (synced ? [tk(1, 'waiting', t1), tk(2, 'new', t1), tk(3, 'new', t1)] : [tk(1, 'doing', t0)]) : [] }));
    await p.goto(url + 'mail/'); await p.locator('#syncNow').waitFor(); await p.waitForTimeout(500);
    ok('同步前没有小卡', !(await p.locator('#syncPop').isVisible()));
    auto = true;   // 按之前，定时同步刚好跑过一次：不能当成这一次的
    await p.locator('#syncNow').click(); await p.waitForTimeout(1200); ok('还没真的同步完，不会先说好了', !(await p.locator('#syncPop').isVisible()));
    await p.locator('#syncPop').waitFor({ timeout: 8000 }); ok('按钮恢复可以按', await p.locator('#syncNow').isEnabled()); await p.waitForTimeout(700);
    const x = await p.locator('#syncPop').innerText(); ok('跳出「同步好了」和真的张数', /同步好了/.test(x) && /新开 2 张工单，1 张有新邮件/.test(x), x);
    ok('插图载得到', await p.evaluate(() => document.querySelector('#syncPop img').naturalWidth > 0));
    await p.waitForTimeout(5600); ok('几秒后自己收起', !(await p.locator('#syncPop').isVisible()));
    synced = false; await p.reload(); await p.locator('#syncNow').waitFor(); await p.waitForTimeout(500); broken = true;
    await p.locator('#syncNow').click(); await p.locator('dialog[open]', { hasText: '信已经同步好了，但工单还没更新到' }).waitFor({ timeout: 9000 }); ok('工单读不到：不说「同步好了」', !(await p.locator('#syncPop').isVisible()));
  }

  const size = async ([w, h], dark) => {
    const q = await open(w, h, { dark });
    const r = await q.evaluate(() => {
      const box = (s) => [...document.querySelectorAll(s)].map(e => e.getBoundingClientRect());
      const hit = (a) => a.some((x, i) => a.some((y, j) => j > i && x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1));
      const cut = [...document.querySelectorAll('.hd-stat-l,.hd-stat-n,.hd-fn-t,.hd-q span,.hd-h1,.hd-hero p,.os-brand b')].filter(e => { const r = e.getBoundingClientRect(), p = e.closest('.hd-stat,.hd-fn,.hd-q,.hd-hero,.os-side').getBoundingClientRect(); return r.width && (r.right > p.right + 1 || r.left < p.left - 1); }).map(e => e.textContent);
      return { over: document.documentElement.scrollWidth - innerWidth, hit: hit(box('.hd-home>*')) || hit(box('.hd-stat')) || hit(box('.hd-fn')) || hit(box('.hd-q')) || hit(box('header input,.os-bell,.g-prof-btn')), cut };
    });
    ok(w + '×' + h + (dark ? ' 深色' : ' 浅色') + '：不横向卷动、不重叠、字不超出', r.over <= 0 && !r.hit && !r.cut.length && !q.errs.length, { ...r, errs: q.errs });
    if (w === 390 && !dark) {
      await q.locator('header button[aria-label="菜单"]').click(); await q.waitForTimeout(400);
      await q.locator('.os-side .os-fn', { hasText: '物流速查' }).click(); await q.waitForTimeout(400);
      ok('手机：菜单打得开、点了会收', (await q.locator('main h1').first().textContent()).includes('速查') && (await q.locator('.os-side').boundingBox()).x < -200);
    }
    await q.context().close();
  };
  const SIZES = [[1920, 1080], [1586, 992], [1440, 900], [1366, 768], [1200, 800], [1024, 768], [900, 1000], [899, 1000], [768, 1024], [641, 900], [390, 844], [320, 640]];
  for (let i = 0; i < SIZES.length; i += 3) await Promise.all(SIZES.slice(i, i + 3).map(x => size(x, false).then(() => size(x, true))));
  await browser.close(); srv.close();
  console.log(bad ? '\n' + bad + ' 题不对' : '\n全部通过'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
