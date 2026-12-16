// 邮件工单的纯逻辑（页面和 node handbook/mail/test.js 共用）
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Mail = factory();
})(this, function () {
  var CENTER = 'Service Center Name';   // 选了服务中心就自动填
  var RE = /\[([^\[\]\n]{1,40})\]/g;

  // 模板里要填的格子（[Student Name] 这种），照出现顺序、不重复；服务中心名称不用填
  function fields(tpl) {
    var seen = {}, out = [];
    [tpl.subject, tpl.body].join('\n').replace(RE, function (_, k) {
      k = k.trim();
      if (k !== CENTER && !seen[k]) { seen[k] = 1; out.push(k); }
      return _;
    });
    return out;
  }

  // 把格子换成填的内容；没填的保留原样，寄出前会挡下来
  function fill(text, values) {
    return String(text).replace(RE, function (all, k) {
      var v = values[k.trim()];
      return v != null && String(v).trim() !== '' ? String(v).trim() : all;
    });
  }

  // 还没填的格子
  function missing(text) {
    var out = [];
    String(text).replace(RE, function (_, k) { if (out.indexOf(k.trim()) < 0) out.push(k.trim()); return _; });
    return out;
  }

  // 档案大小：「820 KB」「1.4 MB」
  function size(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1048576) return Math.round(n / 1024) + ' KB';
    return (n / 1048576).toFixed(1) + ' MB';
  }

  var STATUS = { 'new': '新的', doing: '处理中', done: '已解决' };
  var OUT = { queued: '排队中', sending: '寄出中', sent: '已寄出', failed: '没寄出' };

  // 「3 分钟前」这种；超过一天显示日期
  function ago(iso, now) {
    var t = Date.parse(iso); if (isNaN(t)) return '';
    var s = Math.max(0, Math.round(((now || Date.now()) - t) / 1000));
    if (s < 60) return '刚刚';
    if (s < 3600) return Math.floor(s / 60) + ' 分钟前';
    if (s < 86400) return Math.floor(s / 3600) + ' 小时前';
    var d = new Date(t), p = function (x) { return (x < 10 ? '0' : '') + x; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  return { CENTER: CENTER, size: size, fields: fields, fill: fill, missing: missing, STATUS: STATUS, OUT: OUT, ago: ago };
});
