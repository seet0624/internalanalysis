// 海外门户首页的考题（浏览器里跑）：node handbook/test.js
// 只用假内容、假工单数。要拿真的手册内容试：OS_HANDBOOK=os_handbook.b64 node handbook/test.js（用 cshandbook 的 build_os_handbook.mjs 生成，不要放进仓库）
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const sec = (id, title) => ({ id, num: '', title, intro: '假内容 ' + title, blocks: [] });
const FAKE = {
  CS: {
    announcements: [{ tag: '更新 · 01.01.2026', text: '假公告', go: 'hq-qam' }], quicklinks: [], tasks: [], fx: [{ c: 'USD', n: '美金', r: 1 }, { c: 'MYR', n: '马币', r: 4 }], leadRegions: [{ id: 'my', n: '马', ship: [1, 2] }], leadTools: [{ id: 'mzys', n: '名', min: 1, max: 2, cfg: 1 }],
    week: [{ id: 'hq-qam', t: '第一课', d: '', why: '' }],
    modules: [{ id: 'm1', num: '01', title: '假模块', icon: 'truck', group: '业务', sections: [['hq-qam', '会员常问'], ['bd-sc', '服务中心判定器'], ['rl-rule', '改线判定器'], ['bd-logi', '物流速查'], ['bd-fx', '后台汇率转换器'], ['bd-team', '停运编号对照']].map(x => sec(x[0], x[1])) }]
  },
  tools: { 改线判定器: '<x-dc><div>假</div></x-dc>', 服务中心判定器: '<x-dc><div>假</div></x-dc>' }
};
const gz = process.env.OS_HANDBOOK ? fs.readFileSync(process.env.OS_HANDBOOK, 'utf8') : zlib.gzipSync(JSON.stringify(FAKE)).toString('base64');

// 每种条件回不同的数，接错栏位就会被抓到
const N = { total: 128, doing: 7, fresh: 4, waiting: 6, solved: 5, overdue: 3 };
const countFor = (q) => /or=\(/.test(q) ? N.overdue : /solved_at=gte/.test(q) ? N.solved : /status=eq\.new/.test(q) ? N.fresh : /status=eq\.waiting/.test(q) ? N.waiting : /status=eq\.doing/.test(q) ? N.doing : /status/.test(q) ? -1 : N.total;

let bad = 0;
const ok = (name, pass, got) => { if (!pass) bad++; console.log((pass ? '✓ ' : '✗ ') + name + (pass ? '' : '  → ' + JSON.stringify(got))); };

(async () => {
  const srv = http.createServer((q, r) => {
    let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith(path.sep)) p += 'index.html';
    fs.readFile(p, (e, b) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(b); });
  });
  await new Promise(r => srv.listen(0, r));
  const url = 'http://localhost:' + srv.address().port + '/handbook/';
  const browser = await chromium.launch();

  async function open(w, h, opt = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, reducedMotion: 'reduce' });
    await ctx.addInitScript((dark) => {
      localStorage.setItem('hq-session', JSON.stringify({ id: 'shuyics', exp: Date.now() + 9e6 }));
      localStorage.setItem('sb-xmtljgxdzhrptsazklls-auth-token', JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: Date.now() / 1000 + 9999 }));
      localStorage.setItem('hq-theme', dark ? 'dark' : 'light');
    }, !!opt.dark);
    const p = await ctx.newPage(); p.errs = [];
    p.on('console', m => { if (m.type() === 'error') p.errs.push(m.text()); });
    p.on('pageerror', e => p.errs.push(e.message));
    p.on('response', r => { if (r.status() >= 400) p.errs.push(r.status() + ' ' + r.url()); });
    await ctx.route(u => u.hostname !== 'localhost', r => {
      const u = decodeURIComponent(r.request().url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'Content-Range' };
      if (/cs_docs/.test(u)) return r.fulfill({ status: 200, headers: h, json: [{ data: { v: 1, gz } }] });
      if (/mail_tickets/.test(u)) return r.fulfill(opt.down ? { status: 500, headers: h } : { status: 200, headers: { ...h, 'content-range': '*/' + (opt.zero ? 0 : countFor(u)) } });
      return r.fulfill({ status: 200, headers: h, json: [] });
    });
    await p.goto(url); await p.waitForSelector('.hd-stat'); await p.waitForTimeout(500);
    return p;
  }
  const nums = (p) => p.$$eval('.hd-stat', a => a.map(e => e.querySelector('.hd-stat-l').textContent + ' ' + e.querySelector('.hd-stat-n').textContent));
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const p = await open(1586, 992);
  let v = await nums(p);
  ok('四个数字来自云端，各接各的条件', eq(v, ['工单总数 128', '处理中 7', '今日解决 5', '逾期工单 3']), v);
  ok('数字卡片都通到邮件工单', (await p.$$eval('.hd-stat', a => a.every(e => e.getAttribute('href') === 'mail/'))));

  const FN = ['邮件工单', '订购单提醒', '服务中心判定器', '改线判定器', '物流速查', '后台汇率转换器', '停运编号对照', '通知服务中心'];
  v = await p.$$eval('.hd-fn .hd-fn-t', a => a.map(e => e.textContent)); ok('八个业务功能都在', eq(v, FN), v);
  const KEY = { 服务中心判定器: '判定', 改线判定器: '判定', 物流速查: '速查', 后台汇率转换器: '汇率转换器', 停运编号对照: '停运编号' };   // 真手册的章节标题跟按钮名字略有不同
  for (const where of ['.hd-grid .hd-fn', '.os-side .os-fn']) for (const t of FN) {
    const el = p.locator(where, { hasText: t }).first(), href = await el.getAttribute('href');
    if (href !== '#') { ok(where + ' ' + t + ' → ' + href, fs.existsSync(path.join(__dirname, href, 'index.html')), href); continue; }
    await el.click(); await p.waitForTimeout(120);
    const got = await p.locator('main h1').first().textContent().catch(() => ''); ok(where + ' ' + t + ' 打得开', got.includes(KEY[t]), got);
    await p.locator('.os-side .os-fn', { hasText: '首页' }).click(); await p.waitForSelector('.hd-hero');
  }

  const quick = (t) => p.locator('.hd-q', { hasText: t });
  const back = async () => { await p.locator('.os-brand').click(); await p.waitForSelector('.hd-hero'); };
  await quick('业务流程总览').click(); await p.waitForTimeout(300);
  ok('快捷：业务流程总览 → 流程入口', await p.evaluate(() => { const b = document.activeElement; const r = b.getBoundingClientRect(); return b.id === 'hd-flow' && r.top >= 0 && r.top < innerHeight - 100; }));
  await quick('员工操作手册').click(); ok('快捷：员工操作手册 → 知识中心', await p.locator('h1', { hasText: '客服知识中心' }).isVisible()); await back();
  await quick('常见问题').click(); await p.waitForTimeout(120); ok('快捷：常见问题 → 会员常问', !(await p.locator('.hd-hero').count()) && (await p.locator('main h1').count()) > 0); await back();
  await quick('公告与资讯').click(); ok('快捷：公告与资讯', await p.locator('h1', { hasText: '公告与资讯' }).isVisible()); await back();
  await p.locator('.os-bell').click(); ok('铃铛 → 工单提醒和公告', await p.locator('h2', { hasText: '工单提醒' }).isVisible()); await back();
  for (const [t, h] of [['手册与指引', '客服知识中心'], ['公告与资讯', '公告与资讯'], ['系统设置', '系统设置']]) { await p.locator('.os-side .os-fn', { hasText: t }).click(); ok('左栏 ' + t, await p.locator('h1', { hasText: h }).isVisible()); }
  await back();
  await p.locator('.hd-flow').first().click(); await p.waitForTimeout(120); ok('流程入口打得开', !(await p.locator('.hd-hero').count())); await back();
  await p.fill('header input', '判定器'); await p.waitForTimeout(200);
  ok('搜索找得到功能', (await p.locator('.hd-fn').count()) === 2, await p.locator('.hd-fn').count());
  await p.locator('header button[aria-label="清除"]').click(); await p.waitForSelector('.hd-hero');
  await p.locator('.hd-ai').click(); ok('AI 助手打得开', await p.locator('.chatpanel').isVisible()); await p.keyboard.press('Escape');
  await p.locator('.g-prof-btn').click(); ok('个人选单打得开', await p.locator('#gProfMenu').isVisible()); await p.keyboard.press('Escape');
  await p.locator('.os-fold').click(); ok('左栏收得起来', (await p.locator('.os-side').boundingBox()).width < 100);
  ok('没有错误、没有破图', p.errs.length === 0, p.errs);

  v = await nums(await open(1586, 992, { zero: true })); ok('没有工单就显示 0', eq(v.map(x => x.split(' ')[1]), ['0', '0', '0', '0']), v);
  const d = await open(1586, 992, { down: true }); v = await nums(d);
  ok('云端读不到：显示「—」并说明，不编数字', eq(v.map(x => x.split(' ')[1]), ['—', '—', '—', '—']) && /读不到/.test(await d.locator('.hd-note[role=status]').textContent()), v);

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
