// 通知服务中心 · 订单列表：读后台导出的「订单列表」，照服务中心编号分开，写成邮件和 WhatsApp。
// 只做整理，不碰网络。文件里的身份证、银行卡、地址、电话都不读。浏览器和 node（handbook/notice/test.js）共用
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../orders/orders.js'));
  else root.Overdue = factory(root.Orders);
})(this, function (Orders) {
  var s = function (v) { return v == null ? '' : String(v).replace(/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufffe\uffff]+/g, ' ').trim(); };   // 换行、看不见的字符也变空格：名字里带换行不能多写出一单
  var GRACE = 7;   // 后台自己的「提交订单超期」就是 7 天后才开始算（但它从下单日算，不准）
  var NEED = ['订单编号', '会员姓名', '服务中心编号', '商品标题', '财务审核时间'], KEEP = NEED.concat('客户姓名', '服务中心名称', '购买数量', '订单状态');
  var CLOSED = /^(已提交|已完成|已?取消|已?作废|已?退款)$/;   // 整个字样一样才算：「未提交」「取消驳回」照常提醒

  function headRow(rows) {
    for (var i = 0; i < Math.min((rows || []).length, 10); i++) {
      var h = (rows[i] || []).map(s);
      if (h.indexOf('订单编号') >= 0 && h.indexOf('服务中心编号') >= 0) return i;
    }
    return -1;
  }

  // sheets：每个工作表 { name, text: 文字的列, raw: 原值的列 }。合成一份，只留用得到的栏（身份证、银行卡、地址、电话在这里就丢掉）
  // 后台的文件第一张是全部订单，后面几张是分类：后面的只补前面没有的单；没读的表记在 skipped，页面要讲
  function slim(sheets) {
    var out = [KEEP], err = '', seen = Object.create(null), blank = Object.create(null), found = false;
    out.skipped = [];
    sheets.forEach(function (sh) {
      var hi = headRow(sh.text), skip = function () { if (sh.text.some(function (r) { return (r || []).some(s); })) out.skipped.push(sh.name || ''); }; if (hi < 0) return skip();
      var head = sh.text[hi].map(s), miss = NEED.filter(function (n) { return head.indexOf(n) < 0; }), own = [], rows = Object.create(null);
      if (miss.length) { err = err || '文件里少了这几栏：' + miss.join('、') + '。请重新从后台导出「订单列表」。'; return skip(); }
      found = true;
      var no = head.indexOf('订单编号');
      sh.text.slice(hi + 1).forEach(function (r, i) {
        var v = ((sh.raw || [])[hi + 1 + i] || [])[no];
        if (typeof v === 'number' && Math.abs(v) >= 1e15) throw new Error('订单编号在文件里存成了数字，后面几位已经不准。请重新从后台导出，不要先用 Excel 另存。');
        var x = KEEP.map(function (n) { var j = head.indexOf(n); return j < 0 ? '' : s((r || [])[j]); }), key = JSON.stringify(x), one = x[0] + '|' + x[KEEP.indexOf('商品标题')];   // 同一单可以有几个工具
        if (!x.join('') || (x[0] ? seen[one] || rows[key] : blank[key])) return;   // 空行、前面的表已有、完全一样的行
        if (x[0]) { rows[key] = 1; own.push(one); } else blank[key] = 1;
        out.push(x);
      });
      own.forEach(function (n) { seen[n] = 1; });
    });
    if (!found) throw new Error(err || '找不到「订单编号」「服务中心编号」这两栏。请确认是后台导出的「订单列表」。');
    return out;
  }

  // rows：slim() 的结果；today：'2026-12-08'。天数一律从财务审核那天算，不看文件里的「提交订单超期」
  function read(rows, today, grace) {
    var g = grace == null ? GRACE : grace, map = Object.create(null), out = { centers: [], late: 0, notYet: 0, noDate: [], odd: [], noCode: [], closed: [], noNo: 0, skipped: rows.skipped || [] };
    rows.slice(1).forEach(function (r) {
      var at = function (n) { return r[KEEP.indexOf(n)]; };
      var no = at('订单编号'); if (!no) { if (at('服务中心编号') || at('会员姓名') || at('商品标题')) out.noNo++; return; }
      var code = at('服务中心编号').toUpperCase(), name = at('会员姓名'), who = at('客户姓名'), when = at('财务审核时间'), days = Orders.overdueDays(when, today);
      if (CLOSED.test(at('订单状态'))) { out.closed.push(no); return; }
      if (!code) { out.noCode.push(no); return; }
      if (!when) { out.noDate.push(no + '（' + code + '）'); return; }
      var m = when.match(/(\d{4})\D(\d{1,2})\D(\d{1,2})/), date = m ? m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2) : '';
      if (days == null || date > today) { out.odd.push(no + '（' + code + '，写着 ' + when + '）'); return; }   // 认不得，或打成以后的日期
      if (days <= g) { out.notYet++; return; }
      if (!map[code]) out.centers.push(map[code] = { code: code, name: at('服务中心名称'), orders: [] });
      var qty = Number(at('购买数量'));
      map[code].orders.push({ no: no, name: name + (who && who !== name ? '（' + who + '）' : ''), tool: at('商品标题') + (qty > 1 ? ' × ' + qty : ''), date: date, days: days, over: days - g });
      out.late++;
    });
    out.centers.forEach(function (c) { c.orders.sort(function (a, b) { return b.days - a.days; }); });
    out.centers.sort(function (a, b) { return a.code.localeCompare(b.code); });
    return out;
  }

  // ---- 文字：英文、中文各一份 ----
  var d = function (n) { return n + (n === 1 ? ' day' : ' days'); };
  var L = {
    en: { no: 'Order No.: ', name: 'Name: ', tool: 'Tool: ', fin: 'Finance approved: ', ago: function (n) { return ' (' + d(n) + ' ago)'; }, over: 'Overdue: ', days: d,
      sheet: 'Overdue Orders', cols: ['Order No.', 'Name', 'Tool', 'Finance Approved', 'Days Since Approval', 'Overdue Days'] },
    zh: { no: '订单编号：', name: '姓名：', tool: '工具：', fin: '财务审核：', ago: function (n) { return '（' + n + ' 天前）'; }, over: '超期：', days: function (n) { return n + ' 天'; },
      sheet: '未提交订单', cols: ['订单编号', '姓名', '工具', '财务审核日', '审核后天数', '超期天数'] }
  };
  // 一个中心的全部订单，超期最久的在最上面。b：WhatsApp 用 *粗体*
  function list(c, b, lang) {
    var t = function (x) { return b ? x.replace(/\*/g, '') : x; }, B = function (x) { return b ? '*' + t(x) + '*' : x; }, w = L[lang] || L.en;
    return c.orders.map(function (o, i) {
      return (i + 1) + '. ' + w.no + B(o.no) + '\n   ' + w.name + t(o.name) + '\n   ' + w.tool + t(o.tool) + '\n   ' + w.fin + o.date + w.ago(o.days) + '\n   ' + w.over + B(w.days(o.over));
    }).join('\n\n');
  }

  // 原本的模版。「设置」里可以改，改过的存在云端（mail_templates 的 overdue_mail、overdue_wa）；读不到云端、按「恢复原本」用这里的
  // [Service Center Name]、[Order Count]、[Order List] 每个中心自己填
  var KEYS = ['Service Center Name', 'Order Count', 'Order List'];
  var TPL = {
    overdue_mail: {
      subject: 'Reminder: [Order Count] Overdue Order(s) Not Yet Submitted',
      body: 'Dear [Service Center Name],\n\nThis is HQ Customer Service. Our records show that the following [Order Count] order(s) have been approved by Finance but have not yet been submitted in the system:\n\n[Order List]\n\n' +
        'Please verify the order details with the student, then click "Submit Order" under "Order Records" in the system as soon as possible. Orders that have not been submitted cannot be reviewed.\n\n' +
        'If you have already submitted these orders, please disregard this email. Should you have any questions, feel free to contact us.\n\nThank you.\n\nBest regards,\nHQ Customer Service',
      subject_zh: '提醒：有 [Order Count] 张订单还没提交',
      body_zh: '[Service Center Name] 您好：\n\n这里是总部客服部。以下 [Order Count] 张订单财务已经审核通过，但还没有在系统里提交：\n\n[Order List]\n\n' +
        '请跟学员核对订单内容，确认无误后，尽快到后台「订单记录」点「提交订单」。没有提交的订单，总部没办法审核。\n\n' +
        '如果您已经提交，请不用理会这封邮件。有任何问题，欢迎跟我们联系。\n\n谢谢！\n\n总部客服部'
    },
    overdue_wa: {
      subject: '', subject_zh: '',
      body: '*Reminder: Overdue Orders Not Yet Submitted*\n\nDear [Service Center Name],\n\nThe following [Order Count] order(s) have been approved by Finance but have not yet been submitted in the system:\n\n[Order List]' +
        '\n\nPlease check the details with the student, then click "Submit Order" under "Order Records" as soon as possible.\n\nIf you have already submitted, please ignore this message. Thank you!\n\nHQ Customer Service',
      body_zh: '*提醒：有订单还没提交*\n\n[Service Center Name] 您好：\n\n以下 [Order Count] 张订单财务已经审核通过，但还没有在系统里提交：\n\n[Order List]' +
        '\n\n请跟学员核对内容，确认无误后，尽快到后台「订单记录」点「提交订单」。\n\n如果已经提交，请不用理会这条信息。谢谢！\n\n总部客服部'
    }
  };
  function values(c, lang) { return { 'Order Count': String(c.orders.length), 'Order List': list(c, false, lang) }; }
  // 存之前检查一份模版（两种语言一起）；没问题回空字串
  function check(kind, x) {
    var bad = [];
    [['英文版', x.subject, x.body], ['中文版', x.subject_zh, x.body_zh]].forEach(function (v) {
      if (!TPL[kind] && v[0] === '中文版' && !String((v[1] || '') + (v[2] || '')).trim()) return;   // 平常的格式可以只有英文
      if (!String(v[2] || '').trim()) { bad.push(v[0] + '的内容是空的。'); return; }
      if (kind !== 'overdue_wa' && !String(v[1] || '').trim()) bad.push(v[0] + '的主旨是空的。');
      if (!TPL[kind]) return;   // 平常的格式可以有别的格子，寄的时候自己填
      if (!/\[\s*Order List\s*\]/.test(v[2])) bad.push(v[0] + '少了 [Order List]，对方会看不到是哪几单。');
      var odd = []; (v[1] + '\n' + v[2]).replace(/\[([^\[\]\n]+)\]/g, function (all, k) { if (KEYS.indexOf(k.trim()) < 0 && odd.indexOf(all) < 0) odd.push(all); return all; });
      if (odd.length) bad.push(v[0] + '的 ' + odd.join('、') + ' 系统不会填，请改成一般的字。');
    });
    return bad.join('\n');
  }

  // WhatsApp：一个中心一条，订单全放在一起。tpl：设置里改过的内容，没给就用原本的
  function whatsapp(c, lang, tpl) {
    var v = { 'Service Center Name': (c.name && c.name !== c.code ? c.name + ' (' + c.code + ')' : c.code).replace(/\*/g, ''), 'Order Count': String(c.orders.length), 'Order List': list(c, true, lang) };
    return (tpl || TPL.overdue_wa[lang === 'zh' ? 'body_zh' : 'body']).replace(/\[([^\[\]\n]+)\]/g, function (all, k) { k = k.trim(); return KEYS.indexOf(k) < 0 ? all : v[k]; });
  }
  // ---- Excel ----
  // sheets：[{ name, cols: [[栏名, 宽度]], rows }]。订单编号一律存成文字，长编号才不会变样；字就是字，不会被当成公式
  function xlsx(ExcelJS, sheets) {
    var wb = new ExcelJS.Workbook();
    sheets.forEach(function (sh) {
      var ws = wb.addWorksheet(sh.name, { views: [{ state: 'frozen', ySplit: 1 }] });
      ws.columns = sh.cols.map(function (c) { return { width: c[1] }; });
      var h = ws.addRow(sh.cols.map(function (c) { return c[0]; }));
      h.font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8F5C14' } }; h.alignment = { vertical: 'middle' };
      sh.rows.forEach(function (r) { ws.addRow(r).alignment = { vertical: 'top', wrapText: true }; });
    });
    return wb.xlsx.writeBuffer();
  }
  // 单独给一个中心的：只有他自己的单
  function centerBook(ExcelJS, orders, lang) {
    var w = L[lang] || L.en;
    return xlsx(ExcelJS, [{ name: w.sheet, cols: w.cols.map(function (t, i) { return [t, [24, 24, 44, 18, 20, 14][i]]; }),
      rows: orders.map(function (o) { return [o.no, o.name, o.tool, o.date, o.days, o.over]; }) }]);
  }
  // 全部中心的：第一张一个中心一条 WhatsApp，第二张一单一行
  function allBook(ExcelJS, centers, lang, tpl) {
    return xlsx(ExcelJS, [{ name: 'WhatsApp 信息', cols: [['服务中心编号', 15], ['服务中心名称', 26], ['超期单数', 10], ['最久超期（天）', 15], ['WhatsApp 信息', 80]],
      rows: centers.map(function (c) { var w = whatsapp(c, lang, tpl); return [c.code, c.name, c.orders.length, c.orders[0].over, w.length > 32767 ? '太长，Excel 一格放不下，请在页面上按「复制 WhatsApp」。' : w]; }) },
    { name: '超期订单', cols: [['服务中心编号', 15], ['服务中心名称', 26], ['订单编号', 24], ['姓名', 24], ['工具', 44], ['财务审核日', 14], ['审核后天数', 12], ['超期天数', 11]],
      rows: [].concat.apply([], centers.map(function (c) { return c.orders.map(function (o) { return [c.code, c.name, o.no, o.name, o.tool, o.date, o.days, o.over]; }); })) }]);
  }

  return { GRACE: GRACE, slim: slim, read: read, values: values, check: check, whatsapp: whatsapp, centerBook: centerBook, allBook: allBook, TPL: TPL, KEYS: KEYS };
});
