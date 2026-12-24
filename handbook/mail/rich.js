// 回信框的文字格式：可以粗体、换字体、调大小、放链接。寄出去的 HTML 只有下面名单里的标签，其他一律丢掉（云端 mail_html_ok 再查一次）
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Rich = make(); })(this, function () {
  'use strict';
  // 收信那边一定有的字体；第一个是选单上的名字
  var FONTS = [['黑体', 'Microsoft YaHei, PingFang SC, sans-serif'], ['宋体', 'SimSun, Songti SC, serif'], ['楷体', 'KaiTi, Kaiti SC, serif'], ['Arial', 'Arial, sans-serif'], ['Georgia', 'Georgia, serif'], ['Times New Roman', 'Times New Roman, serif'], ['Verdana', 'Verdana, sans-serif']];
  var SIZES = [['小', '12px'], ['标准', ''], ['大', '18px'], ['特大', '24px']];
  var COLORS = [['黑', '#1f1f1f'], ['红', '#b3261e'], ['蓝', '#1a5fb4'], ['绿', '#26734d'], ['金', '#8c6b24']];
  var EMOJI = '😊 🙂 😄 😉 🥰 🙏 👍 👏 🎉 🎁 💐 🌟 ✨ ❤️ 💪 🤝 👋 👌 ✅ ❌ ⚠️ ❗ ❓ ⏰ 📅 📌 📍 📎 📦 🚚 📞 📧 💬 📝 💳 🔍 🏮 🧧'.split(' ');
  var TAG = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's' }, BLOCK = /^(DIV|P|UL|OL|LI|BLOCKQUOTE|H[1-6]|TABLE|TR|PRE)$/;
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  // 只收 http、https、mailto；没写开头的帮他补 https://。不行回空字串
  function link(u) {
    u = String(u || '').trim(); if (!u) return '';
    if (/^[^\s@\/:]+@[^\s@\/:]+\.[a-z]{2,}$/i.test(u)) u = 'mailto:' + u; else if (!/^[a-z][a-z0-9+.-]*:/i.test(u) || /^[\w.-]+\.[a-z]{2,}:\d/i.test(u)) u = 'https://' + u;
    u = u.replace(/^[a-z]+:/i, function (x) { return x.toLowerCase(); });   // 云端的名单只认小写的 https:
    // 主机前面有 @ 的是假网址（https://好网站@坏网站/）；mailto 只收单纯的邮箱，不收 ?bcc=
    return /^(https?:\/\/[^\s"<>\/?#@]+\.[^\s"<>\/?#@]+([\/?#][^\s"<>]*)?|mailto:[^\s"<>@?&]+@[^\s"<>@?&]+)$/.test(u) ? u : '';
  }
  function hex(c) {
    c = String(c || '').trim().toLowerCase(); if (/^#[0-9a-f]{6}$/.test(c)) return c;
    var m = /^rgb\((\d+), ?(\d+), ?(\d+)\)$/.exec(c); return m ? '#' + [1, 2, 3].map(function (i) { return ('0' + Number(m[i]).toString(16)).slice(-2); }).join('') : '';
  }
  function font(f) { f = String(f || '').replace(/["']/g, '').toLowerCase().split(',')[0].trim(); var x = FONTS.filter(function (y) { return y[1].toLowerCase().split(',')[0] === f; })[0]; return x ? x[1] : ''; }
  function style(n) {
    var s = n.style || {}, out = [], c = hex(s.color || (n.getAttribute && n.getAttribute('color'))), f = font(s.fontFamily || (n.getAttribute && n.getAttribute('face')));
    if (f) out.push('font-family:' + f);
    if (s.fontSize === '14px' || SIZES.some(function (x) { return x[1] && x[1] === s.fontSize; }))   // 14px：大字里面又改回标准
      out.push('font-size:' + s.fontSize);
    if (COLORS.some(function (x) { return x[1] === c; })) out.push('color:' + c);
    return out.join(';');
  }
  function skip(n) { return n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|SVG|TITLE)$/i.test(n.tagName); }
  // 寄出去的 HTML
  function toHtml(root) {
    return Array.prototype.map.call(root.childNodes, function (n) {
      if (n.nodeType === 3) return esc(n.data.replace(/\u200b/g, '')).replace(/(^|\n) /g, '$1&nbsp;').replace(/  /g, ' &nbsp;').replace(/\r?\n/g, '<br>').replace(/\u00a0/g, '&nbsp;');
      if (skip(n)) return '';
      var t = n.tagName, x = toHtml(n), st = style(n);
      if (t === 'BR') return '<br>';
      if (/^(UL|OL|LI)$/.test(t)) { t = t.toLowerCase(); return '<' + t + '>' + x + '</' + t + '>'; }
      if (st && x) x = '<span style="' + st + '">' + x + '</span>';
      if (t === 'A') { var u = link(n.getAttribute('href')); return u && x ? '<a href="' + esc(u) + '">' + x + '</a>' : x; }
      if (TAG[t]) return x ? '<' + TAG[t] + '>' + x + '</' + TAG[t] + '>' : '';
      return BLOCK.test(t) ? '<div>' + (x || '<br>') + '</div>' : x;
    }).join('');
  }
  // 纯文字：没有格式的信、云端纪录、旧版寄信程序都用这份
  function toText(root) {
    var lines = [], cur = '', open = false;
    function end() { if (open) { lines.push(cur); cur = ''; open = false; } }
    function put(s) { if (s) { cur += s; open = true; } }
    (function walk(p) {
      Array.prototype.forEach.call(p.childNodes, function (n) {
        if (n.nodeType === 3) { n.data.replace(/\u200b/g, '').replace(/\u00a0/g, ' ').split(/\r?\n/).forEach(function (s, i) { if (i) { open = true; end(); } put(s); }); return; }
        if (skip(n)) return;
        if (n.tagName === 'BR') { open = true; end(); return; }
        var b = BLOCK.test(n.tagName); if (b) end();
        if (n.tagName === 'LI') put(p.tagName === 'OL' ? Array.prototype.filter.call(p.children, function (c) { return c.tagName === 'LI'; }).indexOf(n) + 1 + '. ' : '• ');
        walk(n);
        if (n.tagName === 'A') { var u = link(n.getAttribute('href')).replace(/^mailto:/, ''), t = n.textContent.trim(); if (u && t && u.replace(/^https?:\/\//, '').replace(/\/$/, '') !== t.replace(/^https?:\/\//, '').replace(/\/$/, '')) put('（' + u + '）'); }
        if (b) end();
      });
    })(root);
    end(); return lines.join('\n');
  }
  function rich(html) { return /<(b|i|u|s|ul|ol|a|span)[ >]/.test(html); }
  // 跟云端 mail_html_ok 同一条规则：名单里的标签拿掉以后，不能再有 < 或 >
  var OK = /<\/?(b|i|u|s|ul|ol|li|div|span|a)>|<br>|<span style="((font-family:[-a-zA-Z ,]+|font-size:(12|14|18|24)px|color:#[0-9a-f]{6});?)+">|<a href="(https?:\/\/|mailto:)[^"<>\s]*">/g;
  function safe(html) { return !/[<>]/.test(String(html).replace(OK, '')); }

  // 把一个 <div contenteditable> 变成回信框：el.value 照旧拿、放纯文字，el.html 拿、放有格式的
  function editor(el, bar) {
    var doc = el.ownerDocument, last = null, body = function () { return doc.getSelection(); };
    function mark() { el.classList.toggle('empty', !el.textContent && !el.querySelector('li,br+br')); }
    Object.defineProperty(el, 'value', { get: function () { return toText(el); }, set: function (v) {
      el.textContent = ''; last = null;
      if (v) String(v).split(/\r?\n/).forEach(function (s) { var d = doc.createElement('div'); if (s) d.textContent = s; else d.appendChild(doc.createElement('br')); el.appendChild(d); });
      mark();
    } });
    Object.defineProperty(el, 'html', { get: function () { return toHtml(el); }, set: function (v) { el.innerHTML = safe(v) ? v : ''; last = null; mark(); } });
    Object.defineProperty(el, 'placeholder', { get: function () { return el.dataset.ph || ''; }, set: function (v) { el.dataset.ph = v; el.setAttribute('aria-placeholder', v); } });
    doc.addEventListener('selectionchange', function () { var s = body(); if (s.rangeCount && el.contains(s.getRangeAt(0).commonAncestorContainer)) { last = s.getRangeAt(0).cloneRange(); state(); } });
    function back() { var s = body(); if (doc.activeElement === el && s.rangeCount && el.contains(s.getRangeAt(0).commonAncestorContainer)) return; el.focus(); if (last && el.contains(last.commonAncestorContainer)) { s.removeAllRanges(); s.addRange(last); } else { s.selectAllChildren(el); s.collapseToEnd(); } }
    function run(c, v) { back(); doc.execCommand('styleWithCSS', false, false); var n = /List$/.test(c) && body().isCollapsed ? after() : -1; doc.execCommand(c, false, v == null ? null : v); if (n >= 0) caret(n); mark(); state(); }
    // 做成清单后浏览器会把光标跳到最前面：记住光标后面还有几个字，做完放回去
    function after() { var r = body().getRangeAt(0).cloneRange(); r.selectNodeContents(el); r.setStart(body().anchorNode, body().anchorOffset); return r.toString().length; }
    function caret(n) {
      var w = doc.createTreeWalker(el, 4), a = [], x; while ((x = w.nextNode())) a.push(x);
      for (var i = a.length - 1; i >= 0; i--) { if (n <= a[i].length) { body().collapse(a[i], a[i].length - n); return; } n -= a[i].length; }
    }
    var want = '';
    // 浏览器只认 1–7 号：先标成 7 号，再换成真的大小。没选字就先选大小的，要等打了字才有标签，所以每次输入都看一次
    function size(px) { want = px || '14px'; run('fontSize', 7); el.dispatchEvent(new Event('input', { bubbles: true })); }
    function sized() {
      Array.prototype.forEach.call(el.querySelectorAll('font[size="7"]'), function (f) { f.removeAttribute('size'); Array.prototype.forEach.call(f.querySelectorAll('[style]'), function (x) { x.style.fontSize = ''; }); f.style.fontSize = want || '14px'; });
    }
    function state() { Array.prototype.forEach.call(bar.querySelectorAll('[data-c]'), function (b) { if (/^(bold|italic|underline|insert)/.test(b.dataset.c)) { var on = false; try { on = doc.queryCommandState(b.dataset.c); } catch (e) {} b.setAttribute('aria-pressed', String(on)); } }); }
    el.addEventListener('input', sized); el.addEventListener('input', mark);
    // 从别处复制来的只收文字，不带别人的字体、颜色和隐藏内容
    el.addEventListener('paste', function (e) { var t = e.clipboardData && e.clipboardData.getData('text/plain'); e.preventDefault(); if (t) doc.execCommand('insertText', false, t); mark(); });   // 只有图片、没有文字的也不收：外站的图会连出去，寄的时候又不见；截图由外面那层放进附件
    el.addEventListener('drop', function (e) { var d = e.dataTransfer; if (d && !d.files.length) { e.preventDefault(); back(); doc.execCommand('insertText', false, d.getData('text/plain')); mark(); } });
    mark();
    return { run: run, size: size, insert: function (t) { run('insertText', t); }, end: function () { if (doc.activeElement === el) caret(0); }, spot: function () { return last && last.cloneRange(); }, link: function (u, r0) {
      el.focus(); last = r0 || null; var s = body(); if (r0 && el.contains(r0.commonAncestorContainer)) { s.removeAllRanges(); s.addRange(r0); } else { s.selectAllChildren(el); s.collapseToEnd(); }   // 照打开视窗前选的地方放：视窗关掉后光标会跑掉
      if (s.isCollapsed) { var a = doc.createElement('a'); a.href = u; a.textContent = u.replace(/^(https?:\/\/|mailto:)/, ''); var r = s.getRangeAt(0); r.insertNode(a); var sp = doc.createTextNode('\u00a0'); a.after(sp); r.setStartAfter(sp); r.collapse(true); s.removeAllRanges(); s.addRange(r); last = r.cloneRange(); mark(); }
      else run('createLink', u);
    } };
  }
  return { FONTS: FONTS, SIZES: SIZES, COLORS: COLORS, EMOJI: EMOJI, link: link, toHtml: toHtml, toText: toText, rich: rich, safe: safe, editor: editor };
});
