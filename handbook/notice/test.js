// node handbook/notice/test.js —— 只用假资料
var assert = require('assert'), O = require('./overdue.js'), M = require('../mail/mail.js'), n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }
var H = ['订单时间', '订单编号', '会员姓名', '身份证', '银行卡号', '服务中心编号', '服务中心名称', '收货电话', '商品标题', '购买数量', '提交订单超期', '客户姓名', '财务审核时间'];
var row = function (no, name, code, tool, qty, wrong, who, date) { return ['2026-01-01', no, name, '假身份证', '假卡号', code, code && '假中心' + code.toUpperCase(), '假电话', tool, qty, wrong, who, date]; };
var ROWS = [['全部订单列表'], H,
  row('T1', '学员甲', 'A100002', '假工具一', 1, '超1天', '学员甲', '2026-12-01 10:00:00.0'),
  row('T2', '学员乙', 'a100001', '假工具二', 2, '超246天', '客户丙', '2026-12-10 23:59:59.0'),
  row('T3', '学员丁', 'A100002', '假工具三', 1, '超9天', '', '2026-10-01 00:00:00.0'),
  row('T4', '学员戊', 'A100001', '假工具一', 1, '超300天', '', '2026-12-13 09:00:00.0'),   // 刚好 7 天：还没超期
  row('T5', '学员己', 'A100003', '假工具一', 1, '超50天', '', ''),
  row('T6', '学员庚', '', '假工具一', 1, '超50天', '', '2026-10-01'),
  ['', '', '', '', '', '', '', '', '', '', '', '', '']];

t('从财务审核那天算，不看文件写的超期', function () {
  var g = O.read(O.slim([{ text: ROWS }]), '2026-12-20');
  assert.deepStrictEqual(g.centers.map(function (c) { return [c.code, c.orders.map(function (o) { return [o.no, o.days, o.over]; })]; }),
    [['A100001', [['T2', 10, 3]]], ['A100002', [['T3', 80, 73], ['T1', 19, 12]]]]);
  assert.deepStrictEqual([g.late, g.notYet, g.noDate, g.noCode], [3, 1, ['T5（A100003）'], ['T6']]);
  assert.strictEqual(O.read(O.slim([{ text: ROWS }]), '2026-12-20', 0).late, 4);   // 不给宽限
});
t('名字不同会一起写、买两个会写数量', function () {
  var o = O.read(O.slim([{ text: ROWS }]), '2026-12-20').centers[0].orders[0]; assert.strictEqual(o.name, '学员乙（客户丙）'); assert.strictEqual(o.tool, '假工具二 × 2'); assert.strictEqual(o.date, '2026-12-10');
});
t('不是订单列表、少了栏位：讲清楚', function () {
  assert.throws(function () { O.slim([{ text: [['学员', '电话']] }]); }, /订单列表/);
  assert.throws(function () { O.slim([{ text: [['订单编号', '会员姓名', '服务中心编号', '商品标题']] }]); }, /财务审核时间/);
});
t('邮件：每个中心只有自己的订单，没有身份证、卡号、电话', function () {
  var g = O.read(O.slim([{ text: ROWS }]), '2026-12-20'), cs = g.centers.map(function (c, i) { return { id: i + 1, code: c.code, name: c.name }; });
  var each = function (c) { return O.values(g.centers.filter(function (x) { return x.code === c.code; })[0]); };
  var r = M.noticeDrafts(O.TPL.overdue_mail.subject, O.TPL.overdue_mail.body, {}, cs, cs, each);
  assert.deepStrictEqual(r.problems, []); assert.strictEqual(r.items.length, 2);
  var a = r.items[0], b = r.items[1];
  assert.ok(/Dear 假中心A100001/.test(a.body) && /T2/.test(a.body) && !/T1|T3|T4/.test(a.body) && /Overdue: 3 days/.test(a.body) && /\(10 days ago\)/.test(a.body));
  assert.ok(/T1/.test(b.body) && /T3/.test(b.body) && !/T2/.test(b.body) && b.body.indexOf('T3') < b.body.indexOf('T1') && /^Reminder: 2 /.test(b.subject));
  assert.ok(!/\[|假身份证|假卡号|假电话/.test(a.body + b.body + a.subject));
  assert.ok(/还没填：Other/.test(M.noticeDrafts('S', '[Order List] [Other]', {}, cs, cs, each).problems.join()));
});
t('WhatsApp：一个中心一条', function () {
  var g = O.read(O.slim([{ text: ROWS }]), '2026-12-20'), w = O.whatsapp(g.centers[1]);
  assert.ok(/\*T3\*/.test(w) && /\*T1\*/.test(w) && /假工具三/.test(w) && /Overdue: \*73 days\*/.test(w) && !/T2/.test(w));
});
t('只留用得到的栏；分类的表只补没有的单、一样的行不重复', function () {
  var extra = [H, ROWS[2], row('T9', '学员辛', 'A100001', '假工具九', 1, '', '', '2026-12-01')], r = O.slim([{ text: ROWS.concat([ROWS[2]]) }, { text: [['说明']] }, { text: extra }]);
  assert.ok(!/假身份证|假卡号|假电话/.test(JSON.stringify(r))); assert.strictEqual(O.read(r, '2026-12-20').late, 4);
  var two = O.read(O.slim([{ name: '订单', text: ROWS }, { name: '说明', text: [['说明']] }, { name: '空', text: [] }, { name: '补', text: [H, row('T3', '学员丁', 'A100002', '假工具另一个', 1, '', '', '2026-10-01'), row('', '', '', '假工具续行', 1, '', '', '')] }]), '2026-12-20');
  assert.deepStrictEqual([two.late, two.skipped, two.noNo], [4, ['说明'], 1]);   // 同单不同工具要留，没读的表、没编号的续行要讲
});
t('不会有单悄悄不见：没编号、以后的日期、看不懂的日期、已取消', function () {
  var h = H.concat('订单状态'), x = function (no, date, st) { return row(no, '学员甲', 'A1', '假工具', 1, '', '', date).concat(st || '待审核'); };
  var g = O.read(O.slim([{ text: [h, x('', '2026-12-01'), x('B1', '2062-12-01'), x('B2', '01/12/2026'), x('B3', '2026-12-01', '已取消'), x('B4', '2026/11/5 9:00'), x('B5', '2026-12-01', '未提交'), x('B6', '2026-12-01', '取消驳回')] }]), '2026-12-20');
  assert.deepStrictEqual([g.noNo, g.odd, g.closed, g.late, g.centers[0].orders[0].date], [1, ['B1（A1，写着 2062-12-01）', 'B2（A1，写着 01/12/2026）'], ['B3'], 3, '2026-11-05']);
});
t('名字里的换行、星号不能伪造；长订单号存成数字就停下来', function () {
  var g = O.read(O.slim([{ text: [H, row('C1', '学员*甲', 'A1', '假\n\n9. Order No.: FAKE\u00859. Order No.: FAKE', 1, '', '', '2026-12-01')] }]), '2026-12-20').centers[0];
  assert.ok(!/^9\. Order|\u0085/m.test(O.values(g)['Order List'])); assert.ok(!/a\*b/.test(O.whatsapp({ code: 'A1', name: 'a*b', orders: g.orders }))); assert.ok(/Name: 学员甲/.test(O.whatsapp(g)));
  var one = row('202611010000123456', '学员甲', 'A1', '假工具', 1, '', '', '2026-12-01'), raw = one.slice(); raw[1] = 202611010000123456;
  assert.throws(function () { O.slim([{ text: [H, one], raw: [H, raw] }]); }, /不准/);
});
t('中文版：标签、天数都是中文，订单照旧；改过的模版会用上', function () {
  var g = O.read(O.slim([{ text: ROWS }]), '2026-12-20').centers[1], w = O.whatsapp(g, 'zh'), v = O.values(g, 'zh')['Order List'];
  assert.ok(/^\*提醒：有订单还没提交\*/.test(w) && /假中心A100002 \(A100002\) 您好/.test(w) && /订单编号：\*T3\*/.test(w) && /超期：\*73 天\*/.test(w) && !/\[|Overdue|days|T2/.test(w), w);
  assert.ok(/姓名：学员丁/.test(v) && /财务审核：2026-10-01（80 天前）/.test(v) && !/\*/.test(v));
  assert.strictEqual(O.whatsapp(g, 'en', '[Order Count] 单给 [Service Center Name]，$& $1 [别的]'), '2 单给 假中心A100002 (A100002)，$& $1 [别的]');
});
t('设置：原本的四份都合格；空的、漏了订单清单、写错的格子会讲是哪一份', function () {
  assert.strictEqual(O.check('overdue_mail', O.TPL.overdue_mail), ''); assert.strictEqual(O.check('overdue_wa', O.TPL.overdue_wa), '');
  var x = Object.assign({}, O.TPL.overdue_mail, { body: '没有清单', body_zh: '[Order List] [服务中心名称]', subject_zh: ' ' }), m = O.check('overdue_mail', x);
  assert.ok(/英文版少了 \[Order List\]/.test(m) && /中文版的主旨是空的/.test(m) && /中文版的 \[服务中心名称\] 系统不会填/.test(m) && !/中文版少了/.test(m), m);
  assert.ok(/中文版的内容是空的/.test(O.check('overdue_wa', { subject: '', subject_zh: '', body: '[Order List]', body_zh: ' ' })));
  assert.strictEqual(O.check('notice', { subject: 'a [Student Name]', body: 'b', subject_zh: '甲', body_zh: '乙' }), '');
  assert.strictEqual(O.check('notice', { subject: 'a', body: 'b', subject_zh: '', body_zh: '' }), ''); assert.ok(/中文版的内容是空的/.test(O.check('notice', { subject: 'a', body: 'b', subject_zh: '甲', body_zh: '' })));
});
t('云端存的那份，跟程序里「原本的内容」一样', function () {
  var sql = require('fs').readFileSync(require('path').join(__dirname, '../../mail/schema.sql'), 'utf8'), q = function (x) { return "'" + x.replace(/'/g, "''") + "'"; };
  ['overdue_mail', 'overdue_wa'].forEach(function (k) { var x = O.TPL[k]; assert.ok(sql.indexOf([x.subject, x.body, x.subject_zh, x.body_zh].map(q).join(', ')) > 0, k); });
});
t('信太长：说是哪个中心，不让整批卡住', function () {
  var cs = [{ id: 1, code: 'A1', name: '假一' }]; assert.ok(/太长.*A1/.test(M.noticeDrafts('S', '[X]', {}, cs, cs, function () { return { X: new Array(20002).join('x') }; }).problems.join()));
});
// Excel：做出来再读回去看
(async function () {
  var E = require('../../vendor/exceljs.min.js'), g = O.read(O.slim([{ text: ROWS.concat([row('00202611010000123456', '=1+1', 'A100002', '假工具五', 1, '', '', '2026-12-01')]) }]), '2026-12-20');
  var back = async function (buf) { var wb = new E.Workbook(); await wb.xlsx.load(buf); return wb.worksheets.map(function (ws) { var r = []; ws.eachRow(function (x) { r.push(x.values.slice(1)); }); return r; }); };
  var one = await back(await O.centerBook(E, g.centers[1].orders)), all = await back(await O.allBook(E, g.centers));
  assert.deepStrictEqual(one.map(function (x) { return x.length; }), [4]); assert.deepStrictEqual(one[0][1], ['T3', '学员丁', '假工具三', '2026-10-01', 80, 73]);
  assert.ok(one[0].some(function (r) { return r[0] === '00202611010000123456' && r[1] === '=1+1'; }), '长编号、等号开头的字要原样');
  assert.ok(!/T2|假身份证|假卡号|假电话/.test(JSON.stringify(one)));
  assert.deepStrictEqual(all[0].slice(1).map(function (r) { return [r[0], r[2], r[4] === O.whatsapp(g.centers[r[0] === 'A100001' ? 0 : 1])]; }), [['A100001', 1, true], ['A100002', 3, true]]);
  assert.strictEqual(all[1].length, 5); assert.ok(!/假身份证|假卡号|假电话/.test(JSON.stringify(all)));
  var big = g.centers[0].orders[0], many = []; for (var i = 0; i < 400; i++) many.push(big);
  assert.ok(/太长/.test((await back(await O.allBook(E, [{ code: 'A1', name: '假', orders: many }])))[0][1][4])); n++;
  console.log('ok Excel：一个中心一份只有自己的单；全部的有 WhatsApp 和订单两张'); console.log(n + ' tests passed');
})().catch(function (e) { console.error(e); process.exit(1); });
