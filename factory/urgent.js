/* 工厂单加急：外加工单据 → 每个工作表、海外 / 国内各一份「特殊加急」工厂单。
 * 备注一律写「加急」（红字）、填审核人和制单日期、序列重新编号；表格样式和合并格子照原本的。
 * 文件名：[使用人（只有一位时）]工具名称工厂单（特殊加急）YYYY-MM-DD（单数）[H].xlsx（H = 海外：订单编号 A 或 D 开头）
 * 浏览器和 node 测试共用（测试只用假资料）。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../tech/review-engine.js'));
  else root.FactoryUrgent = factory(root.ReviewEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  var RED = 'FFFF0000';

  function text(v) {
    if (v == null) return '';
    if (typeof v === 'object' && !(v instanceof Date)) {
      if (v.richText) return v.richText.map(function (t) { return t.text; }).join('').trim();
      if (v.text != null) return String(v.text).trim();
      if (v.result != null) return String(v.result).trim();
      return '';
    }
    return String(v).replace(/\s+/g, ' ').trim();
  }
  function isOverseas(order) { return /^[AD]/i.test(text(order)); }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function safe(s) { return text(s).replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '').replace(/^[.\s]+|[.\s]+$/g, ''); }   // 文件名：去掉 Windows 不收的字、头尾的点和空格

  // 表头那一行：同时有「订单编号」和「备注」（不是「订单状态备注」）
  function findHeader(ws) {
    for (var r = 1; r <= Math.min(ws.rowCount, 12); r++) {
      var cols = {};
      ws.getRow(r).eachCell(function (c, col) {
        var t = text(c.value);
        if (t === '订单编号') cols.order = col;
        else if (t === '备注') cols.note = col;
        else if (t === '使用人姓名') cols.person = col;
        else if (t === '商品名称') cols.tool = col;
        else if (t === '序列' || t === '序号') cols.seq = col;
      });
      if (cols.order && cols.note) { cols.row = r; return cols; }
    }
    return null;
  }
  // 资料行：表头下面到「生产编号 / 审核人」那一行之前，有订单编号或使用人的才算
  function dataRows(ws, h) {
    var rows = [], skipped = [];
    for (var r = h.row + 1; r <= ws.rowCount; r++) {
      var row = ws.getRow(r), line = [];
      row.eachCell(function (c) { line.push(text(c.value)); });
      if (line.some(function (t) { return /^(生产编号|审核人|签收人|制单日期)/.test(t); })) break;
      var order = text(row.getCell(h.order).value), person = h.person ? text(row.getCell(h.person).value) : '';
      if (order || person) rows.push({ r: r, order: order, person: person, tool: h.tool ? text(row.getCell(h.tool).value) : '' });
      else if (line.some(Boolean)) skipped.push(r);
    }
    rows.skipped = skipped;
    return rows;
  }
  // 「审核人：」「制单日期：」后面那一格（标签合并了几格就跳过几格）
  function valueCellAfter(ws, label, from) {
    var hit = null;
    ws.eachRow(function (row, r) { if (r >= from) row.eachCell(function (c, col) { if (!hit && text(c.value).replace(/[:：\s]/g, '') === label) hit = { r: r, col: col }; }); });
    if (!hit) return null;
    var end = hit.col;
    (ws.model.merges || []).forEach(function (ref) {
      var m = ref.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
      if (m && +m[2] === hit.r && ws.getColumn(m[1]).number === hit.col) end = ws.getColumn(m[3]).number;
    });
    return ws.getRow(hit.r).getCell(end + 1);
  }
  function mostCommon(list) {
    var n = {}, best = '', top = 0;
    list.forEach(function (x) { if (x && (n[x] = (n[x] || 0) + 1) > top) { top = n[x]; best = x; } });
    return best;
  }
  function toolOf(ws, rows, say) {
    var title = safe(text(ws.getRow(1).getCell(1).value).replace(/生产表$/, ''));
    var name = safe(mostCommon(rows.map(function (x) { return x.tool; }))) || safe(ws.name.replace(/[（(]\d+[）)]\s*$/, '')) || title;
    // 套餐送的赠品（X1 鲟鱼肽健康套餐 - 赠品（数字幸福手链））：只写赠品的工具名称，不写套餐
    if (/套餐|赠品/.test(name)) {
      var m = name.match(/赠品[^（(]*[（(]([^（）()]+)[）)]/), gift = m && !/^\d+$/.test(m[1].trim()) ? safe(m[1]) : '';
      name = gift || (title && !/套餐/.test(title) ? title : name);
    }
    if (!name) say('工作表「' + ws.name + '」找不到工具名称，文件名里没有工具，请自己改');
    else if (/套餐/.test(name)) say('工作表「' + ws.name + '」找不到赠品的工具名称，文件名还写着「' + name + '」，请自己改');
    return name;
  }
  function fileName(tool, persons, date, count, overseas) {
    var who = persons.length === 1 ? safe(persons[0]) : '';
    return who + tool + '工厂单（特殊加急）' + date + '（' + count + '）' + (overseas ? 'H' : '') + '.xlsx';
  }

  // 同名的第 k 份：「（第k份）」放在「工厂单」前面，不会被看成单数，H 也还是在最后
  function dupName(name, k) { return name.replace('工厂单（特殊加急）', '（第' + k + '份）工厂单（特殊加急）'); }

  // file = { name, buffer }；opts = { reviewer: '审核人', today: Date }
  // → { outputs: [{ name, buffer, sheet, count, overseas }], problems: [文字] }
  async function processFile(file, opts) {
    opts = opts || {};
    var today = opts.today || new Date(), date = ymd(today), reviewer = text(opts.reviewer);
    var first = await E._load(file.buffer), outputs = [], problems = [], used = {};
    var say = function (m) { if (problems.indexOf(m) < 0) problems.push(m); };   // 海外、国内两份同一个问题只说一次
    if (!reviewer) say('没有填审核人，工厂单上的审核人是空的');
    for (var i = 0; i < first.worksheets.length; i++) {
      var ws0 = first.worksheets[i], h0 = findHeader(ws0);
      if (!h0) { if (ws0.rowCount) say('工作表「' + ws0.name + '」找不到「订单编号」「备注」这两栏，没有处理'); continue; }
      var all = dataRows(ws0, h0);
      if (!all.length) { say('工作表「' + ws0.name + '」没有订单'); continue; }
      var lo = all[0].r, hi = all[all.length - 1].r;
      var mergedIn = (ws0.model.merges || []).filter(function (ref) { var m = ref.match(/(\d+):[A-Z]+(\d+)$/); return m && +m[2] >= lo && +m[1] <= hi; });
      if (mergedIn.length) { say('工作表「' + ws0.name + '」资料行里有合并的格子（' + mergedIn.join('、') + '），没有处理，请拆开再放进来'); continue; }
      all.skipped.filter(function (r) { return r > lo && r < hi; }).forEach(function (r) { say('工作表「' + ws0.name + '」第 ' + r + ' 行没有订单编号也没有使用人，没有放进工厂单'); });
      all.filter(function (x) { return !x.order; }).forEach(function (x) { say('工作表「' + ws0.name + '」第 ' + x.r + ' 行没有订单编号，当国内处理'); });
      var groups = [all.filter(function (x) { return isOverseas(x.order); }), all.filter(function (x) { return !isOverseas(x.order); })];
      for (var g = 0; g < 2; g++) {
        var keep = groups[g]; if (!keep.length) continue;
        var overseas = g === 0;
        // 每份都从原本的文件重新读一次：只留这个工作表、这几单
        var wb = await E._load(file.buffer), ws = wb.worksheets[i], h = findHeader(ws);
        wb.worksheets.slice().forEach(function (o) { if (o !== ws) wb.removeWorksheet(o.id); });
        var range = { first: all[0].r, last: all[all.length - 1].r };
        E._keepRows(ws, range, keep.map(function (x) { return x.r; }), h.seq, keep.map(function (x, k) { return k + 1; }));
        for (var k = 0; k < keep.length; k++) {
          var c = ws.getRow(range.first + k).getCell(h.note);
          c.value = '加急';
          c.font = Object.assign({}, c.font || {}, { color: { argb: RED } });
        }
        // 只写进空格子：标签后面已经有别的字（例如紧接着「签收人：」）就不盖掉，列出来请人手填
        var rc = valueCellAfter(ws, '审核人', h.row + 1), dc = valueCellAfter(ws, '制单日期', h.row + 1);
        var why = function (label, c) { return '工作表「' + ws0.name + '」' + (c ? '「' + label + '」后面原本写了「' + text(c.value) + '」，没有改' : '找不到「' + label + '：」，请自己填'); };
        if (reviewer) { if (rc && !text(rc.value)) rc.value = reviewer; else say(why('审核人', rc)); }
        if (dc && !text(dc.value)) { dc.value = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())); dc.numFmt = 'yyyy/m/d'; }
        else say(why('制单日期', dc));
        if (/[（(]\d+[）)]$/.test(ws.name)) ws.name = ws.name.replace(/[（(]\d+[）)]$/, '（' + keep.length + '）');
        var persons = keep.map(function (x) { return x.person; }).filter(function (p, j, a) { return p && a.indexOf(p) === j; });
        var name = fileName(toolOf(ws0, keep, say), persons, date, keep.length, overseas);
        var base = name, k = 1; while (used[name]) name = dupName(base, ++k); used[name] = 1;
        outputs.push({ name: name, buffer: await wb.xlsx.writeBuffer(), sheet: ws0.name, count: keep.length, overseas: overseas });
      }
    }
    return { outputs: outputs, problems: problems };
  }

  return { processFile: processFile, fileName: fileName, dupName: dupName, isOverseas: isOverseas };
});
