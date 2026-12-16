// 邮件工单的纯逻辑（页面和 node handbook/mail/test.js 共用）
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Mail = factory();
})(this, function () {
  var CENTER = 'Service Center Name';   // 选了服务中心就自动填
  var RE = /\[([^\[\]\n]{1,40})\]/g;

  // 模板里要填的格子（[Student Name] 这种），照出现顺序、不重复；服务中心名称自动填，除非 askCenter（那个中心没有名字）
  function fields(tpl, askCenter) {
    var seen = {}, out = [];
    [tpl.subject, tpl.body].join('\n').replace(RE, function (_, k) {
      k = k.trim();
      if ((askCenter || k !== CENTER) && !seen[k]) { seen[k] = 1; out.push(k); }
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

  // 信里的服务中心称呼：「名称 (编号)」，同一个邮箱管好几个编号时对方才分得出来。
  // 名称就是编号（名单上没有名字）就回传空字串：不自动填，让客服自己填称呼，不会寄出「Dear A191314」
  function centerText(c) {
    if (!c) return '';
    var name = String(c.name || '').trim(), code = String(c.code || '').trim();
    if (!name || name.toUpperCase() === code.toUpperCase()) return '';
    return code ? name + ' (' + code + ')' : name;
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

  return { CENTER: CENTER, centerText: centerText, fields: fields, fill: fill, missing: missing, STATUS: STATUS, OUT: OUT, ago: ago };
});
