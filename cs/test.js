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
  assert.deepStrictEqual(O.fromName('【海外超期】供应商B_甲仓库_2026-11-13.xls'), { region: '海外', supplier: 'B 甲仓库', period: '2026-11-13' });
  assert.deepStrictEqual(O.fromName('【国内超期】供应商C_乙_下发给_特殊工厂单_2026-11-6.xls'), { region: '国内', supplier: 'C 乙', period: '2026-11-06' });
  assert.deepStrictEqual(O.fromName('_海外超期__供应商G_丙戒指工厂2026-11-13.xls'), { region: '海外', supplier: 'G 丙戒指工厂', period: '2026-11-13' });   // 上传后【】变底线、日期前没底线
});
t('文件名看不懂就报错，不要存错周、错供应商', () => {
  assert.throws(() => O.fromName('供应商B_2026-11-13.xls'), /国内.*海外/);
  assert.throws(() => O.fromName('【海外超期】供应商B.xls'), /日期/);
  assert.throws(() => O.fromName('【海外超期】2026-11-13.xls'), /供应商/);
  assert.throws(() => O.fromName('【海外超期】供应商B_2026-13-40.xls'), /日期不对/);
});
t('每个工作表是一种商品：数笔数、去掉括号、同一单在两个工作表只算一单', () => {
  const r = O.parse('【海外超期】供应商D_假手表_2026-11-13.xls', book([
    ['甲手表（2）', [['A26000000000001', '甲手表', '王小明', '5', '黄'], ['D26000000000002', '甲手表', '李小华', '6', '黑']]],
    ['乙手表（1）', [['A26000000000001', '乙手表', '王小明', '7', '红']]]
  ]), XLSX);
  assert.deepStrictEqual(r, { period: '2026-11-13', region: '海外', supplier: 'D 假手表', items: 3, orders: 2, products: { 甲手表: 2, 乙手表: 1 }, warn: [] });
});
t('存下来的资料没有学员姓名和订单编号', () => {
  const r = O.parse('【国内超期】供应商B_假仓库_2026-11-13.xls', book([['甲手链（1）', [['A26000000000009', '甲手链', '陈假名', '3', '黄']]]]), XLSX);
  const s = JSON.stringify(r);
  assert.ok(!/陈假名|A26000000000009/.test(s), s);
});
t('括号笔数跟实际不一样、认不出的订单编号、空的文件：都提醒', () => {
  const r = O.parse('【海外超期】供应商E_假_2026-11-13.xls', book([['甲吊坠（3）', [['A26000000000003', '甲吊坠', '假名', '1', '蓝'], ['合计', '', '', '', '']]]]), XLSX);
  assert.strictEqual(r.items, 1);
  assert.ok(r.warn.some((w) => /认不出/.test(w)) && r.warn.some((w) => /括号写 3/.test(w)), r.warn.join('|'));
  const e = O.parse('【海外超期】供应商E_假_2026-11-13.xls', book([['甲吊坠（0）', []]]), XLSX);
  assert.ok(e.warn.some((w) => /一笔超期都没数到/.test(w)));
});
t('首页有超期报告：载入 overdue.js、上传按钮、存云端 cs_overdue', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, 'index.html'), 'utf8');
  assert.ok(/<script src="overdue\.js\?v=[^"]+"><\/script>/.test(html));
  assert.ok(html.includes('id="odFile"') && html.includes('cs_overdue'));
});
console.log(n + ' 题全部通过');
