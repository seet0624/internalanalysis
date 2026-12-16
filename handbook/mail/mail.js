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

  // 内容改过以后换掉旧值（中心称呼、格子的值）：每一处都要是完整的字才换（"Li" 不会去换 "Limited" 里的 Li）；
  // 找不到、或有一处是别的字的一部分，就不换，回 ok:false 让页面提醒客服自己改
  function swap(texts, oldVal, newVal) {
    oldVal = String(oldVal || '');
    var n = 0, partial = false, w = /[A-Za-z0-9]/;
    if (oldVal) texts.forEach(function (t) {
      t = String(t);
      for (var i = t.indexOf(oldVal); i >= 0; i = t.indexOf(oldVal, i + oldVal.length)) {
        n++;
        var before = t.charAt(i - 1), after = t.charAt(i + oldVal.length);
        if ((w.test(oldVal.charAt(0)) && w.test(before)) || (w.test(oldVal.charAt(oldVal.length - 1)) && w.test(after))) partial = true;
      }
    });
    if (!n || partial) return { texts: texts, ok: false };
    return { texts: texts.map(function (t) { return String(t).split(oldVal).join(newVal); }), ok: true };
  }

  // 内文里出现的别的服务中心称呼（换中心时没换干净，寄出前挡下来）
  function otherCenters(text, centers, current) {
    var out = [];
    (centers || []).forEach(function (c) {
      var ct = centerText(c);
      if (c !== current && ct && ct !== centerText(current) && String(text).indexOf(ct) >= 0 && out.indexOf(ct) < 0) out.push(ct);
    });
    return out;
  }

  // 「通知服务中心」：同一份主旨、内文寄给几个中心，每封各自填称呼。有问题就放进 problems，页面挡下来不寄
  var MAX_CENTERS = 30;
  function noticeDrafts(subject, body, values, picked, all) {
    var problems = [], items = [], text = subject + '\n' + body;
    picked = picked || [];
    if (!picked.length) problems.push('请勾选要寄的服务中心。');
    if (picked.length > MAX_CENTERS) problems.push('一次最多寄 ' + MAX_CENTERS + ' 个服务中心（现在 ' + picked.length + ' 个）。');
    var needName = missing(text).indexOf(CENTER) >= 0;   // [ Service Center Name ] 有空白也算
    var noName = needName ? picked.filter(function (c) { return !centerText(c); }) : [];
    if (noName.length) problems.push('这些中心名单上没有名字，信里的称呼填不了，请拿掉：' + noName.map(function (c) { return c.code || c.name; }).join('、'));
    var left = missing(fill(text, values)).filter(function (k) { return k !== CENTER; });
    if (left.length) problems.push('还没填：' + left.join('、'));
    var others = picked.length ? otherCenters(text, all || picked, null) : [];
    if (others.length) problems.push('内文里写了服务中心的名字：' + others.join('、') + '。请改成 [' + CENTER + ']，每封会自己填。');
    if (problems.length) return { items: [], problems: problems };
    picked.forEach(function (c) {
      var v = Object.assign({}, values); v[CENTER] = centerText(c);
      items.push({ center_id: c.id, subject: fill(subject, v).trim(), body: fill(body, v).trim() });
    });
    return { items: items, problems: problems };
  }

  // 「通知服务中心」的附件：最多 5 个、合计 10 MB，空档和会执行程序的不收。没问题回空字串
  var MAX_FILES = 5, MAX_TOTAL = 10 * 1048576;
  function checkFiles(list) {
    var total = 0, bad = [];
    (list || []).forEach(function (f) { total += f.size; if (!f.size || risky(f.name)) bad.push(safeName(f.name)); });
    list = list || [];
    if (list.length > MAX_FILES) return '附件最多 ' + MAX_FILES + ' 个。';
    if (bad.length) return '这些档案不能寄（空的或会执行程序）：' + bad.join('、');
    if (total > MAX_TOTAL) return '附件合计最多 10 MB（现在 ' + size(total) + '）。';
    return '';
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

  // 附件档名：去掉控制字元和会把档名倒过来显示的方向字元（例：「invoice[RLO]fdp.exe」看起来像 .pdf），Windows 不能用的字元换成 _
  function safeName(name) {
    return String(name || '').replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_').trim() || 'file';
  }
  // 打开就会执行程序的档案（含有巨集的 Office），提醒客服先别打开
  var RISKY = /\.(exe|msi|bat|cmd|com|scr|pif|cpl|js|jse|vbs|vbe|wsf|wsh|hta|ps1|lnk|jar|apk|dll|reg|iso|img|vhdx?|html?|svg|chm|msc|url|iqy|one|xll|xlam|ppam|docm|xlsm|pptm|dotm|xltm)$/i;
  function risky(name) { return RISKY.test(safeName(name)); }

  // 看档案开头的几个位元组认出能在网页里看的档案（不信档名，也不信对方说的类型）。只有图片和 PDF 在网页里打开，其他一律下载
  function viewable(b) {
    function at(sig, from) { from = from || 0; for (var i = 0; i < sig.length; i++) if (b[from + i] !== sig[i]) return false; return true; }
    if (!b || b.length < 12) return null;
    if (at([0x25, 0x50, 0x44, 0x46, 0x2D])) return 'application/pdf';                    // %PDF-
    if (at([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'image/png';
    if (at([0xFF, 0xD8, 0xFF])) return 'image/jpeg';
    if (at([0x47, 0x49, 0x46, 0x38])) return 'image/gif';                                // GIF8
    if (at([0x52, 0x49, 0x46, 0x46]) && at([0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';   // RIFF....WEBP
    return null;
  }
  // 档名看起来是图片：打开工单时先抓下来当缩图（真的是不是图片，抓下来再用 viewable 认）
  function looksImage(name) { return /\.(jpe?g|png|gif|webp)$/i.test(safeName(name)); }

  return { noticeDrafts: noticeDrafts, checkFiles: checkFiles, MAX_CENTERS: MAX_CENTERS, CENTER: CENTER, safeName: safeName, risky: risky, viewable: viewable, looksImage: looksImage, size: size, centerText: centerText, swap: swap, otherCenters: otherCenters, fields: fields, fill: fill, missing: missing, STATUS: STATUS, OUT: OUT, ago: ago };
});
