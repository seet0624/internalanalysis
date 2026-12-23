// 检查员工自己做的技术单。只用假资料。
const test = require('node:test');
const assert = require('node:assert');
const ExcelJS = require('exceljs');
const E = require('../review-engine.js');

const HEAD = ['序号', '订单编号', '使用人姓名', '会员姓名', '商品标题', '公历生日', '订单状态备注', '备注'];
let seq = 0;
const no = () => '2611' + String(4000000000 + ++seq);
async function raw(name, rows) {
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('技术单');
  ws.addRow(['技术单']); ws.addRow(HEAD);
  rows.forEach((r, i) => ws.addRow(HEAD.map((h) => (h === '序号' ? i + 1 : r[h] ?? ''))));
  ws.addRow([]); ws.addRow(['审核人：']); ws.addRow(['制表时间：']); ws.addRow(['回传时间：']);
  return { name, buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}
const row = (person, extra) => Object.assign({ 订单编号: no(), 使用人姓名: person, 会员姓名: person, 商品标题: '天祥手表', 公历生日: '1980年1月1日' }, extra);
// what a staff member who did everything right hands in = the review page's own output
async function perfect(rows) {
  const [r] = await E.processFiles([await raw('天祥手表技术单 20.11.2026（2）.xlsx', rows)], { date: '20.11.2026', reviewer: '小美' });
  return r.outputs.map((o) => ({ name: o.name, buffer: Buffer.from(o.buffer) }));
}
async function edit(file, fn) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(file.buffer); fn(wb.worksheets[0]);
  return { name: file.name, buffer: Buffer.from(await wb.xlsx.writeBuffer()) };
}
const cellOf = (ws, head, person) => {
  let col, hit;
  ws.getRow(2).eachCell((c, i) => { if (String(c.value).trim() === head) col = i; });
  ws.eachRow((r) => { if (!hit && String(r.getCell(3).value) === person) hit = r.getCell(col); });
  return hit;
};

test('做得全对：没有错、没有红字差别、没有要确认', async () => {
  const files = await perfect([row('甲一', { 订单状态备注: '已付款' }), row('乙二')]);
  const res = await E.checkFiles(files, {});
  res.forEach((r) => { assert.deepStrictEqual(r.errors, [], r.errors.join(' / ')); assert.deepStrictEqual(r.red, []); assert.deepStrictEqual(r.confirms, []); });
});

test('该红的没红：列出哪一格', async () => {
  const [f] = await perfect([row('甲一', { 订单状态备注: '已付款' }), row('乙二')]);
  const bad = await edit(f, (ws) => { const c = cellOf(ws, '订单状态备注', '甲一'); c.font = Object.assign({}, c.font, { color: { argb: 'FF000000' } }); });
  const [r] = await E.checkFiles([bad], {});
  assert.deepStrictEqual(r.red.map((x) => [x.person, x.h, x.want]), [['甲一', '订单状态备注', true]]);
});

test('不该红的红了', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => { const c = cellOf(ws, '使用人姓名', '乙二'); c.font = { color: { argb: 'FFFF0000' } }; });
  const [r] = await E.checkFiles([bad], {});
  assert.deepStrictEqual(r.red.map((x) => [x.person, x.h, x.want]), [['乙二', '使用人姓名', false]]);
});

test('文件名单数不对：要说写了几、应该几', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const [r] = await E.checkFiles([{ name: '天祥手表技术单 20.11.2026（3）.xlsx', buffer: f.buffer }], {});
  assert.ok(r.errors.some((e) => /文件名的单数写（3），这份有（2）/.test(e)), r.errors.join(' / '));
});

test('文件名不是重点：日期写法不同、工具名少字、没空格都算对，只要有日期和单数', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  for (const name of ['天祥手表技术单2026-11-20（2）.xlsx', '天祥手表技术单 2026.11.20 (2).xlsx', '天祥手表 技术单_20-11-2026（2）.xlsx']) {
    const [r] = await E.checkFiles([{ name, buffer: f.buffer }], {});
    assert.deepStrictEqual(r.errors, [], name + '：' + r.errors.join(' / '));
    assert.deepStrictEqual(r.confirms, [], name + '：' + r.confirms.join(' / '));
  }
  // 工具名没写全：不算错，但放请确认
  const [r] = await E.checkFiles([{ name: '技术单_20-11-2026（2）.xlsx', buffer: f.buffer }], {});
  assert.deepStrictEqual(r.errors, [], r.errors.join(' / '));
  assert.ok(r.confirms.some((c) => /工具名「天祥手表」/.test(c)), r.confirms.join(' / '));
});

test('文件名没有日期、没有单数：要说', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const [r] = await E.checkFiles([{ name: '天祥手表技术单.xlsx', buffer: f.buffer }], {});
  assert.ok(r.errors.some((e) => /文件名没有日期/.test(e)), r.errors.join(' / '));
  assert.ok(r.errors.some((e) => /文件名没有单数/.test(e)), r.errors.join(' / '));
});

test('文件名的日期是上传那天、制表时间是审核那天：不算错也不用确认', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const [r] = await E.checkFiles([{ name: '天祥手表技术单 19.11.2026（2）.xlsx', buffer: f.buffer }], {});
  assert.deepStrictEqual(r.errors, [], r.errors.join(' / '));
  assert.deepStrictEqual(r.confirms, [], r.confirms.join(' / '));
});

test('海外的单文件名少了 H：要说；审核台自己加的「说明」工作表不算别的工作表', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const [r] = await E.checkFiles([{ name: f.name, buffer: f.buffer, overseas: true }], {});
  assert.ok(r.errors.some((e) => /要有 H/.test(e)), r.errors.join(' / '));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(f.buffer); wb.addWorksheet('说明').addRow(['同一家人的订单编号写在这里']);
  const [r2] = await E.checkFiles([{ name: f.name, buffer: Buffer.from(await wb.xlsx.writeBuffer()) }], {});
  assert.ok(!r2.errors.some((e) => /工作表/.test(e)) && !r2.confirms.some((c) => /工作表/.test(c)), r2.errors.concat(r2.confirms).join(' / '));
});

test('制表时间是 Excel 存的日期数字（46346 = 20.11.2026）：认得，不报看不懂', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => ws.eachRow((r) => r.eachCell((c) => {
    if (/^制表时间/.test(String(c.value || ''))) { c.value = '制表时间：'; r.getCell(c.col + 1).value = 46346; }
  })));
  const [r] = await E.checkFiles([bad], {});
  assert.deepStrictEqual(r.errors, [], r.errors.join(' / '));
});

test('还有别的工作表有资料：审核只看第一张，要说', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.load(f.buffer); wb.addWorksheet('第二批').addRow(['序号', '订单编号']).commit;
  wb.getWorksheet('第二批').addRow([1, no()]);
  const [r] = await E.checkFiles([{ name: f.name, buffer: Buffer.from(await wb.xlsx.writeBuffer()) }], {});
  assert.ok(r.errors.some((e) => /工作表「第二批」也有资料/.test(e)), r.errors.join(' / '));
});

test('有隐藏的行：放在请确认', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => ws.eachRow((r) => { if (String(r.getCell(3).value) === '乙二') r.hidden = true; }));
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.confirms.some((c) => /隐藏/.test(c)), r.confirms.join(' / '));
});

test('格子里是 Excel 错误值（#N/A）：要说', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => { cellOf(ws, '公历生日', '乙二').value = { error: '#N/A' }; });
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.errors.some((e) => /#N\/A/.test(e)), r.errors.join(' / '));
});

test('页脚回传时间写错、审核人没写', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => ws.eachRow((r) => r.eachCell((c) => {
    const t = String(c.value || '');
    if (/^回传时间/.test(t)) c.value = '回传时间：1.12.2026';
    if (/^审核人/.test(t)) r.eachCell((x) => { x.value = x === c ? '审核人：' : null; });
  })));
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.errors.some((e) => /回传时间应该是 30\.11\.2026/.test(e)), r.errors.join(' / '));
  assert.ok(r.errors.some((e) => /审核人没写/.test(e)), r.errors.join(' / '));
});

test('规则会加急，员工没加急：放在「请确认」，不算错', async () => {
  // the staff member left 甲一 (备注 asks for 加急) in the normal file with 乙二
  const both = await raw('天祥手表技术单 20.11.2026（2）.xlsx', [row('甲一', { 备注: '客户要求加急' }), row('乙二')]);
  const [r] = await E.checkFiles([both], { date: '20.11.2026' });
  assert.ok(r.confirms.some((c) => /甲一：规则会设特殊加急/.test(c)), r.confirms.join(' / '));
});

test('同一单交了两次（两个文件都有）', async () => {
  const a = row('甲一');
  const f1 = await raw('天祥手表技术单 20.11.2026（1）.xlsx', [a]);
  const f2 = await raw('天祥手表技术单 20.11.2026（2）.xlsx', [Object.assign({}, a), row('乙二')]);
  const res = await E.checkFiles([f1, f2], { date: '20.11.2026' });
  assert.ok(res[1].errors.some((e) => /交了两次/.test(e)), res[1].errors.join(' / '));
});

test('表头下面第一行是空的：不能显示「全对」', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => ws.spliceRows(3, 0, []));
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.errors.length, '应该报错');
});

test('中间有空行：空行下面的单要报出来', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => ws.spliceRows(4, 0, []));
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.errors.some((e) => /空行下面/.test(e)), r.errors.join(' / '));
});

test('zip 叫 …H.zip：里面的文件照样算海外，不乱报文件名', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const [r] = await E.checkFiles([{ name: f.name, buffer: f.buffer, overseas: false }], {});
  assert.deepStrictEqual(r.errors, [], r.errors.join(' / '));
});

test('新生儿名正言顺：回传时间是 +7 天，不算错', async () => {
  const raw2 = await raw('名正言顺技术单 20.11.2026（1）.xlsx', [row('新生儿', { 商品标题: '名正言顺命名', 公历生日: '', 备注: '预产期 20.12.2026' })]);
  const [r0] = await E.processFiles([raw2], { date: '20.11.2026', reviewer: '小美' });
  const files = r0.outputs.map((o) => ({ name: o.name, buffer: Buffer.from(o.buffer) }));
  assert.ok(/^新生儿/.test(files[0].name), files[0].name);
  const [r] = await E.checkFiles(files, {});
  assert.ok(!r.errors.some((e) => /回传时间/.test(e)), r.errors.join(' / '));
});

test('制表时间写 20/11/2026、红字用深红：都认得', async () => {
  const [f] = await perfect([row('甲一', { 订单状态备注: '已付款' }), row('乙二')]);
  const bad = await edit(f, (ws) => ws.eachRow((r) => r.eachCell((c) => {
    const t = String(c.value || '');
    if (/^制表时间/.test(t)) r.eachCell((x) => { x.value = x === c ? '制表时间：20/11/2026' : null; });
    if (t === '已付款') c.font = { color: { argb: 'FFC00000' } };
  })));
  const [r] = await E.checkFiles([bad], {});
  assert.deepStrictEqual(r.errors, [], r.errors.join(' / '));
  assert.deepStrictEqual(r.red, []);
});

test('男款 / 女款：天威要写（男款），别的工具多写了也要说', async () => {
  const [r0] = await E.processFiles([await raw('天威手表技术单 20.11.2026（1）.xlsx', [row('甲一', { 商品标题: '天威手表（男款）' })])], { date: '20.11.2026', reviewer: '小美' });
  const buf = Buffer.from(r0.outputs[0].buffer);
  const [ok] = await E.checkFiles([{ name: r0.outputs[0].name, buffer: buf }], {});
  assert.deepStrictEqual(ok.errors, [], ok.errors.join(' / '));
  const [miss] = await E.checkFiles([{ name: '天威手表技术单 20.11.2026（1）.xlsx', buffer: buf }], {});
  assert.ok(miss.errors.some((e) => /要写（男款）/.test(e)), miss.errors.join(' / '));
  const [wrong] = await E.checkFiles([{ name: '天威手表（女款）技术单 20.11.2026（1）.xlsx', buffer: buf }], {});
  assert.ok(wrong.errors.some((e) => /写了（女款），这份是（男款）/.test(e)), wrong.errors.join(' / '));
  const [r1] = await E.processFiles([await raw('天祥女款手表技术单 20.11.2026（1）.xlsx', [row('甲一', { 商品标题: '天祥女款手表' })])], { date: '20.11.2026', reviewer: '小美' });
  const [own] = await E.checkFiles([{ name: r1.outputs[0].name, buffer: Buffer.from(r1.outputs[0].buffer) }], {});
  assert.deepStrictEqual(own.errors, [], '工具名本身带女款：' + own.errors.join(' / '));
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const [extra] = await E.checkFiles([{ name: '天祥手表（女款）技术单 20.11.2026（2）.xlsx', buffer: f.buffer }], {});
  assert.ok(extra.errors.some((e) => /不要写（女款）/.test(e)), extra.errors.join(' / '));
});

test('订单编号被 Excel 改成数字 / 科学记号：要说（后几位会变 0）', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => { cellOf(ws, '订单编号', '甲一').value = 2.61140000000001e17; cellOf(ws, '订单编号', '乙二').value = '2.6114E+17'; });
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.errors.some((e) => /订单编号被 Excel 改成数字 \/ 科学记号：第 \d+ 行.*、第 \d+ 行「2\.6114E\+17」/.test(e)), r.errors.join(' / '));
});

test('使用人姓名、会员姓名都空：要说', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(f, (ws) => ws.eachRow((r) => { if (String(r.getCell(3).value) === '乙二') { r.getCell(3).value = null; r.getCell(4).value = null; } }));
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.errors.some((e) => /没有使用人姓名/.test(e)), r.errors.join(' / '));
});

test('制表时间比今天晚、或是一个多月前：放请确认', async () => {
  const [f] = await perfect([row('甲一'), row('乙二')]);   // 制表时间 20.11.2026
  const [late] = await E.checkFiles([f], { date: '19.11.2026' });
  assert.ok(late.confirms.some((c) => /比今天还晚/.test(c)), late.confirms.join(' / '));
  const [old] = await E.checkFiles([f], { date: '25.12.2026' });
  assert.ok(old.confirms.some((c) => /35 天前/.test(c)), old.confirms.join(' / '));
  const [same] = await E.checkFiles([f], { date: '21.11.2026' });
  assert.ok(!same.confirms.some((c) => /制表时间/.test(c)), same.confirms.join(' / '));
});

test('员工自己给整行涂了底色（家人颜色，不是审核台的颜色）：不当成「每格都要红」', async () => {
  const files = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(files[0], (ws) => {
    ws.eachRow((r) => { if (String(r.getCell(3).value) === '甲一') for (let i = 1; i <= HEAD.length; i++) r.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB4C6E7' } }; });
  });
  const [r] = await E.checkFiles([bad], {});
  assert.deepStrictEqual(r.red, [], JSON.stringify(r.red));
});

test('只有一格涂了底色（客人原本的标记）：照样要红', async () => {
  const files = await perfect([row('甲一'), row('乙二')]);
  const bad = await edit(files[0], (ws) => { cellOf(ws, '备注', '甲一').value = '要刻字'; cellOf(ws, '备注', '甲一').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } }; });
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.red.length >= 1);
});

test('整行底色、但有一格是别的颜色：主要颜色拿掉，那一格照样要红', async () => {
  const files = await perfect([row('甲一', { 备注: '要刻字' }), row('乙二')]);
  const bad = await edit(files[0], (ws) => {
    ws.eachRow((r) => { if (String(r.getCell(3).value) === '甲一') for (let i = 1; i <= HEAD.length; i++) r.getCell(i).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB4C6E7' } }; });
    cellOf(ws, '备注', '甲一').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
  });
  const [r] = await E.checkFiles([bad], {});
  assert.strictEqual(r.red.length, 1, JSON.stringify(r.red));
});

test('红字要写为什么', async () => {
  const [f] = await perfect([row('乙二', { 订单状态备注: '已付款' })]);
  const bad = await edit(f, (ws) => { const c = cellOf(ws, '订单状态备注', '乙二'); c.font = Object.assign({}, c.font, { color: { argb: 'FF000000' } }); });
  const [r] = await E.checkFiles([bad], {});
  assert.ok(r.red.length && /订单状态备注有内容/.test(r.red[0].why), JSON.stringify(r.red));
});

test('请确认的加急要写出是哪几个字', async () => {
  const [f] = await perfect([row('甲一', { 备注: '麻烦尽快' })]);
  const [r] = await E.checkFiles([{ name: f.name.replace(/[（(]特殊加急[）)]/, ''), buffer: f.buffer }], {});
  assert.ok(r.confirms.some((c) => /特殊加急（加急（尽快）/.test(c)), r.confirms.join(' / '));
});

test('同一个订单号有两个使用人：各算一单（单数要算 2）', async () => {
  const n = no();
  const files = await perfect([row('甲一', { 订单编号: n }), row('乙二', { 订单编号: n })]);
  assert.match(files[0].name, /（2）/);
  const [r] = await E.checkFiles(files, {});
  assert.strictEqual(r.orders, 2);
  assert.deepStrictEqual(r.errors, [], r.errors.join(' / '));
});

test('一单两个人：改第二个人的格子只改他那一行；第一行使用人空着不算两个人', async () => {
  const n = no();
  const file = await raw('天祥手表技术单 20.11.2026（2）.xlsx', [row('甲一', { 订单编号: n, 备注: '甲' }), row('乙二', { 订单编号: n, 备注: '乙' })]);
  const [r] = await E.processFiles([file], { date: '20.11.2026', edits: { [file.name + '|' + n + '（乙二）']: { 备注: '乙改' } } });
  const b = r.orders.find((o) => o.person === '乙二'), a = r.orders.find((o) => o.person === '甲一');
  assert.strictEqual(b.fields.find((f) => f.h === '备注').value, '乙改');
  assert.strictEqual(a.fields.find((f) => f.h === '备注').value, '甲');
  const m = no();
  const f2 = await raw('天祥手表技术单 20.11.2026（1）.xlsx', [row('', { 订单编号: m, 会员姓名: '丙三' }), row('丙三', { 订单编号: m })]);
  const [r2] = await E.processFiles([f2], { date: '20.11.2026' });
  assert.strictEqual(r2.orders.length, 1);
  const [c2] = await E.checkFiles(r2.outputs.map((o) => ({ name: o.name, buffer: Buffer.from(o.buffer) })), {});
  assert.strictEqual(c2.orders, 1);
});

// 待确认：子时要备注跟着红，但备注只是祝福 → 审核人选；员工红不红都不算错
test('待确认的备注：员工红了或没红都不算错，另外列出来', async () => {
  const H = ['序号', '订单编号', '使用人姓名', '会员姓名', '商品标题', '公历生日', '是否子时', '农历时辰', '备注'];
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('技术单');
  ws.addRow(['技术单']); ws.addRow(H);
  const r0 = row('甲一', { 是否子时: '是', 农历时辰: '23:30', 备注: '祝福语：身体健康' });
  ws.addRow(H.map((h) => (h === '序号' ? 1 : r0[h] ?? '')));
  ws.addRow([]); ws.addRow(['审核人：']); ws.addRow(['制表时间：']); ws.addRow(['回传时间：']);
  const [res] = await E.processFiles([{ name: '天祥手表技术单 20.11.2026（1）.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }], { date: '20.11.2026', reviewer: '小美' });
  assert.ok(res.orders[0].flags.some((f) => f.kind === 'pending'), '规则要有待确认');
  const f = { name: res.outputs[0].name, buffer: Buffer.from(res.outputs[0].buffer) };
  for (const red of [false, true]) {
    const file = red ? await edit(f, (w) => { const c = cellOf(w, '备注', '甲一'); c.font = Object.assign({}, c.font, { color: { argb: 'FFFF0000' } }); }) : f;
    const [r] = await E.checkFiles([file], {});
    assert.deepStrictEqual(r.red.filter((x) => x.h === '备注'), [], JSON.stringify(r.red));
    assert.deepStrictEqual(r.pending.map((x) => [x.person, x.h, x.red]), [['甲一', '备注', red]]);
  }
});

test('同一单两行：第一行备注只是祝福（待确认），第二行写子时出生（规则要红）→ 第二行没红照样算错', async () => {
  const H = ['序号', '订单编号', '使用人姓名', '会员姓名', '商品标题', '公历生日', '是否子时', '农历时辰', '备注'];
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('技术单');
  ws.addRow(['技术单']); ws.addRow(H);
  const r1 = row('甲一', { 是否子时: '是', 农历时辰: '23:30', 备注: '祝福语：身体健康' });
  const r2 = { ...r1, 备注: '子时出生' };
  [r1, r2].forEach((r, i) => ws.addRow(H.map((h) => (h === '序号' ? i + 1 : r[h] ?? ''))));
  ws.addRow([]); ws.addRow(['审核人：']); ws.addRow(['制表时间：']); ws.addRow(['回传时间：']);
  const [res] = await E.processFiles([{ name: '天祥手表技术单 20.11.2026（1）.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }], { date: '20.11.2026', reviewer: '小美' });
  assert.strictEqual(res.orders.length, 1);
  const f = await edit({ name: res.outputs[0].name, buffer: Buffer.from(res.outputs[0].buffer) }, (w) => {
    w.eachRow((rr) => rr.eachCell((c) => { if (c.value === '子时出生') c.font = Object.assign({}, c.font, { color: { argb: 'FF000000' } }); }));
  });
  const [r] = await E.checkFiles([f], {});
  assert.deepStrictEqual(r.red.filter((x) => x.h === '备注').map((x) => [x.row, x.want]), [[2, true]], JSON.stringify(r.red));
  assert.deepStrictEqual(r.pending.map((x) => x.row), [1]);
});

test('同一单两行：第一行备注写子时出生（要红），第二行只是祝福（待确认）→ 员工第二行红了不算错', async () => {
  const H = ['序号', '订单编号', '使用人姓名', '会员姓名', '商品标题', '公历生日', '是否子时', '农历时辰', '备注'];
  const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet('技术单');
  ws.addRow(['技术单']); ws.addRow(H);
  const r1 = row('甲一', { 是否子时: '是', 农历时辰: '23:30', 备注: '子时出生' });
  const r2 = { ...r1, 备注: '祝福语：身体健康' };
  [r1, r2].forEach((r, i) => ws.addRow(H.map((h) => (h === '序号' ? i + 1 : r[h] ?? ''))));
  ws.addRow([]); ws.addRow(['审核人：']); ws.addRow(['制表时间：']); ws.addRow(['回传时间：']);
  const [res] = await E.processFiles([{ name: '天祥手表技术单 20.11.2026（1）.xlsx', buffer: Buffer.from(await wb.xlsx.writeBuffer()) }], { date: '20.11.2026', reviewer: '小美' });
  const f0 = { name: res.outputs[0].name, buffer: Buffer.from(res.outputs[0].buffer) };
  for (const red of [false, true]) {
    const f = red ? await edit(f0, (w) => w.eachRow((rr) => rr.eachCell((c) => { if (c.value === '祝福语：身体健康') c.font = Object.assign({}, c.font, { color: { argb: 'FFFF0000' } }); }))) : f0;
    const [r] = await E.checkFiles([f], {});
    assert.deepStrictEqual(r.red.filter((x) => x.h === '备注'), [], JSON.stringify(r.red));
    assert.deepStrictEqual(r.pending.map((x) => [x.row, x.red]), [[2, red]]);
  }
});
