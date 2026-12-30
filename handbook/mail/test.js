// node handbook/mail/test.js —— 邮件工单：页面的纯逻辑、Gmail 桥的纯函数、页面结构。只用假资料
var assert = require('assert');
var fs = require('fs'), path = require('path');
var M = require('./mail.js');
var B = require('../../mail/bridge.gs');
var n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }
var read = function (p) { return fs.readFileSync(path.join(__dirname, p), 'utf8'); };

var TPL = { subject: 'Reminder – [Student Name] ([Order No.])', body: 'Dear [Service Center Name],\nStudent: [Student Name]\nOrder: [Order No.]\nPaid: [ Payment Date ]' };

t('同步前后：新开的、学员新来信各算几张；我们自己回信、没变的不算', function () {
  var a = '2026-01-01T00:00:00Z', b = '2026-01-01T01:00:00Z', had = { 1: a, 2: a, 3: a, 4: a };
  assert.deepStrictEqual(M.arrived(had, [{ id: 1, status: 'waiting', last_at: b }, { id: 2, status: 'doing', last_at: b }, { id: 3, status: 'waiting', last_at: a }, { id: 4, status: 'done', last_at: a }, { id: 5, status: 'new', created_at: b, last_at: b }]), { fresh: 1, reply: 1 });
  assert.deepStrictEqual(M.arrived(had, []), { fresh: 0, reply: 0 });
  assert.deepStrictEqual(M.arrived({}, [{ id: 6, status: 'waiting', created_at: '2025-06-01T00:00:00Z', last_at: b }, { id: 7, status: 'new', source: 'manual', created_at: a, last_at: a }, { id: 8, status: 'doing', created_at: b, last_at: b }]), { fresh: 0, reply: 1 }, '关了很久又来信算新邮件；手动建的、自己写的不算');
});
t('格子：照顺序、不重复、服务中心名称不用填', function () {
  assert.deepStrictEqual(M.fields(TPL), ['Student Name', 'Order No.', 'Payment Date']);
});

t('服务中心称呼：名称加编号；名单上没名字的不自动填，要客服自己填', function () {
  assert.strictEqual(M.centerText({ code: 'A123456', name: '测试中心乙' }), '测试中心乙 (A123456)');
  assert.strictEqual(M.centerText({ code: 'A654321', name: 'A654321' }), '');
  assert.strictEqual(M.centerText({ code: 'A654321', name: 'a654321' }), '');
  assert.strictEqual(M.centerText({ code: null, name: '测试中心丙' }), '测试中心丙');
  assert.strictEqual(M.centerText(null), '');
  assert.deepStrictEqual(M.fields({ subject: 'x', body: 'Dear [Service Center Name], [Student Name]' }, true), ['Service Center Name', 'Student Name']);
  assert.deepStrictEqual(M.fields({ subject: 'x', body: 'Dear [Service Center Name], [Student Name]' }), ['Student Name']);
});

t('内容改过后换旧值：完整的字才换，是别的字一部分就不换', function () {
  var r = M.swap(['Reminder – 学员甲', 'Dear 学员甲, hi'], '学员甲', 'Ann Lim');
  assert.ok(r.ok); assert.deepStrictEqual(r.texts, ['Reminder – Ann Lim', 'Dear Ann Lim, hi']);
  assert.ok(!M.swap(['Dear Li,', 'Limited offer'], 'Li', 'Wei').ok);          // Li 会误换 Limited
  assert.ok(M.swap(['Dear Li,', 'from Li.'], 'Li', 'Wei').ok);
  assert.ok(!M.swap(['Dear X'], '测试中心乙 (A123456)', '[Service Center Name]').ok);   // 找不到
  var cs = [{ code: 'A1', name: '甲中心' }, { code: 'A2', name: '乙中心' }, { code: 'A3', name: 'A3' }];
  assert.deepStrictEqual(M.otherCenters('Dear 乙中心 (A2), 甲中心 (A1)', cs, cs[0]), ['乙中心 (A2)']);
  assert.deepStrictEqual(M.otherCenters('Dear 甲中心 (A1)', cs, cs[0]), []);
});

t('档案大小', function () {
  assert.deepStrictEqual([M.size(0), M.size(900), M.size(840000), M.size(1468006)], ['0 B', '900 B', '820 KB', '1.4 MB']);
  assert.strictEqual(B.mb(6 * 1048576), '6.0 MB');
});

t('附件档名：方向字元、控制字元去掉，Windows 不能用的换掉；会执行程序的要提醒', function () {
  assert.strictEqual(M.safeName('invoice\u202efdp.exe'), 'invoicefdp.exe');
  assert.strictEqual(M.safeName('a/b:c\u0007.pdf'), 'a_b_c_.pdf');
  assert.strictEqual(M.safeName('  '), 'file');
  assert.ok(M.risky('invoice\u202efdp.exe') && M.risky('报价.DOCM') && M.risky('x.html') && M.risky('捷径.lnk') && M.risky('a.xll') && M.risky('b.one'));
  assert.strictEqual(M.safeName('a\u061cb.pdf'), 'ab.pdf');
  assert.ok(!M.risky('报名表.pdf') && !M.risky('photo.jpg') && !M.risky('a.docx'));
});

t('填格子：填了的换掉，空白的留着', function () {
  var v = { 'Student Name': '学员甲', 'Order No.': '  ', 'Service Center Name': '测试中心', 'Payment Date': '2026-12-01' };
  assert.strictEqual(M.fill(TPL.subject, v), 'Reminder – 学员甲 ([Order No.])');
  assert.strictEqual(M.fill(TPL.body, v), 'Dear 测试中心,\nStudent: 学员甲\nOrder: [Order No.]\nPaid: 2026-12-01');
  assert.deepStrictEqual(M.missing(M.fill(TPL.subject + '\n' + TPL.body, v)), ['Order No.']);
  assert.deepStrictEqual(M.missing('全部填好了'), []);
});

t('几分钟前', function () {
  var now = Date.parse('2026-12-16T10:00:00Z');
  assert.strictEqual(M.ago('2026-12-16T09:59:30Z', now), '刚刚');
  assert.strictEqual(M.ago('2026-12-16T09:45:00Z', now), '15 分钟前');
  assert.strictEqual(M.ago('2026-12-16T07:00:00Z', now), '3 小时前');
  assert.match(M.ago('2026-12-10T07:00:00Z', now), /^2026-12-1\d$/);
  assert.strictEqual(M.ago('不是日期', now), '');
});

t('桥：邮件地址', function () {
  assert.strictEqual(B.addr('"Center A" <A@Center.Test>'), 'a@center.test');
  assert.strictEqual(B.addr('b@center.test, c@center.test'), 'b@center.test');
  assert.strictEqual(B.addr(''), '');
});

t('桥：回信对象是对方最后一封，不是我们自己', function () {
  var msg = function (from) { return { getFrom: function () { return from; } }; };
  var list = [msg('A <a@x.test>'), msg('hq@x.test'), msg('B <b@x.test>'), msg('HQ <hq@x.test>')];
  assert.strictEqual(B.lastFromOthers(list, 'hq@x.test'), list[2]);
  assert.strictEqual(B.lastFromOthers([msg('hq@x.test')], 'hq@x.test'), null);
});

t('桥：去掉引用的旧信、太长截断', function () {
  assert.strictEqual(B.clip('ok thanks\r\n\r\nOn Mon, 1 Dec 2026 at 10:00 HQ <hq@x.test> wrote:\n> old', 100), 'ok thanks');
  assert.strictEqual(B.clip('收到\n\n在 2026年12月1日 周一 10:00，HQ 写道：\n> 旧信', 100), '收到');
  assert.strictEqual(B.clip('hi\n-----Original Message-----\nold', 100), 'hi');
  var long = B.clip('x'.repeat(50), 10);
  assert.ok(long.indexOf('xxxxxxxxxx\n…') === 0);
  assert.strictEqual(B.clip(null, 10), '');
});

t('桥：云端收不下的字先拿掉（NUL、控制字元、落单的 emoji 半边），截断不切开 emoji', function () {
  assert.strictEqual(B.clean('a\u0000b\u0007c\nd\te', 100), 'abc\nd\te');
  assert.strictEqual(B.clean('x\uD83Dy\uDE00z', 100), 'xyz');
  assert.strictEqual(B.clean('ab😀cd', 3), 'ab');           // 第 3 个字是 emoji 的前半边：不切开
  assert.strictEqual(B.clean('ab😀cd', 4), 'ab😀');
  var long = B.clip('😀'.repeat(20), 9);
  assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(long));
  JSON.parse(JSON.stringify({ b: B.clip('ok\u0000\uD83D', 100) }));
  assert.strictEqual(B.clip('ok\u0000\uD83D', 100), 'ok');
});

t('桥：钥匙指纹跟云端 sha256 一样（Apps Script 的位元组有负数）', function () {
  var crypto = require('crypto'), key = 'fake-key-for-test-0123456789abcdef';
  var bytes = Array.prototype.map.call(crypto.createHash('sha256').update(key, 'utf8').digest(), function (b) { return b > 127 ? b - 256 : b; });
  assert.strictEqual(B.hex(bytes), crypto.createHash('sha256').update(key, 'utf8').digest('hex'));
});

t('桥：文件里没有钥匙或密码，只有公开的网页钥匙', function () {
  var src = read('../../mail/bridge.gs'), auth = read('../../hq/auth.js');
  var pub = /CLOUD_KEY = '([^']+)'/.exec(src)[1];
  assert.ok(auth.indexOf("'" + pub + "'") > 0, '要跟 hq/auth.js 的公开钥匙一样');
  assert.ok(/^sb_publishable_/.test(pub));
  assert.ok(!/service_role|sb_secret_|eyJhbGci/.test(src));
  assert.ok(!/BRIDGE_KEY'\s*,\s*'[^']/.test(src), '桥接钥匙不能写死在文件里');
  assert.ok(/everyMinutes\(n\)/.test(src) && /EVERY_MINUTES = (1|5|10|15|30);/.test(src) && /SLOW_MINUTES = (1|5|10|15|30);/.test(src));
});

// 假的 Gmail / Apps Script：把 bridge.gs 放进去跑 sendOutbox、syncInbox
function fakeGas(o) {
  var vm = require('vm'), calls = [], props = Object.assign({}, o.props || {}), cache = {}, triggers = [], tid = 0;
  var label = { name: 'hq-ticket' };
  var ctx = {
    Logger: { log: function (m) { calls.push(['log', String(m)]); } },
    PropertiesService: { getScriptProperties: function () { return { getProperty: function (k) { return props[k] == null ? null : props[k]; }, setProperty: function (k, v) { props[k] = v; }, deleteProperty: function (k) { delete props[k]; } }; } },
    Session: { getScriptTimeZone: function () { return 'Asia/Kuala_Lumpur'; }, getEffectiveUser: function () { return { getEmail: function () { return 'HQ@x.test'; } }; } },
    LockService: { getScriptLock: function () { return { tryLock: function () { return !o.syncing; }, releaseLock: function () {} }; }, getUserLock: function () { return { tryLock: function () { return true; }, releaseLock: function () {} }; } },
    ScriptApp: { getService: function () { return { getUrl: function () { return o.webUrl || null; } }; },
      getProjectTriggers: function () { return triggers.slice(); },
      deleteTrigger: function (t) { triggers.splice(triggers.indexOf(t), 1); },
      newTrigger: function (fn) { var b = { timeBased: function () { return b; }, everyMinutes: function (n) { b.n = n; return b; },
        create: function () { if (o.triggerFails) throw new Error('trigger quota');
          var id = 'T' + (++tid), t = { fn: fn, n: b.n, getHandlerFunction: function () { return fn; }, getUniqueId: function () { return id; } }; triggers.push(t); return t; } }; return b; } },
    console: { error: function (m) { calls.push(['error', String(m)]); }, warn: function (m) { calls.push(['warn', String(m)]); }, log: function () {} },
    CacheService: { getScriptCache: function () { return { get: function (k) { return o.noCache ? null : cache[k] || null; }, put: function (k, v) { cache[k] = v; } }; } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: function (t) { return { text: t, setMimeType: function () { return this; } }; } },
    Utilities: { formatDate: function (d) { return d.toISOString().slice(0, 10).replace(/-/g, '/'); },
      base64Encode: function (b) { return Buffer.from(b).toString('base64'); },
      base64Decode: function (t) { return Array.prototype.slice.call(Buffer.from(t, 'base64')); },
      newBlob: function (bytes, mime, name) { return { bytes: bytes, mime: mime, name: name }; } },
    MailApp: { getRemainingDailyQuota: function () { return o.quota == null ? 100 : o.quota; } },
    GmailApp: {
      getUserLabelByName: function () { return label; }, createLabel: function () { return label; },
      getThreadById: function (id) { return o.threads[id] || null; },
      getMessageById: function (id) { if (!(o.messages || {})[id]) throw new Error('not found'); return o.messages[id]; },
      createDraft: function (to, subj, body, opts) { calls.push(['draft', to, subj, opts]); return { send: function () { return { getThread: function () { return o.newThread; } }; } }; },
      search: function (q, start, max) { calls.push(['search', q]); return (o.inbox || []).slice(start, start + max); }
    },
    UrlFetchApp: { fetch: function (url, opt) {
      var name = url.split('/rpc/')[1], args = JSON.parse(opt.payload); calls.push([name, args]);
      var r = o.rpc(name, args); var code = r && r.code || 200;
      return { getResponseCode: function () { return code; }, getContentText: function () { return r && r.body != null ? JSON.stringify(r.body) : ''; } };
    } }
  };
  vm.createContext(ctx);
  vm.runInContext(read('../../mail/bridge.gs'), ctx);
  return { ctx: ctx, calls: calls, props: props, triggers: triggers, o: o };
}
function fakeMsg(from, extra) { return Object.assign({ getFrom: function () { return from; }, getReplyTo: function () { return ''; } }, extra); }
function fakeThread(id, msgs, extra) {
  return Object.assign({ getId: function () { return id; }, getMessages: function () { return msgs; }, addLabel: function () {},
    getLastMessageDate: function () { return new Date('2026-12-15T09:00:00Z'); }, getFirstMessageSubject: function () { return 'S ' + id; } }, extra);
}
function fakeFile(name, size, mime) {
  return { getName: function () { return name; }, getSize: function () { return size; }, getContentType: function () { return mime; },
    getBytes: function () { return Array.prototype.slice.call(Buffer.from('x'.repeat(Math.min(size, 10)))); } };
}
function gmailMsg(id, from, files, inline) {
  return { getAttachments: function (opt) {
      if (!opt || typeof opt.includeInlineImages !== 'boolean') throw new Error('要写明要不要内文图片');
      return opt.includeInlineImages ? (files || []).concat(inline || []) : (files || []); },
    getId: function () { return id; }, getFrom: function () { return from; }, getTo: function () { return 'hq@x.test'; }, isDraft: function () { return false; }, isInTrash: function () { return false; },
    getDate: function () { return new Date('2026-12-15T09:00:00Z'); }, getPlainBody: function () { return 'hello'; } };
}

t('桥寄信：信寄出后加标签出错，还是回报「已寄出」，不会让人再寄一次', function () {
  var replied = [], jobs = [{ id: 7, kind: 'reply', thread_id: 'T1', body: 'Thanks' }];
  var th = fakeThread('T1', [fakeMsg('A <a@x.test>', { reply: function (b) { replied.push(b); } }), fakeMsg('hq@x.test')],
    { addLabel: function () { throw new Error('label quota'); } });
  var g = fakeGas({ threads: { T1: th }, rpc: function (n) { return n === 'mail_bridge_pull' ? { body: jobs.splice(0, 1) } : {}; } });
  g.ctx.sendOutbox('KEY', 'hq@x.test');
  assert.deepStrictEqual(replied, ['Thanks']);
  var done = g.calls.filter(function (c) { return c[0] === 'mail_bridge_done'; });
  assert.strictEqual(done.length, 1);
  assert.strictEqual(done[0][1].p_ok, true);
  assert.strictEqual(done[0][1].p_thread, 'T1');
  assert.strictEqual(g.calls.filter(function (c) { return c[0] === 'mail_bridge_pull'; })[0][1].p_limit, 1);   // 一次拿一封
});

t('快看一次：有信马上寄（正在收信、传附件也寄）；没新信就结束；有新信才收；今天的次数用完就不跑', function () {
  var replied = [], jobs = [{ id: 7, kind: 'reply', thread_id: 'T1', body: 'Hi' }], url = 'https://script.google.com/macros/s/' + 'a'.repeat(30) + '/exec';
  var th = fakeThread('T1', [fakeMsg('A <a@x.test>', { reply: function (b) { replied.push(b); } })]);
  var g = fakeGas({ syncing: true, noCache: true, webUrl: url, threads: { T1: th }, props: { BRIDGE_KEY: 'KEY', LAST_SYNC: '1767000000000', WEB_URL: url }, rpc: function (n) { return n === 'mail_bridge_pull' ? { body: jobs.splice(0, 1) } : { body: 0 }; } });
  var go = function () { return JSON.parse(g.ctx.doGet({ parameter: { q: '1' } }).text); }, count = function (n) { return g.calls.filter(function (c) { return c[0] === n; }).length; };
  assert.deepStrictEqual(go(), { ok: true }); assert.deepStrictEqual(replied, ['Hi']); assert.strictEqual(count('mail_bridge_push'), 0);
  assert.strictEqual(g.calls.filter(function (c) { return c[0] === 'mail_bridge_hello'; })[0][1].p_quick, true);   // 旧版交过同一个网址，换新版还是要再讲一次
  assert.ok(/ after:1766999980$/.test(g.calls.filter(function (c) { return c[0] === 'search'; })[0][1]));
  g.o.syncing = false; g.o.inbox = [fakeThread('N', [gmailMsg('m1', 'b@x.test')], { getLastMessageDate: function () { return new Date(); } })]; assert.strictEqual(go().synced, true); assert.ok(count('mail_bridge_push') >= 1); assert.strictEqual(count('mail_bridge_hello'), 1);
  var q = JSON.parse(g.props.QUICK); assert.strictEqual(q.n, 2); g.props.QUICK = JSON.stringify({ day: q.day, n: 3000, ms: 0 }); var before = g.calls.length; assert.deepStrictEqual(go(), { ok: false, wait: true }); assert.strictEqual(g.calls.length, before);
  g.props.QUICK = JSON.stringify({ day: '昨天', n: 4000, ms: 0 }); assert.strictEqual(go().ok, true); assert.strictEqual(JSON.parse(g.props.QUICK).n, 1);
  g.props.QUICK = JSON.stringify({ day: q.day, n: 5, ms: 61 * 60000 }); jobs.push({ id: 8, kind: 'reply', thread_id: 'T1', body: 'Hi2' }); before = count('search'); assert.deepStrictEqual(go(), { ok: true, wait: true }); assert.deepStrictEqual(replied, ['Hi', 'Hi2']); assert.strictEqual(count('search'), before); assert.strictEqual(JSON.parse(g.props.QUICK).n, 6); assert.ok(JSON.parse(g.props.QUICK).ms >= 61 * 60000);   // 看新信的份用完：信照寄
  g.props.QUICK = JSON.stringify({ day: q.day, n: 5, ms: 90 * 60000 }); assert.deepStrictEqual(go(), { ok: false, wait: true });
  g.o.noCache = false; g.props.QUICK = '{}'; before = g.calls.length; assert.deepStrictEqual(go(), { ok: false, wait: true }); assert.strictEqual(g.calls.length, before);   // 2 秒内再叫：不跑
});

t('刚寄出的回信：Gmail 那封还没同步进来就照样显示，进来了就不重复', function () {
  var o = [{ id: 1, picked_at: '2026-01-01T00:00:10Z' }, { id: 2, picked_at: '2026-01-01T00:00:40Z' }], ids = function (ms) { return M.justSent(o, ms.map(function (x) { return { sent_at: x }; })).map(function (x) { return x.id; }); };
  assert.deepStrictEqual(ids(['2025-12-31T23:00:00Z']), [1, 2]); assert.deepStrictEqual(ids(['2026-01-01T00:00:11Z']), [2]); assert.deepStrictEqual(ids(['2026-01-01T00:00:11Z', '2026-01-01T00:00:41Z']), []);
});

t('桥寄信：对方的回信地址跟寄件人不同就不寄，回报原因', function () {
  var replied = [], jobs = [{ id: 8, kind: 'reply', thread_id: 'T2', body: 'x' }];
  var th = fakeThread('T2', [fakeMsg('A <a@x.test>', { getReplyTo: function () { return 'evil@y.test'; }, reply: function (b) { replied.push(b); } })]);
  var g = fakeGas({ threads: { T2: th }, rpc: function (n) { return n === 'mail_bridge_pull' ? { body: jobs.splice(0, 1) } : {}; } });
  g.ctx.sendOutbox('KEY', 'hq@x.test');
  assert.deepStrictEqual(replied, []);
  var done = g.calls.filter(function (c) { return c[0] === 'mail_bridge_done'; })[0][1];
  assert.strictEqual(done.p_ok, false);
  assert.ok(/evil@y\.test/.test(done.p_error));
});

t('桥寄信：今天额度用完就不拿信', function () {
  var g = fakeGas({ quota: 0, rpc: function () { throw new Error('不该呼叫云端'); } });
  g.ctx.sendOutbox('KEY', 'hq@x.test');
  assert.ok(!g.calls.some(function (c) { return c[0] === 'mail_bridge_pull'; }));
});

t('桥收信：没有新信也送一次（云端靠这个知道收信还活着）', function () {
  var g = fakeGas({ inbox: [], rpc: function () { return { body: 0 }; } });
  g.ctx.syncInbox('KEY', 'hq@x.test');
  var push = g.calls.filter(function (c) { return c[0] === 'mail_bridge_push'; });
  assert.strictEqual(push.length, 1);
  assert.deepStrictEqual(push[0][1].p_threads, []);
  assert.ok(Number(g.props.LAST_SYNC) > 0);
  assert.ok(/newer_than:2d/.test(g.calls[0][1]));
});

t('桥收信：一批里有一串送不进去（400）就一串一串送、跳过坏的，照样往前推', function () {
  var inbox = [fakeThread('G', [gmailMsg('m1', 'a@x.test')]), fakeThread('BAD', [gmailMsg('m2', 'b@x.test')])];
  var got = [];
  var g = fakeGas({ inbox: inbox, props: { LAST_SYNC: String(Date.parse('2026-12-15T00:00:00Z')) }, rpc: function (n, a) {
    if (a.p_threads.some(function (t) { return t.id === 'BAD'; })) return { code: 400, body: { message: 'bad json' } };
    a.p_threads.forEach(function (t) { got.push(t.id); }); return { body: 1 };
  } });
  g.ctx.syncInbox('KEY', 'hq@x.test');
  assert.deepStrictEqual(got, ['G']);
  assert.ok(g.calls.some(function (c) { return c[0] === 'log' && /BAD/.test(c[1]); }));
  assert.ok(Number(g.props.LAST_SYNC) > Date.parse('2026-12-15T00:00:00Z'));
  assert.ok(/after:2026\/12\/14/.test(g.calls.filter(function (c) { return c[0] === 'search'; })[0][1]));   // 从上次同步的前一天起
});

t('桥收信：每封信带附件数（不算签名档小图）', function () {
  var sent;
  var g = fakeGas({ inbox: [fakeThread('G', [gmailMsg('m1', 'a@x.test', [fakeFile('a.pdf', 5, 'application/pdf'), fakeFile('b.jpg', 9, 'image/jpeg')]), gmailMsg('m2', 'b@x.test')])],
    rpc: function (n, a) { sent = a.p_threads; return { body: 1 }; } });
  g.ctx.syncInbox('KEY', 'hq@x.test');
  assert.deepStrictEqual(sent[0].messages.map(function (m) { return m.files; }), [2, 0]);
});

function need(list) { return list.map(function (x) { return typeof x === 'string' ? { id: x, have: [] } : x; }); }
function filesGas(msgs, needed, rpc, props) {
  return fakeGas({ messages: msgs, props: props, rpc: function (n, a) {
    if (n === 'mail_bridge_files_needed') return { body: need(needed) };
    return rpc ? rpc(n, a) : { body: true };
  } });
}
function only(g, name) { return g.calls.filter(function (c) { return c[0] === name; }).map(function (c) { return c[1]; }); }
function pdf(name) { return fakeFile(name || 'a.pdf', 5, 'application/pdf'); }

t('桥附件：小的传内容、超过 25 MB 的只记档名，处理完跟云端说好了；云端已经收到的不重传', function () {
  var big = 26 * 1024 * 1024;
  var g = filesGas({ m1: gmailMsg('m1', 'a@x.test', [fakeFile('报名表.pdf', 5, 'application/pdf'), fakeFile('影片.mp4', big, 'video/mp4')]),
    m2: gmailMsg('m2', 'b@x.test', [pdf('x.pdf'), pdf('y.pdf')]) }, ['m1', { id: 'm2', have: [0] }]);
  g.ctx.syncFiles('KEY', Date.now() + 60000);
  var att = only(g, 'mail_bridge_attach');
  assert.strictEqual(att.length, 3);
  assert.deepStrictEqual([att[0].p_idx, att[0].p_name, att[0].p_mime, att[0].p_size, att[0].p_note], [0, '报名表.pdf', 'application/pdf', 5, null]);
  assert.strictEqual(Buffer.from(att[0].p_data, 'base64').toString(), 'xxxxx');
  assert.deepStrictEqual([att[1].p_idx, att[1].p_data, att[1].p_note], [1, null, '太大（26.0 MB），只能到 Gmail 看']);
  assert.deepStrictEqual([att[2].p_gmail_id, att[2].p_idx, att[2].p_name], ['m2', 1, 'y.pdf']);
  assert.deepStrictEqual(only(g, 'mail_bridge_files_done').map(function (a) { return a.p_gmail_id; }), ['m1', 'm2']);
});

t('桥附件：5–25 MB 的分段传，接起来一个字不差；传到一半云端断线就停下，不说好了', function () {
  var len = 9 * 1024 * 1024 + 5, raw = Buffer.alloc(len); for (var i = 0; i < len; i += 1000) raw[i] = i % 251;
  var f = Object.assign(fakeFile('照片.jpg', len, 'image/jpeg'), { getBytes: function () { return Array.prototype.slice.call(raw); } });
  var g = filesGas({ m1: gmailMsg('m1', 'a@x.test', [f]) }, ['m1']); g.ctx.syncFiles('KEY', Date.now() + 60000);
  var ps = only(g, 'mail_bridge_part'); assert.deepStrictEqual(ps.map(function (a) { return [a.p_part, a.p_parts, a.p_size]; }), [[0, 3, len], [1, 3, len], [2, 3, len]]);
  assert.ok(Buffer.concat(ps.map(function (a) { return Buffer.from(a.p_data, 'base64'); })).equals(raw)); assert.ok(ps.every(function (a) { return a.p_data.length <= 7000000; }));
  assert.strictEqual(only(g, 'mail_bridge_attach').length, 0); assert.strictEqual(only(g, 'mail_bridge_files_done').length, 1);
  var g2 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [f]) }, ['m1'], function (n, a) { return n === 'mail_bridge_part' && a.p_part === 1 ? { code: 503, body: {} } : { body: true }; });
  assert.throws(function () { g2.ctx.syncFiles('KEY', Date.now() + 60000); }, /503/); assert.strictEqual(only(g2, 'mail_bridge_files_done').length, 0); assert.strictEqual(only(g2, 'mail_bridge_attach').length, 0);
  var g4 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [f]) }, ['m1'], function (n) { if (n === 'mail_bridge_part') throw new Error('Address unavailable'); return { body: true }; });
  assert.throws(function () { g4.ctx.syncFiles('KEY', Date.now() + 60000); }, /Address unavailable/); assert.strictEqual(only(g4, 'mail_bridge_attach').length, 0, '断网不能记成读不到');
  var g3 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [f]) }, ['m1'], function (n) { return n === 'mail_bridge_part' ? { code: 400, body: {} } : { body: true }; }); g3.ctx.syncFiles('KEY', Date.now() + 60000);
  assert.strictEqual(only(g3, 'mail_bridge_attach')[0].p_note, '传不上来（400）');
});

t('桥附件：Gmail 读不到信不马上放弃，连续 3 次才说好了；中间读到了就重算', function () {
  var g = filesGas({}, ['gone']);
  g.ctx.syncFiles('KEY', Date.now() + 60000);
  g.ctx.syncFiles('KEY', Date.now() + 60000);
  assert.strictEqual(only(g, 'mail_bridge_files_done').length, 0);
  assert.strictEqual(g.props.MISS_gone, '2');
  g.ctx.syncFiles('KEY', Date.now() + 60000);
  assert.deepStrictEqual(only(g, 'mail_bridge_files_done').map(function (a) { return a.p_gmail_id; }), ['gone']);
  assert.ok(!('MISS_gone' in g.props));
  var g2 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [pdf()]) }, ['m1'], null, { MISS_m1: '2' });
  g2.ctx.syncFiles('KEY', Date.now() + 60000);
  assert.strictEqual(only(g2, 'mail_bridge_files_done').length, 1);
  assert.ok(!('MISS_m1' in g2.props));
});

t('桥附件：传不上去（400）改记档名；连档名都记不了这封先不算好；408/429/500 就停', function () {
  var n = 0;
  var g = filesGas({ m1: gmailMsg('m1', 'a@x.test', [pdf()]) }, ['m1'], function (name, a) {
    if (name === 'mail_bridge_attach' && a.p_data) { n++; return { code: 413, body: {} }; }
    return { body: true };
  });
  g.ctx.syncFiles('KEY', Date.now() + 60000);
  var att = only(g, 'mail_bridge_attach');
  assert.strictEqual(n, 1); assert.strictEqual(att[1].p_data, null); assert.strictEqual(att[1].p_note, '传不上来（413）');
  assert.strictEqual(only(g, 'mail_bridge_files_done').length, 1);
  var g1 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [pdf()]) }, ['m1'], function (name) {
    return name === 'mail_bridge_attach' ? { code: 400, body: {} } : { body: true };
  });
  g1.ctx.syncFiles('KEY', Date.now() + 60000);
  assert.strictEqual(only(g1, 'mail_bridge_files_done').length, 0, '第二次也失败，不能说好了');
  assert.strictEqual(g1.props.MISS_m1, '1');
  [503, 408, 429].forEach(function (code) {
    var g2 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [pdf()]) }, ['m1'], function () { return { code: code, body: {} }; });
    assert.throws(function () { g2.ctx.syncFiles('KEY', Date.now() + 60000); }, new RegExp(String(code)));
    assert.strictEqual(only(g2, 'mail_bridge_files_done').length, 0);
  });
  // 同一封每次都逾时：第 3 次放弃它（说好了），错误照样丢出去让执行纪录看得到
  var g4 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [pdf()]) }, ['m1'], function (name) { return name === 'mail_bridge_attach' ? { code: 504, body: {} } : { body: true }; }, { MISS_m1: '2' });
  assert.throws(function () { g4.ctx.syncFiles('KEY', Date.now() + 60000); }, /504/);
  assert.strictEqual(only(g4, 'mail_bridge_files_done').length, 1);
  assert.ok(!('MISS_m1' in g4.props));
});

t('桥附件：读不到附件内容只记档名；时间到了不开始新的、不说好了，下次接着传', function () {
  var broken = pdf('坏.pdf'); broken.getBytes = function () { throw new Error('boom'); };
  var g = filesGas({ m1: gmailMsg('m1', 'a@x.test', [broken]) }, ['m1']);
  g.ctx.syncFiles('KEY', Date.now() + 60000);
  var att = only(g, 'mail_bridge_attach');
  assert.deepStrictEqual([att[0].p_name, att[0].p_data, att[0].p_note], ['坏.pdf', null, '读不到，请再试一次']);
  var g3 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [pdf()]) }, ['m1']);
  g3.ctx.syncFiles('KEY', Date.now() - 1);
  assert.ok(!g3.calls.some(function (c) { return c[0] === 'mail_bridge_attach' || c[0] === 'mail_bridge_files_done'; }));
});

t('桥附件：内文里的照片、名片也算附件，太小的签名档图示不算；一般附件排前面', function () {
  var sent, photo = fakeFile('IMG_0001.jpg', 300 * 1024, 'image/jpeg'), card = fakeFile('名片.png', 12 * 1024, 'image/png'), logo = fakeFile('logo.png', 3 * 1024, 'image/png');
  var g = fakeGas({ inbox: [fakeThread('G', [gmailMsg('m1', 'a@x.test', [pdf('表.pdf')], [photo, card, logo])])], rpc: function (n, a) { sent = a.p_threads; return { body: 1 }; } });
  assert.strictEqual(g.ctx.syncInbox('KEY', 'hq@x.test'), 1, '回传这次有附件的信封数');
  assert.strictEqual(sent[0].messages[0].files, 3);
  var g2 = filesGas({ m1: gmailMsg('m1', 'a@x.test', [pdf('表.pdf')], [photo, card, logo]) }, ['m1']);
  g2.ctx.syncFiles('KEY', Date.now() + 60000);
  assert.deepStrictEqual(only(g2, 'mail_bridge_attach').map(function (a) { return [a.p_idx, a.p_name]; }), [[0, '表.pdf'], [1, 'IMG_0001.jpg'], [2, '名片.png']]);
});

t('桥收信：没新信时 5 分钟才报一次平安（每分钟跑也不会超过每天 90 分钟）', function () {
  var now = Date.now();
  var g = fakeGas({ inbox: [], props: { LAST_BEAT: String(now - 60000) }, rpc: function () { return { body: 0 }; } });
  assert.strictEqual(g.ctx.syncInbox('KEY', 'hq@x.test'), 0);
  assert.strictEqual(only(g, 'mail_bridge_push').length, 0);
  var g2 = fakeGas({ inbox: [], props: { LAST_BEAT: String(now - 6 * 60000) }, rpc: function () { return { body: 0 }; } });
  g2.ctx.syncInbox('KEY', 'hq@x.test');
  assert.strictEqual(only(g2, 'mail_bridge_push').length, 1);
  assert.ok(Number(g2.props.LAST_BEAT) >= now);
  // 连跑几次：没报平安的那次不能把时间改掉，不然永远到不了 5 分钟（页面会误报「同步停了」）
  var g3 = fakeGas({ inbox: [], props: { LAST_BEAT: String(now - 4 * 60000) }, rpc: function () { return { body: 0 }; } });
  g3.ctx.syncInbox('KEY', 'hq@x.test');
  assert.strictEqual(g3.props.LAST_BEAT, String(now - 4 * 60000), '没送就不改');
  g3.props.LAST_BEAT = String(now - 5 * 60000 - 1);
  g3.ctx.syncInbox('KEY', 'hq@x.test');
  assert.strictEqual(only(g3, 'mail_bridge_push').length, 1, '满 5 分钟就报');
  var g4 = fakeGas({ inbox: [], props: {}, rpc: function () { return { code: 503, body: {} }; } });
  assert.throws(function () { g4.ctx.syncInbox('KEY', 'hq@x.test'); });
  assert.ok(!('LAST_BEAT' in g4.props), '云端没收到不算报了平安');
});

t('桥：今天跑超过 60 分钟就自动改成每 5 分钟，隔天改回每 1 分钟', function () {
  var g = fakeGas({ props: { BRIDGE_KEY: 'K', LAST_BEAT: String(Date.now()) }, inbox: [], rpc: function (n) { return { body: n === 'mail_bridge_pull' ? [] : 1 }; } });
  g.ctx.start();
  assert.deepStrictEqual(g.triggers.map(function (t) { return [t.fn, t.n]; }), [['run', 1]]);
  var today = new Date().toISOString().slice(0, 10).replace(/-/g, '/');
  g.props.RUN_DAY = today; g.props.RUN_MS = String(60 * 60000);
  g.ctx.run();
  assert.deepStrictEqual(g.triggers.map(function (t) { return [t.fn, t.n]; }), [['run', 5]], '只留一个定时，改成 5 分钟');
  g.props.RUN_DAY = '1999/01/01';
  g.ctx.run();
  assert.deepStrictEqual(g.triggers.map(function (t) { return t.n; }), [1], '新的一天改回 1 分钟');
  // 建新定时失败：旧的留着，这次同步照样算成功，错误写进执行纪录
  var g2 = fakeGas({ props: { BRIDGE_KEY: 'K', LAST_BEAT: String(Date.now()), EVERY: '1', RUN_DAY: today, RUN_MS: String(60 * 60000) }, inbox: [], triggerFails: true,
    rpc: function (n) { return { body: n === 'mail_bridge_pull' ? [] : 1 }; } });
  assert.doesNotThrow(function () { g2.ctx.run(); });
  assert.ok(g2.calls.some(function (c) { return c[0] === 'error' && /调整跑的频率失败/.test(c[1]); }));
  // 立即同步不算进定时额度；停了以后立即同步不会把定时建回来
  var g3 = fakeGas({ props: { BRIDGE_KEY: 'K', EVERY: '1', RUN_DAY: today, RUN_MS: String(60 * 60000) }, inbox: [], rpc: function (n) { return { body: n === 'mail_bridge_pull' ? [] : 1 }; } });
  g3.ctx.doGet();
  assert.strictEqual(g3.props.RUN_MS, String(60 * 60000));
  assert.strictEqual(g3.triggers.length, 0);
  g3.ctx.stop();
  assert.ok(!('EVERY' in g3.props));
  g3.props.RUN_DAY = '1999/01/01';
  g3.ctx.run();
  assert.strictEqual(g3.triggers.length, 0, '停了就不再自己建定时');
});

t('桥 run：有新附件才马上问云端，不然 10 分钟问一次；只有「立即同步」才交网页网址', function () {
  var url = 'https://script.google.com/macros/s/AKfycbTEST_abcdefghijklmnop12345/exec', now = Date.now();
  var mk = function (props, inbox, webUrl) {
    return fakeGas({ props: Object.assign({ BRIDGE_KEY: 'K' }, props), inbox: inbox || [], webUrl: webUrl, rpc: function (n) {
      return n === 'mail_bridge_pull' ? { body: [] } : n === 'mail_bridge_files_needed' ? { body: [] } : { body: 1 }; } });
  };
  var g = mk({ LAST_BEAT: String(now), LAST_FILES: String(now - 60000) });
  g.ctx.run();
  assert.deepStrictEqual(g.calls.filter(function (c) { return /^mail_bridge_/.test(c[0]); }).map(function (c) { return c[0]; }), ['mail_bridge_pull'], '没事的时候只问有没有信要寄');
  var g2 = mk({ LAST_BEAT: String(now), LAST_FILES: String(now - 60000) }, [fakeThread('G', [gmailMsg('m1', 'a@x.test', [pdf()])])]);
  g2.ctx.run();
  assert.strictEqual(only(g2, 'mail_bridge_files_needed').length, 1, '有新附件马上问');
  var g3 = mk({ LAST_BEAT: String(now), LAST_FILES: String(now - 11 * 60000) }, [], url);
  g3.ctx.run();
  assert.strictEqual(only(g3, 'mail_bridge_files_needed').length, 1, '10 分钟问一次');
  assert.strictEqual(only(g3, 'mail_bridge_hello').length, 0, '定时跑拿到的网址可能是 Google 给错的旧网址，不交');
  g3.ctx.doGet();
  assert.deepStrictEqual(only(g3, 'mail_bridge_hello').map(function (a) { return a.p_url; }), [url], '网页应用程式自己跑的时候才交');
  assert.strictEqual(g3.props.WEB_URL, url + '#q');
  g3.o.webUrl = 'https://script.google.com/macros/s/AKfycbOLD_wrongwrongwrong12345/exec';
  g3.ctx.run();
  assert.strictEqual(only(g3, 'mail_bridge_hello').length, 1, '定时跑不会拿错的网址盖掉对的');
  var g5 = fakeGas({ props: { BRIDGE_KEY: 'K', LAST_BEAT: String(now), LAST_FILES: '0' }, inbox: [], messages: { m1: gmailMsg('m1', 'a@x.test', [pdf()]) },
    rpc: function (n) { return n === 'mail_bridge_pull' ? { body: [] } : n === 'mail_bridge_files_needed' ? { body: need(['m1', 'm1']) } : { body: true }; } });
  g5.ctx.RUN_SECONDS = -1;   // 一开始就时间到
  g5.ctx.run();
  assert.ok(!('LAST_FILES' in g5.props), '时间到还没传完，清掉时间，下一分钟一定接着传');
  var g4 = mk({ LAST_BEAT: String(now) }, [], url.replace('/exec', '/dev'));
  g4.ctx.doGet();
  assert.strictEqual(only(g4, 'mail_bridge_hello').length, 0, '测试用的 /dev 网址不交');
});

t('桥「立即同步」：按了马上跑，15 秒内再按不重跑', function () {
  var g = fakeGas({ props: { BRIDGE_KEY: 'K', LAST_BEAT: String(Date.now()) }, inbox: [], rpc: function (n) { return { body: n === 'mail_bridge_pull' ? [] : 1 }; } });
  assert.deepStrictEqual(JSON.parse(g.ctx.doGet().text), { ok: true });
  assert.deepStrictEqual(JSON.parse(g.ctx.doGet().text), { ok: false, wait: true });
  assert.strictEqual(only(g, 'mail_bridge_pull').length, 1);
  assert.strictEqual(only(g, 'mail_bridge_push').length, 1, '按了一定报平安，页面才知道跑完了');
  var g2 = fakeGas({ props: { BRIDGE_KEY: 'K', MANUAL_DAY: new Date().toISOString().slice(0, 10).replace(/-/g, '/'), MANUAL_N: '300' }, inbox: [],
    rpc: function (n) { return { body: n === 'mail_bridge_pull' ? [] : 1 }; } });
  assert.deepStrictEqual(JSON.parse(g2.ctx.doGet().text), { ok: false, wait: true }, '一天最多 300 次');
  assert.strictEqual(only(g2, 'mail_bridge_pull').length, 0);
});

t('桥附件：有人在页面上等就马上拿——15 秒内再按、定时的正在跑、信暂时读不到，都是下一分钟，不用等 10 分钟', function () {
  var asked = 0, hook = null, mk = function (messages) {
    return fakeGas({ props: { BRIDGE_KEY: 'K', LAST_BEAT: String(Date.now()), LAST_FILES: String(Date.now()) }, inbox: [], messages: messages, rpc: function (n) {
      if (n === 'mail_bridge_pull') return { body: [] };
      if (n === 'mail_bridge_files_needed') { asked++; if (hook) { var h = hook; hook = null; h(); } return { body: messages ? [{ id: 'm1', have: [], want: true }] : [] }; }
      return { body: true }; } });
  };
  var g = mk(); g.ctx.run(); assert.strictEqual(asked, 0, '没人等、也还没到时间：不问'); g.ctx.doGet(); assert.strictEqual(asked, 1);
  assert.strictEqual(JSON.parse(g.ctx.doGet().text).wait, true); assert.strictEqual(asked, 1); g.ctx.run(); assert.strictEqual(asked, 2, '15 秒内按第二个：下一分钟就拿'); g.ctx.run(); assert.strictEqual(asked, 2, '拿过就不再一直问');
  hook = function () { g.props.WANT = '1'; }; g.props.WANT = '1'; g.ctx.run(); assert.strictEqual(asked, 3); g.ctx.run(); assert.strictEqual(asked, 4, '跑到一半有人按：下一次接手');
  asked = 0; var g2 = mk({}); g2.props.WANT = '1'; g2.ctx.run(); g2.ctx.run(); g2.ctx.run(); assert.strictEqual(asked, 3, '信已经删掉：每分钟试，三次就放弃'); assert.strictEqual(g2.props.WANT, '1', '刚按不久云端先不关，下一分钟再问'); assert.strictEqual(only(g2, 'mail_bridge_files_done').length, 1);
});

t('桥收信：读不到附件清单当 0 个，信照样送', function () {
  var sent, m = gmailMsg('m1', 'a@x.test'); m.getAttachments = function () { throw new Error('boom'); };
  var g = fakeGas({ inbox: [fakeThread('G', [m])], rpc: function (n, a) { sent = a.p_threads; return { body: 1 }; } });
  g.ctx.syncInbox('KEY', 'hq@x.test');
  assert.strictEqual(sent[0].messages[0].files, 0);
});

t('桥 run：寄信的错先报，附件出错也报，不会被吞掉', function () {
  var mk = function (pullCode) {
    return fakeGas({ props: { BRIDGE_KEY: 'K', LAST_BEAT: String(Date.now()) }, inbox: [], rpc: function (n) {
      if (n === 'mail_bridge_pull') return pullCode ? { code: pullCode, body: {} } : { body: [] };
      if (n === 'mail_bridge_files_needed') return { code: 503, body: {} };
      return { body: 1 }; } });
  };
  assert.throws(function () { mk(500).ctx.run(); }, /mail_bridge_pull 失败（500）/);
  assert.throws(function () { mk(0).ctx.run(); }, /mail_bridge_files_needed 失败（503）/);
});

t('桥收信：云端连不上（500）就停，不往前推，下次重来', function () {
  var old = String(Date.parse('2026-12-15T00:00:00Z'));
  var g = fakeGas({ inbox: [fakeThread('G', [gmailMsg('m1', 'a@x.test')])], props: { LAST_SYNC: old }, rpc: function () { return { code: 503, body: {} }; } });
  assert.throws(function () { g.ctx.syncInbox('KEY', 'hq@x.test'); }, /503/);
  assert.strictEqual(g.props.LAST_SYNC, old);
});

t('附件预览：只认档案开头的位元组，档名和类型骗不了', function () {
  var pad = function (a) { return a.concat([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); };
  var txt = function (str) { return pad(Array.prototype.map.call(str, function (c) { return c.charCodeAt(0); })); };
  assert.strictEqual(M.viewable(txt('%PDF-1.7')), 'application/pdf');
  assert.strictEqual(M.viewable(pad([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])), 'image/png');
  assert.strictEqual(M.viewable(pad([0xFF, 0xD8, 0xFF, 0xE0])), 'image/jpeg');
  assert.strictEqual(M.viewable(txt('GIF89a')), 'image/gif');
  assert.strictEqual(M.viewable(txt('RIFF\x00\x00\x00\x00WEBPVP8 ')), 'image/webp');
  assert.strictEqual(M.viewable(txt('RIFF\x00\x00\x00\x00WAVEfmt ')), null, 'RIFF 但不是 WEBP（声音档）');
  assert.strictEqual(M.viewable(txt('<html><script>alert(1)</script>')), null, '取名 .pdf 的网页也不会在网页里打开');
  assert.strictEqual(M.viewable(txt('<svg xmlns="http://www.w3.org/2000/svg">')), null, 'SVG 不预览');
  assert.strictEqual(M.viewable(pad([0x50, 0x4B, 0x03, 0x04])), null, 'Word / Excel（zip）照旧下载');
  assert.strictEqual(M.viewable([0x25, 0x50]), null, '太短');
  assert.strictEqual(M.viewable(null), null);
  assert.ok(M.looksImage('IMG_2041.JPG') && M.looksImage('a.webp') && !M.looksImage('a.pdf') && !M.looksImage('a.jpg.exe'));
});

t('页面：信的内容只用 textContent 放，不用 innerHTML', function () {
  var html = read('index.html');
  assert.ok(!/innerHTML/.test(html));
  assert.ok(/<script src="mail\.js\?v=\w+"><\/script>/.test(html));
  assert.ok(/hq\/auth\.js\?v=/.test(html));
  ['list', 'msgs', 'outbox', 'obList', 'reply', 'replyForm', 'bridge', 'queue', 'filters', 'tkStatus', 'mine']
    .forEach(function (id) { assert.ok(html.indexOf('id="' + id + '"') > 0, '少了 #' + id); });
  var used = html.match(/\$\('([\w-]+)'\)/g).map(function (s) { return s.slice(3, -2); });
  used.forEach(function (id) { assert.ok(html.indexOf('id="' + id + '"') > 0, '程序用到 #' + id + ' 但页面没有'); });
});

t('通知页：不用 innerHTML、载入同一份 mail.js、程序用到的元素都在、寄信只走 mail_notice_queue', function () {
  var html = read('../notice/index.html'), mail = read('index.html');
  assert.ok(!/innerHTML/.test(html));
  var v = /mail\.js\?v=(\w+)/.exec(mail)[1];
  assert.ok(html.indexOf('../mail/mail.js?v=' + v) > 0, '两页要载入同一版 mail.js');
  assert.ok(/hq\/auth\.js\?v=/.test(html));
  var used = html.match(/\$\('([\w-]+)'\)/g).map(function (s) { return s.slice(3, -2); });
  used.forEach(function (id) { assert.ok(html.indexOf('id="' + id + '"') > 0, '程序用到 #' + id + ' 但页面没有'); });
  assert.ok(html.indexOf("rpc/mail_notice_queue") > 0 && !/'mail_outbox', \{/.test(html), '通知只能经 mail_notice_queue 排队');
  assert.ok(/HQAuth\.ask\(/.test(html), '寄出前要确认');
  assert.ok(mail.indexOf('#notice') < 0 && mail.indexOf('kind=neq.notice') > 0, '邮件工单里没有通知服务中心的入口，寄出进度也不列通知');
});

t('云端：系统信规则（直接拿 schema.sql 的规则测，假地址）', function () {
  var sql = read('../../mail/schema.sql');
  function rules(name) {
    var m = new RegExp('create function public\\.' + name + '\\(a text\\)[\\s\\S]*?\\$\\$([\\s\\S]*?)\\$\\$;').exec(sql);
    return (m[1].match(/~\* '[^']+'/g) || []).map(function (r) { return new RegExp(r.slice(4, -1), 'i'); });
  }
  var sys = rules('mail_is_system'), auto = rules('mail_is_auto');
  var isSys = function (a) { return sys.some(function (r) { return r.test(a); }); };
  var isAuto = function (a) { return isSys(a) || auto.some(function (r) { return r.test(a); }); };
  assert.ok(sql.indexOf('function public.mail_is_system') < sql.indexOf('function public.mail_is_auto'), '要先建 mail_is_system');
  ['noreply@x.com', 'no-reply+1@x.com', 'do-not-reply@x.com', 'notifications@x.com', 'alerts@bank.example', 'notify+abc@x.com',
    'mailer-daemon@x.com', 'jane.noreply@x.com', 'a@accounts.google.com', 'team@netlify.com', 'noreply@github.com']
    .forEach(function (a) { assert.ok(isAuto(a), a + ' 应该略过'); });
  ['ann@googlemail.com', 'alert.sam@gmail.com', 'notify.me@gmail.com', 'bounce-back@x.com', 'a@notgoogle.com', 'a@google.com.evil.example']
    .forEach(function (a) { assert.ok(!isAuto(a), a + ' 是真人，不能挡'); });
  assert.ok(isSys('no-reply@accounts.google.com') && !isSys('ann@googlemail.com'));
});

t('知行堂首页有「邮件工单」入口，海外客服进得去', function () {
  var hb = read('../index.html');
  assert.ok(/\{ href:'mail\/', title:'邮件工单'/.test(hb), '海外门户的业务功能要有邮件工单');
  assert.ok(/os: \[[^\]]*'handbook\/'/.test(read('../../hq/auth.js')));
});


t('桥寄通知：同一份通知的附件只下载一次，每封都附上', function () {
  var jobs = [{ id: 21, kind: 'notice', notice_id: 5, to: 'a@x.test', subject: 'S', body: 'B1' }, { id: 22, kind: 'notice', notice_id: 5, to: 'b@x.test', subject: 'S', body: 'B2' }];
  var g = fakeGas({ newThread: fakeThread('N1', []), rpc: function (name) {
    if (name === 'mail_bridge_pull') return { body: jobs.splice(0, 1) };
    if (name === 'mail_bridge_notice_files') return { body: [{ name: '通知.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1').toString('base64') }] };
    return { body: null };
  } });
  g.ctx.sendOutbox('k'.repeat(64), 'hq@x.test');
  var drafts = g.calls.filter(function (c) { return c[0] === 'draft'; });
  assert.strictEqual(drafts.length, 2);
  drafts.forEach(function (d) { assert.strictEqual(d[3].attachments.length, 1); assert.strictEqual(d[3].attachments[0].name, '通知.pdf'); assert.strictEqual(Buffer.from(d[3].attachments[0].bytes).toString(), '%PDF-1'); });
  assert.strictEqual(g.calls.filter(function (c) { return c[0] === 'mail_bridge_notice_files'; }).length, 1);
  assert.ok(g.calls.filter(function (c) { return c[0] === 'mail_bridge_pull'; }).every(function (c) { return c[1].p_notices === true; }));   // 新版才拿通知
  var done = g.calls.filter(function (c) { return c[0] === 'mail_bridge_done'; });
  assert.deepStrictEqual(done.map(function (c) { return [c[1].p_id, c[1].p_ok]; }), [[21, true], [22, true]]);
});

t('桥寄通知：附件内容已经清掉就不寄（不会寄出没附件的通知）', function () {
  var jobs = [{ id: 23, kind: 'notice', notice_id: 6, to: 'a@x.test', subject: 'S', body: 'B' }];
  var g = fakeGas({ newThread: fakeThread('N2', []), rpc: function (name) {
    if (name === 'mail_bridge_pull') return { body: jobs.splice(0, 1) };
    if (name === 'mail_bridge_notice_files') return { body: [{ name: 'a.pdf', mime: 'application/pdf', data: null }] };
    return { body: null };
  } });
  g.ctx.sendOutbox('k'.repeat(64), 'hq@x.test');
  assert.strictEqual(g.calls.filter(function (c) { return c[0] === 'draft'; }).length, 0);
  var done = g.calls.filter(function (c) { return c[0] === 'mail_bridge_done'; })[0][1];
  assert.strictEqual(done.p_ok, false); assert.ok(/清掉/.test(done.p_error));
});

t('通知：每个中心各自填称呼；没名字的中心、没填的格子、内文写了别的中心都挡下来', function () {
  var cs = [{ id: 1, code: 'A1', name: '甲中心' }, { id: 2, code: 'A2', name: '乙中心' }, { id: 3, code: 'A3', name: 'A3' }];
  var r = M.noticeDrafts('Reminder [Student Name]', 'Dear [Service Center Name],\n[Student Name]', { 'Student Name': '学员甲' }, cs.slice(0, 2));
  assert.deepStrictEqual(r.problems, []);
  assert.deepStrictEqual(r.items, [{ center_id: 1, subject: 'Reminder 学员甲', body: 'Dear 甲中心 (A1),\n学员甲' }, { center_id: 2, subject: 'Reminder 学员甲', body: 'Dear 乙中心 (A2),\n学员甲' }]);
  assert.ok(/A3/.test(M.noticeDrafts('S', 'Dear [Service Center Name]', {}, cs).problems.join()));
  assert.ok(/Student Name/.test(M.noticeDrafts('S', '[Student Name]', {}, cs.slice(0, 1)).problems.join()));
  assert.ok(/甲中心/.test(M.noticeDrafts('S', 'Dear 甲中心 (A1)', {}, cs.slice(1, 2), cs).problems.join()));
  assert.ok(M.noticeDrafts('S', 'B', {}, []).problems.length);
  assert.ok(M.noticeDrafts('S', 'B', {}, cs.slice(0, 1).concat(new Array(30).fill(cs[1]))).problems.length);   // 超过 30 个
  assert.deepStrictEqual(M.noticeDrafts('S', 'no name needed', {}, [cs[2]]).problems, []);   // 不用称呼的格式，没名字的中心也能寄
});

t('通知附件：最多 5 个、合计 10 MB、不收空档和会执行程序的', function () {
  var f = function (name, size) { return { name: name, size: size }; };
  assert.strictEqual(M.checkFiles([]), '');
  assert.strictEqual(M.checkFiles([f('a.pdf', 900), f('b.jpg', 9 * 1048576)]), '');
  assert.ok(M.checkFiles([1, 2, 3, 4, 5, 6].map(function (i) { return f(i + '.pdf', 1); })));
  assert.ok(M.checkFiles([f('a.pdf', 6 * 1048576), f('b.pdf', 5 * 1048576)]));
  assert.ok(M.checkFiles([f('a.pdf', 0)]));
  assert.ok(/x\.exe/.test(M.checkFiles([f('x.exe', 10)])));
});

t('桥寄通知：拿附件时云端暂时不行，放回排队、这次停下，不当成寄不出去', function () {
  var jobs = [{ id: 24, kind: 'notice', notice_id: 7, to: 'a@x.test', subject: 'S', body: 'B' }];
  var g = fakeGas({ newThread: fakeThread('N3', []), rpc: function (name) {
    if (name === 'mail_bridge_pull') return { body: jobs.splice(0, 1) };
    if (name === 'mail_bridge_notice_files') return { code: 503, body: { message: 'busy' } };
    return { body: null };
  } });
  assert.throws(function () { g.ctx.sendOutbox('k'.repeat(64), 'hq@x.test'); });
  assert.deepStrictEqual(g.calls.filter(function (c) { return c[0] === 'mail_bridge_requeue'; }).map(function (c) { return c[1].p_id; }), [24]);
  assert.strictEqual(g.calls.filter(function (c) { return c[0] === 'mail_bridge_done' || c[0] === 'draft'; }).length, 0);
});

t('云端：不能寄的档案清单跟页面的一样，云端也挡', function () {
  var sql = read('../../mail/schema.sql'), js = read('mail.js');
  var list = function (src, re) { return re.exec(src)[1].split('|').sort().join('|'); };
  var q = /create function public\.mail_bundle_add[\s\S]*?\\\.\(([a-z0-9?|]+)\)\$/.exec(sql);
  assert.ok(q, 'mail_bundle_add 要用副档名清单挡');
  assert.strictEqual(q[1].split('|').sort().join('|'), list(js, /var RISKY = \/\\\.\(([a-z0-9?|]+)\)\$/));
});

t('桥回信：附了档的回信把附件一起寄出，留在同一个邮件串', function () {
  var replied = [], jobs = [{ id: 31, kind: 'reply', thread_id: 'T9', notice_id: 12, body: 'See attached' }];
  var th = fakeThread('T9', [fakeMsg('A <a@x.test>', { reply: function (b, o) { replied.push([b, o]); } })]);
  var g = fakeGas({ threads: { T9: th }, rpc: function (name) {
    if (name === 'mail_bridge_pull') return { body: jobs.splice(0, 1) };
    if (name === 'mail_bridge_notice_files') return { body: [{ name: '收据.pdf', mime: 'application/pdf', data: Buffer.from('%PDF-1').toString('base64') }] };
    return { body: null };
  } });
  g.ctx.sendOutbox('k'.repeat(64), 'hq@x.test');
  assert.strictEqual(replied.length, 1);
  assert.strictEqual(replied[0][0], 'See attached');
  assert.strictEqual(replied[0][1].attachments[0].name, '收据.pdf');
  assert.strictEqual(g.calls.filter(function (c) { return c[0] === 'mail_bridge_done'; })[0][1].p_ok, true);
});

t('云端：附档的回信旧版桥拿不到；手动工单不能回信；新工单会猜服务类型', function () {
  var sql = read('../../mail/schema.sql');
  assert.ok(/\(p_notices or \(o\.kind <> 'notice' and o\.notice_id is null\)\)/.test(sql));
  assert.ok(/kind = 'reply' and exists \(select 1 from public\.mail_tickets t where t\.id = ticket_id and t\.source = 'email'\)/.test(sql));
  assert.ok(/if fresh then[\s\S]*?mail_guess_category/.test(sql));
});

// ── 工单系统（helpdesk）：编号、范围、KPI、筛选排序分页、报表、效率 ──
var NOW = Date.parse('2026-12-17T10:00:00+08:00');
function tk(id, o) {
  return Object.assign({ id: id, subject: '主旨' + id, counterpart: 'u' + id + '@x.test', counterpart_name: '学员' + id, status: 'new', priority: 'medium',
    category: '', assignee: null, source: 'email', snippet: '', created_at: '2026-12-17T09:00:00+08:00', updated_at: '2026-12-17T09:00:00+08:00',
    last_at: '2026-12-17T09:00:00+08:00', first_reply_at: null, solved_at: null }, o || {});
}
var DAY = 86400000, iso = function (ms) { return new Date(ms).toISOString(); };

t('工单：状态五种、优先级三种都有中文', function () {
  assert.deepStrictEqual(Object.keys(M.STATUS), ['new', 'doing', 'waiting', 'done', 'closed']);
  assert.strictEqual(M.STATUS.new, '待处理'); assert.strictEqual(M.STATUS.waiting, '待回复'); assert.strictEqual(M.STATUS.closed, '已关闭');
  assert.deepStrictEqual(M.PRIORITY, { high: '高', medium: '中', low: '低' });
});

t('已解决 3 天内能改回来；没有解决时间的不锁；寄信缺什么', function () {
  assert.strictEqual(M.lockLeft(tk(1, { solved_at: iso(NOW - 2 * DAY) }), NOW), DAY);
  assert.ok(M.lockLeft(tk(1, { solved_at: iso(NOW - 3 * DAY - 1) }), NOW) < 0);
  assert.strictEqual(M.lockLeft(tk(1), NOW), Infinity);
  assert.deepStrictEqual(M.needs(tk(1)), ['负责人', '服务类型']); assert.deepStrictEqual(M.needs(tk(1, { assignee: '假甲', category: '其他' })), []);
  var sql = read('../../mail/schema.sql'); assert.ok(/solved_at < now\(\) - interval '3 days'/.test(sql), '云端也是 3 天');
});

t('工单编号：TK-建单日(本地)-四位编号', function () {
  var d = new Date(2026, 11, 7, 23, 59);   // 本地时间 12/7 深夜
  assert.strictEqual(M.ticketNo({ id: 42, created_at: d.toISOString() }), 'TK-261207-0042');
  assert.strictEqual(M.ticketNo({ id: 123456, created_at: d.toISOString() }), 'TK-261207-123456');
  assert.strictEqual(M.ticketNo({ id: 7 }), 'TK-7');
});

t('范围：我的、待我处理、团队、全部', function () {
  var list = [tk(1), tk(2, { assignee: 'me' }), tk(3, { assignee: 'me', status: 'waiting' }), tk(4, { assignee: 'amy', status: 'doing' }),
    tk(5, { assignee: 'me', status: 'done' }), tk(6, { assignee: 'amy', status: 'waiting' }), tk(7, { status: 'closed' })];
  var ids = function (s) { return list.filter(function (x) { return M.inScope(x, s, 'me'); }).map(function (x) { return x.id; }); };
  assert.deepStrictEqual(ids('mine'), [2, 3, 5]);
  assert.deepStrictEqual(ids('todo'), [1, 2, 3]);        // 还没人回或学员又来信，是我的或还没人接
  assert.deepStrictEqual(ids('team'), [4, 6]);
  assert.deepStrictEqual(ids('all'), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepStrictEqual(ids('overview'), [1, 2, 3, 4, 5, 6, 7]);
});

t('KPI：逾期跟海外门户同一个定义（待处理/待回复、最后来信超过 3 天）', function () {
  var list = [tk(1, { last_at: iso(NOW - 2 * DAY) }), tk(2, { last_at: iso(NOW - 4 * DAY) }), tk(3, { status: 'waiting', last_at: iso(NOW - 8 * DAY) }),
    tk(4, { status: 'doing', last_at: iso(NOW - 9 * DAY) }), tk(5, { status: 'done', solved_at: iso(NOW - 3600000), last_at: iso(NOW - 9 * DAY) }),
    tk(6, { status: 'closed', solved_at: iso(NOW - 2 * DAY) })];
  assert.deepStrictEqual(M.kpis(list, NOW), { open: 4, fresh: 2, doing: 1, waiting: 1, over3: 2, over7: 1, solvedToday: 1 });
});

t('超过 3 天没跟进：待处理/待回复看最后来信；处理中看最后动静（回信、备注、改状态）', function () {
  var list = [tk(1, { status: 'doing', last_at: iso(NOW - 9 * DAY), updated_at: iso(NOW - 4 * DAY) }),
    tk(2, { status: 'doing', last_at: iso(NOW - 9 * DAY), updated_at: iso(NOW - DAY) }),
    tk(3, { status: 'waiting', last_at: iso(NOW - 5 * DAY), updated_at: iso(NOW - DAY) }),   // 写了备注也还是没回学员
    tk(4, { status: 'done', updated_at: iso(NOW - 9 * DAY) })];
  assert.deepStrictEqual(list.filter(function (x) { return M.stale(x, 3, NOW); }).map(function (x) { return x.id; }), [1, 3]);
  assert.strictEqual(M.kpis(list, NOW).over3, 2);
  assert.strictEqual(M.staleDays(list[0], NOW), 4);
});

t('弹窗清单：选了「我是」就列我的和还没人接的；没选就全部；最久的排前面', function () {
  var list = [tk(1, { assignee: '客服甲', last_at: iso(NOW - 4 * DAY) }), tk(2, { assignee: '客服乙', last_at: iso(NOW - 6 * DAY) }),
    tk(3, { last_at: iso(NOW - 9 * DAY) }), tk(4, { assignee: '客服甲', last_at: iso(NOW - DAY) })];
  assert.deepStrictEqual(M.staleList(list, '客服甲', NOW).map(function (x) { return x.id; }), [3, 1]);
  assert.deepStrictEqual(M.staleList(list, '', NOW).map(function (x) { return x.id; }), [3, 2, 1]);
});

t('总览数字卡可以按：未结、逾期筛选', function () {
  var list = [tk(1), tk(2, { status: 'doing', updated_at: iso(NOW - 4 * DAY) }), tk(3, { status: 'done' }), tk(4, { last_at: iso(NOW - 8 * DAY) })];
  var ids = function (o) { return M.query(list, o, NOW).map(function (x) { return x.id; }).sort(); };
  assert.deepStrictEqual(ids({ tab: 'open' }), [1, 2, 4]);
  assert.deepStrictEqual(ids({ tab: 'all', stale: 3 }), [2, 4]);
  assert.deepStrictEqual(ids({ tab: 'all', stale: 7 }), [4]);
  // 「今日解决」：今天标成已解决或已关闭的（跟卡上的数字一样）
  var sv = [tk(5, { status: 'done', solved_at: iso(NOW - 3600000) }), tk(6, { status: 'closed', solved_at: iso(NOW - 2 * 3600000) }), tk(7, { status: 'done', solved_at: iso(NOW - 2 * DAY) }), tk(8)];
  assert.deepStrictEqual(M.query(sv, { tab: 'all', today: 1 }, NOW).map(function (x) { return x.id; }).sort(), [5, 6]);
  assert.strictEqual(M.query(sv, { tab: 'all', today: 1 }, NOW).length, M.kpis(sv, NOW).solvedToday);
  // 页面：七张数字卡都是按钮，并且说清楚按了筛什么
  var html = read('index.html');
  ['kOpen', 'kNew', 'kWait', 'kDoing', 'kOver3', 'kOver7', 'kSolved'].forEach(function (id) {
    assert.match(html, new RegExp('<button[^>]*class="card kpi"[^>]*data-go="[a-z0-9]+"[^>]*>(?:(?!</button>).)*id="' + id + '"', 's'), id + ' 不是可以按的卡');
  });
});

t('封锁寄件人：邮箱或网域，自动转小写；不能封整个公共邮箱网域', function () {
  var BL = [{ id: 1, pattern: 'ads@spam.example' }, { id: 2, pattern: '@bad.example' }, { id: 3, pattern: 'x@bad.example' }], by = function (a) { return (M.blockedBy(BL, a) || {}).id; };
  assert.deepStrictEqual(['Ads@spam.example', 'x@bad.example', 'y@bad.example', 'y@notbad.example', 'bads@spam.example', '', null].map(by), [1, 2, 2, undefined, undefined, undefined, undefined]);
  assert.strictEqual(M.blockPattern(' Ads@Spam.Example '), 'ads@spam.example');
  assert.strictEqual(M.blockPattern('@spam.example'), '@spam.example');
  assert.strictEqual(M.blockPattern('"Promo" <promo@shop.example>'), 'promo@shop.example');   // 从寄件人整段贴过来也行
  assert.strictEqual(M.blockPattern('spam.example'), '');
  assert.strictEqual(M.blockPattern('@gmail.com'), '');
  assert.strictEqual(M.blockPattern('@QQ.com'), '');
  assert.strictEqual(M.blockPattern('someone@gmail.com'), 'someone@gmail.com');
  assert.ok(M.isEmail('a@b.co')); assert.ok(!M.isEmail('a@b')); assert.ok(!M.isEmail('a b@c.d')); assert.ok(!M.isEmail('a@b.c,d@e.f'));
});

t('页面：设定合成一个，里面分页签；新增工单改成写新邮件；动作有确认弹窗', function () {
  var html = read('index.html');
  assert.strictEqual((html.match(/class="it" href="#settings\//g) || []).length, 1, '侧边栏只留一个「设定」');
  ['mail', 'categories', 'templates', 'users', 'system'].forEach(function (k) { assert.match(html, new RegExp('class="set-tabs"[\\s\\S]*href="#settings/' + k + '"'), k); });
  assert.match(html, /id="newBtn"[^>]*>[\s\S]*?写邮件/);
  assert.match(html, /mail_compose_send/);
  assert.ok((html.match(/HQAuth\.ask\(/g) || []).length >= 6, '离职、恢复、封锁、解除封锁、寄新邮件、重新分类都要先确认');
  assert.doesNotMatch(html, /\bconfirm\(/, '用自己的确认弹窗，不用浏览器的 confirm()');
  assert.match(html, /mail_agent_leave/); assert.match(html, /mail_block_add/); assert.match(html, /mail_reclassify/);
  assert.match(html, /<dialog id="staleDlg"/);
  assert.match(html, /mail_compose_retry/, '没寄出的新邮件可以重寄');
});

t('回信框可以贴上或拖进图片（变成附件）', function () {
  var html = read('index.html');
  assert.match(html, /addEventListener\('paste'/);
  assert.match(html, /addEventListener\('drop'/);
});

t('筛选：分页签、服务类型、优先级、指派人（含未指派）、建单日期、搜寻（含工单编号）', function () {
  var list = [tk(1, { category: '订单查询', priority: 'high' }), tk(2, { status: 'waiting', assignee: 'amy', created_at: iso(NOW - 10 * DAY) }),
    tk(3, { status: 'done', subject: 'Refund please', created_at: iso(NOW - 40 * DAY) })];
  var ids = function (o) { return M.query(list, o, NOW).map(function (x) { return x.id; }).sort(); };   // 这里只看筛到哪些
  assert.deepStrictEqual(ids({}), [1, 2, 3]);
  assert.deepStrictEqual(ids({ tab: 'waiting' }), [2]);
  assert.deepStrictEqual(ids({ category: '订单查询' }), [1]);
  assert.deepStrictEqual(ids({ category: '-' }), [2, 3]);   // 未分类
  assert.deepStrictEqual(ids({ priority: 'high' }), [1]);
  assert.deepStrictEqual(ids({ assignee: '-' }), [1, 3]);
  assert.deepStrictEqual(ids({ assignee: 'amy' }), [2]);
  assert.deepStrictEqual(ids({ since: 7 }), [1]);
  assert.deepStrictEqual(ids({ since: 30 }), [1, 2]);
  assert.deepStrictEqual(ids({ q: 'REFUND' }), [3]);
  assert.deepStrictEqual(ids({ q: M.ticketNo(list[1]).toLowerCase() }), [2]);
  assert.deepStrictEqual(ids({ q: 'u1@x' }), [1]);
});

t('KPI 颜色看数字：坏事有就红、没有就青；好事有就青', function () {
  assert.strictEqual(M.tone('over3', 2), 'bad'); assert.strictEqual(M.tone('over7', 0), 'ok');
  assert.strictEqual(M.tone('fresh', 0), 'ok'); assert.strictEqual(M.tone('fresh', 5), '');   // 有待处理是平常事，不报红
  assert.strictEqual(M.tone('waiting', 0), 'ok'); assert.strictEqual(M.tone('waiting', 3), '');
  assert.strictEqual(M.tone('solvedToday', 3), 'ok'); assert.strictEqual(M.tone('solvedToday', 0), '');
  assert.strictEqual(M.tone('open', 9), ''); assert.strictEqual(M.tone('over3', NaN), '');   // 还没载入、未知的格子不上色
  assert.strictEqual(M.tone('nope', 1), '');
});

t('页面上每个 kset 用的颜色名字都认得（打错字会永远不上色）', function () {
  var keys = (read('index.html').match(/kset\('\w+', [^,]+, '(\w+)'\)/g) || []).map(function (x) { return x.match(/'(\w+)'\)$/)[1]; });
  assert.ok(keys.length >= 3, '找不到 kset 呼叫');
  keys.forEach(function (k) { assert.ok(k in M.TONE, 'kset 用了不认得的 ' + k); });
  // 总览那排是用 [格子, 颜色名] 清单传进 kset 的；不上色的只有 open、doing
  var ov = (read('index.html').match(/\[\['kOpen'[^\n]*?\]\]/) || [''])[0].match(/'(\w+)'\]/g) || [];
  assert.ok(ov.length >= 7, '找不到总览的格子清单');
  ov.map(function (x) { return x.slice(1, -2); }).forEach(function (k) { assert.ok(k in M.TONE || k === 'open' || k === 'doing', '总览用了不认得的 ' + k); });
  assert.strictEqual(M.tone('solved', 4), 'ok');
});

t('对话版面：学员靠左、我们靠右，内部备注不混在里面；名字从寄件人取', function () {
  var h = read('index.html');
  assert.ok(h.indexOf('.chat.out{align-self:flex-end') >= 0 && h.indexOf('id="ntList"') > h.indexOf('aria-label="工单资料"'));
  assert.deepStrictEqual(M.parseFrom('"Amy Tan" <amy@example.com>'), { name: 'Amy Tan', addr: 'amy@example.com' });
});

t('排序：建单、更新、优先级（同级看更新）；分页', function () {
  var list = [tk(1, { created_at: iso(NOW - 3 * DAY), updated_at: iso(NOW - 1 * DAY), priority: 'low' }),
    tk(2, { created_at: iso(NOW - 1 * DAY), updated_at: iso(NOW - 3 * DAY), priority: 'high' }),
    tk(3, { created_at: iso(NOW - 2 * DAY), updated_at: iso(NOW - 2 * DAY), priority: 'high' })];
  var ids = function (o) { return M.query(list, o, NOW).map(function (x) { return x.id; }); };
  assert.deepStrictEqual(ids({ sort: 'created' }), [2, 3, 1]);
  assert.deepStrictEqual(ids({ sort: 'created', asc: true }), [1, 3, 2]);
  assert.deepStrictEqual(ids({ sort: 'updated' }), [1, 3, 2]);
  assert.deepStrictEqual(ids({ sort: 'priority' }), [3, 2, 1]);
  var p = M.page([1, 2, 3, 4, 5], 2, 2);
  assert.deepStrictEqual(p, { rows: [3, 4], page: 2, pages: 3, total: 5, from: 3, to: 4 });
  assert.deepStrictEqual(M.page([1, 2, 3], 9, 2).rows, [3]);          // 页码超过就停在最后一页
  assert.deepStrictEqual(M.page([], 1, 20), { rows: [], page: 1, pages: 1, total: 0, from: 0, to: 0 });
});

t('报表：最近 N 天每天新建/解决（本地日期），各类型、优先级、状态数量', function () {
  var today = new Date(NOW); today.setHours(8, 0, 0, 0);
  var at = function (d) { return iso(today.getTime() - d * DAY); };
  var list = [tk(1, { created_at: at(0), category: '订单查询' }), tk(2, { created_at: at(1), status: 'done', solved_at: at(0), priority: 'high', category: '订单查询' }),
    tk(3, { created_at: at(9), status: 'closed', solved_at: at(1) })];
  var s = M.stats(list, 3, NOW);
  assert.deepStrictEqual(s.days.map(function (d) { return [d.created, d.solved]; }), [[0, 0], [1, 1], [1, 1]]);
  assert.strictEqual(s.days[2].label, (today.getMonth() + 1) + '/' + today.getDate());
  assert.deepStrictEqual(s.byCategory, [['订单查询', 2], ['未分类', 1]]);
  assert.deepStrictEqual(s.byPriority, { high: 1, medium: 2, low: 0 });
  assert.deepStrictEqual(s.byStatus, { new: 1, doing: 0, waiting: 0, done: 1, closed: 1 });
});

t('效率：平均第一次回信、平均解决时间、每个人的工作量；时间长度好读', function () {
  var c = NOW - 10 * DAY, H = 3600000;
  var list = [tk(1, { created_at: iso(c), first_reply_at: iso(c + 2 * H), assignee: 'amy', status: 'done', solved_at: iso(c + 24 * H) }),
    tk(2, { created_at: iso(c), first_reply_at: iso(c + 4 * H), assignee: 'amy', status: 'doing' }),
    tk(3, { created_at: iso(c), assignee: 'bob', status: 'closed', solved_at: iso(c + 48 * H) }),
    tk(4, { created_at: iso(c), first_reply_at: iso(c - H) })];   // 我们先寄信的邮件串，不算
  var e = M.efficiency(list);
  assert.strictEqual(e.reply, 3 * H); assert.strictEqual(e.replyN, 2);
  assert.strictEqual(e.solve, 36 * H); assert.strictEqual(e.solveN, 2);
  assert.deepStrictEqual(e.people.map(function (p) { return [p.name, p.open, p.solved]; }), [['amy', 1, 1], ['bob', 0, 1], ['（未指派）', 1, 0]]);
  assert.strictEqual(M.dur(null), '—');
  assert.strictEqual(M.dur(45 * 60000), '45 分钟');
  assert.strictEqual(M.dur(3 * H + 20 * 60000), '3 小时 20 分');
  assert.strictEqual(M.dur(36 * H), '1.5 天');
});
t('报表日期：有夏令时的时区也是连续每天，不会少一天或重复', function () {
  var out = require('child_process').execFileSync(process.execPath, ['-e',
    "var M=require(" + JSON.stringify(path.join(__dirname, 'mail.js')) + ");console.log(M.stats([],10,Date.parse('2027-03-16T12:00:00-04:00')).days.map(function(d){return d.label}).join(' '))"],
    { env: Object.assign({}, process.env, { TZ: 'America/New_York' }) }).toString().trim();
  assert.strictEqual(out, '3/7 3/8 3/9 3/10 3/11 3/12 3/13 3/14 3/15 3/16');
});
t('两页里的程序语法正确（漏一个括号整页就打不开）', function () {
  ['index.html', '../notice/index.html'].forEach(function (f) {
    var html = read(f), re = /<script>([\s\S]*?)<\/script>/g, m, n0 = 0;
    while ((m = re.exec(html))) { n0++; assert.doesNotThrow(function () { new Function(m[1]); }, f + ' 第 ' + n0 + ' 段 <script> 语法错误'); }
    assert.ok(n0 > 0, f + ' 没有内嵌程序');
  });
});
t('回信对象：跟 bridge 一样回给最后一封对方来信的人；名字跟着那封信，像邮箱或编号就不填', function () {
  var tk0 = { counterpart: 'amy@example.com', counterpart_name: 'Amy Tan' };
  var ins = function (from) { return { direction: 'in', from_addr: from }; }, out1 = { direction: 'out', from_addr: 'cs@example.com' };
  assert.deepStrictEqual(M.replyTo(tk0, [ins('Amy Tan <amy@example.com>'), out1]), { addr: 'amy@example.com', name: 'Amy Tan', changed: false });
  assert.deepStrictEqual(M.replyTo(tk0, [ins('amy@example.com')]), { addr: 'amy@example.com', name: 'Amy Tan', changed: false });   // 没显示名称，同一个人
  var b = M.replyTo(tk0, [ins('Amy Tan <amy@example.com>'), out1, ins('"Bob Lee" <BOB@example.com>')]);
  assert.deepStrictEqual(b, { addr: 'bob@example.com', name: 'Bob Lee', changed: true });   // 中途换人：叫后来那个人
  assert.strictEqual(M.replyTo(tk0, [ins('Amy Tan <amy@example.com>'), ins('bob@example.com')]).name, '');   // 换人又没名字：不填，寄出前挡
  assert.strictEqual(M.replyTo(tk0, []).name, '');   // 信还没读到：不填
  assert.strictEqual(M.replyTo(tk0, [ins('A191314 <c@example.com>')]).name, '');
  assert.strictEqual(M.replyTo(tk0, [ins('x@y.com <x@y.com>')]).name, '');
  var en = 'Dear [Student Name],';
  assert.deepStrictEqual(M.tplLeft(M.replyFill(en, { counterpart_name: M.replyTo(tk0, []).name }), en), ['Student Name']);
});
t('回信模版：名字自动填，中英文格子都换；没名字就留着、寄出前挡下来', function () {
  var en = 'Dear [Student Name],\nWe got it.', zh = '[学员姓名] 您好：\n已处理。';
  assert.strictEqual(M.replyFill(en, { counterpart_name: ' Amy Tan ' }), 'Dear Amy Tan,\nWe got it.');
  assert.strictEqual(M.replyFill(zh, { counterpart_name: 'Amy Tan' }), 'Amy Tan 您好：\n已处理。');
  var blank = M.replyFill(en, { counterpart_name: '' });
  assert.strictEqual(blank, en);
  assert.deepStrictEqual(M.tplLeft(blank, en), ['Student Name']);
  assert.deepStrictEqual(M.tplLeft('Dear Amy,\nsee [link]', en), []);   // 客服自己打的 [ ] 不挡
  assert.deepStrictEqual(M.tplLeft(M.replyFill(zh, {}), zh), ['学员姓名']);
});
t('dayLabel: 对话里的日期分隔线', function () {
  var now = new Date(2026, 11, 23, 9, 0).getTime();   // 2026-12-23 星期三
  assert.strictEqual(M.dayLabel(new Date(2026, 11, 23, 0, 5).toISOString(), now), '今天');
  assert.strictEqual(M.dayLabel(new Date(2026, 11, 22, 23, 59).toISOString(), now), '昨天');
  assert.strictEqual(M.dayLabel(new Date(2026, 11, 21, 8, 0).toISOString(), now), '12月21日 星期一');
  assert.strictEqual(M.dayLabel(new Date(2025, 0, 2, 8, 0).toISOString(), now), '2025年1月2日 星期四');
  assert.strictEqual(M.dayLabel('坏掉的', now), '');
  assert.strictEqual(M.dayKey(new Date(2026, 11, 21, 8, 0).toISOString()), M.dayKey(new Date(2026, 11, 21, 23, 0).toISOString()));
});
t('回信格式：只有名单里的标签能寄；网址只收 http、https、邮箱', function () {
  var R = require('./rich.js');
  assert.strictEqual(R.link('example.com/a'), 'https://example.com/a'); assert.strictEqual(R.link('a@b.com'), 'mailto:a@b.com'); assert.strictEqual(R.link('http://x.com'), 'http://x.com'); assert.strictEqual(R.link('HTTPS://X.com/A'), 'https://X.com/A'); assert.strictEqual(R.link('MailTo:a@b.com'), 'mailto:a@b.com');
  assert.ok(new Set(R.COLORS.map(function (x) { return x[1]; })).size === 50 && new Set(R.FONTS.map(function (x) { return x[1]; })).size === R.FONTS.length, '颜色、字体不重复');
  assert.ok(R.COLORS.every(function (x) { return !/#(2b2620|e8eaed)/.test(x[1]); }), '调色盘没有画面的字色：删换行时会混进去');
  R.FONTS.map(function (x) { return 'font-family:' + x[1]; }).concat(R.SIZES.filter(function (x) { return x[1]; }).map(function (x) { return 'font-size:' + x[1]; }), R.COLORS.map(function (x) { return 'color:' + x[1]; })).forEach(function (s) { assert.ok(R.safe('<span style="' + s + '">字</span>'), '选单上有的都要收：' + s); });
  ['javascript:alert(1)', 'data:text/html,x', ' JAVASCRIPT:x', 'https://a.com/"onclick=', 'https://good.example@evil.example/', 'mailto:a@b.com?bcc=c@d.com', '随便写', 'https://a b.com', ''].forEach(function (u) { assert.strictEqual(R.link(u), '', u); });
  ['<div><b>a</b><br></div>', '<span style="font-family:KaiTi, Kaiti SC, serif;color:#b3261e">x</span>', '<a href="https://x.com/?a=1&amp;b=2">x</a>', '1 &lt; 2'].forEach(function (h) { assert.ok(R.safe(h), h); });
  ['<script>x</script>', '<img src=x>', '<b onclick="x">a</b>', '<a href="javascript:x">a</a>', '<a href="https://x.com" onclick="y">a</a>', '<span style="background:url(https://x)">a</span>', '<span style="display:none">a</span>', '<span style="font-size:0px">a</span>', '<span style="position:fixed;top:0">a</span>', '<span style="color:#ffffff;display:none">a</span>', '1 < 2'].forEach(function (h) { assert.ok(!R.safe(h), h); });
  var sql = read('../../mail/schema.sql'), src = read('rich.js'), web = /var OK = \/(.*)\/g;/.exec(src)[1].replace(/\\\//g, '/').replace(/\\s/g, '[:space:]'), db = /regexp_replace\(p,\s*'(.*)', '', 'g'\)/.exec(sql)[1];
  assert.strictEqual(db, web, '网页和云端的名单一样');
  assert.ok(/grant execute on function public\.mail_html_ok\(text\) to authenticated/.test(sql), '客服直接改 mail_outbox（取消、知道了）会用到这条检查');
});
t('谁回的：照寄出那段时间对，直接在 Gmail 回的不乱猜', function () {
  var o = [{ agent: '假甲', picked_at: '2026-12-01T01:00:00Z', sent_at: '2026-12-01T01:00:05Z' }, { agent: '假乙', picked_at: '2026-12-01T01:01:10Z', sent_at: '2026-12-01T01:01:14Z' }, { agent: null, picked_at: '2026-12-01T05:00:00Z', sent_at: '2026-12-01T05:00:04Z' }];
  assert.strictEqual(M.whoSent('2026-12-01T01:00:03Z', o), '假甲'); assert.strictEqual(M.whoSent('2026-12-01T01:01:12Z', o), '假乙');
  assert.strictEqual(M.whoSent('2026-12-01T03:00:00Z', o), ''); assert.strictEqual(M.whoSent('2026-12-01T05:00:02Z', o), ''); assert.strictEqual(M.whoSent('2026-12-01T01:00:03Z', null), '');
  var near = [{ agent: '假丁', picked_at: '2026-12-01T02:00:00Z', sent_at: '2026-12-01T02:00:40Z' }, { agent: '假戊', picked_at: '2026-12-01T02:00:41Z', sent_at: '2026-12-01T02:00:43Z' }];
  assert.deepStrictEqual(M.whoSentAll(['2026-12-01T00:59:20Z', '2026-12-01T01:00:03Z', '2026-12-01T01:00:56Z'], [{ agent: '假甲', picked_at: '2026-12-01T01:00:00Z', sent_at: '2026-12-01T01:00:06Z' }]), ['', '假甲', ''], '一次寄出只配一封，直接在 Gmail 回的不算他的');
  assert.strictEqual(M.whoSent('2026-12-01T02:00:38Z', near), '假丁'); assert.strictEqual(M.whoSent('2026-12-01T02:00:40Z', near), '假丁'); assert.strictEqual(M.whoSent('2026-12-01T02:00:42Z', near), '假戊'); assert.strictEqual(M.whoSent('2026-12-01T02:00:45Z', near), '假戊');
});
t('寄信程序：有格式就带 html，附件照旧；没有就只寄文字', function () {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(B.opts({ body: 'x', html: '<b>x</b>' }, ['f']))), { attachments: ['f'], htmlBody: '<b>x</b>' }); assert.deepStrictEqual(JSON.parse(JSON.stringify(B.opts({ body: 'x', html: null }, null))), {});
});
t('可能是同一件事：同邮箱同主旨，或同一个长号码', () => {
  const D = h => new Date(Date.UTC(2026, 11, 26) - h * 36e5).toISOString(), k = (id, o) => ({ id, subject: '订单问题', counterpart: 'a@x.com', created_at: D(0), snippet: '', prev_id: null, ...o }), me = k(1), go = (l, b) => { const g = M.sameThing(me, b || '', l); return g && [g.t.id, g.dup]; };
  assert.deepStrictEqual(go([k(2, { subject: 'Re: 回复： 订单问题', counterpart: 'A@x.com' })]), [2, true]);
  assert.strictEqual(go([k(2, { created_at: D(15 * 24) }), k(3, { subject: '别的' }), k(4, { counterpart: 'b@x.com' }), k(5, { prev_id: 1 }), me]), null);
  assert.strictEqual(M.sameThing(k(1, { subject: '' }), '', [k(2, { subject: 'Re:' })]), null);   // 没有主旨的不算一样
  assert.deepStrictEqual(go([k(2, { counterpart: 'b@x.com', subject: '问 2026122600001 的事' })], '单号2026122600001，谢谢'), [2, false]);
  assert.strictEqual(go([k(2, { counterpart: 'b@x.com', subject: '电话 +60123456789' })], '电话 +60123456789 短号 123456789'), null);   // 电话、短的号码不算
});

t('tplParts: 模版预览把格子标出来（自动填的、要自己换的）', function () {
  assert.deepStrictEqual(M.tplParts('Dear [Student Name],\nReason: [ Reason ].'),
    [['Dear ', ''], ['[Student Name]', 'auto'], [',\nReason: ', ''], ['[ Reason ]', 'fill'], ['.', '']]);
  assert.deepStrictEqual(M.tplParts('[学员姓名] 您好'), [['[学员姓名]', 'auto'], [' 您好', '']]);
  assert.deepStrictEqual(M.tplParts('没有格子'), [['没有格子', '']]);
  assert.strictEqual(M.tplParts('a [b] c').map(function (x) { return x[0]; }).join(''), 'a [b] c');   // 拼回去跟原文一样
});
(function () {   // 自动称呼
  var g = M.greet;
  [['假学员', '已收到您的资料', '假学员你好'], ['Maria Tan', '已收到您的资料', 'Maria Tan 你好'], ['Maria', 'We received it.', 'Dear Maria,'], ['假学员', '', '假学员你好'], ['', '内容', ''],
    ['假学员', '您好，\n内容', ''], ['假学员', '亲爱的假学员：\n内容', ''], ['Maria', 'Dear Maria,\n\nText', ''], ['Maria', 'hi Maria\nText', ''], ['Maria', 'Good morning, all', ''], ['假学员', '假学员：\n内容', ''], ['假学员', '假学员女士，\n内容', ''],
    ['假学员', '你好像还没付款', '假学员你好'], ['Maria', 'History of your order', 'Dear Maria,'], ['假学员', '第一行\n您好', '假学员你好'], ['假学员', '假学员的申请收到了', '假学员你好'], ['假学员', '您好像还没付款', '假学员你好'], ['假学员', '你好久没回信了', '假学员你好'], ['假学员', '收到，祝您好。', '假学员你好'], ['假学员', '陈小姐的课程已开通', '假学员你好'], ['假学员', '好的，\n我们会处理', '假学员你好'], ['假学员', '新年期间照常上课', '假学员你好'], ['假学员', '晚上好好休息', '假学员你好'], ['假学员', '亲子班已开通', '假学员你好'], ['假学员', '致电给我们', '假学员你好'], ['假学员', '致歉：昨天发错了', '假学员你好'], ['假学员', '致电时间：9点', '假学员你好'], ['假学员', '新年快乐课程，已开通', '假学员你好'], ['假学员', '新年好礼已寄出', '假学员你好'], ['假学员', '新年好多课程', '假学员你好'], ['假学员', '新年快乐啊哈课程', '假学员你好'], ['假学员', '资料已收到😊', '假学员你好'], ['假学员', '😊资料已收到', '假学员你好'], ['Maria', 'Got it 😊', 'Dear Maria,'], ['Maria', 'Merry Christmas & New Year schedule', 'Dear Maria,'], ['假学员', '元旦好像不上课', '假学员你好'], ['假学员', '中秋快乐礼盒已寄出', '假学员你好'], ['Maria', 'Happy New Year class is open', 'Dear Maria,'], ['Maria', 'Merry Christmas class 3pm', 'Dear Maria,'], ['Maria', 'Miss your lesson?\nJoin again', 'Dear Maria,'], ['Maria', 'Mr Tan called\ntoday', 'Dear Maria,'], ['Maria', 'Miss the class again\nplease tell us, thanks', 'Dear Maria,'],  ['假学员', '谢谢，\n内容', '假学员你好'], ['Maria', 'Thank you,\nwe got it', 'Dear Maria,'], ['Maria', 'To reset your password, click here', 'Dear Maria,'], ['Noel', 'Noel,\ntext', ''], ['假学员', '请看 https://classroom.example.com/c/abc/def/ghi/jkl/mno', '假学员你好'], ['假学员', '请寄到 my.long.name@example.com', '假学员你好'], ['假学员', '请提供以下资料：\n订单号', '假学员你好'],
    ['Maria', 'Your course 古筝 is open now.', 'Dear Maria,'], ['Maria', '您的 order 已经收到了', 'Maria 你好'], ['Maria', 'Hi-tech course is open', 'Dear Maria,'],
    // 来信的人自己写的名字：网址、太长、编号不用；看不见的字拿掉
    ['账号异常请到 https://evil.example/login 验证', '内容', ''], ['evil.com 客服', '内容', ''], ['字'.repeat(61), '内容', ''], ['A300001', '内容', ''], ['a@example.com', '内容', ''], ['\u202e\u200b', '内容', ''], ['假学\n\n员', '内容', '假学 员你好'], ['Dr.Lim Ah Kow', '内容', 'Dr.Lim Ah Kow 你好'], ['Mohd.Ali', '内容', 'Mohd.Ali 你好'], ["Siti Nur'ain binti Abdul", '内容', "Siti Nur'ain binti Abdul 你好"]
  ].forEach(function (c) { assert.strictEqual(g(c[0], c[1]), c[2], c.join('｜')); });
  '您好我们已收到|您好请问您的订单号是多少？|您好😊|您好呀，已收到|假学员您好我们已收到|假学员，已收到您的资料|假学员女士，已收到|学员，已收到|您好假学员，已收到|你好啊|嗨，已收到|晚安，已收到|親愛的假学员|各位好，|老师好，|早安，已收到|陈先生，您好|陈小姐，已收到|陈先生：|陈老师，已收到|早上好小明|晚上好呀|中午好，|妳好，|嘿，小明|哈啰，|新年好，|新年快乐，小明|祝您新春快乐！|圣诞节快乐，|亲，已收到|致假学员：|致假学员\n内容|新年快乐学员|新年快樂！|聖誕快樂，|节日快乐，|端午安康，|国庆节快乐！|恭喜发财！|周末愉快，|早，|亲们，|家长好，|同学们好，|新年快乐😊|新年快乐 😊 资料已收到|新年快乐❤️|圣诞快乐🎄资料已收到|新年快乐啊，|新年好呀|新年快乐 资料已收到|恭喜发财🧧|大家好😊|早安☀️|早😊|亲😊|学员😊|假学员 😊 资料收到了|陈小姐😊'.split('|').forEach(function (x) { assert.strictEqual(g('假学员', x), '', '会有两个称呼：' + x); });
  'Maria, we received it|Maria,\nText|Ms Tan,\nText|Hai Maria,|Morning Maria,|Selamat pagi Maria,|Salam Maria,|Hello😊 we got it|Tan, thanks|To Maria,|Dearest Maria,|Hallo Maria,|My dear Maria,|Happy New Year Maria,|Merry Christmas!|Merry Xmas Maria,|Season\'s greetings,|Happy CNY,|Merry Christmas 🎄|Maria 😊|Happy New Year🎉 we got it|Merry Christmas & Happy New Year,|Mr TAN\nwe got it|Happy Deepavali!|Happy New Year Maria we got it|Good night Maria,|Ms Tan\nwe got it'.split('|').forEach(function (x) { assert.strictEqual(g('Maria Tan', x), '', '会有两个称呼：' + x); });
  const t0 = Date.now(); g('假学员', '假学员' + ' '.repeat(20000) + '字'); assert.ok(g('假', '新年快乐' + ' '.repeat(20000) + '字') !== 0 && g('Maria', 'happy new year' + ' a'.repeat(10000)) && Date.now() - t0 < 500, '很多空格会卡住');
})();
t('mask: 送去 AI 前遮掉个人资料（跟 cshandbook tools/test_ticket.mjs 同一批假样本）', function () {
  ['S1234567D', 'K1234567A', 'AB12345C', 'AD_123456', 'AD123456_bank.pdf', 'MEMBER12345', '012.345.6789', '+60.12.345.6789', '0912/345/678', '９１２３ ４５６７', '012‑345‑6789', 'a.b＠x.test', '012-345 6789', '900101-14-5678', 'A12345678'].forEach(function (x) { var m = M.mask(x); assert.ok(/\[(编号|号码|电邮)\]/.test(m) && !/\d{3}/.test(m), x + ' → ' + m); });
  ['RM600', 'RM1,035', 'RM 12000', 'RM12000', 'PV 4630', 'Dec 2026', '6.5', '2026-12-01', '165平衡牌', 'Rp 3.795.000', '1.5.2026'].forEach(function (x) { assert.strictEqual(M.mask(x), x); });
  var at = Date.now(); M.mask('a'.repeat(200000)); M.mask('1 '.repeat(100000)); assert.ok(Date.now() - at < 800, '长信不能卡住');
});
console.log(n + ' passed');
