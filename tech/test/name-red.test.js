// 英文姓氏、备注里的起名特别要求 → 一定标红。只用假资料。
const test = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const E = require('../review-engine.js');

const HEAD = ['序号', '订单编号', '使用人姓名', '会员姓名', '商品标题', '新名字姓氏', '公历生日', '父亲名字', '备注'];
let seq = 0;
const no = () => '2612' + String(3000000000 + ++seq);
const NAME = '天祥手表技术单 6.11.2026（1）.xlsx';

async function run(o, fill = []) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('技术单');
  ws.addRow(['技术单']);
  ws.addRow(HEAD);
  const r = { 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 新名字姓氏: '陈', 公历生日: '1980年1月1日', 父亲名字: '陈一', 备注: '', ...o };
  ws.addRow(HEAD.map((h) => (h === '序号' ? 1 : r[h])));
  fill.forEach((h) => { ws.getRow(3).getCell(HEAD.indexOf(h) + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }; });
  const [res] = await E.processFiles([{ name: NAME, buffer: Buffer.from(await wb.xlsx.writeBuffer()) }], {});
  const out = new ExcelJS.Workbook();
  await out.xlsx.load(res.outputs[0].buffer);
  const red = (h) => { const c = out.worksheets[0].getRow(3).getCell(HEAD.indexOf(h) + 1); return String((c.font && c.font.color && c.font.color.argb) || '').toUpperCase() === 'FFFF0000'; };
  return { red, kinds: res.orders[0].flags.map((f) => f.kind) };
}

test('英文姓氏：跟使用人姓名、父亲一样也要标红', async () => {
  const r = await run({ 使用人姓名: 'AMY TESTO', 会员姓名: 'AMY TESTO', 新名字姓氏: 'TESTO', 父亲名字: 'BOB TESTO' });
  assert.ok(r.red('新名字姓氏'));
});

test('中文姓氏一样：不标红', async () => {
  const r = await run({});
  assert.ok(!r.red('新名字姓氏'));
});

test('中文姓氏一样，格子原本有颜色：也不标红', async () => {
  const r = await run({}, ['新名字姓氏']);
  assert.ok(!r.red('新名字姓氏'));
  assert.ok(r.kinds.includes('surname-ok'));
});

test('使用人还没取名（宝宝），格子原本有颜色：还是标红', async () => {
  const r = await run({ 使用人姓名: '宝宝' }, ['新名字姓氏']);
  assert.ok(r.red('新名字姓氏'));
});

test('姓氏跟父亲不一样，格子原本有颜色：还是标红', async () => {
  const r = await run({ 父亲名字: '林一' }, ['新名字姓氏']);
  assert.ok(r.red('新名字姓氏'));
});

for (const note of [
  '学员要求 名二 一定要是"明"，跟回原本的"明"',
  '名一必须是「华」',
  '名字一定要有"安"字',
  '跟回原来的"文"',
  '一定要用"德"这个字',
  '名二要"明"',
  '名字里要有安',
  '换回原来的「文」'
]) {
  test('起名特别要求要标红：' + note, async () => {
    const r = await run({ 备注: note });
    assert.ok(r.red('备注'), note);
    assert.ok(r.kinds.includes('namewish'), note);
  });
}

for (const note of ['姓名一定要写对', '一定要加急', '身体健康', '改回之前的地址', '电话改回以前的号码', '签名一定要清楚', '报名一定要今天', '一定要用"顺丰"寄', '颜色一定要是「金色」']) {
  test('不是起名要求：' + note, async () => {
    const r = await run({ 备注: note });
    assert.ok(!r.kinds.includes('namewish'), note);
  });
}

// 祝福语：… 不是人名（祝 也是姓）；尽快康复 / 快点长大 是祝福，不是加急
for (const note of ['祝福语：平安喜乐', '祝福語：身体健康', '祝愿你：万事如意', '希望尽快康复', '快点长大', '希望尽快找到工作', '尽快好起来']) {
  test('祝福不用红、不加急：' + note, async () => {
    const r = await run({ 备注: note });
    assert.ok(!r.red('备注'), note);
    assert.ok(!r.kinds.includes('urgent') && !r.kinds.includes('name'), r.kinds.join(','));
  });
}
for (const note of ['请尽快寄出', '麻烦尽快', '越快越好', '尽快发货', '希望尽快收到', '尽快好吗', '快点好吗', '尽快生产', '尽快升级', '尽快好不好']) {
  test('真的要快：照样加急、标红：' + note, async () => {
    const r = await run({ 备注: note });
    assert.ok(r.red('备注') && r.kinds.includes('urgent'), r.kinds.join(','));
  });
}

test('祝 也是姓：祝大伟、祝全华照样当人名', async () => {
  for (const note of ['祝大伟', '祝全华']) {
    const r = await run({ 备注: note });
    assert.ok(r.red('备注') && r.kinds.includes('name'), note + ' ' + r.kinds.join(','));
  }
});

test('本人名字的祝福不用红；本人名字 + 别的内容照样红', async () => {
  for (const note of ['祝陈大文早日康复', '愿大文平安喜乐', '陈大文身体健康，万事如意']) {
    const r = await run({ 备注: note });
    assert.ok(!r.red('备注'), note);
  }
  for (const note of ['寄给陈大文', '祝陈大文早日康复，李小明', '寄给陈大文，地址平安路', '陈大文的父母离婚了', '陈大文是领养的，家人知道', '陈大文工作在新加坡', '陈大文身体不好', '陈大文不愿意用这个', '请把手表交给大文就好', '大文的家庭']) {
    const r = await run({ 备注: note });
    assert.ok(r.red('备注'), note);
  }
});

test('本人名字 + 别的规则让备注红了：不说「是祝福，不标红」', async () => {
  for (const note of ['陈大文要求名二一定要是明，祝平安', '陈大文出生时间0300am，祝平安']) {
    const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('技术单'); ws.addRow(['技术单']); ws.addRow(HEAD);
    const r = { 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 新名字姓氏: '陈', 公历生日: '1980年1月1日', 父亲名字: '陈一', 备注: note };
    ws.addRow(HEAD.map((h) => (h === '序号' ? 1 : r[h])));
    const [res] = await E.processFiles([{ name: NAME, buffer: Buffer.from(await wb.xlsx.writeBuffer()) }], {});
    const f = res.orders[0].flags.find((x) => x.kind === 'selfname');
    assert.ok(!f || !/不标红/.test(f.text), note + ' ' + (f && f.text));
  }
});
