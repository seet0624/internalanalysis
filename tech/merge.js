/* 合并技术单：几份同样表头的技术单 → 一份（总）表。格式（颜色、红字、合并格、栏宽、页脚）照原本的抄过去。
 * 浏览器（window.ExcelJS）和 node（require('exceljs')）共用；测试只用假资料。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(function () { return require('exceljs'); });
  else root.TechMerge = factory(function () { return root.ExcelJS; });
})(typeof self !== 'undefined' ? self : this, function (getExcelJS) {
  'use strict';

  function text(c) {
    var v = c && c.value;
    if (v == null) return '';
    if (typeof v === 'object') {
      if (v.richText) return v.richText.map(function (r) { return r.text; }).join('');
      if (v.text != null) return String(v.text);
      if (v.result != null) return String(v.result);
      if (v instanceof Date) return v.toISOString().slice(0, 10);
    }
    return String(v);
  }
  var isSlave = function (c) { return c.isMerged && c.master && c.master.address !== c.address; };

  // 一份技术单：表头那一列、资料列（订单编号有填的）、页脚（资料下面的列）
  function readSheet(ws, name) {
    var hr = 0, cols = {};
    for (var r = 1; r <= Math.min(ws.rowCount, 12) && !hr; r++) {
      var t = {}; ws.getRow(r).eachCell(function (c, col) { t[text(c).trim()] = col; });
      if (t['序号'] && t['订单编号']) { hr = r; cols = t; }
    }
    if (!hr) throw new Error('「' + name + '」找不到表头（序号 / 订单编号）');
    var rows = [], r2 = hr + 1;
    for (; r2 <= ws.rowCount && text(ws.getRow(r2).getCell(cols['订单编号'])).trim(); r2++) rows.push(r2);
    if (!rows.length) throw new Error('「' + name + '」表头下面没有订单');
    var foot = []; for (var f = r2; f <= ws.rowCount; f++) foot.push(f);
    var head = []; ws.getRow(hr).eachCell(function (c, col) { head[col] = text(c).trim(); });
    return { ws: ws, hr: hr, cols: cols, rows: rows, foot: foot, head: head.join('|'), merges: (ws.model.merges || []) };
  }

  function rc(addr) { var m = /^([A-Z]+)(\d+)$/.exec(addr); return { c: m[1], r: +m[2] }; }
  // 把 src 第 from 列抄到 out 第 to 列：值、样式、列高（合并格只抄左上那格的值）
  function copyRow(src, from, out, to) {
    var a = src.getRow(from), b = out.getRow(to);
    if (a.height) b.height = a.height;
    a.eachCell({ includeEmpty: true }, function (c, col) {
      var d = b.getCell(col);
      // 公式照算好的值抄（公式本身会指到别人的列）
      if (!isSlave(c)) d.value = c.value && typeof c.value === 'object' && (c.value.formula || c.value.sharedFormula) ? (c.value.result == null ? null : c.value.result) : c.value;
      if (c.style) d.style = JSON.parse(JSON.stringify(c.style));
    });
  }
  // 整个落在 from..to 列里面的合并格，搬到 out（往下移 shift 列）
  function copyMerges(sheet, from, to, out, shift) {
    sheet.merges.forEach(function (m) {
      var p = m.split(':'), a = rc(p[0]), b = rc(p[1] || p[0]);
      if (a.r >= from && b.r <= to) { try { out.mergeCells(a.c + (a.r + shift) + ':' + b.c + (b.r + shift)); } catch (e) { /* 重叠的合并格：保留先合的 */ } }
    });
  }

  // 档名里最常见的写法（日期、（二次命名）这类标签）
  function mostCommon(list) {
    var n = {}, best = null;
    list.forEach(function (x) { if (x) { n[x] = (n[x] || 0) + 1; if (best === null || n[x] > n[best]) best = x; } });
    return best;
  }
  var SKIP_TAG = /^(总|特殊加急|有问题|单独发|男款|女款|男女款|\d+)$/;
  function mergedName(names, count, label) {
    var dates = names.map(function (n) { return iso(fileDate(n)); });
    var tags = [];
    names.forEach(function (n) { (n.match(/[（(]([^（()）]+)[）)]/g) || []).forEach(function (t) { t = t.slice(1, -1).trim(); if (!SKIP_TAG.test(t)) tags.push(t); }); });
    var h = names.length && names.every(function (n) { return /H[\s_）)\]】]*\.xlsx$/i.test(n); });
    var day = mostCommon(dates) || '';
    return '（总）' + (label || mostCommon(tags) || '技术单') + (day ? ' ' + day : '') + '（' + count + '）' + (h ? 'H' : '') + '.xlsx';
  }

  // 3.12.2026 → 2026-12-03（国内档名的写法）
  function iso(dmy) { var p = String(dmy || '').split('.'); return p.length === 3 ? p[2] + '-' + ('0' + p[1]).slice(-2) + '-' + ('0' + p[0]).slice(-2) : ''; }
  // 几天合在一个 zip 名：同年同月写 2026-12-01020304；跨月就把日期用「、」接起来
  function dateSpan(dmys) {
    var d = dmys.filter(Boolean).map(iso).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort();
    if (!d.length) return '';
    var ym = d[0].slice(0, 8);
    return d.every(function (x) { return x.slice(0, 8) === ym; }) ? ym + d.map(function (x) { return x.slice(8); }).join('') : d.join('、');
  }
  // 一次丢进来的文件分类：二次命名（要合成总表）、名册（图）（照原样打包）、其他
  // 名正言顺的单（例如（特殊加急）的）也算二次命名；kinds = { 档名: 'rename' | 'roster' | 'other' } 是员工自己改的分类
  function kindOf(name) {
    if (/名册[（(]图[）)]/.test(name)) return 'roster';
    if (/\.xlsx$/i.test(name) && /二次命名|名正言顺/.test(name)) return 'rename';
    return 'other';
  }
  function classify(files, kinds) {
    var out = { rename: [], roster: [], other: [] };
    files.forEach(function (f) { out[(kinds && kinds[f.name]) || kindOf(f.name)].push(f); });
    return out;
  }
  function rosterZipName(files) { return '名册（图）' + dateSpan(files.map(function (f) { return fileDate(f.name); })) + '.zip'; }
  // 二次命名 zip 的日期用 & 接：2026-12-07&08&09&10；跨月就写完整日期 2026-11-30&2026-12-01
  function renameZipName(files) {
    var d = files.map(function (f) { return iso(fileDate(f.name)); }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).sort();
    var same = d.length && d.every(function (x) { return x.slice(0, 8) === d[0].slice(0, 8); });
    return '（总）二次命名' + (d.length ? ' ' + (same ? d[0].slice(0, 8) + d.map(function (x) { return x.slice(8); }).join('&') : d.join('&')) : '') + '.zip';
  }
  // 已经合成好的（总）表（例如前一天做的又丢进来）：不再合一次，照原样打包；人数是档名最后的（N）
  function isTotal(name) { return /^[（(]总[）)]/.test(name) && /二次命名|名正言顺/.test(name); }
  function totalCount(name) { var m = /(?:20\d{2}-\d{1,2}-\d{1,2}|\d{1,2}\.\d{1,2}\.20\d{2})\s*[（(](\d+)[）)]/.exec(name); return m ? +m[1] : null; }   // 只认日期后面紧接的（N），重复下载的 (1) 不算

  // 档名里的日期（2026-12-3、2026-12-03、3.12.2026 都算同一天）→ 3.12.2026；没有日期 → ''
  function fileDate(name) {
    var t = String(name || ''), m;
    var ok = function (d, mo, y) { return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? d + '.' + mo + '.' + y : ''; };
    if ((m = t.match(/(20\d{2})[-._年](\d{1,2})[-._月](\d{1,2})/))) return ok(+m[3], +m[2], m[1]);
    if ((m = t.match(/(?:^|\D)(\d{1,2})[.\-](\d{1,2})[.\-](20\d{2})(?!\d)/))) return ok(+m[1], +m[2], m[3]);
    return '';
  }
  // 同一天的放一组（照第一次出现的顺序），每组合成一份（总）表
  function groupByDate(files) {
    var out = [], at = {};
    files.forEach(function (f) { var d = fileDate(f.name); if (at[d] == null) { at[d] = out.length; out.push({ date: d, files: [] }); } out[at[d]].files.push(f); });
    return out;
  }
  // 特殊加急放最前面，再来国内、海外（H），其他照上传的顺序
  function order(files) {
    var rank = function (f) { return (/特殊加急/.test(f.name) ? 0 : 2) + (/H[\s_）)\]】]*\.xlsx$/i.test(f.name) ? 1 : 0); };
    return files.map(function (f, i) { return { f: f, i: i }; }).sort(function (a, b) { return rank(a.f) - rank(b.f) || a.i - b.i; }).map(function (x) { return x.f; });
  }

  // files = [{ name, buffer }]，照这个顺序合。回传 { name, buffer, count, notes }
  // opts.label：总表名字里的种类（二次命名）；不给就看档名里最常见的标签
  async function merge(files, opts) {
    if (!files || !files.length) throw new Error('没有文件可以合');   // 一份也做成（总）表（那天只有一位学员）
    var ExcelJS = getExcelJS(), sheets = [];
    for (var i = 0; i < files.length; i++) {
      var wb = new ExcelJS.Workbook(); await wb.xlsx.load(files[i].buffer);
      sheets.push(readSheet(wb.worksheets[0], files[i].name));
    }
    var base = sheets[0], notes = [];
    sheets.forEach(function (s, i) { if (s.head !== base.head) throw new Error('「' + files[i].name + '」的表头跟「' + files[0].name + '」不一样，不能合在一起'); });
    var ps = Object.assign({}, base.ws.pageSetup); delete ps.printArea;   // 打印范围是原本的列数，合并后会切掉后面的人
    var out = new ExcelJS.Workbook(), o = out.addWorksheet(base.ws.name, { views: base.ws.views, pageSetup: ps, properties: base.ws.properties });
    // 栏宽：每一栏用第一份有设定的
    var ncol = Math.max.apply(null, sheets.map(function (s) { return s.ws.columnCount; }));
    for (var c = 1; c <= ncol; c++) {
      for (var k = 0; k < sheets.length; k++) { var col = sheets[k].ws.getColumn(c); if (col.width) { o.getColumn(c).width = col.width; if (col.hidden) o.getColumn(c).hidden = true; break; } }
    }
    // 表头（第一份的）
    for (var r = 1; r <= base.hr; r++) copyRow(base.ws, r, o, r);
    copyMerges(base, 1, base.hr, o, 0);
    // 资料：一份一份接下去；序号重新排（同一单的几列同一个号）
    var at = base.hr + 1, seq = 0, seen = {};
    sheets.forEach(function (s, i) {
      var last = null;
      s.rows.forEach(function (r) {
        copyRow(s.ws, r, o, at);
        var no = text(s.ws.getRow(r).getCell(s.cols['订单编号'])).trim();
        if (no !== last) { seq++; last = no; if (seen[no] != null && seen[no] !== i) notes.push('订单 ' + no + ' 在「' + files[seen[no]].name + '」和「' + files[i].name + '」都有，合并后会出现两次'); seen[no] = i; }
        o.getRow(at).getCell(s.cols['序号']).value = seq;
        at++;
      });
      copyMerges(s, s.rows[0], s.rows[s.rows.length - 1], o, at - 1 - s.rows[s.rows.length - 1]);
    });
    // 页脚（第一份的，跟资料保持一样的间隔）
    if (base.foot.length) {
      var shift = at - base.foot[0];
      base.foot.forEach(function (r) { copyRow(base.ws, r, o, r + shift); });
      copyMerges(base, base.foot[0], base.foot[base.foot.length - 1], o, shift);
    }
    return { name: mergedName(files.map(function (f) { return f.name; }), seq, opts && opts.label), buffer: await out.xlsx.writeBuffer(), count: seq, notes: notes };
  }

  return { merge: merge, mergedName: mergedName, order: order, fileDate: fileDate, groupByDate: groupByDate, classify: classify, kindOf: kindOf, iso: iso, dateSpan: dateSpan, rosterZipName: rosterZipName, renameZipName: renameZipName, isTotal: isTotal, totalCount: totalCount };
});
