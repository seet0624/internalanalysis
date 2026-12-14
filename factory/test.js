// 工厂单加急的考题：只用假资料（假名字、假订单编号）。
const test = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const F = require('./urgent.js');

const TODAY = new Date(2026, 11, 14);
const COLS = ['序列', '订单编号', '服务中心编号', '商品名称 ', '使用人姓名 ', ' 性别 ', '颜色', '数字', '备注', '订单状态备注'];
// 照外加工单据的样子：标题、两层表头（有合并格）、资料、空一行、页尾（标签有合并格）
async function book(sheets) {
  const wb = new ExcelJS.Workbook();
  for (const [title, rows] of sheets) {
    const ws = wb.addWorksheet(title);
    ws.getCell('A1').value = '测试吊坠生产表';
    ws.getCell('A2').value = '商品信息'; ws.mergeCells('A2:D3');
    ws.getCell('E2').value = '个性化产品信息'; ws.mergeCells('E2:H2');
    COLS.forEach((h, i) => { ws.getRow(4).getCell(i + 1).value = h; });
    rows.forEach((r, i) => {
      const row = ws.getRow(5 + i);
      [String(i + 1), r.order, 'A100001', r.product || '测试吊坠', r.name, '女', '白', '1', r.note || '', ''].forEach((v, j) => { row.getCell(j + 1).value = v; });
    });
    const foot = 5 + rows.length + 1;
    // 页尾照真的单子：审核人后面空一格给人填，签收人、制单日期的标签各合并两格，日期那格合并三格
    ws.getCell('A' + foot).value = '生产编号：'; ws.mergeCells('A' + foot + ':B' + foot);
    ws.getCell('E' + foot).value = '审核人：';
    ws.getCell('L' + foot).value = '签收人：'; ws.mergeCells('L' + foot + ':M' + foot);
    ws.getCell('Q' + foot).value = '制单日期：'; ws.mergeCells('Q' + foot + ':R' + foot);
    ws.mergeCells('S' + foot + ':U' + foot);
  }
  return { name: '外加工单据_9.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}
async function open(o) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(o.buffer); return wb.worksheets[0]; }
const run = async (sheets, opts) => F.processFile(await book(sheets), Object.assign({ reviewer: '测试员', today: TODAY }, opts));
const col = (ws, h) => COLS.indexOf(h) + 1;

test('一位海外学员：文件名写学员名、（单数）H；备注改红字加急；填审核人和制单日期', async () => {
  const r = await run([['测试吊坠（1）', [{ order: 'D2600000000001', name: '王小明' }]]]);
  assert.deepStrictEqual(r.problems, []);
  assert.deepStrictEqual(r.outputs.map((o) => o.name), ['王小明测试吊坠工厂单（特殊加急）2026-12-14（1）H.xlsx']);
  const ws = await open(r.outputs[0]);
  const note = ws.getRow(5).getCell(col(ws, '备注'));
  assert.strictEqual(note.value, '加急');
  assert.strictEqual(note.font.color.argb, 'FFFF0000');
  assert.strictEqual(ws.getCell('F7').value, '测试员', '审核人写在「审核人：」后面那格');
  const date = ws.getCell('S7').value;
  assert.ok(date instanceof Date && date.getUTCFullYear() === 2026 && date.getUTCMonth() === 11 && date.getUTCDate() === 14, '制单日期写在合并标签（Q:R）后面那格');
  assert.deepStrictEqual(ws.model.merges.slice().sort(), ['A2:D3', 'A7:B7', 'E2:H2', 'L7:M7', 'Q7:R7', 'S7:U7'].sort(), '合并格子照原本的（行数没变也一样）');
});

test('海外、国内分开；海外有两位学员→文件名写工具名；序列重编、页尾跟着上移', async () => {
  const r = await run([['测试吊坠（3）', [
    { order: 'D2600000000001', name: '王小明', note: '原本的备注' },
    { order: '2611000000001', name: '李小红' },
    { order: 'A2600000000002', name: '陈大文' }
  ]]]);
  assert.deepStrictEqual(r.outputs.map((o) => o.name), ['测试吊坠工厂单（特殊加急）2026-12-14（2）H.xlsx', '李小红测试吊坠工厂单（特殊加急）2026-12-14（1）.xlsx']);
  const h = await open(r.outputs[0]);
  assert.strictEqual(h.name, '测试吊坠（2）');
  assert.deepStrictEqual([5, 6].map((n) => h.getRow(n).getCell(2).value), ['D2600000000001', 'A2600000000002']);
  assert.deepStrictEqual([5, 6].map((n) => h.getRow(n).getCell(1).value), ['1', '2']);
  assert.deepStrictEqual([5, 6].map((n) => h.getRow(n).getCell(col(h, '备注')).value), ['加急', '加急'], '原本的备注也一律换成加急');
  assert.strictEqual(h.getCell('A8').value, '生产编号：', '页尾往上移一行');
  assert.ok(h.model.merges.includes('Q8:R8') && h.model.merges.includes('S8:U8') && h.model.merges.includes('A8:B8'));
  const d = await open(r.outputs[1]);
  assert.strictEqual(d.name, '测试吊坠（1）');
  assert.strictEqual(d.getRow(5).getCell(2).value, '2611000000001');
  assert.strictEqual(d.getCell('A7').value, '生产编号：');
});

test('同一位学员两单：还是只有一个人，文件名写学员名', async () => {
  const r = await run([['测试吊坠（2）', [{ order: 'D2600000000001', name: '王小明' }, { order: 'D2600000000002', name: '王小明' }]]]);
  assert.deepStrictEqual(r.outputs.map((o) => o.name), ['王小明测试吊坠工厂单（特殊加急）2026-12-14（2）H.xlsx']);
});

test('几个工作表：一个工作表一份；看不懂的工作表列出来，不处理', async () => {
  const src = await book([['测试吊坠（1）', [{ order: 'A2600000000009', name: '赵六' }]], ['另一种（1）', [{ order: '2611000000009', name: '钱七' }]]]);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(src.buffer);
  wb.addWorksheet('说明').getCell('A1').value = '这里没有表头';
  const r = await F.processFile({ name: 'x.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }, { reviewer: '测试员', today: TODAY });
  assert.deepStrictEqual(r.outputs.map((o) => o.name), ['赵六测试吊坠工厂单（特殊加急）2026-12-14（1）H.xlsx', '钱七测试吊坠工厂单（特殊加急）2026-12-14（1）.xlsx']);
  assert.strictEqual((await open(r.outputs[1])).name, '另一种（1）', '每份只留自己那个工作表');
  assert.deepStrictEqual(r.problems, ['工作表「说明」找不到「订单编号」「备注」这两栏，没有处理']);
});

test('海外：订单编号 A 或 D 开头；其他都是国内', () => {
  assert.deepStrictEqual(['D26', 'A26', 'a1', '2611', 'B26', ''].map(F.isOverseas), [true, true, true, false, false, false]);
});

test('审核人后面那格已经有字：不盖掉，列出来请人手填', async () => {
  const src = await book([['测试吊坠（1）', [{ order: 'D2600000000001', name: '王小明' }]]]);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(src.buffer);
  wb.worksheets[0].getCell('F7').value = '别人写的';
  const r = await F.processFile({ name: 'x.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }, { reviewer: '测试员', today: TODAY });
  assert.strictEqual((await open(r.outputs[0])).getCell('F7').value, '别人写的');
  assert.deepStrictEqual(r.problems, ['工作表「测试吊坠（1）」「审核人」后面原本写了「别人写的」，没有改']);
});

test('两份（海外、国内）同一个问题只说一次；没填审核人要说', async () => {
  const r = await run([['测试吊坠（2）', [{ order: 'D2600000000001', name: '王小明' }, { order: '2611000000001', name: '李小红' }]]], { reviewer: '' });
  assert.strictEqual(r.outputs.length, 2);
  assert.deepStrictEqual(r.problems, ['没有填审核人，工厂单上的审核人是空的']);
});

test('资料中间有一行没订单也没使用人：会被拿掉，要列出来', async () => {
  const src = await book([['测试吊坠（3）', [{ order: 'D2600000000001', name: '王小明' }, { order: '', name: '' }, { order: 'D2600000000002', name: '王小明' }]]]);
  const r = await F.processFile(src, { reviewer: '测试员', today: TODAY });
  assert.strictEqual(r.outputs[0].count, 2);
  assert.deepStrictEqual(r.problems, ['工作表「测试吊坠（3）」第 6 行没有订单编号也没有使用人，没有放进工厂单']);
});

test('资料行里有合并格子：不处理，列出来（不然内容会跑到别的单）', async () => {
  const src = await book([['测试吊坠（2）', [{ order: 'D2600000000001', name: '王小明' }, { order: 'D2600000000002', name: '王小明' }]]]);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(src.buffer);
  wb.worksheets[0].mergeCells('G5:G6');
  const r = await F.processFile({ name: 'x.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }, { reviewer: '测试员', today: TODAY });
  assert.strictEqual(r.outputs.length, 0);
  assert.deepStrictEqual(r.problems, ['工作表「测试吊坠（2）」资料行里有合并的格子（G5:G6），没有处理，请拆开再放进来']);
});

test('文件名去掉控制字元和头尾的点', () => {
  assert.strictEqual(F.fileName('测试吊坠', [' .王\x01小明. '], '2026-12-14', 1, true), '王小明测试吊坠工厂单（特殊加急）2026-12-14（1）H.xlsx');
});

test('文件名格式：工厂单（特殊加急）日期（单数）H，国内没有 H、没有底线', () => {
  assert.strictEqual(F.fileName('测试手表（男款）', ['王小明'], '2026-12-14', 1, true), '王小明测试手表（男款）工厂单（特殊加急）2026-12-14（1）H.xlsx');
  assert.strictEqual(F.fileName('测试手表（女款）', ['李小红', '陈大文'], '2026-12-14', 3, false), '测试手表（女款）工厂单（特殊加急）2026-12-14（3）.xlsx');
});

test('同名的第二份：写「（第2份）」在工厂单前面，最后还是（单数）H', async () => {
  const src = await book([['测试吊坠（1）', [{ order: 'D2600000000001', name: '王小明' }]], ['测试吊坠（2）', [{ order: 'D2600000000002', name: '王小明' }]]]);
  const r = await F.processFile(src, { reviewer: '测试员', today: TODAY });
  assert.deepStrictEqual(r.outputs.map((o) => o.name), ['王小明测试吊坠工厂单（特殊加急）2026-12-14（1）H.xlsx', '王小明测试吊坠（第2份）工厂单（特殊加急）2026-12-14（1）H.xlsx']);
});

test('套餐送的赠品：文件名只写工具名称（括号里的赠品），不写健康套餐', async () => {
  const r = await run([['X1 测试健康套餐 - 赠品（测试手链）（2）', [{ order: '2611000000001', name: '王小明', product: 'X1 测试健康套餐 - 赠品（测试手链）' }, { order: '2611000000002', name: '李小红', product: 'X1 测试健康套餐 - 赠品（测试手链）' }]]]);
  assert.deepStrictEqual(r.outputs.map((o) => o.name), ['测试手链工厂单（特殊加急）2026-12-14（2）.xlsx']);
});

test('套餐名字没有括号：用第一行「XX生产表」的工具名称', async () => {
  const r = await run([['测试吊坠（1）', [{ order: '2611000000001', name: '王小明', product: 'B6 测试健康套餐' }]]]);
  assert.deepStrictEqual(r.outputs.map((o) => o.name), ['王小明测试吊坠工厂单（特殊加急）2026-12-14（1）.xlsx']);
});

test('套餐的款式括号不是工具：「健康套餐（男款）」不会变成「男款」，用第一行的工具名称', async () => {
  const r = await run([['测试吊坠（1）', [{ order: '2611000000001', name: '王小明', product: 'X1 测试健康套餐（男款）' }]]]);
  assert.deepStrictEqual(r.outputs.map((o) => o.name), ['王小明测试吊坠工厂单（特殊加急）2026-12-14（1）.xlsx']);
});

test('赠品后面有两个括号：取赠品那个；括号里只有数字不算', async () => {
  const a = await run([['测试吊坠（1）', [{ order: '2611000000001', name: '王小明', product: '测试健康套餐 - 赠品（测试手链）（女款）' }]]]);
  assert.deepStrictEqual(a.outputs.map((o) => o.name), ['王小明测试手链工厂单（特殊加急）2026-12-14（1）.xlsx']);
  const b = await run([['测试吊坠（1）', [{ order: '2611000000001', name: '王小明', product: '测试健康套餐 - 赠品（2）' }]]]);
  assert.deepStrictEqual(b.outputs.map((o) => o.name), ['王小明测试吊坠工厂单（特殊加急）2026-12-14（1）.xlsx']);
});

test('找不到赠品、第一行也是套餐：文件名照写，但要列出来请人改', async () => {
  const src = await book([['测试吊坠（1）', [{ order: '2611000000001', name: '王小明', product: 'X1 测试健康套餐' }]]]);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(src.buffer); wb.worksheets[0].getCell('A1').value = 'X1 测试健康套餐生产表';
  const r = await F.processFile({ name: 'x.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }, { reviewer: '测试员', today: TODAY });
  assert.deepStrictEqual(r.problems, ['工作表「测试吊坠（1）」找不到赠品的工具名称，文件名还写着「X1 测试健康套餐」，请自己改']);
});
