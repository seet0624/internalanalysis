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
  var g = O.read(ROWS, '2026-12-20');
  assert.deepStrictEqual(g.centers.map(function (c) { return [c.code, c.orders.map(function (o) { return [o.no, o.days, o.over]; })]; }),
    [['A100001', [['T2', 10, 3]]], ['A100002', [['T3', 80, 73], ['T1', 19, 12]]]]);
  assert.deepStrictEqual([g.late, g.notYet, g.noDate, g.noCode], [3, 1, ['T5（A100003）'], ['T6']]);
  assert.strictEqual(O.read(ROWS, '2026-12-20', 0).late, 4);   // 不给宽限
});
t('名字不同会一起写、买两个会写数量', function () {
  var o = O.read(ROWS, '2026-12-20').centers[0].orders[0]; assert.strictEqual(o.name, '学员乙（客户丙）'); assert.strictEqual(o.tool, '假工具二 × 2'); assert.strictEqual(o.date, '2026-12-10');
});
t('不是订单列表、少了栏位：讲清楚', function () {
  assert.throws(function () { O.read([['学员', '电话']], '2026-12-20'); }, /订单列表/);
  assert.throws(function () { O.read([['订单编号', '会员姓名', '服务中心编号', '商品标题']], '2026-12-20'); }, /财务审核时间/);
});
t('邮件：每个中心只有自己的订单，没有身份证、卡号、电话', function () {
  var g = O.read(ROWS, '2026-12-20'), cs = g.centers.map(function (c, i) { return { id: i + 1, code: c.code, name: c.name }; });
  var each = function (c) { return O.values(g.centers.filter(function (x) { return x.code === c.code; })[0]); };
  var r = M.noticeDrafts(O.SUBJECT, O.BODY, {}, cs, cs, each);
  assert.deepStrictEqual(r.problems, []); assert.strictEqual(r.items.length, 2);
  var a = r.items[0], b = r.items[1];
  assert.ok(/Dear 假中心A100001/.test(a.body) && /T2/.test(a.body) && !/T1|T3|T4/.test(a.body) && /Overdue: 3 days/.test(a.body) && /\(10 days ago\)/.test(a.body));
  assert.ok(/T1/.test(b.body) && /T3/.test(b.body) && !/T2/.test(b.body) && b.body.indexOf('T3') < b.body.indexOf('T1') && /^Reminder: 2 /.test(b.subject));
  assert.ok(!/\[|假身份证|假卡号|假电话/.test(a.body + b.body + a.subject));
  assert.ok(/还没填：Other/.test(M.noticeDrafts('S', '[Order List] [Other]', {}, cs, cs, each).problems.join()));
});
t('WhatsApp：一个中心一条，下载的文件照编号排', function () {
  var g = O.read(ROWS, '2026-12-20'), w = O.whatsapp(g.centers[1]), f = O.whatsappFile(g.centers, '2026-12-20');
  assert.ok(/\*T3\*/.test(w) && /\*T1\*/.test(w) && /假工具三/.test(w) && /Overdue: \*73 days\*/.test(w) && !/T2/.test(w));
  assert.strictEqual(f.split('Reminder: Overdue Orders').length - 1, 2); assert.ok(f.indexOf('A100001') < f.indexOf('A100002')); assert.ok(!/假身份证|假卡号|假电话/.test(f));
});
console.log(n + ' tests passed');
