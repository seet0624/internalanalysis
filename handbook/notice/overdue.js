// 通知服务中心 · 订单列表：读后台导出的「订单列表」，照服务中心编号分开，写成邮件和 WhatsApp。
// 只做整理，不碰网络。文件里的身份证、银行卡、地址、电话都不读。浏览器和 node（handbook/notice/test.js）共用
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../orders/orders.js'));
  else root.Overdue = factory(root.Orders);
})(this, function (Orders) {
  var s = function (v) { return v == null ? '' : String(v).trim(); };
  var GRACE = 7;   // 后台自己的「提交订单超期」就是 7 天后才开始算（但它从下单日算，不准）
  var NEED = ['订单编号', '会员姓名', '服务中心编号', '商品标题', '财务审核时间'];

  function headRow(rows) {
    for (var i = 0; i < Math.min((rows || []).length, 10); i++) {
      var h = (rows[i] || []).map(s);
      if (h.indexOf('订单编号') >= 0 && h.indexOf('服务中心编号') >= 0) return i;
    }
    return -1;
  }

  // rows：一列一个阵列；today：'2026-12-08'。天数一律从财务审核那天算，不看文件里的「提交订单超期」
  function read(rows, today, grace) {
    var hi = headRow(rows);
    if (hi < 0) throw new Error('找不到「订单编号」「服务中心编号」这两栏。请确认是后台导出的「订单列表」。');
    var head = rows[hi].map(s), miss = NEED.filter(function (n) { return head.indexOf(n) < 0; });
    if (miss.length) throw new Error('文件里少了这几栏：' + miss.join('、') + '。请重新从后台导出「订单列表」。');
    var g = grace == null ? GRACE : grace, map = Object.create(null), out = { centers: [], late: 0, notYet: 0, noDate: [], noCode: [] };
    rows.slice(hi + 1).forEach(function (r) {
      var at = function (n) { var j = head.indexOf(n); return j < 0 ? '' : s((r || [])[j]); };
      var no = at('订单编号'); if (!no) return;
      var code = at('服务中心编号').toUpperCase(), name = at('会员姓名'), who = at('客户姓名'), days = Orders.overdueDays(at('财务审核时间'), today);
      if (!code) { out.noCode.push(no); return; }
      if (days == null) { out.noDate.push(no + '（' + code + '）'); return; }
      if (days <= g) { out.notYet++; return; }
      if (!map[code]) out.centers.push(map[code] = { code: code, name: at('服务中心名称'), orders: [] });
      var qty = Number(at('购买数量'));
      map[code].orders.push({ no: no, name: name + (who && who !== name ? '（' + who + '）' : ''), tool: at('商品标题') + (qty > 1 ? ' × ' + qty : ''),
        date: at('财务审核时间').slice(0, 10).replace(/[\/.]/g, '-'), days: days, over: days - g });
      out.late++;
    });
    out.centers.forEach(function (c) { c.orders.sort(function (a, b) { return b.days - a.days; }); });
    out.centers.sort(function (a, b) { return a.code.localeCompare(b.code); });
    return out;
  }

  var d = function (n) { return n + (n === 1 ? ' day' : ' days'); };
  // 一个中心的全部订单，超期最久的在最上面。b：WhatsApp 用 *粗体*
  function list(c, b) {
    return c.orders.map(function (o, i) {
      return (i + 1) + '. Order No.: ' + (b ? '*' + o.no + '*' : o.no) + '\n   Name: ' + o.name + '\n   Tool: ' + o.tool + '\n   Finance approved: ' + o.date + ' (' + d(o.days) + ' ago)\n   Overdue: ' + (b ? '*' + d(o.over) + '*' : d(o.over));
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
    return '*Reminder: Overdue Orders Not Yet Submitted*\n\nDear ' + (c.name && c.name !== c.code ? c.name + ' (' + c.code + ')' : c.code) + ',\n\nThe following ' + c.orders.length + ' order(s) have been approved by Finance but have not yet been submitted in the system:\n\n' + list(c, true) +
      '\n\nPlease check the details with the student, then click "Submit Order" under "Order Records" as soon as possible.\n\nIf you have already submitted, please ignore this message. Thank you!\n\nHQ Customer Service';
  }
  // 下载的文件：照中心编号排，每个中心一段，中间有分隔线
  function whatsappFile(centers, today) {
    return '\ufeff' + ('WhatsApp 超期提醒 ' + today + '，共 ' + centers.length + ' 个服务中心。每段分隔线下面就是一条信息，整段复制发出去。\n\n' + centers.map(function (c, i) {
      return '==================== ' + (i + 1) + '/' + centers.length + '  ' + c.code + '  ' + c.name + '（' + c.orders.length + ' 单）====================\n\n' + whatsapp(c);
    }).join('\n\n\n') + '\n').replace(/\n/g, '\r\n');
  }

  return { GRACE: GRACE, headRow: headRow, read: read, values: values, whatsapp: whatsapp, whatsappFile: whatsappFile, SUBJECT: SUBJECT, BODY: BODY };
});
