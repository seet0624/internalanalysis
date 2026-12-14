// 超期报告的考题（只用假资料：假姓名、假订单编号）。跑法：node cs/test.js
const assert = require('assert');
const XLSX = require('../vendor/xlsx.full.min.js');
const O = require('./overdue.js');

let n = 0; const t = (name, fn) => { fn(); n++; console.log('✓ ' + name); };
const HEAD = ['订单编号', '商品名称', '使用者姓名', '数字', '颜色'];
const book = (sheets) => {
  const wb = XLSX.utils.book_new();
  sheets.forEach(([name, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['订单详情'], HEAD].concat(rows)), name));
  return XLSX.write(wb, { type: 'array', bookType: 'biff8' });   // 跟青色系统导出的一样是旧版 .xls
};

t('文件名：看出国内 / 海外、供应商、日期（有没有【】、下发给、底线都可以）', () => {
  assert.deepStrictEqual(O.fromName('【海外超期】供应商B_甲仓库_2026-11-13.xls'), { region: '海外', supplier: 'B 甲仓库', period: '2026-11-13', dated: true });
  assert.deepStrictEqual(O.fromName('【国内超期】供应商C_乙_下发给_特殊工厂单_2026-11-6.xls'), { region: '国内', supplier: 'C 乙（特殊工厂单）', period: '2026-11-06', dated: true });
  assert.deepStrictEqual(O.fromName('_海外超期__供应商G_丙戒指工厂2026-11-13.xls'), { region: '海外', supplier: 'G 丙戒指工厂', period: '2026-11-13', dated: true });   // 上传后【】变底线、日期前没底线
});
t('一般单和「下发给特殊工厂单」是两笔，不会互相取代', () => {
  assert.notStrictEqual(O.fromName('【国内超期】供应商C_乙_2026-11-06.xls').supplier, O.fromName('【国内超期】供应商C_乙_下发给_特殊工厂单_2026-11-06.xls').supplier);
});
t('同一周（一到日）哪天导出都记成那周星期五', () => {
  assert.strictEqual(O.fromName('【海外超期】供应商B_甲_2026-11-09.xls').period, '2026-11-13');   // 星期一
  assert.strictEqual(O.fromName('【海外超期】供应商B_甲_2026-11-14.xls').period, '2026-11-13');   // 星期六
  assert.strictEqual(O.fromName('【海外超期】供应商B_甲_2026-11-15.xls').period, '2026-11-13');   // 星期日
  assert.strictEqual(O.fromName('【海外超期】供应商B_甲_2026-11-16.xls').period, '2026-11-20');   // 下一个星期一
  assert.strictEqual(O.fromName('【海外超期】供应商B_甲_2026-12-30.xls').period, '2027-01-01');   // 跨年
});
t('文件名看不懂就报错，不要存错周、错供应商', () => {
  assert.throws(() => O.fromName('供应商B_2026-11-13.xls'), /国内.*海外/);
  assert.throws(() => O.fromName('【海外超期】供应商B.xls'), /日期/);
  assert.throws(() => O.fromName('【海外超期】2026-11-13.xls'), /供应商/);
  assert.throws(() => O.fromName('【海外超期】供应商B_2026-13-40.xls'), /日期不对/);
  assert.throws(() => O.fromName('【海外超期】供应商B_2026-02-30.xls'), /日期不对/);   // 不存在的日子，云端会拒收
});
t('每个工作表是一种商品：数笔数、去掉括号、同一单在两个工作表只算一单', () => {
  const r = O.parse('【海外超期】供应商D_假手表_2026-11-13.xls', book([
    ['甲手表（2）', [['A26000000000001', '甲手表', '王小明', '5', '黄'], ['D26000000000002', '甲手表', '李小华', '6', '黑']]],
    ['乙手表（1）', [['A26000000000001', '乙手表', '王小明', '7', '红']]]
  ]), XLSX);
  assert.deepStrictEqual(r, { period: '2026-11-13', region: '海外', supplier: 'D 假手表', dated: true, items: 3, orders: 2, products: { 甲手表: 2, 乙手表: 1 }, warn: [] });
});
t('存下来的资料没有学员姓名和订单编号', () => {
  const r = O.parse('【国内超期】供应商B_假仓库_2026-11-13.xls', book([['甲手链（1）', [['A26000000000009', '甲手链', '陈假名', '3', '黄']]]]), XLSX);
  const s = JSON.stringify(r);
  assert.ok(!/陈假名|A26000000000009/.test(s), s);
});
t('括号笔数跟实际不一样、认不出的订单编号：提醒；一笔都没数到：不存（免得盖掉原本的数字）', () => {
  const r = O.parse('【海外超期】供应商E_假_2026-11-13.xls', book([['甲吊坠（3）', [['A26000000000003', '甲吊坠', '假名', '1', '蓝'], ['合计', '', '', '', '']]]]), XLSX);
  assert.strictEqual(r.items, 1);
  assert.ok(r.warn.some((w) => /认不出/.test(w)) && r.warn.some((w) => /括号写 3/.test(w)), r.warn.join('|'));
  assert.throws(() => O.parse('【海外超期】供应商E_假_2026-11-13.xls', book([['甲吊坠（0）', []]]), XLSX), /一笔超期都没数到/);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['订单号', '姓名'], ['A26000000000004', '假名']]), '甲吊坠（1）');
  assert.throws(() => O.parse('【海外超期】供应商E_假_2026-11-13.xls', XLSX.write(wb, { type: 'array', bookType: 'biff8' }), XLSX), /一笔超期都没数到.*订单编号/);
  assert.throws(() => O.parse('【海外超期】供应商E_假_2026-11-13.xls', new Uint8Array([1, 2, 3]), XLSX), /打不开|一笔/);
});
t('超期监控：周报加总、月 / 年报用平均每周笔数（存量不能加总），附最高一周', () => {
  const rows = [
    { period: '2026-10-30', region: '海外', supplier: 'B 甲', items: 10, products: { 甲手表: 10 } },
    { period: '2026-11-06', region: '海外', supplier: 'B 甲', items: 6, products: { 甲手表: 6 } },
    { period: '2026-11-06', region: '海外', supplier: 'D 乙', items: 4, products: { 乙吊坠: 4 } },
    { period: '2026-11-13', region: '海外', supplier: 'D 乙', items: 5, products: { 乙吊坠: 5 } },
    { period: '2026-11-13', region: '国内', supplier: 'B 甲', items: 7, products: { 甲手表: 7 } }
  ];
  const wk = O.summarize(rows, 'week', '海外');
  assert.deepStrictEqual(wk.map((b) => [b.key, b.value]), [['2026-10-30', 10], ['2026-11-06', 10], ['2026-11-13', 5]]);
  const mo = O.summarize(rows, 'month', '海外');
  assert.deepStrictEqual(mo.map((b) => [b.key, b.value, b.weeks.length]), [['2026-10', 10, 1], ['2026-11', 7.5, 2]]);
  assert.deepStrictEqual(mo[1].peak, { period: '2026-11-06', total: 10 });
  assert.deepStrictEqual(mo[1].suppliers, [{ name: 'D 乙', value: 4.5 }, { name: 'B 甲', value: 3 }]);   // 那周没有 = 0，一起平均
  assert.deepStrictEqual(O.summarize(rows, 'year', '海外')[0].value, 8.3);   // 25 笔 ÷ 3 周
  const all = O.summarize(rows, 'week', '全部');
  assert.strictEqual(all[2].value, 12);
  assert.deepStrictEqual(all[2].suppliers.map((s) => s.name), ['国内 · B 甲', '海外 · D 乙']);   // 合计时分得出国内海外
  assert.deepStrictEqual(O.summarize([], 'month', '国内'), []);
});
t('首页有超期报告：载入 overdue.js、上传按钮、存云端 cs_overdue', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, 'index.html'), 'utf8');
  assert.ok(/<script src="overdue\.js\?v=[^"]+"><\/script>/.test(html));
  assert.ok(html.includes('id="odFile"') && html.includes('cs_overdue'));
});
t('首页可以删除一笔超期记录：先问、用 DELETE、确认云端真的删到', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, 'index.html'), 'utf8');
  const i = html.indexOf('function del(');
  assert.ok(i > 0, '要有 del()');
  const fn = html.slice(i, html.indexOf('\n  }\n', i));
  assert.ok(fn.includes('HQAuth.ask(') && fn.includes("method: 'DELETE'") && fn.includes('return=representation'), fn.slice(0, 80));
  ['period=eq.', 'region=eq.', 'supplier=eq.', 'encodeURIComponent'].forEach((k) => assert.ok(fn.includes(k), k));   // 只删这一笔，名字要编码
  assert.ok(html.includes('data-del='));
});
t('超期监控页：载入 overdue.js、周 / 月 / 年、导出 Excel、打印；国内客服进得去', () => {
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'overdue', 'index.html'), 'utf8');
  assert.ok(/<script src="\.\.\/cs\/overdue\.js\?v=[^"]+"><\/script>/.test(html));
  ['data-unit="week"', 'data-unit="month"', 'data-unit="year"', 'id="ovXlsx"', 'id="ovPrint"', 'cs_overdue', '@media print'].forEach((k) => assert.ok(html.includes(k), k));
  assert.ok(!/\b(alert|confirm|prompt)\(/.test(html.replace(/HQAuth\.\w+\(/g, '')));
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'hq', 'auth.js'), 'utf8'), /cs: \[[^\]]*'overdue\/'/);
});
t('新版文件名：（海外超期） 供应商X：名字（下发给：特殊工厂单）、没有日期 → 用文件的日期', () => {
  const fri = new Date(2026, 10, 11), now = new Date(2026, 10, 16).getTime();   // 2026-11-11 星期三存的文件 → 记在 11-13 那周
  const a = O.fromName('（海外超期） 供应商Z：假手表（下发给：特殊工厂单）.xls', fri.getTime(), now);
  assert.deepStrictEqual(a, { region: '海外', supplier: 'Z 假手表（特殊工厂单）', period: '2026-11-13', dated: false });
  // 跟旧版【】文件名同一个供应商，才会算在一起
  assert.strictEqual(O.fromName('【海外超期】供应商Z_假手表_下发给_特殊工厂单_2026-11-13.xls').supplier, a.supplier);
  assert.strictEqual(O.fromName('（国内超期） 供应商Y：假仓库.xls', fri.getTime(), now).supplier, 'Y 假仓库');
  assert.strictEqual(O.fromName('【海外超期】供应商Z_假手表_2026-11-13.xls').dated, true);
  assert.throws(() => O.fromName('（海外超期） 供应商Z：假手表.xls'), /日期/);   // 名字没日期、也没给文件日期 → 不存
  // 同一个文件下载两次变「…(1).xls」：还是同一个供应商，不会多出一笔
  ['（海外超期） 供应商Z：假手表（下发给：特殊工厂单）(1).xls', '（海外超期） 供应商Z：假手表（下发给：特殊工厂单） （2）.xls'].forEach((n) => assert.strictEqual(O.fromName(n, fri.getTime(), now).supplier, a.supplier, n));
  assert.strictEqual(O.fromName('（海外超期） 供应商Y：假仓库 (1).xls', fri.getTime(), now).supplier, 'Y 假仓库');
  // 名字里有日期但看不懂：照旧叫人改名，不要偷偷用文件日期
  assert.throws(() => O.fromName('【海外超期】供应商B_甲仓库_20261113.xls', fri.getTime(), now), /日期/);
  // 文件日期不像这几周的（电脑时间错、很旧的文件）：不存
  assert.throws(() => O.fromName('（海外超期） 供应商Z：假手表.xls', new Date(2026, 8, 1).getTime(), now), /日期/);
  assert.throws(() => O.fromName('（海外超期） 供应商Z：假手表.xls', new Date(2026, 11, 1).getTime(), now), /日期/);
  assert.throws(() => O.fromName('（海外超期） 供应商Z：假手表.xls', -1, now), /日期/);
  const r = O.parse('（海外超期） 供应商Z：假手表（下发给：特殊工厂单）.xls', book([['假手表（1）', [['D26010100000001', '假手表', '假名一', '1', '红']]]]), XLSX, fri.getTime(), now);
  assert.strictEqual(r.period, '2026-11-13'); assert.strictEqual(r.dated, false); assert.strictEqual(r.items, 1);
});
t('商品、供应商叫 constructor / __proto__ 也照算，不会被吃掉', () => {
  const rows = [{ period: '2026-11-06', region: '国内', supplier: '__proto__', items: 3, products: { constructor: 2, toString: 1 } }];
  const w = O.summarize(rows, 'week', '国内')[0];
  assert.deepStrictEqual(w.suppliers, [{ name: '__proto__', value: 3 }]);
  assert.deepStrictEqual(w.products.map((p) => p.name).sort(), ['constructor', 'toString']);
});
t('超期监控页深色模式打印也是白纸黑字（深色的颜色要一起盖掉）', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'overdue', 'index.html'), 'utf8');
  const print = html.slice(html.indexOf('@media print'));
  const rule = /:root,:root\[data-theme="dark"\]\{([^}]*)\}/.exec(print);
  assert.ok(rule, '打印要盖掉深色');
  ['--ink:#2B2620', '--surface:#fff', '--line:#E8DFCC', '--accent-ink:#6E4B12'].forEach((k) => assert.ok(rule[1].includes(k), k));
});

// 云端一次最多回 1000 笔：要一页一页拿到空的那页，最新的几周才不会被截掉
const fake = (total, size) => {
  const all = Array.from({ length: total }, (_, i) => ({ period: '2026-01-02', region: '国内', supplier: 'S' + i, items: 1 }));
  const urls = [];
  const rest = (path) => { urls.push(path); const off = +/offset=(\d+)/.exec(path)[1]; return Promise.resolve({ ok: true, json: () => Promise.resolve(all.slice(off, off + size)) }); };
  return { rest, urls };
};
(async () => {
  const f = fake(2500, 1000);
  const got = await O.fetchAll(f.rest, 'period,items');
  assert.strictEqual(got.length, 2500); assert.strictEqual(f.urls.length, 4);
  assert.ok(f.urls.every((u) => u.includes('order=period.asc,region.asc,supplier.asc')));
  const small = fake(700, 300);   // max_rows 设得比 1000 小也不会少拿
  assert.strictEqual((await O.fetchAll(small.rest, 'x')).length, 700);
  assert.strictEqual(await O.fetchAll(() => Promise.resolve(null), 'x'), null);   // 云端没登入
  await assert.rejects(O.fetchAll(() => Promise.resolve({ ok: false, status: 500 }), 'x'));
  const bad = await O.fetchAll((p) => Promise.resolve({ ok: true, json: () => Promise.resolve(/offset=0/.test(p) ? [{ period: '2026-01-02', items: '5' }, { period: 'x', items: 1 }, null] : []) }), 'x');
  assert.deepStrictEqual(bad, []);   // 笔数不是数字、日期不对的都丢掉
  n++; console.log('✓ 云端资料一页一页拿完（2500 笔、max_rows 300 都对），没登入回 null，出错会报');
  console.log(n + ' 题全部通过');
})().catch((e) => { console.error(e); process.exit(1); });
