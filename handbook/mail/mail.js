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

  // 回信模版：[Student Name]／[学员姓名] 换成来信人的名字；没有名字就留着，寄出前挡下来
  var STUDENT = ['Student Name', '学员姓名'];
  function replyFill(body, t) {
    var v = {}, n = String((t && t.counterpart_name) || '').trim();
    STUDENT.forEach(function (k) { v[k] = n; });
    return fill(body, v);
  }
  // 模版预览：切成一段段，格子标出来——[Student Name] 这种会自动填（auto），其他的客服寄出前要自己换（fill）
  function tplParts(text) {
    var out = [], last = 0, m, re = new RegExp(RE.source, 'g');
    text = String(text);
    while ((m = re.exec(text))) {
      if (m.index > last) out.push([text.slice(last, m.index), '']);
      out.push([m[0], STUDENT.indexOf(m[1].trim()) >= 0 ? 'auto' : 'fill']);
      last = re.lastIndex;
    }
    if (last < text.length || !out.length) out.push([text.slice(last), '']);
    return out;
  }
  // 对话的日期分隔线：今天、昨天、12月21日 星期一；不是今年的加年份
  var WEEK = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  function dayKey(iso) { var d = new Date(Date.parse(iso)); return isNaN(d) ? '' : d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function dayLabel(iso, now) {
    var t = Date.parse(iso); if (isNaN(t)) return '';
    var d = new Date(t), n = new Date(now == null ? Date.now() : now);
    var day = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var diff = Math.round((day(n) - day(d)) / 864e5);
    if (diff === 0) return '今天';
    if (diff === 1) return '昨天';
    return (d.getFullYear() !== n.getFullYear() ? d.getFullYear() + '年' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK[d.getDay()];
  }
  // 回信寄给谁：跟 bridge.gs 的 lastFromOthers 一样，是邮件串里最后一封对方来信的人（中途可能换人来信）。
  // 名字取那封信的显示名称；没有显示名称、而且是工单上同一个人，才用工单上的名字。
  // 名字像邮箱或编号（Dear A191314）就不填，留着格子让客服自己写
  function parseFrom(s) {
    var m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(String(s || ''));
    return m ? { name: m[1].trim(), addr: m[2].trim().toLowerCase() } : { name: '', addr: String(s || '').trim().toLowerCase() };
  }
  function replyTo(t, msgs) {
    var last = null, cp = String((t && t.counterpart) || '').trim().toLowerCase();
    (msgs || []).forEach(function (m) { if (m.direction === 'in') last = m; });
    var f = last ? parseFrom(last.from_addr) : { name: '', addr: '' }, same = !!last && (!f.addr || f.addr === cp);   // 信还没读到：不猜名字
    var name = f.name || (same ? String((t && t.counterpart_name) || '').trim() : '');
    return { addr: f.addr || cp, name: hiName(name), changed: !!last && !same };
  }

  // 学员名字是来信的人自己写的，会进我们寄出的信：网址、太长、编号、邮箱不用，看不见的字拿掉
  function hiName(s) {
    s = String(s || '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s.length > 60 || /@|^[A-Z]{0,3}\d{4,}$/i.test(s) || /:\/\/|www\.|[a-z0-9-]\.(com|net|org|info|cn|my|sg|top|xyz|shop|vip|cc|io|me|link|site|online)(?![a-z])/i.test(s) ? '' : s;
  }
  // 第一行已经有称呼了吗（模版的、客服自己写的）。宁可少加，不要加两次；画面会写「不会再加」
  function greeted(name, text) {
    var ls = String(text || '').trim().split('\n'), f = ls[0].trim(), low = f.toLowerCase(), emo = '\\p{Extended_Pictographic}', t = '(?=$|[\\s,，、.。!！:：~～]|' + emo + ')';   // 后面直接接表情也算
    if (/^to [^,:]{1,40}[,:]$/i.test(f) || /^(my dear|dear|dearest|hi|hello|hallo|hey|hai|greetings|salam|assalamualaikum|selamat|good (morning|afternoon|evening|day))(?![\w-])/i.test(f) || /^(morning|afternoon|evening)(\s+\S+)?\s*([,!.]|$)/i.test(f) || /^(mr|ms|mrs|miss|mdm|madam|dr|cik|encik|puan|tuan)\b[^,:]{0,40}[,:]/i.test(f) || (ls.length > 1 && /^(Mr|Ms|Mrs|Miss|Mdm|Dr|Cik|Encik|Puan|Tuan)\.? [A-Z][A-Za-z]*( [A-Z][A-Za-z]*)?$/.test(f))) return true;
    if (/^[^，,。.！!？?、；;]{0,40}?(您好|你好|妳好)(?!像|多|久|几|不|了|难)/.test(f) || /^(亲爱的|親愛的|尊敬的|敬爱的|敬愛的|嗨|嘿|哈喽|哈囉|哈啰|各位)/.test(f) || new RegExp('^[^，,。！!？?]{0,40}?(早安|午安|晚安|大家好|老师好|老師好|同学好|同学们好|同學們好|家长好|家長好)' + t, 'u').test(f) || /^[^，,。！!？?]{0,40}?(早上|上午|中午|下午|晚上)好(?![好的了像多久几])/.test(f)) return true;
    if (/^(早|亲|亲们)([，,：:!！~～]|\p{Extended_Pictographic})/u.test(f) || /^致(?![歉电電谢謝])[^，,。！!？?]{1,20}([：:]|$)/.test(f)) return true;
    // 过节的问候：后面要是标点、结尾或学员名字（「新年快乐课程，已开通」不算）
    var fest = /^[^，,。！!？?]{0,12}?(?:(?:新年|新春|春节|春節|元旦|圣诞节?|聖誕節?|中秋节?|中秋節?|端午节?|端午節?|国庆节?|國慶節?|节日|節日|周末|週末)(?:好|快乐|快樂|愉快|安康)|恭喜发财|恭喜發財)|^(?:happy (?:new year|holidays|chinese new year|lunar new year|cny|deepavali|diwali|hari raya)|merry (?:christmas|xmas)|season'?s greetings|good night)(?![\w-])/i.exec(f);
    if (fest) { var tail = f.slice(fest[0].length), rest = tail.trim().toLowerCase(), who = hiName(name).toLowerCase(); if (!rest || /^([，,。.！!~～：:、；;]|\p{Extended_Pictographic}|[啊呀哦喔啦哟](?![\u3400-\u9fff])|& ?(happy|merry) )/u.test(rest) || /[\u3400-\u9fff]$/.test(fest[0]) && /^\s/.test(tail) || /^[a-z]+( [a-z]+)?[,!]$/.test(rest) || who && [who, who.split(' ')[0], who.slice(-2)].some(function (n) { return n.length > 1 && rest.indexOf(n) === 0; })) return true; }
    if (/^[\u3400-\u9fff]{1,4}(先生|女士|小姐|老师|老師|同学|同學)\s*([,，:：!！]|\p{Extended_Pictographic}|$)/u.test(f)) return true;   // 「陈先生，」
    if (ls.length > 1 && f.length <= 20 && /[,，]$/.test(f) && !/^(好的?|谢谢|感谢|多谢|收到|已收到|明白|了解|没问题|请问|请|不好意思|抱歉|是的?|可以|嗯|(thanks|thank you|noted|yes|no|ok|okay|sure|sorry|please)\b)/i.test(f)) return true;   // 「Maria,」换行再写
    name = hiName(name).toLowerCase(); if (!name) return false;
    return [name].concat(name.split(' ')).concat(/^[\u3400-\u9fff]{3,4}$/.test(name) ? [name.slice(1), name.slice(-2)] : []).some(function (n) { return n.length > 1 && low.indexOf(n) === 0 && /^\s*(?:(先生|女士|小姐|老师|老師|同学|同學)\s*)?([,，:：!！]|\p{Extended_Pictographic}|$)/u.test(f.slice(n.length)); });
  }
  // 自动称呼：中文信「张三你好」，英文信「Dear Maria,」（看哪种字多）。没有名字、已经有称呼就不加
  function greet(name, text) {
    name = hiName(name); text = String(text || ''); if (!name || greeted(name, text)) return '';
    var words = text.replace(/https?:\/\/\S+|www\.\S+|[^\s@]{1,64}@[^\s@]+/gi, ' ');   // 网址、邮箱不算英文字
    var zh = (words.match(/[\u3400-\u9fff]/g) || []).length, en = (words.match(/[a-z]+/gi) || []).length;
    return en > zh ? 'Dear ' + name + ',' : name + (/[a-z0-9.)]$/i.test(name) ? ' ' : '') + '你好';
  }

  // 套了模版以后，模版里的格子还有哪些没换掉（只看模版自己的格子，客服自己打的 [ ] 不算）
  function tplLeft(text, body) {
    var left = missing(text);
    return fields({ subject: '', body: body }, true).filter(function (k) { return left.indexOf(k) >= 0; });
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
  // each(c)：每个中心自己的格子（订单列表），没有就不传
  function noticeDrafts(subject, body, values, picked, all, each) {
    var problems = [], items = [], text = subject + '\n' + body;
    picked = picked || [];
    if (!picked.length) problems.push('请勾选要寄的服务中心。');
    if (picked.length > MAX_CENTERS) problems.push('一次最多寄 ' + MAX_CENTERS + ' 个服务中心（现在 ' + picked.length + ' 个）。');
    var needName = missing(text).indexOf(CENTER) >= 0;   // [ Service Center Name ] 有空白也算
    var noName = needName ? picked.filter(function (c) { return !centerText(c); }) : [];
    if (noName.length) problems.push('这些中心名单上没有名字，信里的称呼填不了，请拿掉：' + noName.map(function (c) { return c.code || c.name; }).join('、'));
    var own = each && picked.length ? each(picked[0]) : {};
    var left = missing(fill(text, values)).filter(function (k) { return k !== CENTER && !(k in own); });
    if (left.length) problems.push('还没填：' + left.join('、'));
    var others = picked.length ? otherCenters(text, all || picked, null) : [];
    if (others.length) problems.push('内文里写了服务中心的名字：' + others.join('、') + '。请改成 [' + CENTER + ']，每封会自己填。');
    if (problems.length) return { items: [], problems: problems };
    picked.forEach(function (c) {
      var v = Object.assign({}, values, each ? each(c) : {}); v[CENTER] = centerText(c);
      items.push({ center_id: c.id, subject: fill(subject, v).trim(), body: fill(body, v).trim() });
    });
    // 云端一封最多 20000 字，有一封超过整批都排不进去
    var long = items.filter(function (x) { return x.body.length > 20000 || x.subject.length > 250; }).map(function (x) { var c = picked.filter(function (p) { return p.id === x.center_id; })[0]; return c.code || c.name; });
    if (long.length) return { items: [], problems: ['这些中心的信太长，寄不出去，请取消勾选：' + long.join('、') + '。'] };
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

  var STATUS = { 'new': '待处理', doing: '处理中', waiting: '待回复', done: '已解决', closed: '已关闭' };
  var PRIORITY = { high: '高', medium: '中', low: '低' };
  var OPEN = { 'new': 1, doing: 1, waiting: 1 };
  var DAY = 86400000;
  function ms(x) { var v = Date.parse(x); return isNaN(v) ? 0 : v; }
  function p2(x) { return (x < 10 ? '0' : '') + x; }
  function dayStart(t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

  // 工单编号：TK-建单日(本地)-编号（至少四位）
  function ticketNo(t) {
    var id = String(t.id), d = ms(t.created_at);
    while (id.length < 4) id = '0' + id;
    if (!d) return 'TK-' + t.id;
    d = new Date(d);
    return 'TK-' + String(d.getFullYear()).slice(2) + p2(d.getMonth() + 1) + p2(d.getDate()) + '-' + id;
  }

  // 已解决（已关闭）3 天内还能改状态：还剩多少毫秒；没有解决时间的（通知服务中心）不锁
  function lockLeft(t, now) { return t.solved_at ? ms(t.solved_at) + 3 * DAY - (now || Date.now()) : Infinity; }
  // 可能是同一件事：同一个邮箱、相差两星期内、主旨一样（可以标成重复）；或两边有同一个 10 位以上的号码，多半是订单号
  function plainSubject(s) { return String(s || '').toLowerCase().replace(/^(\s*(re|fw|fwd|回复|答复|转发)\s*[:：])+/, '').replace(/\s+/g, ' ').trim(); }
  function longNumbers(s) { return String(s || '').match(/(^|[^\d+])\d{10,24}(?!\d)/g) || []; }
  function sameThing(t, body, list) {
    var mine = longNumbers([t.subject, t.snippet, body].join(' ')).map(function (x) { return x.replace(/\D/g, ''); }), sj = plainSubject(t.subject), best = null;
    list.forEach(function (x) {
      if (x.id === t.id || x.prev_id === t.id || t.prev_id === x.id) return;
      var same = !!t.counterpart && t.counterpart.toLowerCase() === String(x.counterpart || '').toLowerCase(), near = same && sj && plainSubject(x.subject) === sj && Math.abs(ms(t.created_at) - ms(x.created_at)) <= 14 * DAY;
      var no = longNumbers([x.subject, x.snippet].join(' ')).map(function (y) { return y.replace(/\D/g, ''); }).filter(function (y) { return mine.indexOf(y) >= 0; })[0];
      if ((near || no) && (!best || (same && !best.dup))) best = { t: x, dup: same, why: near ? '同一个邮箱，主旨一样' : (same ? '同一个邮箱，' : '不同的人，') + '信里有同一个号码 ' + no };
    });
    return best;
  }
  // 寄信前一定要有的，缺哪些
  function needs(t) { return [t.assignee ? '' : '负责人', t.category ? '' : '服务类型'].filter(Boolean); }

  // 侧边栏的范围。待我处理 = 还没人回或学员又来信（待处理/待回复），是我的或还没人接
  function inScope(t, scope, me) {
    if (scope === 'mine') return !!me && t.assignee === me;
    if (scope === 'todo') return (t.status === 'new' || t.status === 'waiting') && (!t.assignee || t.assignee === me);
    if (scope === 'team') return !!t.assignee && t.assignee !== me && !!OPEN[t.status];
    return true;
  }

  // 超过 N 天没跟进（跟海外门户同一个定义）：待处理/待回复看最后来信（学员在等我们）；处理中看最后动静（回信、备注、改状态）
  function since(t) { return t.status === 'doing' ? ms(t.updated_at) : ms(t.last_at); }
  function stale(t, days, now) { return !!OPEN[t.status] && since(t) < (now || Date.now()) - days * DAY; }
  function staleDays(t, now) { return Math.floor(((now || Date.now()) - since(t)) / DAY); }
  // 一进来跳的提醒：选了「我是」就列我的和还没人接的，没选就全部；最久没动的排前面
  function staleList(list, me, now) {
    return list.filter(function (t) { return stale(t, 3, now) && (!me || !t.assignee || t.assignee === me); })
      .sort(function (a, b) { return since(a) - since(b) || a.id - b.id; });
  }
  var EMAIL = /^[^@\s<>,;"]+@[^@\s<>,;"]+\.[^@\s<>,;"]+$/;
  function isEmail(s) { return EMAIL.test(String(s || '').trim()); }
  // 封锁寄件人：整个邮箱或整个网域（@b.com）；公共邮箱网域不能整个封（学员也用）。跟云端 mail_block_add 同一套规则
  var PUBLIC = /^@(gmail|googlemail|outlook|hotmail|yahoo|icloud|qq|163|126)\.com$/;
  function blockPattern(s) {
    var v = String(s || '').trim(), m = v.match(/<([^<>]+)>/);
    v = (m ? m[1] : v).trim().toLowerCase();
    if (v.length > 200 || !/^([^@\s<>,;"]+)?@[^@\s<>,;"]+\.[^@\s<>,;"]+$/.test(v) || PUBLIC.test(v)) return '';
    return v;
  }
  // 这个寄件人被哪一笔封锁（邮箱或整个网域）；两笔都有时先给网域那笔。跟云端 mail_is_blocked 同一套规则
  function blockedBy(list, addr) {
    var a = String(addr || '').toLowerCase(), hit = (list || []).filter(function (b) { return b.pattern === a || (b.pattern.charAt(0) === '@' && a.slice(-b.pattern.length) === b.pattern); });
    return hit.sort(function (x, y) { return x.pattern.length - y.pattern.length; })[0] || null;
  }
  // 同步前后比一比：新开了几张、几张旧工单有新邮件。had = { 工单 id: 同步前的 last_at }；手动建的、我们自己寄的（处理中）不算。
  // 画面上原本没有、但很久以前就建的（关了超过 90 天又来信）算新邮件，不算新开
  function arrived(had, list) {
    var n = { fresh: 0, reply: 0 };
    list.forEach(function (t) {
      if (t.source === 'manual' || (t.status !== 'waiting' && t.status !== 'new')) return;
      if (!Object.prototype.hasOwnProperty.call(had, t.id)) { if (t.prev_id || ms(t.last_at) - ms(t.created_at) > 864e5) n.reply++; else n.fresh++; }
      else if (ms(t.last_at) > ms(had[t.id])) n.reply++;
    });
    return n;
  }
  function kpis(list, now) {
    now = now || Date.now();
    var k = { open: 0, fresh: 0, doing: 0, waiting: 0, over3: 0, over7: 0, solvedToday: 0 }, today = dayStart(now);
    list.forEach(function (t) {
      if (OPEN[t.status]) k.open++;
      if (t.status === 'new') k.fresh++; else if (t.status === 'doing') k.doing++; else if (t.status === 'waiting') k.waiting++;
      if (stale(t, 3, now)) k.over3++;
      if (stale(t, 7, now)) k.over7++;
      if ((t.status === 'done' || t.status === 'closed') && ms(t.solved_at) >= today) k.solvedToday++;
    });
    return k;
  }

  // KPI 数字的颜色看数值：逾期这种坏事，有就红（bad）、没有就青（ok）；待处理／待回复清空了是青；解决有数字是青；其他不上色
  var TONE = { over3: 'bad', over7: 'bad', fresh: 'clear', waiting: 'clear', solvedToday: 'good', solved: 'good' };
  function tone(key, n) {
    var r = TONE[key];
    if (!r || typeof n !== 'number' || isNaN(n)) return '';
    if (r === 'bad') return n > 0 ? 'bad' : 'ok';
    if (r === 'clear') return n > 0 ? '' : 'ok';
    return n > 0 ? 'ok' : '';
  }

  // 列表筛选＋排序。o = {tab, category('-'=未分类), priority, assignee('-'=未指派), since(天), q, sort: created|updated|priority, asc}
  var PRANK = { high: 3, medium: 2, low: 1 };
  function query(list, o, now) {
    o = o || {}; now = now || Date.now();
    var q = String(o.q || '').trim().toLowerCase(), from = o.since ? now - o.since * DAY : 0;
    var rows = list.filter(function (t) {
      if (o.tab && o.tab !== 'all' && (o.tab === 'open' ? !OPEN[t.status] : t.status !== o.tab)) return false;
      if (o.stale && !stale(t, o.stale, now)) return false;
      if (o.today && !((t.status === 'done' || t.status === 'closed') && ms(t.solved_at) >= dayStart(now))) return false;   // 跟 KPI「今日解决」同一个算法
      if (o.category && (o.category === '-' ? t.category : t.category !== o.category)) return false;
      if (o.priority && t.priority !== o.priority) return false;
      if (o.assignee && (o.assignee === '-' ? t.assignee : t.assignee !== o.assignee)) return false;
      if (from && ms(t.created_at) < from) return false;
      return !q || [ticketNo(t), t.subject, t.counterpart, t.counterpart_name, t.snippet].join(' ').toLowerCase().indexOf(q) >= 0;
    });
    var key = o.sort === 'created' ? function (t) { return ms(t.created_at); }
      : o.sort === 'priority' ? function (t) { return (PRANK[t.priority] || 0) * 1e14 + ms(t.updated_at); }
      : function (t) { return ms(t.updated_at); };
    var dir = o.asc ? 1 : -1;
    return rows.sort(function (a, b) { return dir * (key(a) - key(b)) || b.id - a.id; });
  }
  function page(rows, n, size) {
    var pages = Math.max(1, Math.ceil(rows.length / size)), p = Math.min(Math.max(1, n | 0), pages), s = (p - 1) * size;
    var out = rows.slice(s, s + size);
    return { rows: out, page: p, pages: pages, total: rows.length, from: out.length ? s + 1 : 0, to: s + out.length };
  }

  // 报表：最近 days 天每天新建/解决（本地日期，旧到新），各类型、优先级、状态的数量
  function stats(list, days, now) {
    var end = dayStart(now || Date.now()), out = [], i;
    // 用日历日往回推（不是减 24 小时），有夏令时的地方也不会少一天
    for (i = days - 1; i >= 0; i--) { var e = new Date(end), d = new Date(e.getFullYear(), e.getMonth(), e.getDate() - i); out.push({ label: (d.getMonth() + 1) + '/' + d.getDate(), start: dayStart(d.getTime()), created: 0, solved: 0 }); }
    function slot(x) { if (!x) return null; var s = dayStart(x); for (var j = 0; j < out.length; j++) if (out[j].start === s) return out[j]; return null; }
    var cat = {}, pri = { high: 0, medium: 0, low: 0 }, st = { 'new': 0, doing: 0, waiting: 0, done: 0, closed: 0 };
    list.forEach(function (t) {
      var a = slot(ms(t.created_at)), b = (t.status === 'done' || t.status === 'closed') && slot(ms(t.solved_at));
      if (a) a.created++;
      if (b) b.solved++;
      var c = t.category || '未分类'; cat[c] = (cat[c] || 0) + 1;
      if (t.priority in pri) pri[t.priority]++;
      if (t.status in st) st[t.status]++;
    });
    var byCategory = Object.keys(cat).map(function (c) { return [c, cat[c]]; }).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
    return { days: out, byCategory: byCategory, byPriority: pri, byStatus: st };
  }

  // 效率：平均第一次回信（学员先来信的才算）、平均解决时间、每个人未结/已解决
  function efficiency(list) {
    var r = 0, rn = 0, v = 0, vn = 0, ppl = {};
    list.forEach(function (t) {
      var c = ms(t.created_at), f = ms(t.first_reply_at), s = ms(t.solved_at), done = t.status === 'done' || t.status === 'closed';
      if (c && f >= c) { r += f - c; rn++; }
      if (c && done && s >= c) { v += s - c; vn++; }
      var name = t.assignee || '（未指派）', p = ppl[name] || (ppl[name] = { name: name, open: 0, solved: 0 });
      if (OPEN[t.status]) p.open++; else if (done) p.solved++;
    });
    var people = Object.keys(ppl).map(function (k) { return ppl[k]; }).sort(function (a, b) {
      return (a.name === '（未指派）') - (b.name === '（未指派）') || (b.open + b.solved) - (a.open + a.solved) || (a.name < b.name ? -1 : 1);
    });
    return { reply: rn ? r / rn : null, replyN: rn, solve: vn ? v / vn : null, solveN: vn, people: people };
  }
  // 时间长度：「45 分钟」「3 小时 20 分」「1.5 天」
  function dur(x) {
    if (x == null || isNaN(x)) return '—';
    var m = Math.round(x / 60000);
    if (m < 60) return m + ' 分钟';
    if (m < 1440) return Math.floor(m / 60) + ' 小时' + (m % 60 ? ' ' + m % 60 + ' 分' : '');
    return (Math.round(x / DAY * 10) / 10) + ' 天';
  }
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

  // 我们寄的每一封是哪位同事回的：寄信程序拿走到回报寄好之间（没有才前后放宽一分钟）。一次寄出只配一封；对不上（直接在 Gmail 回的、以前没记的）回空字串
  function whoSentAll(sentAts, outs) {
    var by = sentAts.map(function () { return ''; }), pairs = [], usedM = {}, usedO = {};
    sentAts.forEach(function (at, m) {
      var t = Date.parse(at);
      (outs || []).forEach(function (o, k) {
        var a = Date.parse(o.picked_at), b = Date.parse(o.sent_at), inside = t >= a && t <= b;
        if (inside || (t >= a - 60000 && t <= b + 60000)) pairs.push({ m: m, k: k, far: inside ? 0 : 1, gap: Math.abs(t - b) });
      });
    });
    pairs.sort(function (x, y) { return x.far - y.far || x.gap - y.gap; }).forEach(function (p) {
      if (usedM[p.m] || usedO[p.k]) return;
      usedM[p.m] = usedO[p.k] = 1; by[p.m] = outs[p.k].agent || '';
    });
    return by;
  }
  // 刚寄出、Gmail 那封还没同步进来的回信：先照样显示，不要寄出后不见几秒。msgs 是工单里我们寄的信
  function justSent(outs, msgs) {
    var used = {};
    return outs.filter(function (o) {
      return !msgs.some(function (m, i) { if (used[i] || Date.parse(m.sent_at) < Date.parse(o.picked_at) - 30000) return false; used[i] = 1; return true; });
    });
  }
  function whoSent(sentAt, outs) { return whoSentAll([sentAt], outs)[0]; }
  // 附件档名：去掉控制字元和会把档名倒过来显示的方向字元（例：「invoice[RLO]fdp.exe」看起来像 .pdf），Windows 不能用的字元换成 _
  // 给 AI 看之前先遮掉电邮、证件／学员编号、电话和户口；日期、金额、PV 留着。
  // 跟助手后端 cshandbook 的 ask/mask.mjs 同一套，改一边要改两边。不用 (?<!…)：旧 iPhone 会整个档读不到
  var DATE = /(\b(?:20\d{2}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]20\d{2})\b)/;
  var MONEY = /^(RM|MYR|USD|SGD|CNY|RMB|HKD|TWD|NTD|NT|IDR|RP|VND|PHP|THB|BND|AUD|PV)$/i;
  function mask(s) {
    return String(s == null ? '' : s)
      .replace(/[０-９Ａ-Ｚａ-ｚ＠．－＋＿]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); }).replace(/[\u2010-\u2015\u2212]/g, '-')
      .replace(/[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/g, '[电邮]')
      .split(DATE).map(function (x, i) {
        return i % 2 ? x : x
          .replace(/(^|[^A-Za-z])([A-Za-z]{1,8})([-_ ]?)(\d{4,})([A-Za-z]{0,3})(?![A-Za-z0-9])/g, function (all, pre, a, gap, n, z) { return !z && (MONEY.test(a) || (gap === ' ' && /^20\d\d$/.test(n))) ? all : pre + '[编号]'; })
          .replace(/(^|[^\d.,])((?:\+\d{0,3}|0)\d{1,3}(?:[./]\d{2,4}){2,4})(?!\d)/g, '$1[号码]')
          .replace(/\+?\d[\d\s()-]{6,}\d/g, '[号码]');
      }).join('');
  }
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

  return { sameThing: sameThing, lockLeft: lockLeft, needs: needs, whoSent: whoSent, whoSentAll: whoSentAll, justSent: justSent, tplParts: tplParts, dayKey: dayKey, dayLabel: dayLabel, stale: stale, staleDays: staleDays, staleList: staleList, isEmail: isEmail, blockPattern: blockPattern, blockedBy: blockedBy, tone: tone, TONE: TONE, parseFrom: parseFrom, replyTo: replyTo, replyFill: replyFill, greet: greet, greeted: greeted, tplLeft: tplLeft, noticeDrafts: noticeDrafts, checkFiles: checkFiles, MAX_CENTERS: MAX_CENTERS, CENTER: CENTER, mask: mask, safeName: safeName, risky: risky, viewable: viewable, looksImage: looksImage, size: size, centerText: centerText, swap: swap, otherCenters: otherCenters, fields: fields, fill: fill, missing: missing, STATUS: STATUS, OUT: OUT, ago: ago,
    PRIORITY: PRIORITY, ticketNo: ticketNo, inScope: inScope, arrived: arrived, kpis: kpis, query: query, page: page, stats: stats, efficiency: efficiency, dur: dur };
});
