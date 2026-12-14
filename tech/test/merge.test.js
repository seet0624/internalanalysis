// 合并技术单（tech/merge.js）。只用假资料。
const test = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const M = require('../merge.js');

const HEAD = ['序号', '订单编号', '使用人姓名', '会员姓名', '商品标题', '备注', '总备注'];
// 跟公司的技术单一样：标题列（合并）、分组列、表头、每人两列资料、空一列、页脚
async function sheet(people, opts = {}) {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('命名');
  ws.addRow(['命名配制信息表']); ws.mergeCells('A1:G1'); ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
  ws.addRow(['订单基本信息']); ws.mergeCells('A2:C2');
  ws.addRow(opts.head || HEAD);
  ws.getColumn(5).width = 24.5; ws.getColumn(2).hidden = true;
  people.forEach((p, i) => {
    for (let k = 0; k < 2; k++) {
      const r = ws.addRow([i + 1, p.no, p.name, p.name, '名正言顺命名', p.note || '', '']);
      if (p.note) r.getCell(6).font = { color: { argb: 'FFFF0000' } };
      if (p.side) { r.getCell(8).value = p.side; r.getCell(8).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }; ws.mergeCells(r.number, 8, r.number, 12); }
    }
  });
  ws.addRow([]);
  const f = ws.addRow(['', '', '审核人：' + (opts.reviewer || '甲审核'), '', '制表时间：', '3.12.2026', '回传时间：', '3.1.2027']);
  ws.mergeCells(f.number, 7, f.number, 8);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const load = async (buf) => { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf); return wb.worksheets[0]; };
const col = (ws, c) => { const out = []; ws.eachRow((r, n) => { if (n > 3) out.push(String(r.getCell(c).value ?? '')); }); return out; };

test('三份合成一份：资料照顺序接起来、序号重排、红字 / 底色 / 合并格 / 栏宽 / 页脚都保留', async () => {
  const files = [
    { name: '测试甲名正言顺技术单（特殊加急）2026-12-3（1）.xlsx', buffer: await sheet([{ no: '9001', name: '测试甲', note: '加急' }], { reviewer: '第一份审核' }) },
    { name: '测试乙名正言顺技术单（二次命名）2026-12-03（1）.xlsx', buffer: await sheet([{ no: '9002', name: '测试乙', note: '申请二次命名', side: '原因：测试' }]) },
    { name: '测试丙名正言顺技术单（二次命名）2026-12-03（1）H.xlsx', buffer: await sheet([{ no: '9003', name: '测试丙' }]) },
  ];
  const r = await M.merge(files);
  assert.strictEqual(r.name, '（总）二次命名 2026-12-03（3）.xlsx');
  assert.strictEqual(r.count, 3);
  assert.deepStrictEqual(r.notes, []);
  const ws = await load(r.buffer);
  assert.deepStrictEqual(col(ws, 3).slice(0, 6), ['测试甲', '测试甲', '测试乙', '测试乙', '测试丙', '测试丙']);
  assert.deepStrictEqual(col(ws, 1).slice(0, 6), ['1', '1', '2', '2', '3', '3']);
  assert.strictEqual(ws.getCell('F6').font.color.argb, 'FFFF0000');            // 测试乙的红字
  assert.strictEqual(ws.getCell('H6').fill.fgColor.argb, 'FFFFFF00');          // 右边的说明底色
  assert.ok(ws.model.merges.includes('H6:L6') && ws.model.merges.includes('H7:L7'), ws.model.merges.join(','));
  assert.ok(ws.model.merges.includes('A1:G1'));
  assert.strictEqual(ws.getColumn(5).width, 24.5);
  assert.strictEqual(ws.getColumn(2).hidden, true);
  // 页脚：第一份的，空一列接在资料下面
  assert.strictEqual(String(ws.getCell('A10').value ?? ''), '');
  assert.strictEqual(ws.getCell('C11').value, '审核人：第一份审核');
  assert.ok(ws.model.merges.includes('G11:H11'), ws.model.merges.join(','));
});

test('顺序：特殊加急最前面，海外（H）放后面，其他照上传顺序', () => {
  const o = M.order([{ name: 'A（二次命名）1.12.2026（1）H.xlsx' }, { name: 'B（二次命名）1.12.2026（1）.xlsx' }, { name: 'C（特殊加急）1.12.2026（1）.xlsx' }, { name: 'D（二次命名）1.12.2026（1）.xlsx' }]);
  assert.deepStrictEqual(o.map((f) => f.name[0]), ['C', 'B', 'D', 'A']);
});

test('档名：全部都是海外才加 H；没有标签用「技术单」；日期用最多份写的那种', () => {
  assert.strictEqual(M.mergedName(['甲（二次命名）2026-12-03（1）H.xlsx', '乙（二次命名）2026-12-03（1）H.xlsx'], 2), '（总）二次命名 2026-12-03（2）H.xlsx');
  assert.strictEqual(M.mergedName(['甲 3.12.2026（1）.xlsx', '乙 3.12.2026（2）.xlsx'], 3), '（总）技术单 2026-12-03（3）.xlsx');
});

test('表头不一样不能合；同一单在两份都有要提醒', async () => {
  const a = await sheet([{ no: '9001', name: '测试甲' }]);
  const b = await sheet([{ no: '9002', name: '测试乙' }], { head: ['序号', '订单编号', '使用人姓名', '会员姓名', '商品标题', '备注', '别的栏'] });
  await assert.rejects(M.merge([{ name: 'a.xlsx', buffer: a }, { name: 'b.xlsx', buffer: b }]), /表头跟「a\.xlsx」不一样/);
  const r = await M.merge([{ name: 'a.xlsx', buffer: a }, { name: 'c.xlsx', buffer: await sheet([{ no: '9001', name: '测试甲' }]) }]);
  assert.ok(r.notes.some((n) => /订单 9001 在「a\.xlsx」和「c\.xlsx」都有/.test(n)), r.notes.join(' / '));
  await assert.rejects(M.merge([]), /没有文件/);
  const one = await M.merge([{ name: '测试甲（二次命名）2026-12-4（1）.xlsx', buffer: a }]);   // 那天只有一位：也做成（总）表
  assert.strictEqual(one.name, '（总）二次命名 2026-12-04（1）.xlsx');
});

test('按文件的日期分组：同一天（写法不同也算）合成一份，不同天分开', () => {
  const g = M.groupByDate([{ name: '甲（二次命名）2026-12-3（1）.xlsx' }, { name: '乙（二次命名）2.12.2026（1）.xlsx' }, { name: '丙（二次命名）2026-12-03（1）H.xlsx' }, { name: '丁没日期.xlsx' }]);
  assert.deepStrictEqual(g.map((x) => [x.date, x.files.map((f) => f.name[0]).join('')]), [['3.12.2026', '甲丙'], ['2.12.2026', '乙'], ['', '丁']]);
});

test('一次丢进来的文件分类：二次命名合成总表、名册（图）照原样打包、其他另外放；zip 名跟日期', () => {
  const c = M.classify([{ name: '测试甲（国内）名册（图）2026-11-25（1）.xls' }, { name: '测试乙名正言顺技术单（二次命名）2026-12-01（1）.xlsx' }, { name: '（总）二次命名 2026-12-01（7）.xlsx' }, { name: '天祥手表技术单 1.12.2026（2）.xlsx' }]);
  assert.deepStrictEqual([c.roster.length, c.rename.length, c.other.length], [1, 2, 1]);   // 已合成的（总）二次命名也算二次命名，照原样打包
  assert.strictEqual(M.kindOf('测试丙名正言顺技术单（特殊加急）2026-12-3（1）.xlsx'), 'rename');   // 加急的二次命名单档名没写「二次命名」
  const o = M.classify([{ name: '天祥手表技术单 1.12.2026（2）.xlsx' }], { '天祥手表技术单 1.12.2026（2）.xlsx': 'rename' });   // 员工自己改分类
  assert.strictEqual(o.rename.length, 1);
  assert.strictEqual(M.rosterZipName([{ name: '甲（国内）名册（图）2026-11-25（1）.xls' }, { name: '乙（国内）名册（图）2026-11-25（1）.xls' }]), '名册（图）2026-11-25.zip');
  assert.strictEqual(M.renameZipName(['2026-12-01', '2026-12-2', '3.12.2026', '2026-12-04', '2026-12-01'].map((d) => ({ name: '甲（二次命名）' + d + '（1）.xlsx' }))), '（总）二次命名 2026-12-01&02&03&04.zip');
  assert.strictEqual(M.renameZipName([{ name: '甲（二次命名）2026-11-30（1）.xlsx' }, { name: '乙（二次命名）2026-12-01（1）.xlsx' }]), '（总）二次命名 2026-11-30&2026-12-01.zip');
  assert.strictEqual(M.dateSpan(['30.11.2026', '1.12.2026']), '2026-11-30&2026-12-01');
  assert.strictEqual(M.rosterZipName([{ name: '甲名册（图）2026-12-01（1）.xls' }, { name: '乙名册（图）2026-12-02（1）.xls' }]), '名册（图）2026-12-01&02.zip');   // 名册、其他也都用 & 接
});

test('已合成的（总）二次命名再丢进来：认得出、人数照档名、包成「（总）二次命名 日期&日期.zip」', () => {
  const names = ['（总）二次命名 2026-12-07（2）.xlsx', '（总）二次命名 2026-12-08（4）.xlsx', '（总）二次命名 2026-12-09（2）.xlsx', '（总）二次命名 2026-12-10（2）H.xlsx'];
  const c = M.classify(names.map((name) => ({ name })));
  assert.deepStrictEqual([c.rename.length, c.other.length], [4, 0]);
  assert.deepStrictEqual(names.map(M.isTotal), [true, true, true, true]);
  assert.strictEqual(M.isTotal('测试乙名正言顺技术单（二次命名）2026-12-01（1）.xlsx'), false);
  assert.deepStrictEqual(names.map(M.totalCount), [2, 4, 2, 2]);
  assert.strictEqual(M.totalCount('（总）二次命名 2026-12-07（2） (1).xlsx'), 2);   // 浏览器重复下载加的 (1) 不是人数
  assert.strictEqual(M.totalCount('（总）二次命名 2026-12-07 - 副本.xlsx'), null);
  assert.strictEqual(M.renameZipName(c.rename), '（总）二次命名 2026-12-07&08&09&10.zip');
});

test('只有特殊加急那份也叫（总）二次命名；公式照算好的值抄；打印范围不跟着抄', async () => {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await sheet([{ no: '9001', name: '测试甲' }]));
  const ws = wb.worksheets[0]; ws.getCell('G4').value = { formula: 'C4&"x"', result: '测试甲x' }; ws.pageSetup.printArea = 'A1:G7';
  const r = await M.merge([{ name: '测试甲名正言顺技术单（特殊加急）2026-12-3（1）.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }], { label: '二次命名' });
  assert.strictEqual(r.name, '（总）二次命名 2026-12-03（1）.xlsx');
  const out = await load(r.buffer);
  assert.strictEqual(out.getCell('G4').value, '测试甲x');
  assert.ok(!out.pageSetup.printArea, out.pageSetup.printArea);
  assert.strictEqual(M.mergedName(['甲没日期.xlsx'], 1, '二次命名'), '（总）二次命名（1）.xlsx');
  assert.strictEqual(M.fileDate('甲 2026-13-01.xlsx'), '');
});
