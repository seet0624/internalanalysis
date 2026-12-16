// node handbook/mail/test.js —— 邮件工单：页面的纯逻辑、Gmail 桥的纯函数、页面结构。只用假资料
var assert = require('assert');
var fs = require('fs'), path = require('path');
var M = require('./mail.js');
var B = require('../../mail/bridge.gs');
var n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }
var read = function (p) { return fs.readFileSync(path.join(__dirname, p), 'utf8'); };

var TPL = { subject: 'Reminder – [Student Name] ([Order No.])', body: 'Dear [Service Center Name],\nStudent: [Student Name]\nOrder: [Order No.]\nPaid: [ Payment Date ]' };

t('格子：照顺序、不重复、服务中心名称不用填', function () {
  assert.deepStrictEqual(M.fields(TPL), ['Student Name', 'Order No.', 'Payment Date']);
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
  assert.ok(/everyMinutes\(EVERY_MINUTES\)/.test(src) && /EVERY_MINUTES = (1|5|10|15|30);/.test(src));
});

t('页面：信的内容只用 textContent 放，不用 innerHTML', function () {
  var html = read('index.html');
  assert.ok(!/innerHTML/.test(html));
  assert.ok(/<script src="mail\.js\?v=\w+"><\/script>/.test(html));
  assert.ok(/hq\/auth\.js\?v=/.test(html));
  ['list', 'msgs', 'reply', 'replyForm', 'dlg', 'center', 'tpl', 'fields', 'subj', 'body', 'send', 'miss', 'bridge', 'queue', 'filters', 'tkStatus', 'mine']
    .forEach(function (id) { assert.ok(html.indexOf('id="' + id + '"') > 0, '少了 #' + id); });
  var used = html.match(/\$\('([\w-]+)'\)/g).map(function (s) { return s.slice(3, -2); });
  used.forEach(function (id) { assert.ok(html.indexOf('id="' + id + '"') > 0, '程序用到 #' + id + ' 但页面没有'); });
});

t('知行堂首页有「邮件工单」入口，海外客服进得去', function () {
  assert.ok(read('../index.html').indexOf('href="mail/"') > 0);
  assert.ok(/os: \[[^\]]*'handbook\/'/.test(read('../../hq/auth.js')));
});

console.log(n + ' passed');
