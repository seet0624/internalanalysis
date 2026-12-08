// 订购单提醒：把后台导出的「学员订购单列表」按服务中心（团）分开，拿掉「序号」。
// 只做整理，不碰网络；页面（index.html）再用 ExcelJS 写成每个服务中心一个 Excel、打包 zip。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Orders = factory();
})(this, function () {
  var s = function (v) { return v == null ? '' : String(v).trim(); };

  // rows：sheet_to_json(ws, { header: 1, defval: '' }) 的结果（一列一个阵列）
  function group(rows) {
    rows = rows || [];
    var hi = -1;
    for (var i = 0; i < Math.min(rows.length, 10) && hi < 0; i++) {
      if ((rows[i] || []).some(function (c) { return s(c).indexOf('服务中心') === 0; })) hi = i;
    }
    if (hi < 0) throw new Error('找不到「服务中心（团）」这一栏。请确认上传的是后台导出的「学员订购单列表」。');
    var head = rows[hi].map(s);
    var ci = head.findIndex(function (c) { return c.indexOf('服务中心') === 0; });
    var ai = head.indexOf('是否新增工具');
    var keep = [];
    head.forEach(function (c, j) { if (c && c !== '序号') keep.push(j); });

    var map = Object.create(null), list = [], added = 0, total = 0;
    rows.slice(hi + 1).forEach(function (r) {
      r = r || [];
      if (!r.some(function (c) { return s(c); })) return;          // 空白列
      if (ai >= 0 && s(r[ai]) === '是') { added++; return; }       // 已经新增的不用提醒
      total++;
      var raw = s(r[ci]), m = raw.match(/^(.*?)\s*[\/／]\s*([A-Za-z]+\d+)\s*$/);
      var code = m ? m[2].toUpperCase() : '', name = m ? m[1].trim() : raw;
      var key = code || '?' + name;
      if (!map[key]) list.push(map[key] = { code: code, name: name, rows: [] });
      map[key].rows.push(keep.map(function (j) { return s(r[j]); }));
    });
    // 有编号的照编号排；没有编号的放最后，提醒客服自己看
    list.sort(function (a, b) { return (a.code ? 0 : 1) - (b.code ? 0 : 1) || (a.code + a.name).localeCompare(b.code + b.name); });
    return { cols: keep.map(function (j) { return head[j]; }), centers: list, total: total, added: added };
  }

  // 文件名：编号_服务中心_未新增订单_日期.xlsx（Windows 不能用的字元换成空白）
  function fileName(c, date) {
    var base = (c.code || '无编号') + '_' + (c.name || '没有服务中心') + '_未新增订单_' + date;
    return base.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + '.xlsx';
  }

  function notice(c) {
    return '⚠ 提醒：以下 ' + c.rows.length + ' 位学员的订购单已经上传，但服务中心还没在后台新增订单。请尽快到后台新增订单，谢谢！';
  }

  // SheetJS 用 General 格式把 12 位以上的数字写成「6.01235E+11」，电话、订单号会坏掉：改回原本的数字
  function fixNumbers(ws) {
    Object.keys(ws || {}).forEach(function (k) {
      var c = ws[k];
      if (k[0] !== '!' && c && c.t === 'n' && /e[+-]/i.test(c.w || '')) c.w = String(c.v);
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

  return { group: group, fileName: fileName, notice: notice, fixNumbers: fixNumbers, pickSheet: pickSheet };
});
