/**
 * 数易 · 邮件工单桥 —— 放在 csshuyi5796@gmail.com 的 Apps Script 里跑。
 * 每 10 分钟：① 把知行堂「邮件工单」排队的信寄出去 ② 把 Gmail 收件匣的新邮件送进知行堂变成工单。
 *
 * 安装（只做一次，要用 csshuyi5796 登入）：
 *  1. 打开 https://script.google.com → 新项目 → 把这整个文件贴进 Code.gs → 存档。
 *  2. 上方函数选「setup」→ 执行 → 照画面授权（会问 Gmail 和连外网的权限）。
 *  3. 下方「执行纪录」会印出「钥匙指纹」（64 个英文数字）。把指纹交给负责的人设到云端。
 *     钥匙本身只存在这个项目里，不会印出来，也不要给任何人。
 *  4. 云端设好以后，函数选「start」→ 执行：开始每 10 分钟自动跑。想停就执行「stop」。
 *  5. 想马上跑一次：执行「run」。
 *
 * 这个文件没有任何密码：CLOUD_KEY 是公开的网页钥匙（网站上也看得到），真正的通行证是 setup 产生的桥接钥匙。
 */
var CLOUD_URL = 'https://xmtljgxdzhrptsazklls.supabase.co';
var CLOUD_KEY = 'sb_publishable_Z9It450THGdFoj_FItrJOQ_HcWYA0lJ';
var LABEL = 'hq-ticket';            // 从知行堂寄出的邮件串加这个标签，对方回信就会进工单
var EVERY_MINUTES = 10;             // Apps Script 只接受 1、5、10、15、30
var MAX_THREADS = 30;               // shortcut: 每次只看最新 30 个邮件串，10 分钟内超过 30 串有新信才会漏，真遇到再改成分页
var MAX_BODY = 8000;                // 每封信最多存几个字

function setup() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('BRIDGE_KEY');
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('BRIDGE_KEY', key);
  }
  if (!GmailApp.getUserLabelByName(LABEL)) GmailApp.createLabel(LABEL);
  Logger.log('钥匙指纹（交给负责的人设到云端）：' + fingerprint(key));
}

function start() {
  stop();
  ScriptApp.newTrigger('run').timeBased().everyMinutes(EVERY_MINUTES).create();
  Logger.log('已开始：每 ' + EVERY_MINUTES + ' 分钟跑一次。');
}

function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'run') ScriptApp.deleteTrigger(t); });
}

function run() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;            // 上一次还没跑完
  try {
    var key = PropertiesService.getScriptProperties().getProperty('BRIDGE_KEY');
    if (!key) throw new Error('还没执行 setup');
    var me = Session.getEffectiveUser().getEmail().toLowerCase();
    sendOutbox(key, me);
    syncInbox(key, me);
  } finally {
    lock.releaseLock();
  }
}

// ① 寄信：先看今天还能寄几封（免费 Gmail 每天 100 位收件人），只拿这么多
function sendOutbox(key, me) {
  var quota = MailApp.getRemainingDailyQuota();
  if (quota <= 0) { Logger.log('今天的寄信额度用完了，明天再寄'); return; }
  var jobs = rpc('mail_bridge_pull', { p_key: key, p_limit: Math.min(quota, 10) }) || [];
  var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  jobs.forEach(function (job) {
    var thread = null, err = null;
    try {
      if (job.kind === 'reply') {
        thread = job.thread_id ? GmailApp.getThreadById(job.thread_id) : null;
        if (!thread) throw new Error('找不到原来的邮件串');
        var them = lastFromOthers(thread.getMessages(), me);
        if (!them) throw new Error('这个邮件串没有对方寄来的信，不知道回给谁');
        them.reply(job.body);                     // 回给来信的人，留在同一个邮件串
      } else {
        if (!job.to) throw new Error('服务中心邮箱已停用或找不到');
        thread = GmailApp.createDraft(job.to, job.subject, job.body).send().getThread();
      }
      thread.addLabel(label);
    } catch (e) {
      err = String((e && e.message) || e);
    }
    // 回报失败就停：云端 30 分钟后会把这封标成「中断」、请人去 Gmail 确认，不会重寄
    rpc('mail_bridge_done', { p_key: key, p_id: job.id, p_ok: !err, p_error: err, p_thread: thread && !err ? thread.getId() : null });
  });
}

// ② 收信：收件匣和有标签的邮件串（两天内），只送上次同步后有新信的；同一封信云端只收一次
function syncInbox(key, me) {
  var props = PropertiesService.getScriptProperties();
  var last = Number(props.getProperty('LAST_SYNC') || 0), started = Date.now();
  var q = '{in:inbox label:' + LABEL + '} -in:chats -category:promotions -category:social newer_than:2d';
  var threads = GmailApp.search(q, 0, MAX_THREADS), batch = [];
  threads.forEach(function (th) {
    if (th.getLastMessageDate().getTime() < last - 5 * 60000) return;
    var msgs = th.getMessages().filter(function (m) { return !m.isDraft() && !m.isInTrash(); }).slice(-10);
    batch.push({ id: th.getId(), subject: th.getFirstMessageSubject(), messages: msgs.map(function (m) {
      return { id: m.getId(), from: m.getFrom(), to: m.getTo(), date: m.getDate().toISOString(), body: clip(m.getPlainBody(), MAX_BODY) };
    }) });
    if (batch.length === 10) { rpc('mail_bridge_push', { p_key: key, p_me: me, p_threads: batch }); batch = []; }
  });
  if (batch.length) rpc('mail_bridge_push', { p_key: key, p_me: me, p_threads: batch });
  props.setProperty('LAST_SYNC', String(started));    // 全部送成功才往前推
}

function rpc(name, args) {
  var r = UrlFetchApp.fetch(CLOUD_URL + '/rest/v1/rpc/' + name, {
    method: 'post', contentType: 'application/json', headers: { apikey: CLOUD_KEY },
    payload: JSON.stringify(args), muteHttpExceptions: true
  });
  var code = r.getResponseCode(), text = r.getContentText();
  if (code >= 300) throw new Error(name + ' 失败（' + code + '）：' + text.slice(0, 200));
  return text ? JSON.parse(text) : null;
}

// ---- 下面是纯函数（node mail/test.js 会测） ----

// 「名字 <a@b.c>」→ a@b.c
function addr(s) {
  var m = /<([^<>]+)>/.exec(String(s || ''));
  return (m ? m[1] : String(s || '').split(',')[0]).trim().toLowerCase();
}

// 从后往前找对方寄来的最后一封（不是我们自己寄的）
function lastFromOthers(msgs, me) {
  for (var i = msgs.length - 1; i >= 0; i--) if (addr(msgs[i].getFrom()) !== me) return msgs[i];
  return null;
}

// 去掉回信里引用的旧信（「On … wrote:」「在 … 写道：」「-----Original Message-----」），太长就截断
function clip(body, max) {
  var s = String(body || '').replace(/\r\n/g, '\n');
  var m = /\n(?:On [^\n]{4,200}wrote:|在[^\n]{4,200}写道：|-{3,} ?Original Message ?-{3,}|From: [^\n]+\nSent: )/i.exec(s);
  if (m) s = s.slice(0, m.index);
  s = s.replace(/\s+$/, '');
  return s.length > max ? s.slice(0, max) + '\n…（太长，后面省略。完整内容请到 Gmail 看）' : s;
}

// 钥匙的 sha256（十六进位小写），跟云端 encode(digest(key,'sha256'),'hex') 一样
function fingerprint(key) {
  return hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key, Utilities.Charset.UTF_8));
}
function hex(bytes) {
  return bytes.map(function (b) { return ((b < 0 ? b + 256 : b) + 256).toString(16).slice(1); }).join('');
}

if (typeof module !== 'undefined') module.exports = { addr: addr, clip: clip, hex: hex, lastFromOthers: lastFromOthers };
