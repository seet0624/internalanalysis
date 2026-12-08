// 订购单提醒：把后台导出的「学员订购单列表」按服务中心（团）分开，拿掉「序号」。
// 只做整理，不碰网络；页面（index.html）再用 ExcelJS 写成每个服务中心一个 Excel、打包 zip。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Orders = factory();
})(this, function () {
  var s = function (v) { return v == null ? '' : String(v).trim(); };

  // 从「创建时间」到整理日期（today，'2026-12-08'）过了几天；看不懂就回 null
  function overdueDays(text, today) {
    var m = s(text).match(/(20\d\d)[-\/.年](\d{1,2})[-\/.月](\d{1,2})/), t = s(today).match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (!m || !t) return null;
    var d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
    if (d.getUTCMonth() !== m[2] - 1 || d.getUTCDate() !== +m[3]) return null;   // 像 2026-13-40 这种不算
    return Math.max(0, Math.round((Date.UTC(+t[1], t[2] - 1, +t[3]) - d) / 864e5));
  }

  // 超期分级：3 天内一般、4–7 天橘色（warn）、超过 7 天红色（bad）
  function level(days) { return days == null ? '' : days > 7 ? 'bad' : days > 3 ? 'warn' : ''; }

  // rows：sheet_to_json(ws, { header: 1, defval: '' }) 的结果（一列一个阵列）；today：整理日期 '2026-12-08'
  function group(rows, today) {
    rows = rows || [];
    var hi = -1;
    for (var i = 0; i < Math.min(rows.length, 10) && hi < 0; i++) {
      if ((rows[i] || []).some(function (c) { return s(c).indexOf('服务中心') === 0; })) hi = i;
    }
    if (hi < 0) throw new Error('找不到「服务中心（团）」这一栏。请确认上传的是后台导出的「学员订购单列表」。');
    var head = rows[hi].map(s);
    var ci = head.findIndex(function (c) { return c.indexOf('服务中心') === 0; });
    var ai = head.indexOf('是否新增工具');
    var ti = head.indexOf('创建时间');
    // 一个文件只有一个服务中心：「序号」「服务中心（团）」「是否新增工具」（留下来的都是「否」）不放
    var keep = [];
    head.forEach(function (c, j) { if (c && c !== '序号' && j !== ci && j !== ai) keep.push(j); });

    var map = Object.create(null), list = [], added = 0, total = 0;
    rows.slice(hi + 1).forEach(function (r) {
      r = r || [];
      if (!r.some(function (c) { return s(c); })) return;          // 空白列
      if (ai >= 0 && s(r[ai]) === '是') { added++; return; }       // 已经新增的不用提醒
      total++;
      var raw = s(r[ci]), m = raw.match(/^(.*?)\s*[\/／]\s*([A-Za-z]+\d+)\s*$/);
      var code = m ? m[2].toUpperCase() : '', name = m ? m[1].trim() : raw;
      var key = code || '?' + name;
      if (!map[key]) list.push(map[key] = { code: code, name: name, items: [] });
      map[key].items.push({ days: ti >= 0 ? overdueDays(r[ti], today) : null, cells: keep.map(function (j) { return s(r[j]); }) });
    });
    // 每个服务中心里：超期最久的排最上面，没有日期的排最后
    var noDate = 0, maxAll = null;
    list.forEach(function (c) {
      c.items.sort(function (a, b) { return (b.days == null ? -1 : b.days) - (a.days == null ? -1 : a.days); });
      c.rows = c.items.map(function (x) { return x.cells; });
      c.days = c.items.map(function (x) { if (x.days == null) noDate++; return x.days; });
      c.maxDays = c.days[0] == null ? null : c.days[0];
      if (c.maxDays != null && (maxAll == null || c.maxDays > maxAll)) maxAll = c.maxDays;
      delete c.items;
    });
    // 有编号的照编号排；没有编号的放最后，提醒客服自己看
    list.sort(function (a, b) { return (a.code ? 0 : 1) - (b.code ? 0 : 1) || (a.code + a.name).localeCompare(b.code + b.name); });
    return { cols: keep.map(function (j) { return head[j]; }), centers: list, total: total, added: added, noDate: noDate, maxDays: maxAll, hasDate: ti >= 0 };
  }

  // 文件名：编号_服务中心_未新增订单_日期.xlsx（Windows 不能用的字元换成空白）
  function fileName(c, date) {
    var base = (c.code || '无编号') + '_' + (c.name || '没有服务中心') + '_未新增订单_' + date;
    return base.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.xlsx';
  }

  function notice(c) {
    return '⚠ 提醒：以下 ' + c.rows.length + ' 位学员的订购单已经上传，但服务中心还没在后台新增订单。请尽快到后台新增订单，谢谢！';
  }

  // 服务中心在后台怎么新增：照海外手册「服务中心培训 · 学员订购单列表」（cshandbook 章节 sb-form）。后台改了这里要一起改
  function steps() {
    return [
      '登入后台 →「学员管理」→「学员订购单列表」',
      '找「工具状态」是「未创建」的订单，点「查看」核对缴款记录（转账记录）和产品订购表',
      '按「下载文件为 PDF」',
      '点「新增工具」，选「本人购买」或「他人代购」，按「下一步」',
      '照常填写工具信息，之后的流程跟平常报单一样'
    ];
  }

  // SheetJS 用 General 格式把 12 位以上的数字写成「6.01235E+11」，电话、订单号会坏掉：改回原本的数字
  // 日期格（Excel 存成数字）一律写成 2026-12-08 13:16，超期天数才算得出来
  function fixNumbers(ws, X) {
    Object.keys(ws || {}).forEach(function (k) {
      var c = ws[k];
      if (k[0] === '!' || !c || c.t !== 'n') return;
      if (X && c.z && X.SSF.is_date(c.z)) c.w = X.SSF.format(c.v % 1 ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd', c.v);   // 只有日期就不写 00:00
      else if (/e[+-]/i.test(c.w || '')) c.w = String(c.v);
    });
    return ws;
  }

  // 找第一个有「服务中心」表头的工作表；都没有就回 null
  function pickSheet(wb, X) {
    var names = (wb && wb.SheetNames) || [];
    for (var i = 0; i < names.length; i++) {
      var ws = wb.Sheets[names[i]];
      var rows = X.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false }).slice(0, 10);
      if (rows.some(function (r) { return (r || []).some(function (c) { return s(c).indexOf('服务中心') === 0; }); })) return ws;
    }
    return null;
  }

  return { group: group, fileName: fileName, notice: notice, fixNumbers: fixNumbers, pickSheet: pickSheet, overdueDays: overdueDays, level: level, steps: steps };
});
