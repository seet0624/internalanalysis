// 通知服务中心 · 订单列表：读后台导出的「订单列表」，照服务中心编号分开，写成邮件和 WhatsApp。
// 只做整理，不碰网络。文件里的身份证、银行卡、地址、电话都不读。浏览器和 node（handbook/notice/test.js）共用
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../orders/orders.js'));
  else root.Overdue = factory(root.Orders);
})(this, function (Orders) {
  var s = function (v) { return v == null ? '' : String(v).replace(/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069]+/g, ' ').trim(); };   // 换行、看不见的字符也变空格：名字里带换行不能多写出一单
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

  var d = function (n) { return n + (n === 1 ? ' day' : ' days'); };
  // 一个中心的全部订单，超期最久的在最上面。b：WhatsApp 用 *粗体*
  function list(c, b) {
    var t = function (x) { return b ? x.replace(/\*/g, '') : x; };
    return c.orders.map(function (o, i) {
      return (i + 1) + '. Order No.: ' + (b ? '*' + t(o.no) + '*' : o.no) + '\n   Name: ' + t(o.name) + '\n   Tool: ' + t(o.tool) + '\n   Finance approved: ' + o.date + ' (' + d(o.days) + ' ago)\n   Overdue: ' + (b ? '*' + d(o.over) + '*' : d(o.over));
    }).join('\n\n');
  }

  // 邮件的格式：[Order List]、[Order Count] 每个中心自己填
  var SUBJECT = 'Reminder: [Order Count] Overdue Order(s) Not Yet Submitted';
  var BODY = 'Dear [Service Center Name],\n\nThis is HQ Customer Service. Our records show that the following [Order Count] order(s) have been approved by Finance but have not yet been submitted in the system:\n\n[Order List]\n\n' +
    'Please verify the order details with the student, then click "Submit Order" under "Order Records" in the system as soon as possible. Orders that have not been submitted cannot be reviewed.\n\n' +
    'If you have already submitted these orders, please disregard this email. Should you have any questions, feel free to contact us.\n\nThank you.\n\nBest regards,\nHQ Customer Service\ncsshuyi5796@gmail.com';
  function values(c) { return { 'Order Count': String(c.orders.length), 'Order List': list(c) }; }

  // WhatsApp：一个中心一条，订单全放在一起
  function whatsapp(c) {
    return '*Reminder: Overdue Orders Not Yet Submitted*\n\nDear ' + (c.name && c.name !== c.code ? c.name + ' (' + c.code + ')' : c.code).replace(/\*/g, '') + ',\n\nThe following ' + c.orders.length + ' order(s) have been approved by Finance but have not yet been submitted in the system:\n\n' + list(c, true) +
      '\n\nPlease check the details with the student, then click "Submit Order" under "Order Records" as soon as possible.\n\nIf you have already submitted, please ignore this message. Thank you!\n\nHQ Customer Service';
  }
  // 下载的文件：照中心编号排，每个中心一段，中间有分隔线
  function whatsappFile(centers, today) {
    return '\ufeff' + ('WhatsApp 超期提醒 ' + today + '，共 ' + centers.length + ' 个服务中心。每段分隔线下面就是一条信息，整段复制发出去。\n\n' + centers.map(function (c, i) {
      return '==================== ' + (i + 1) + '/' + centers.length + '  ' + c.code + '  ' + c.name + '（' + c.orders.length + ' 单）====================\n\n' + whatsapp(c);
    }).join('\n\n\n') + '\n').replace(/\n/g, '\r\n');
  }

  return { GRACE: GRACE, slim: slim, read: read, values: values, whatsapp: whatsapp, whatsappFile: whatsappFile, SUBJECT: SUBJECT, BODY: BODY };
});
