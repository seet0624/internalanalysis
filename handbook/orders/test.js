// node handbook/orders/test.js —— 只用假资料
var assert = require('assert');
var fs = require('fs'), path = require('path');
var O = require('./orders.js');
var n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }

var HEAD = ['序号', '上传者', '创建时间', '学员', '会员编号', '课程地区', '电话', '服务中心（团）', '是否新增工具', '是否曾经打开过新增工具'];
var rows = [
  HEAD,
  ['3', '总部/A000000', '2026-12-01 1:00 PM', '学员甲', 'AD000001', '地区一', '60-100000001', '测试中心乙（假人一）服务中心/A100002', '否', '否'],
  ['2', '总部/A000000', '2026-12-02 1:00 PM', '学员乙', 'AD000002,AD000003', '地区二', '60-100000002', '测试中心甲（假人二）服务中心/A100001', '否', '是'],
  ['1', '假上传/A000009', '2026-12-03 1:00 PM', '学员丙', 'AD000004', '地区一', '60-100000003', '测试中心乙（假人一）服务中心/a100002', '否', '否'],
  ['', '', '', '', '', '', '', '', '', ''],
  ['4', '总部/A000000', '2026-12-04 1:00 PM', '学员丁', 'AD000005', '地区三', '60-100000004', '测试中心丙服务中心/A100003', '是', '是'],
  ['5', '总部/A000000', '2026-12-05 1:00 PM', '学员戊', 'AD000006', '地区三', '60-100000005', '没写编号的中心', '否', '否']
];

t('按服务中心分开、拿掉序号和重复的栏', function () {
  var g = O.group(rows, '2026-12-08');
  // 每个文件只有一个服务中心：「服务中心（团）」「是否新增工具」（都是「否」）不用再放
  assert.deepStrictEqual(g.cols, ['上传者', '创建时间', '学员', '会员编号', '课程地区', '电话', '是否曾经打开过新增工具']);
  assert.strictEqual(g.total, 4);
  assert.strictEqual(g.added, 1);
  assert.deepStrictEqual(g.centers.map(function (c) { return [c.code, c.name, c.rows.length]; }), [
    ['A100001', '测试中心甲（假人二）服务中心', 1],
    ['A100002', '测试中心乙（假人一）服务中心', 2],
    ['', '没写编号的中心', 1]
  ]);
  assert.ok(g.centers.every(function (c) { return c.rows.every(function (r) { return r.length === g.cols.length; }); }));
});

t('超期天数：从创建时间算到整理日期，最久的排最上面', function () {
  var g = O.group(rows, '2026-12-08');
  var b = g.centers[1];
  assert.deepStrictEqual(b.days, [7, 5]);                  // 12-01 → 7 天，12-03 → 5 天
  assert.deepStrictEqual(b.rows.map(function (r) { return r[2]; }), ['学员甲', '学员丙']);
  assert.strictEqual(b.maxDays, 7);
  assert.strictEqual(g.maxDays, 7);
});

t('看得懂各种日期写法；看不懂就是 null', function () {
  assert.strictEqual(O.overdueDays('2026-12-07 1:16 PM', '2026-12-08'), 1);
  assert.strictEqual(O.overdueDays('2026/11/8', '2026-12-08'), 30);
  assert.strictEqual(O.overdueDays('2025-12-31 23:59', '2026-01-01'), 1);
  assert.strictEqual(O.overdueDays('2026-12-08 9:00 AM', '2026-12-08'), 0);
  assert.strictEqual(O.overdueDays('2026-12-09', '2026-12-08'), 0);   // 时钟不准也不会变负数
  assert.strictEqual(O.overdueDays('', '2026-12-08'), null);
  assert.strictEqual(O.overdueDays('昨天', '2026-12-08'), null);
  assert.strictEqual(O.overdueDays('2026-13-40', '2026-12-08'), null);
});

t('没有日期的排最后', function () {
  var g = O.group([HEAD,
    ['1', 'x', '', '学员甲', 'A', 'B', 'C', '中心/A1', '否', '否'],
    ['2', 'x', '2026-12-01', '学员乙', 'A', 'B', 'C', '中心/A1', '否', '否']], '2026-12-08');
  assert.deepStrictEqual(g.centers[0].days, [7, null]);
  assert.strictEqual(g.centers[0].rows[1][2], '学员甲');
  assert.strictEqual(g.noDate, 1);
});

t('天数分级：3 天内一般、4–7 天橘色、超过 7 天红色', function () {
  assert.deepStrictEqual([0, 3, 4, 7, 8, 30, null].map(O.level), ['', '', 'warn', 'warn', 'bad', 'bad', '']);
});

t('已经新增（是）的不放进去', function () {
  var g = O.group(rows, '2026-12-08');
  assert.ok(!g.centers.some(function (c) { return c.code === 'A100003'; }));
});

t('表头不在第一列也找得到', function () {
  var g = O.group([['学员订购单列表'], []].concat(rows));
  assert.strictEqual(g.total, 4);
});

t('不是订购单就说清楚', function () {
  assert.throws(function () { O.group([['姓名', '电话'], ['甲', '1']]); }, /服务中心/);
  assert.throws(function () { O.group([]); }, /服务中心/);
});

t('没有「是否新增工具」这栏就全部放进去', function () {
  var g = O.group([['服务中心（团）', '学员'], ['中心/A1', '甲'], ['中心/A1', '乙']]);
  assert.strictEqual(g.total, 2);
  assert.strictEqual(g.centers[0].rows.length, 2);
});

t('文件名有编号、Windows 不能用的字元换掉', function () {
  assert.strictEqual(O.fileName({ code: 'A100001', name: '测试中心甲（假人二）服务中心' }, '2026-12-08'), 'A100001_测试中心甲（假人二）服务中心_未新增订单_2026-12-08.xlsx');
  assert.strictEqual(O.fileName({ code: '', name: 'a/b:c*d' }, '2026-12-08'), '无编号_a b c d_未新增订单_2026-12-08.xlsx');
  assert.strictEqual(O.fileName({ code: '', name: '' }, '2026-12-08'), '无编号_没有服务中心_未新增订单_2026-12-08.xlsx');
});

t('提醒文字有笔数、请尽快新增', function () {
  var m = O.notice({ rows: [1, 2, 3] });
  assert.ok(/3 位学员/.test(m) && /请尽快到后台新增订单/.test(m));
});

t('海外门户有入口、页面载入要的组件', function () {
  var hb = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(/\{ tool:'orders', title:'提醒服务中心'/.test(hb) && /TOOLS = \{ orders:'订购单提醒', notice:'未提交订单提醒' \}/.test(hb), '海外门户的业务功能要有提醒服务中心，里面两个分页');
  var pg = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  ['../../hq/auth.js', '../../vendor/xlsx.full.min.js', '../../vendor/exceljs.min.js', '../../vendor/jszip.min.js', 'orders.js'].forEach(function (src) {
    assert.ok(pg.indexOf(src) >= 0, '缺 ' + src);
  });
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(pg.replace(/<!--[\s\S]*?-->/g, '')), '不能载入外网资源');
});

t('长数字不会变成科学记号（像 2.02612E+13）', function () {
  var X = require('../../vendor/xlsx.full.min.js');
  var ws = X.utils.aoa_to_sheet([['服务中心（团）', '电话', '金额'], ['中心/A1', 601234567890, 12.5]]);
  ws.B2.w = '6.01235E+11'; ws.C2.w = '12.5';   // 模拟 SheetJS 用 General 格式写出的显示文字
  O.fixNumbers(ws, X);
  var g = O.group(X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false }));
  assert.deepStrictEqual(g.centers[0].rows[0], ['601234567890', '12.5']);
});

t('有好几个工作表时找有「服务中心」的那个', function () {
  var X = require('../../vendor/xlsx.full.min.js');
  var wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['说明']]), '说明');
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['服务中心（团）', '学员'], ['中心/A1', '甲']]), '列表');
  assert.strictEqual(O.pickSheet(wb, X), wb.Sheets['列表']);
  assert.strictEqual(O.pickSheet({ SheetNames: [], Sheets: {} }, X), null);
});

t('后台怎么新增：照服务中心培训的「学员订购单列表」步骤', function () {
  var st = O.steps();
  assert.strictEqual(st.length, 5);
  assert.ok(/学员管理.*学员订购单列表/.test(st[0]));
  assert.ok(/未创建/.test(st[1]) && /新增工具/.test(st[3]));
  var page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.ok(page.indexOf('Orders.steps()') >= 0, 'Excel 要写上后台步骤');
});

t('Excel 附上后台选单图示（menu.png，只有选单、没有服务中心编号）', function () {
  var png = fs.readFileSync(path.join(__dirname, 'menu.png'));
  assert.strictEqual(png.readUInt32BE(16), 250);           // 宽 250：只截左边选单
  var page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.ok(page.indexOf("'menu.png") >= 0 && page.indexOf('addImage') >= 0, 'Excel 要放图示');
});

t('没有「创建时间」这栏：hasDate 是 false', function () {
  var g = O.group([['服务中心（团）', '学员'], ['中心/A1', '甲']], '2026-12-08');
  assert.strictEqual(g.hasDate, false);
  assert.strictEqual(O.group(rows, '2026-12-08').hasDate, true);
});

// 真的 Excel 日期格（不是文字）：要照页面一样用 cellNF 读，fixNumbers 才认得出来
(async function () {
  var X = require('../../vendor/xlsx.full.min.js'), ExcelJS = require('../../vendor/exceljs.min.js');
  var wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('列表');
  ws.addRow(['服务中心（团）', '创建时间', '学员']);
  ws.addRow(['中心/A1', new Date(Date.UTC(2026, 11, 1, 13, 0)), '甲']).getCell(2).numFmt = 'm/d/yy h:mm';
  ws.addRow(['中心/A1', new Date(Date.UTC(2026, 10, 20)), '乙']).getCell(2).numFmt = 'm/d/yy';
  var buf = await wb.xlsx.writeBuffer();
  var page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  assert.ok(/XLSX\.read\(buf, \{ type: 'array', cellNF: true \}\)/.test(page), '页面读文件要开 cellNF');
  var sh = O.fixNumbers(O.pickSheet(X.read(buf, { type: 'array', cellNF: true }), X), X);
  var g = O.group(X.utils.sheet_to_json(sh, { header: 1, defval: '', raw: false }), '2026-12-08');
  assert.deepStrictEqual(g.centers[0].days, [18, 7]);
  assert.deepStrictEqual(g.centers[0].rows.map(function (r) { return r[0]; }), ['2026-11-20', '2026-12-01 13:00']);
  n++; console.log('ok 真的 Excel 日期格也算得出超期天数');
  console.log(n + ' tests passed');
})().catch(function (e) { console.error(e); process.exit(1); });

