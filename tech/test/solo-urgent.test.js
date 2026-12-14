// 审核部的考题：单独发、订单状态备注写加急。只用假资料。
const test = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const E = require('../review-engine.js');

const HEAD = ['序号', '订单编号', '使用人姓名', '会员姓名', '商品标题', '公历生日', '订单状态备注', '备注'];
let seq = 0;
const no = () => '2611' + String(2000000000 + ++seq);

async function sheet(name, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('技术单');
  ws.addRow(['技术单']);
  ws.addRow(HEAD);
  rows.forEach((r, i) => ws.addRow(HEAD.map((h) => (h === '序号' ? i + 1 : r[h] ?? ''))));
  return { name, buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}
const NAME = '天祥手表技术单 6.11.2026（2）.xlsx';
const two = () => [
  { 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 公历生日: '1980年1月1日' },
  { 订单编号: no(), 使用人姓名: '李小明', 会员姓名: '李小明', 商品标题: '天祥手表', 公历生日: '1985年2月2日' }
];
const names = (r) => r.outputs.map((o) => o.name).sort();

test('单独发：这一单自己一个文件，文件名开头写（单独发）再写学员名，不写特殊加急', async () => {
  const rows = two();
  const f = await sheet(NAME, rows);
  const [r] = await E.processFiles([f], { solos: { [NAME + '|' + rows[1].订单编号]: true } });
  assert.deepStrictEqual(names(r), ['天祥手表技术单 6.11.2026（1）.xlsx', '（单独发）李小明天祥手表技术单 6.11.2026（1）.xlsx']);
  const solo = r.outputs.find((o) => o.solo);
  assert.ok(solo && !solo.urgent && !solo.problem);
});

test('没按单独发：两单同一个文件', async () => {
  const [r] = await E.processFiles([await sheet(NAME, two())], {});
  assert.deepStrictEqual(names(r), ['天祥手表技术单 6.11.2026（2）.xlsx']);
});

for (const [note, urgent] of [['客户要求加急', true], ['急件', true], ['不用加急', false], ['不急', false], ['已付款', false]]) {
  test('订单状态备注「' + note + '」→ ' + (urgent ? '特殊加急' : '普通'), async () => {
    const rows = [{ 订单编号: no(), 使用人姓名: '王一一', 会员姓名: '王一一', 商品标题: '天祥手表', 公历生日: '1990年3月3日', 订单状态备注: note, 备注: '身体健康' }];
    const [r] = await E.processFiles([await sheet('天祥手表技术单 6.11.2026（1）.xlsx', rows)], {});
    assert.strictEqual(r.orders[0].urgent, urgent);
    assert.deepStrictEqual(names(r), [urgent ? '王一一天祥手表技术单（特殊加急）6.11.2026（1）.xlsx' : '天祥手表技术单 6.11.2026（1）.xlsx']);
  });
}

test('整个文件每单都单独发：两单加急原本合成一个，分开后每单一个、写学员名', async () => {
  const rows = two().map((r) => ({ ...r, 备注: '请加急' }));
  const f = await sheet(NAME, rows);
  const [merged] = await E.processFiles([f], {});
  assert.deepStrictEqual(names(merged), ['天祥手表技术单（特殊加急）6.11.2026（2）.xlsx']);
  const solos = Object.fromEntries(rows.map((r) => [NAME + '|' + r.订单编号, true]));
  const [split] = await E.processFiles([f], { solos });
  assert.deepStrictEqual(names(split), ['（单独发）李小明天祥手表技术单（特殊加急）6.11.2026（1）.xlsx', '（单独发）陈大文天祥手表技术单（特殊加急）6.11.2026（1）.xlsx']);
});

// 新生儿：备注写加急照旧留在新生儿文件；老板按了「加急」按钮才另开特殊加急文件（不写学员名）
const BABY = '名正言顺技术单 12.11.2026（2）.xlsx';
const babies = () => [
  { 订单编号: no(), 使用人姓名: '新生儿', 会员姓名: '林大同', 商品标题: '名正言顺命名', 公历生日: '', 备注: '预产期 20.12.2026，请加急' },
  { 订单编号: no(), 使用人姓名: '宝宝', 会员姓名: '王小明', 商品标题: '名正言顺命名', 公历生日: '' , 备注: '预产期 25.12.2026' }
];
test('新生儿备注写加急、没按按钮：两单都在新生儿文件，不写特殊加急', async () => {
  const [r] = await E.processFiles([await sheet(BABY, babies())], { date: '12.11.2026' });
  assert.ok(r.orders.every((o) => o.newborn));
  assert.ok(r.outputs.every((o) => o.newborn && !o.urgent), names(r).join(' / '));
  assert.strictEqual(r.outputs.length, 1);
});
test('新生儿按了加急：这一单另开新生儿特殊加急文件，不写学员名', async () => {
  const rows = babies();
  const [r] = await E.processFiles([await sheet(BABY, rows)], { date: '12.11.2026', urgents: { [BABY + '|' + rows[1].订单编号]: true } });
  const u = r.outputs.find((o) => o.urgent);
  assert.ok(u, names(r).join(' / '));
  assert.ok(u.newborn && u.orders === 1);
  assert.match(u.name, /^新生儿名正言顺(命名)?技术单（特殊加急）/);
  assert.ok(!/王小明|宝宝/.test(u.name));
  assert.ok(r.orders.find((o) => o.key === rows[1].订单编号).babyUrgent);
  assert.strictEqual(r.outputs.filter((o) => !o.urgent).length, 1);
});

// 单独发的新生儿：只有一位使用人，文件名写「姓氏 + 新生儿」（新名字姓氏那一栏）
test('单独发的新生儿：文件名开头写（单独发）再写姓氏和新生儿', async () => {
  const H2 = HEAD.concat(['新名字姓氏']);
  const rows = babies().map((r, i) => Object.assign(r, { 新名字姓氏: i ? '王' : '林' }));
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('技术单');
  ws.addRow(['技术单']); ws.addRow(H2);
  rows.forEach((r, i) => ws.addRow(H2.map((h) => (h === '序号' ? i + 1 : r[h] ?? ''))));
  const f = { name: BABY, buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
  const [r] = await E.processFiles([f], { date: '12.11.2026', solos: { [BABY + '|' + rows[1].订单编号]: true } });
  const s = r.outputs.find((o) => o.solo);
  assert.ok(s, names(r).join(' / '));
  assert.match(s.name, /^（单独发）王新生儿名正言顺(命名)?技术单/);
  assert.ok(r.outputs.filter((o) => !o.solo).every((o) => /^新生儿/.test(o.name)), names(r).join(' / '));
});

// 英文备注里的 express（表达）/ rush（no rush = 不急）不是加急；urgent / asap 才算
test('英文备注写 express / no rush 不算加急，写 urgent 才算', async () => {
  const rows = two();
  rows[0].备注 = 'He is a loving father who loves to express gratitude every day. No rush.';
  rows[1].备注 = 'Please process urgent';
  const [r] = await E.processFiles([await sheet(NAME, rows)], { date: '6.11.2026' });
  const u = (i) => r.orders.find((o) => o.key === rows[i].订单编号).urgent;
  assert.strictEqual(u(0), false);
  assert.strictEqual(u(1), true);
});

// 备注开头的日期是「哪天改了什么」的记录，不是要几时交：只标红，不加急
for (const note of ['2026-12-3，更改母亲的名称为王小华（已故）', '12月3日 修改父亲名字', '2026.12.3 已补充出生时间']) {
  test('备注「' + note + '」：记录日期，只标红不加急', async () => {
    const NAME2 = '天祥手表技术单 3.12.2026（1）.xlsx';
    const f = await sheet(NAME2, [{ 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 公历生日: '1980年1月1日', 备注: note }]);
    const [r] = await E.processFiles([f], { date: '3.12.2026' });
    assert.ok(!r.orders[0].urgent, r.orders[0].flags.map((x) => x.text).join(' / '));
    assert.ok(r.orders[0].flags.some((x) => x.kind === 'date'), '要提醒有日期');
  });
}
test('备注「12月10日前要」：只有日期、没写加急 → 只标红，不加急', async () => {
  const f = await sheet('天祥手表技术单 3.12.2026（1）.xlsx', [{ 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 公历生日: '1980年1月1日', 备注: '12月10日前要' }]);
  const [r] = await E.processFiles([f], { date: '3.12.2026' });
  assert.ok(!r.orders[0].urgent);
  assert.ok(r.orders[0].flags.some((x) => x.kind === 'date'), '日期照样提醒、标红');
});
for (const note of ['12月10日已经要了', '12月8日更新进度后要']) {
  test('备注「' + note + '」：只有日期、没写加急 → 不加急', async () => {
    const f = await sheet('天祥手表技术单 3.12.2026（1）.xlsx', [{ 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 公历生日: '1980年1月1日', 备注: note }]);
    const [r] = await E.processFiles([f], { date: '3.12.2026' });
    assert.ok(!r.orders[0].urgent, r.orders[0].flags.map((x) => x.text).join(' / '));
  });
}

// 「改」字不一定紧接在日期后面：同一句里有改资料的字，也是记录日期
for (const [note, urgent] of [
  ['2026-12-3 母亲名称改为王小华（已故）', false],
  ['12月3日，客户要求把父亲名字更改为陈大明', false],
  ['2026.12.3 帮客户补充了出生地', false],
  ['12月3日前要，名字改为陈大文', false],
  ['12月10日 母亲名称改为王小华', false],
  ['12月10日前要', false],
  ['12月10日前要，请加急', true]
]) {
  test('备注「' + note + '」：' + (urgent ? '写了加急 → 加急' : '没写加急 → 不加急'), async () => {
    const f = await sheet('天祥手表技术单 3.12.2026（1）.xlsx', [{ 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 公历生日: '1980年1月1日', 备注: note }]);
    const [r] = await E.processFiles([f], { date: '3.12.2026' });
    assert.strictEqual(!!r.orders[0].urgent, urgent, r.orders[0].flags.map((x) => x.text).join(' / '));
  });
}
test('「2026-12-3 母亲名称改为…」：提醒写成改资料的记录日期', async () => {
  const f = await sheet('天祥手表技术单 3.12.2026（1）.xlsx', [{ 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 公历生日: '1980年1月1日', 备注: '2026-12-3 母亲名称改为王小华（已故）' }]);
  const [r] = await E.processFiles([f], { date: '3.12.2026' });
  assert.ok(r.orders[0].flags.some((x) => /改了资料的记录/.test(x.text)), r.orders[0].flags.map((x) => x.text).join(' / '));
});

// 加急的同义词：学员要急着拿到，就算加急；说不急的不算
for (const [note, urgent] of [
  ['客户在催单', true], ['客户很着急，想早点拿到', true], ['麻烦马上安排', true], ['请第一时间寄出', true],
  ['明天要用', true], ['这几天要带出国', true], ['时间紧，来不及了', true], ['请提前寄', true],
  ['不急，慢慢来', false], ['不用加急', false], ['不赶时间', false],
  ['希望身体健康，早日康复', false], ['做事不要那么着急，心平气和', false], ['12月10日前要', false]
]) {
  test('备注「' + note + '」→ ' + (urgent ? '加急' : '不加急'), async () => {
    const f = await sheet('天祥手表技术单 3.12.2026（1）.xlsx', [{ 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 公历生日: '1980年1月1日', 备注: note }]);
    const [r] = await E.processFiles([f], { date: '3.12.2026' });
    assert.strictEqual(!!r.orders[0].urgent, urgent, r.orders[0].flags.map((x) => x.text).join(' / '));
  });
}
// 祝福语里的「马上 / 立刻 / 今天要 / 来不及 …」不算加急；换个说法的「不急」也不算
for (const [note, urgent] of [
  ['马上发财，马上好运', false], ['立刻好起来，赶紧结婚', false], ['希望明天要更好，今天要开心', false], ['今天发财，明天发大财', false],
  ['来不及说的感谢', false], ['时间紧张的工作，希望顺利', false], ['第一时间想到家人', false], ['早点出人头地，提前做好准备', false],
  ['不是很着急', false], ['不太急', false], ['没那么急', false],
  ['马上寄', true], ['立刻发货', true], ['赶紧处理', true], ['早点寄出', true], ['明天就要拿到', true], ['怕来不及', true], ['时间很紧', true], ['等不急了', true]
]) {
  test('备注「' + note + '」→ ' + (urgent ? '加急' : '不加急'), async () => {
    const f = await sheet('天祥手表技术单 3.12.2026（1）.xlsx', [{ 订单编号: no(), 使用人姓名: '陈大文', 会员姓名: '陈大文', 商品标题: '天祥手表', 公历生日: '1980年1月1日', 备注: note }]);
    const [r] = await E.processFiles([f], { date: '3.12.2026' });
    assert.strictEqual(!!r.orders[0].urgent, urgent, r.orders[0].flags.map((x) => x.text).join(' / '));
  });
}
