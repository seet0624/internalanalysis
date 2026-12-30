/**
 * 数易 · 邮件工单桥 —— 放在 csshuyi5796@gmail.com 的 Apps Script 里跑。
 * 每 1 分钟：① 把知行堂「邮件工单」排队的信（回信、「通知服务中心」的通知，连同附件）寄出去 ② 把 Gmail 收件匣的新邮件送进知行堂变成工单 ③ 把信里的附件传上去（每个最多 25 MB，大的分段传）。
 * 页面上按「立即同步」也会马上跑一次（要先做下面第 6 步）。
 * 客服按寄出、或有人开着邮件工单页面时，页面会叫它快快看一次（quick）：有信要寄马上寄，有新信才收。
 * 更新这个文件：整个贴上盖掉旧的 → 存档 → 函数选「start」执行一次 → 部署 › 管理部署作业 › 编辑（铅笔）› 版本选「新版本」› 部署。
 *   （不发布新版本的话，定时跑的是新程序，「立即同步」跑的还是旧程序）
 *
 * 安装（只做一次，要用 csshuyi5796 登入）：
 *  1. 打开 https://script.google.com → 新项目 → 把这整个文件贴进 Code.gs → 存档。
 *  2. 上方函数选「setup」→ 执行 → 照画面授权（会问 Gmail 和连外网的权限）。
 *  3. 下方「执行纪录」会印出「钥匙指纹」（64 个英文数字）。把指纹交给负责的人设到云端。
 *     钥匙本身只存在这个项目里，不会印出来，也不要给任何人。
 *  4. 云端设好以后，函数选「start」→ 执行：开始每 1 分钟自动跑。想停就执行「stop」。
 *     （以前设过每 10 分钟的，再执行一次「start」就会换成每 1 分钟）
 *  5. 想马上跑一次：执行「run」。
 *  6. 页面的「立即同步」：右上「部署」› 新增部署作业 › 类型选「网页应用程式」›
 *     执行身分「我」、存取权「所有人」› 部署 → 照画面授权 → 在浏览器打开一次画面上的「网页应用程式网址」（结尾 /exec），
 *     看到 {"ok":true} 就好：网址会自己交给云端（只有登入的同事看得到）。以后新增部署作业、网址换了，也要再打开一次。
 *
 * 这个文件没有任何密码：CLOUD_KEY 是公开的网页钥匙（网站上也看得到），真正的通行证是 setup 产生的桥接钥匙。
 */
var CLOUD_URL = 'https://xmtljgxdzhrptsazklls.supabase.co';
var CLOUD_KEY = 'sb_publishable_Z9It450THGdFoj_FItrJOQ_HcWYA0lJ';
var LABEL = 'hq-ticket';            // 从知行堂寄出的邮件串加这个标签，对方回信就会进工单
var EVERY_MINUTES = 1;              // Apps Script 只接受 1、5、10、15、30
var BEAT_MINUTES = 5;               // 没有新信时，隔几分钟才跟云端报一次平安（免费账号的定时执行一天合计只能跑 90 分钟，每次要短）
var FILES_MINUTES = 10;             // 没有新附件时，隔几分钟才问一次云端有没有附件要补传
var SLOW_MINUTES = 5;               // 今天已经跑了 BUDGET_MINUTES 分钟，就自动改成每 SLOW_MINUTES 分钟跑一次，隔天再改回来
var BUDGET_MINUTES = 60;            // 免费账号定时执行一天合计最多 90 分钟，留 30 分钟余裕（Google 那边还有启动时间算不到）
var QUICK_PER_DAY = 3000;           // 页面叫的「快看一次」一天最多几次、合计最多跑几分钟；用完当天就回到每分钟一次（免费账号一天读写设定 5 万次，跟定时那份一起算）
var QUICK_SEND_MINUTES = 90;        // 看新信的分钟用完后，按寄出还是马上寄，到这个数才停
var QUICK_MINUTES = 60;             // shortcut: Google 没写网页应用程式一天能跑多久，先抓保守的；不够用再调高
var MANUAL_PER_DAY = 300;           // 「立即同步」一天最多跑几次（网址外流也不会被按到额度用光）
var MIN_INLINE = 5 * 1024;          // 放在内文里的图片小于这个大小当成签名档小图示，不收（名片、压缩过的照片常常只有 10–30 KB，要收）
var MAX_THREADS = 300;              // 每次最多送几个有新信的邮件串（多的下次接着送）
var MAX_BODY = 8000;                // 每封信最多存几个字
var MAX_FILE = 25 * 1024 * 1024;    // 附件超过这个大小只记档名（Gmail 自己一封信最多也差不多这么大）
var PART = 4 * 1024 * 1024;         // 超过 5 MB 的切成一段一段传，每段这么大
var RUN_SECONDS = 240;              // 从这次开始跑算起，过了这么多秒就不再开始传新附件，没传完的下次接着传
var MISS_LIMIT = 3;                 // 同一封信的附件连续几次都处理不了才放弃（Gmail 找不到信和暂时出错都是丢错误，分不出来）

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

function start() { every(EVERY_MINUTES); Logger.log('已开始：每 ' + EVERY_MINUTES + ' 分钟跑一次。'); }

// 先建新的定时、成功了才删旧的：中途出错也不会变成完全没有定时
function every(n) {
  var made = ScriptApp.newTrigger('run').timeBased().everyMinutes(n).create();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'run' && t.getUniqueId() !== made.getUniqueId()) ScriptApp.deleteTrigger(t);
  });
  PropertiesService.getScriptProperties().setProperty('EVERY', String(n));
}

function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'run') ScriptApp.deleteTrigger(t); });
  PropertiesService.getScriptProperties().deleteProperty('EVERY');   // 停了就是停了，「立即同步」不会把定时建回来
}

function run() { sync(1000, true); }       // 定时跑：上一次还没跑完就跳过

// waitMs：等上一次跑完最多几毫秒；timed：是定时跑的（只有定时的算进每天 90 分钟）。回传 false 表示没跑到
function sync(waitMs, timed) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(waitMs)) return false;
  var started = Date.now();
  try {
    var key = PropertiesService.getScriptProperties().getProperty('BRIDGE_KEY');
    if (!key) throw new Error('还没执行 setup');
    var me = Session.getEffectiveUser().getEmail().toLowerCase(), sendErr = null;
    try { sendNow(key, me); } catch (e) { sendErr = e; }   // 寄信出错也要照常收信
    var newFiles = syncInbox(key, me);
    var fileErr = null, props = PropertiesService.getScriptProperties(), want = props.getProperty('WANT');
    if (want) props.deleteProperty('WANT');   // 问云端之前就清：跑到一半又有人按，记号会留给下一次
    try {
      if (want || newFiles || started - Number(props.getProperty('LAST_FILES') || 0) >= FILES_MINUTES * 60000) {
        // 今天快用完额度时只传 30 秒。时间到还没传完就清掉时间，下一次一定接着传
        var secs = timed && usedToday(props, started) >= BUDGET_MINUTES * 60000 ? 30 : RUN_SECONDS;
        if (syncFiles(key, started + secs * 1000)) props.setProperty('LAST_FILES', String(started));
        else props.deleteProperty('LAST_FILES');
      }
    } catch (e) { fileErr = e; if (want) props.setProperty('WANT', '1'); }
    // 只在网页应用程式自己跑（按「立即同步」）时交网址：定时跑拿到的常是 Google 给错的旧网址（Google 已知问题 235862472）
    if (!timed) try { hello(key); } catch (e) { console.error('「立即同步」的网址交不出去：' + e.message); }
    if (sendErr) throw sendErr;               // 让执行纪录看得到（寄信的错比附件的错要紧）
    if (fileErr) throw fileErr;
    return true;
  } finally {
    if (timed) try { pace(started); } catch (e) { console.error('调整跑的频率失败：' + e.message); }
    lock.releaseLock();
  }
}

// 记今天跑了多久；快用完每天 90 分钟时改成每 SLOW_MINUTES 分钟跑，隔天自动改回来
function today(t) { return Utilities.formatDate(new Date(t), Session.getScriptTimeZone(), 'yyyyMMdd'); }
function usedToday(props, t) { return props.getProperty('RUN_DAY') === today(t) ? Number(props.getProperty('RUN_MS') || 0) : 0; }

function pace(started) {
  var props = PropertiesService.getScriptProperties();
  var used = usedToday(props, started) + (Date.now() - started);
  props.setProperty('RUN_DAY', today(started)); props.setProperty('RUN_MS', String(used));
  var want = used >= BUDGET_MINUTES * 60000 ? SLOW_MINUTES : EVERY_MINUTES, now = Number(props.getProperty('EVERY') || 0);
  if (now && now !== want) {
    every(want);
    console.warn(want === SLOW_MINUTES ? '今天已经跑了 ' + Math.round(used / 60000) + ' 分钟，改成每 ' + want + ' 分钟跑，明天改回来' : '新的一天，改回每 ' + want + ' 分钟跑');
  }
}

// 寄信用另一把锁：正在收信、传附件时也能马上寄。拿不到＝已经有人在寄，它会寄到没有为止
function sendNow(key, me) {
  var lock = LockService.getUserLock();
  if (!lock.tryLock(1000)) return;
  try { sendOutbox(key, me); } finally { lock.releaseLock(); }
}

// ① 寄信：一次拿一封、寄完马上回报。回报失败就停，最多只有这一封状态不明（云端 30 分钟后请人去 Gmail 确认）
function sendOutbox(key, me) {
  var label = null, files = {};
  for (var i = 0; i < 10; i++) {
    if (MailApp.getRemainingDailyQuota() <= 0) { Logger.log('今天的寄信额度用完了，明天再寄'); return; }
    var job = (rpc('mail_bridge_pull', { p_key: key, p_limit: 1, p_notices: true }) || [])[0];
    if (!job) return;
    label = label || GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);   // 有信要寄才查，省 Gmail 额度
    var thread = null, sent = false, err = null, att = null;
    if (job.notice_id) {
      try { att = noticeFiles(key, job.notice_id, files); } catch (e) {
        // 云端暂时不行：放回排队、这次停下，下次再寄；附件真的不在了才算寄不出去
        if (retryable(e)) { rpc('mail_bridge_requeue', { p_key: key, p_id: job.id }); throw e; }
        att = e;
      }
    }
    try {
      if (job.kind === 'reply') {
        thread = job.thread_id ? GmailApp.getThreadById(job.thread_id) : null;
        if (!thread) throw new Error('找不到原来的邮件串');
        var them = lastFromOthers(thread.getMessages(), me);
        if (!them) throw new Error('这个邮件串没有对方寄来的信，不知道回给谁');
        // reply() 会寄到对方设定的「回信地址」：跟寄件人不一样就不寄，免得寄到页面上没写的人
        var rt = addr(them.getReplyTo());
        if (rt && rt !== addr(them.getFrom())) throw new Error('对方要求回信寄到另一个地址（' + rt + '），请到 Gmail 手动回');
        if (att instanceof Error) throw att;
        them.reply(job.body, mailOpts(job, att));   // 回给来信的人，留在同一个邮件串
        sent = true;
      } else {
        if (!job.to) throw new Error('服务中心邮箱已停用或找不到');
        if (att instanceof Error) throw att;
        var msg = GmailApp.createDraft(job.to, job.subject, job.body, mailOpts(job, att)).send();
        sent = true;
        thread = msg.getThread();
      }
    } catch (e) {
      if (sent) Logger.log('信已寄出，之后出错（不影响）：' + e); else err = String((e && e.message) || e);
    }
    if (sent && thread) { try { thread.addLabel(label); } catch (e) { Logger.log('加标签失败（信已寄出）：' + e); } }
    rpc('mail_bridge_done', { p_key: key, p_id: job.id, p_ok: sent, p_error: err, p_thread: sent && thread ? thread.getId() : null });
  }
}

// 附件，和有粗体、颜色、链接的内容（html 是云端查过标签的；纯文字那份照样一起寄）
function mailOpts(job, att) {
  var o = {};
  if (att) o.attachments = att;
  if (job.html) o.htmlBody = job.html;
  return o;
}

// 「通知服务中心」的附件：从云端拿下来变成档案，同一份通知这次只拿一次。内容已经清掉就不寄，免得寄出没附件的通知
function noticeFiles(key, id, cache) {
  if (!cache[id]) cache[id] = (rpc('mail_bridge_notice_files', { p_key: key, p_notice: id }) || []).map(function (f) {
    if (!f.data) { var gone = new Error('附件已经清掉了，请到网页重新寄一次（通知或回信）'); gone.status = 410; throw gone; }
    return Utilities.newBlob(Utilities.base64Decode(f.data), f.mime, f.name);
  });
  return cache[id];
}

// ② 收信：从上次同步的前一天起，收件匣和有标签的邮件串，一页一页往前看到上次同步为止；同一封信云端只收一次。
// 没有新信时每 BEAT_MINUTES 分钟送一次空的，云端靠这个知道收信还活着。回传这次送了几封有附件的信
function syncInbox(key, me) {
  var props = PropertiesService.getScriptProperties();
  var last = Number(props.getProperty('LAST_SYNC') || 0), started = Date.now(), cutoff = last - 5 * 60000;
  var since = last ? 'after:' + Utilities.formatDate(new Date(last - 86400000), Session.getScriptTimeZone(), 'yyyy/MM/dd') : 'newer_than:2d';
  var q = '{in:inbox label:' + LABEL + '} -in:chats -category:promotions -category:social ' + since;
  var todo = [], done = false;
  for (var start = 0; !done && start < MAX_THREADS; start += 30) {
    var page = GmailApp.search(q, start, 30);
    page.forEach(function (th) { if (th.getLastMessageDate().getTime() >= cutoff) todo.push(th); else done = true; });
    if (page.length < 30) done = true;
  }
  if (!done) Logger.log('一次有超过 ' + MAX_THREADS + ' 个邮件串有新信，较早的下次再送');
  var batch = [], newFiles = 0;
  todo.forEach(function (th) {
    var t = pack(th);
    t.messages.forEach(function (m) { if (m.files) newFiles++; });
    batch.push(t);
    if (batch.length === 10) { push(key, me, batch); batch = []; }
  });
  if (batch.length || !todo.length && started - Number(props.getProperty('LAST_BEAT') || 0) >= BEAT_MINUTES * 60000) push(key, me, batch);
  // 全部送进去才往前推；超过上限时只推到这次送到的最早那串，下次接着送
  props.setProperty('LAST_SYNC', String(done ? started : todo[todo.length - 1].getLastMessageDate().getTime()));
  return newFiles;
}

function pack(th) {
  var msgs = th.getMessages().filter(function (m) { return !m.isDraft() && !m.isInTrash(); }).slice(-10);
  return { id: th.getId(), subject: clean(th.getFirstMessageSubject(), 250), messages: msgs.map(function (m) {
    return { id: m.getId(), from: clean(m.getFrom(), 300), to: clean(m.getTo(), 1000), date: m.getDate().toISOString(), body: clip(m.getPlainBody(), MAX_BODY),
      files: fileCount(m) };
  }) };
}

// ③ 附件：云端说哪几封信的附件还没收到（连同已经收到第几个），就去 Gmail 拿来传上去。签名档里的小图不算。
// 太大的、传不上去的只记档名；整封处理完才跟云端说「好了」。时间到了就停，下次接着传（传过的不重传）
function syncFiles(key, deadline) {
  var todo = rpc('mail_bridge_files_needed', { p_key: key }) || [], props = PropertiesService.getScriptProperties();
  for (var n = 0; n < todo.length && Date.now() < deadline; n++) {
    var id = todo[n].id, have = todo[n].have || [], list, ok = true, late = false;
    try { list = attachments(GmailApp.getMessageById(id)).slice(0, 20); } catch (e) {
      Logger.log('Gmail 读不到这封信或它的附件 ' + id + '：' + e.message);
      ok = false;
    }
    try {
      for (var i = 0; ok && i < list.length; i++) {
        if (have.indexOf(i) >= 0) continue;
        if (Date.now() >= deadline) { late = true; break; }
        if (!upload(key, id, i, list[i])) ok = false;
      }
    } catch (e) {   // 云端暂时不行：整次停下；但同一封一直这样（例如每次都逾时）就放弃它，免得后面的信永远轮不到
      if (giveUp(props, id)) { try { rpc('mail_bridge_files_done', { p_key: key, p_gmail_id: id }); } catch (e2) {} }
      throw e;
    }
    if (late) return false;
    if (ok) props.deleteProperty('MISS_' + id);
    if (ok || giveUp(props, id)) rpc('mail_bridge_files_done', { p_key: key, p_gmail_id: id });
    if (!ok && todo[n].want) props.setProperty('WANT', '1');   // 有人在等：下一分钟就再试，不等 FILES_MINUTES
  }
  return n >= todo.length;   // false：时间到了还没处理完
}

// 同一封连续几次都处理不了（信被删了、Gmail 一直出错、云端一直不收或逾时）才放弃，不然它会一直卡在最前面。
// 放弃时云端会把没收到的附件记成「没传上来」
function giveUp(props, id) {
  var miss = Number(props.getProperty('MISS_' + id) || 0) + 1;
  if (miss < MISS_LIMIT) { props.setProperty('MISS_' + id, String(miss)); return false; }
  props.deleteProperty('MISS_' + id);
  Logger.log('放弃这封的附件 ' + id + '（连续 ' + miss + ' 次处理不了）');
  return true;
}

// 附件：一般附件全收；放在内文里的图片（手机直接贴进信里的照片）也收，只是太小的当成签名档小图不收
// shortcut: 用档名＋大小＋类型认出哪些是一般附件；同名同大小的内文图片会被当成一般附件（少收一个），真的遇到再改用 getHash
function attachments(m) {
  var regular = m.getAttachments({ includeInlineImages: false }), seen = {};
  regular.forEach(function (a) { seen[a.getName() + '|' + a.getSize() + '|' + a.getContentType()] = 1; });
  var inline = m.getAttachments({ includeInlineImages: true }).filter(function (a) {
    return !seen[a.getName() + '|' + a.getSize() + '|' + a.getContentType()] && a.getSize() >= MIN_INLINE;
  }).sort(function (a, b) { return b.getSize() - a.getSize(); });   // 大的在前：一封最多收 20 个，不要让签名档小图把照片挤掉
  return regular.concat(inline);
}

function fileCount(m) {
  try { return Math.min(attachments(m).length, 20); } catch (e) { Logger.log('读不到附件清单 ' + m.getId() + '：' + e.message); return 0; }
}

// 网页应用程式的网址交给云端（页面「立即同步」用）；换了才送
function hello(key) {
  var url = ScriptApp.getService().getUrl(), props = PropertiesService.getScriptProperties();
  if (!url || !/\/exec$/.test(url) || props.getProperty('WEB_URL') === url + '#q') return;
  rpc('mail_bridge_hello', { p_key: key, p_url: url, p_quick: true });   // p_quick：告诉云端这一版会「快看一次」
  props.setProperty('WEB_URL', url + '#q');
}

// 快看一次：先寄信，再问 Gmail 一句有没有新信，没有就结束。多久叫一次由云端管（mail_pulse）
function quick() {
  var props = PropertiesService.getScriptProperties(), started = Date.now(), day = today(started), use = {};
  try { use = JSON.parse(props.getProperty('QUICK') || '{}'); } catch (e) {}
  if (use.day !== day) use = { day: day, n: 0, ms: 0 };
  if (use.n >= QUICK_PER_DAY || use.ms >= QUICK_SEND_MINUTES * 60000) return { ok: false, wait: true };
  var cache = CacheService.getScriptCache(), out = { ok: true };
  if (cache.get('QUICK')) return { ok: false, wait: true };   // 2 秒内只跑一次；先记次数再做事，同时进来一堆也用不光额度
  cache.put('QUICK', '1', 2);
  use.n++; props.setProperty('QUICK', JSON.stringify(use));
  try {
    var key = props.getProperty('BRIDGE_KEY'), last = Number(props.getProperty('LAST_SYNC') || 0);
    if (!key) return { ok: false };
    sendNow(key, Session.getEffectiveUser().getEmail().toLowerCase());   // 先寄：后面出错也不挡
    hello(key);
    if (use.ms >= QUICK_MINUTES * 60000) out.wait = true;   // 今天看新信的份用完了，交给定时那次
    // 多往回看 20 秒：Gmail 搜得到新信会慢一点。再漏的，定时那次（往回看 5 分钟）会补
    else if (!last || GmailApp.search('{in:inbox label:' + LABEL + '} -in:chats -category:promotions -category:social after:' + Math.floor(last / 1000 - 20), 0, 1).length) out.synced = sync(1000, false);
  } catch (e) { console.error('快看一次出错：' + e.message); out = { ok: false }; }
  try { use = JSON.parse(props.getProperty('QUICK')) || use; } catch (e) {}   // 做事时可能又有别人记过，重读再加
  use.ms += Date.now() - started; props.setProperty('QUICK', JSON.stringify(use));
  return out;
}

// 页面按「立即同步」：马上跑一次（定时的正在跑就等它跑完，最多 30 秒）。15 秒内只跑一次、一天最多 MANUAL_PER_DAY 次
function doGet(e) {
  if (e && e.parameter && e.parameter.q) return ContentService.createTextOutput(JSON.stringify(quick())).setMimeType(ContentService.MimeType.JSON);
  var cache = CacheService.getScriptCache(), props = PropertiesService.getScriptProperties(), out = { ok: true };
  props.setProperty('WANT', '1');   // 有人在页面上等附件：一定问云端要传哪些。15 秒内再按、或定时的正在跑，也由下一次接手
  var day = today(Date.now());
  var count = props.getProperty('MANUAL_DAY') === day ? Number(props.getProperty('MANUAL_N') || 0) : 0;
  if (cache.get('MANUAL') || count >= MANUAL_PER_DAY) out = { ok: false, wait: true };
  else {
    cache.put('MANUAL', '1', 15);
    props.setProperty('MANUAL_DAY', day); props.setProperty('MANUAL_N', String(count + 1));
    props.deleteProperty('LAST_BEAT');   // 一定报一次平安，页面才知道同步跑完了
    try { if (!sync(30000, false)) out = { ok: false, busy: true }; } catch (e) { console.error('立即同步出错：' + e.message); out = { ok: false }; }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

// 云端暂时不行（连不上、5xx、逾时 408、太多请求 429）就丢错误，整次停下、下次重来
function retryable(e) { return !(e.status >= 400 && e.status < 500) || e.status === 408 || e.status === 429; }

// 传成功（或至少记下档名）回 true；连档名都记不了回 false，这封先不算处理完，下次再试
function upload(key, id, i, a) {
  var args = { p_key: key, p_gmail_id: id, p_idx: i, p_name: '', p_mime: '', p_size: 0, p_data: null, p_note: null }, bytes = null;
  try {
    var size = a.getSize();
    args.p_name = clean(a.getName() || '', 200); args.p_mime = a.getContentType() || ''; args.p_size = size;
    if (size > MAX_FILE) args.p_note = '太大（' + mb(size) + '），只能到 Gmail 看';
    else if (size > 5 * 1024 * 1024) bytes = a.getBytes();
    else args.p_data = Utilities.base64Encode(a.getBytes());
  } catch (e) {
    Logger.log('读不到附件 ' + id + ' #' + i + '：' + e.message);
    args.p_data = null; args.p_note = '读不到，请再试一次';
  }
  try {
    if (bytes) return uploadParts(args, bytes);   // 传到一半断线：整次停下，下次从头传
    rpc('mail_bridge_attach', args);
    return true;
  } catch (e) {
    if (retryable(e)) throw e;
    Logger.log('附件传不上去 ' + id + ' #' + i + '：' + e.message);
    args.p_data = null; args.p_note = '传不上来（' + e.status + '）';
  }
  try { rpc('mail_bridge_attach', args); return true; } catch (e2) {
    if (retryable(e2)) throw e2;
    Logger.log('附件连档名都记不了 ' + id + ' #' + i + '：' + e2.message);
    return false;
  }
}

// 大档分段传；最后一段云端会核对段数和大小。云端说收过了（false）就不用再传
function uploadParts(args, bytes) {
  var n = Math.ceil(bytes.length / PART);
  for (var k = 0; k < n; k++) {
    if (rpc('mail_bridge_part', { p_key: args.p_key, p_gmail_id: args.p_gmail_id, p_idx: args.p_idx, p_name: args.p_name, p_mime: args.p_mime, p_size: bytes.length,
      p_part: k, p_parts: n, p_data: Utilities.base64Encode(bytes.slice(k * PART, (k + 1) * PART)) }) === false) return true;
  }
  return true;
}

function mb(n) { return (n / 1048576).toFixed(1) + ' MB'; }

// 一批送不进去：云端连不上（5xx、网络）就整个停，下次重来；某一串资料有问题（4xx）就一串一串送，跳过坏的那串并记下来
function push(key, me, batch) {
  try {
    rpc('mail_bridge_push', { p_key: key, p_me: me, p_threads: batch });
    PropertiesService.getScriptProperties().setProperty('LAST_BEAT', String(Date.now()));   // 云端收到了，等于报了平安
  } catch (e) {
    if (retryable(e) || batch.length < 2) {
      if (!retryable(e) && batch.length === 1) { Logger.log('跳过送不进去的邮件串 ' + batch[0].id + '：' + e.message); return; }
      throw e;
    }
    batch.forEach(function (t) { push(key, me, [t]); });
  }
}

function rpc(name, args) {
  var r = UrlFetchApp.fetch(CLOUD_URL + '/rest/v1/rpc/' + name, {
    method: 'post', contentType: 'application/json', headers: { apikey: CLOUD_KEY },
    payload: JSON.stringify(args), muteHttpExceptions: true
  });
  var code = r.getResponseCode(), text = r.getContentText();
  if (code >= 300) { var err = new Error(name + ' 失败（' + code + '）：' + text.slice(0, 200)); err.status = code; throw err; }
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

// 云端 jsonb 收不下的字：NUL、其他控制字元（留 \n \t）、落单的 emoji 半边
function clean(v, max) {
  var s = String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
  if (s.length > max) s = s.slice(0, /[\uD800-\uDBFF]/.test(s.charAt(max - 1)) ? max - 1 : max);
  return s;
}

// 去掉回信里引用的旧信（「On … wrote:」「在 … 写道：」「-----Original Message-----」），太长就截断
function clip(body, max) {
  var s = clean(body, Infinity).replace(/\r\n?/g, '\n');
  var m = /\n(?:On [^\n]{4,200}wrote:|在[^\n]{4,200}写道：|-{3,} ?Original Message ?-{3,}|From: [^\n]+\nSent: )/i.exec(s);
  if (m) s = s.slice(0, m.index);
  s = s.replace(/\s+$/, '');
  return s.length > max ? clean(s, max) + '\n…（太长，后面省略。完整内容请到 Gmail 看）' : s;
}

// 钥匙的 sha256（十六进位小写），跟云端 encode(digest(key,'sha256'),'hex') 一样
function fingerprint(key) {
  return hex(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key, Utilities.Charset.UTF_8));
}
function hex(bytes) {
  return bytes.map(function (b) { return ((b < 0 ? b + 256 : b) + 256).toString(16).slice(1); }).join('');
}

if (typeof module !== 'undefined') module.exports = { addr: addr, clip: clip, clean: clean, hex: hex, lastFromOthers: lastFromOthers, mb: mb, opts: mailOpts };
