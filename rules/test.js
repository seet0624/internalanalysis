// 规则中心的考题（浏览器里跑，云端全部换成假的，只放假资料）：node rules/test.js
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..'), MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  → ' + JSON.stringify(x))); };
const at = '2026-12-01T02:00:00Z', R = (id, side, category, title, body, x) => Object.assign({ id, side, category, title, body, active: true, version: 2, updated_at: at }, x);
const C = (id, rule_id, side, action, before, after, x) => Object.assign({ id, rule_id, side, action, before, after, base_version: 2, note: '假原因', by_role: side, by_account: 'x', by_name: '假甲', at, status: 'pending', decided_at: null, decided_note: '' }, x);
const d = (title, body) => ({ category: '假分类', title, body, active: true });
(async () => {
  const srv = http.createServer((q, r) => { let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith(path.sep)) p += 'index.html'; fs.readFile(p, (e, b) => { r.writeHead(e ? 404 : 200, { 'Content-Type': MIME[path.extname(p)] || 'text/plain' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + srv.address().port + '/', b = await chromium.launch();
  const open = async (id, o = {}) => {
    const role = { martin: 'boss', shuyics: 'os', dongfangcs: 'cs' }[id], c = await b.newContext({ viewport: { width: o.w || 1280, height: 900 } }), p = await c.newPage(); p.errs = []; p.sent = []; p.on('pageerror', e => p.errs.push(e.message)); p.fail = o.fail;
    p.db = { hq_rules: [R(1, 'os', '假分类', '海外规则甲', '第一行\n第二行\n第三行'), R(2, 'os', '假分类', '海外规则乙', '<img src=x onerror="window.hacked=1">'), R(3, 'cs', '假类二', '国内规则丙', '国内内容'), R(4, 'os', '假分类', '海外停用的', '旧的', { active: false })],
      hq_rule_changes: [C(12, 2, 'os', 'edit', d('海外规则乙', '旧'), d('海外规则乙', '新'), { base_version: 1, by_name: '假乙' }), C(11, 1, 'os', 'edit', d('海外规则甲', '第一行\n第二行\n第三行'), d('海外规则甲', '第一行\n第二行改\n第三行')), C(10, 3, 'cs', 'edit', d('国内规则丙', '更早'), d('国内规则丙', '国内内容'), { status: 'approved', decided_at: at })] };
    await c.addInitScript(id => { localStorage.setItem('hq-session', JSON.stringify({ id, exp: Date.now() + 9e6 })); localStorage.setItem('sb-xmtljgxdzhrptsazklls-auth-token', JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: Date.now() / 1000 + 1e6 })); }, id);
    const h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    await c.route(u => u.hostname !== '127.0.0.1', async r => { const q = r.request(), t = new URL(q.url()).pathname.split('/').pop(); if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
      if (q.method() === 'POST') { p.sent.push([t, q.postDataJSON()]); if (p.fail) return r.fulfill({ status: 400, headers: h, json: { message: '这条规则刚刚被改过了，请重新打开再改' } }); return r.fulfill({ headers: h, json: { id: 99, status: 'pending' } }); }
      if (p.fail) return r.fulfill({ status: 503, headers: h, body: '' }); return r.fulfill({ headers: h, json: (p.db[t] || []).filter(x => role === 'boss' || x.side === role) }); });
    await p.goto(base + 'rules/?fest=none'); await p.waitForTimeout(600); return p;
  };
  const tab = (p, n) => p.locator('#tabs button', { hasText: n }).click(), yes = p => p.locator('dialog.g-notice[open] .gn-ok').click(), txt = p => p.locator('#list').innerText();
  let p = await open('martin');
  ok('老板：海外、国内都能看，写着几个在等', /海外\s*2/.test(await p.locator('#sides').innerText()) && /国内/.test(await p.locator('#sides').innerText()) && /等你批准\s*2/.test(await p.locator('#tabs').innerText()), await p.locator('.bar').first().innerText());
  ok('老板：有等批准的，一进来就看到', await p.getByRole('button', { name: '批准', exact: true }).count() === 2); await tab(p, '规则');
  ok('规则照分类列出，停用的标出来', /假分类\s*3 条/.test(await txt(p)) && /海外停用的\s*已停用/.test(await txt(p)) && !/国内规则丙/.test(await txt(p)), await txt(p)); ok('规则里的网页码只当文字', !(await p.evaluate(() => window.hacked)) && await p.locator('#list img').count() === 0);
  await tab(p, '等你批准'); const one = p.locator('.card', { hasText: '海外规则甲' }), old = p.locator('.card', { hasText: '海外规则乙' });
  ok('看得到谁、原因、哪一行改了', /假甲（海外客服账号）/.test(await one.innerText()) && /备注：假原因/.test(await one.innerText()) && await one.locator('.del').innerText().then(x => /第二行/.test(x)) && await one.locator('.add').innerText().then(x => /第二行改/.test(x)) && await one.locator('.del').count() === 1, await one.innerText());
  ok('提出以后规则又改过：不能批准，只能不批准', await old.getByRole('button', { name: '批准', exact: true }).isDisabled() && await old.getByRole('button', { name: '不批准' }).isEnabled());
  await one.getByRole('button', { name: '批准', exact: true }).click(); ok('批准前会先问', !p.sent.length && await p.locator('dialog.g-notice[open]').isVisible()); await yes(p); await p.waitForTimeout(300); ok('批准：送对的那一个', JSON.stringify(p.sent) === JSON.stringify([['hq_rule_decide', { p_change: 11, p_ok: true, p_note: '' }]]), p.sent);
  await p.locator('#sides button', { hasText: '国内' }).click(); await tab(p, '修改记录'); await p.getByRole('button', { name: '还原成改之前' }).click(); ok('还原：打开窗、放回改之前的内容', await p.locator('#fB').inputValue() === '更早'); await p.locator('#edOk').click(); await p.waitForTimeout(300);
  const s = p.sent[1]; ok('还原 = 再改一次，带现在的版本', s[0] === 'hq_rule_propose' && s[1].p_rule === 3 && s[1].p_version === 2 && s[1].p_side === 'cs' && s[1].p_data.body === '更早' && /还原到/.test(s[1].p_note), s);
  p.fail = true; await p.locator('#add').click(); for (const [k, v] of [['#fC', '假'], ['#fT', '假标题'], ['#fB', '写了很久的内容']]) await p.locator(k).fill(v); await p.locator('#edOk').click(); await p.waitForTimeout(300);
  ok('没存成：窗不关、字还在、说原因', await p.locator('#ed').isVisible() && await p.locator('#fB').inputValue() === '写了很久的内容' && /刚刚被改过/.test(await p.locator('#edE').innerText())); await p.locator('#edX').click(); ok('写了字按取消：先问', await p.locator('dialog.g-notice[open]').isVisible()); await yes(p); await p.waitForTimeout(700); ok('没有错误', !(await p.locator('#ed').isVisible()) && !p.errs.length, p.errs);
  for (const [id, mine, other] of [['shuyics', '海外规则甲', '国内规则丙'], ['dongfangcs', '国内规则丙', '海外规则甲']]) {
    p = await open(id); ok(id + '：只有自己那边，没有切换', (await txt(p)).includes(mine) && !(await txt(p)).includes(other) && !(await p.locator('#sides').isVisible()));
    if (id === 'shuyics') { const k = p.locator('.card', { hasText: '海外规则甲' }); ok('已经有申请在等：不能再提一个', await k.getByRole('button', { name: '修改', exact: true }).isDisabled()); await tab(p, '等老板批准'); ok('同事没有批准的按钮，可以收回', !(await p.getByRole('button', { name: '批准', exact: true }).count()) && await p.getByRole('button', { name: '收回' }).count() === 2); await p.getByRole('button', { name: '收回' }).last().click(); await yes(p); await p.waitForTimeout(300); ok('收回送对', p.sent[0][0] === 'hq_rule_withdraw' && p.sent[0][1].p_change === 11, p.sent); }
    else { await p.locator('.card').first().getByRole('button', { name: '停用' }).click(); await p.locator('#edOk').click(); ok('没写名字、原因：不送', !p.sent.length); await p.locator('#fN').fill('假丙'); await p.locator('#fR').fill('不用了'); await p.locator('#edOk').click(); await p.waitForTimeout(300); ok('停用也要送批准', p.sent[0][1].p_action === 'off' && p.sent[0][1].p_name === '假丙' && p.sent[0][1].p_note === '不用了', p.sent); await p.locator('#add').click(); ok('名字记住，不用再写', await p.locator('#fN').inputValue() === '假丙'); }
    ok(id + '：没有错误', !p.errs.length, p.errs);
  }
  p = await open('martin', { fail: true }); ok('读不到：说明白、可以再试，不会写「还没有规则」', /读不到规则/.test(await p.locator('#msg').innerText()) && await p.getByRole('button', { name: '再试一次' }).isVisible() && !/还没有/.test(await txt(p))); p.fail = false; await p.getByRole('button', { name: '再试一次' }).click(); await p.waitForTimeout(400); ok('再试就好', /海外规则甲/.test(await txt(p)) && !(await p.locator('#msg').isVisible()));
  p = await open('shuyics', { w: 390 }); ok('手机不会左右滑', await p.evaluate(() => document.documentElement.scrollWidth) <= 390);
  if (process.env.SHOT) { for (const t of ['light', 'dark']) { p = await open('martin'); await p.evaluate(t => document.documentElement.setAttribute('data-theme', t), t); await tab(p, '等你批准'); await p.waitForTimeout(300); await p.screenshot({ path: process.env.SHOT + '/r-' + t + '.png' }); } p = await open('shuyics'); await p.screenshot({ path: process.env.SHOT + '/r-os.png' }); await p.locator('#add').click(); await p.waitForTimeout(300); await p.screenshot({ path: process.env.SHOT + '/r-ed.png' }); }
  await b.close(); srv.close(); console.log(bad ? '\n' + bad + ' 题不对' : '\n全部通过'); process.exit(bad ? 1 : 0);
})();
