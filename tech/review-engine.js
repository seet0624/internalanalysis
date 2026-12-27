/* 技术单审核引擎 — applies the review rules to tech-sheet workbooks.
 * Only font colours and the 总备注 text are changed; layout, sizes and merges stay as delivered.
 * Works in the browser (window.ExcelJS) and in Node (require('exceljs')). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('exceljs'), require('jszip'));
  // the browser looks the libraries up when a file is read, not when this script loads:
  // a slow or failed CDN (then a fallback copy) must not leave the engine without ExcelJS for good
  else root.ReviewEngine = factory(function () { return root.ExcelJS; }, function () { return root.JSZip; });
})(typeof self !== 'undefined' ? self : this, function (getExcelJS, getJSZip) {
  'use strict';
  if (typeof getExcelJS !== 'function') { var xl0 = getExcelJS, zp0 = getJSZip; getExcelJS = function () { return xl0; }; getJSZip = function () { return zp0; }; }

  var RED = 'FFFF0000';

  var DEFAULTS = {
    splitWatchBrands: ['天富', '天威'],
    reviewer: 'martin',
    askFirstProducts: ['天解手表', '天泽手表', '福运戒指', '天恒手表'],
    urgentWords: ['加急', '急件', '特急', '紧急', '緊急', '急需', '急用', '急要', '赶急', '趕急', '赶件', '趕件', '赶时间', '趕時間',
      '尽快', '盡快', '尽早', '盡早', '越快越好', '快点', '快點', '快些', '速办', '速辦', '优先处理', '優先處理', '优先', '優先',
      'urgent', 'asap'] // express、rush 在英文备注里常是普通字（express gratitude、no rush），不算
  };

  // Simplified ↔ traditional forms of common surnames, so 劉 matches 刘.
  var SURNAME_VARIANTS = {
    '刘': '劉', '陈': '陳', '张': '張', '黄': '黃', '钟': '鍾', '冯': '馮', '叶': '葉', '吕': '呂', '谢': '謝', '杨': '楊',
    '赵': '趙', '吴': '吳', '郑': '鄭', '罗': '羅', '许': '許', '邓': '鄧', '萧': '蕭', '韩': '韓', '苏': '蘇',
    '卢': '盧', '庄': '莊', '龚': '龔', '颜': '顏', '温': '溫', '钱': '錢', '孙': '孫', '欧阳': '歐陽', '马': '馬',
    '庞': '龐', '汤': '湯', '陆': '陸', '骆': '駱', '纪': '紀', '贺': '賀', '龙': '龍', '邝': '鄺', '关': '關', '区': '區',
    '饶': '饒', '何': '何', '梁': '梁', '林': '林', '李': '李', '王': '王'
  };
  var VARIANT_LOOKUP = {};
  Object.keys(SURNAME_VARIANTS).forEach(function (s) {
    var t = SURNAME_VARIANTS[s];
    VARIANT_LOOKUP[s] = t; VARIANT_LOOKUP[t] = s;
  });

  function cellText(cell) {
    var v = cell && cell.value;
    if (v == null) return '';
    if (typeof v === 'object') {
      if (v.richText) return v.richText.map(function (r) { return r.text; }).join('');
      if (v.text != null) return String(v.text);
      if (v.result instanceof Date) return v.result.toISOString().slice(0, 10);
      if (v.result != null) return String(v.result);
      if (v instanceof Date) return v.toISOString().slice(0, 10);
    }
    return String(v);
  }
  function squash(s) { return String(s || '').replace(/[\s　]+/g, '').trim(); }
  function isBlank(s) { var t = squash(s); return t === '' || t === '-' || t === '—'; }

  function hasFill(cell) {
    var f = cell.fill;
    return !!(f && f.type === 'pattern' && f.pattern && f.pattern !== 'none');
  }
  // Red text, never a coloured box: any fill on the cell is removed.
  function paintRed(cell) {
    var v = cell.value;
    if (v && typeof v === 'object' && v.richText) {
      cell.value = { richText: v.richText.map(function (r) {
        return { text: r.text, font: Object.assign({}, r.font || {}, { color: { argb: RED } }) };
      }) };
    }
    // ExcelJS shares one style object between cells; give this cell its own copy before changing it.
    var st = Object.assign({}, cell.style, { font: Object.assign({}, cell.font || {}, { color: { argb: RED } }) });
    if (hasFill(cell)) st.fill = { type: 'pattern', pattern: 'none' };
    cell.style = st;
  }

  function findHeader(ws) {
    for (var r = 1; r <= Math.min(ws.rowCount, 8); r++) {
      var row = ws.getRow(r), cols = {};
      var found = false;
      row.eachCell({ includeEmpty: false }, function (c, col) {
        var h = squash(cellText(c));
        if (h === '序号') found = true;
        if (h && cols[h] == null) cols[h] = col; // first occurrence wins (乾坤 has a second 备注)
      });
      if (found) return { row: r, cols: cols };
    }
    return null;
  }

  function dataRowRange(ws, header) {
    var keyCol = header.cols['订单编号'] || header.cols['序号'];
    var first = header.row + 1, last = header.row;
    for (var r = first; r <= ws.rowCount; r++) {
      if (isBlank(cellText(ws.getRow(r).getCell(keyCol)))) break;
      last = r;
    }
    return { first: first, last: last };
  }

  function parseTime(s) {
    var m = String(s || '').match(/(\d{1,2})\s*[:：.]\s*(\d{2})/);
    return m ? { h: +m[1], m: +m[2] } : null;
  }

  function ziShi(get) {
    var flag = get('是否子时'), when = get('农历时辰');
    var t = parseTime(when);
    if (/前子时|前子時/.test(flag) || /前子时|前子時/.test(when) || (t && t.h === 23)) return '前子时';
    if (/后子时|後子時/.test(flag) || /后子时|後子時/.test(when) || (t && t.h === 0)) return '后子时';
    if (!isBlank(flag) && !/^否$/.test(squash(flag))) return '子时';
    if (/子时|子時/.test(when)) return '子时';
    return null;
  }

  function urgentHits(texts, words) {
    // 「不急 / 不用加急 / 不赶时间 / 慢慢来」 say the opposite: take them out first
    var hay = texts.join('\n').toLowerCase()
      .replace(/(?<!等)(?:不是(?:很|太|那么|那麼)?|不太|没(?:那么|有)?|沒(?:那麼|有)?|不用|不需要?|无需|無需|不必|不要|并不|並不|不)\s*(?:加急|着急|著急|赶时间|趕時間|急|赶|趕)|慢慢来|慢慢來/g, '');
    // 尽快康复 / 快点长大 / 尽快找到工作 are wishes, not 加急
    hay = hay.replace(/(?:尽快|盡快|尽早|盡早|快点|快點|快些|早点|早點)(?:的|地)?(?:好起来|好起來|好转|好轉|康复|康復|痊愈|痊癒|恢复健康|恢復健康|长大|長大|长高|長高|怀孕|懷孕|怀上|懷上|找到|脱单|脫單|结婚|結婚|升职|升職|升官|升学|升學|赚钱|賺錢|赚到|賺到|还清|還清|成功|发财|發財|出院|健康|平安|顺利|順利|考上|上岸|生子|生孩子|生宝宝|生寶寶|嫁|娶|走出|摆脱|擺脫|遇到|转运|轉運|醒来|醒來|开心|開心)/g, '');
    var found = words.filter(function (w) {
      var k = w.toLowerCase();
      if (/^[a-z]+$/.test(k)) return new RegExp('\\b' + k + '\\b').test(hay);
      return hay.indexOf(k) >= 0;
    });
    // single 急 / 快, but not in everyday words like 快乐 / 愉快 / 急性
    var rest = hay.replace(/快[乐樂活速餐递遞]|[愉欢歡畅暢爽痛凉涼轻輕飞飛勤凉]快|急[性救躁诊診]|着急|著急|焦急/g, '');
    if (!found.some(function (w) { return /急/.test(w); }) && /急/.test(rest)) found.push('急');
    // 快 only in an urgency phrase (快点 / 要快 / 快处理 …), not "效果快" / "进步快"
    // (赶快好起来 / 加快进步 are wishes, so they don't count)
    var FAST = /快(?:点|點|些|一点|一點|处理|處理|做|寄|发|發|给|給|出货|出貨|安排|完成)|(?:要|请|請)快/;
    if (!found.some(function (w) { return /快/.test(w); }) && FAST.test(rest)) found.push('快');
    // the student wants it soon, said other ways (老板：要急着拿到就是加急). 「马上有福」 is a blessing, not urgency.
    // a time word counts only with a delivery action after it: 马上寄 / 立刻发货 yes, 马上发财 / 立刻好起来 no
    var ACT = '(?:寄出|寄|发货|發貨|发出|發出|出货|出貨|处理|處理|安排|制作|製作|拿到|收到)';
    var SOON = new RegExp('催单|催單|催货|催貨|在催|催了|着急要|著急要|急着要|急著要|着急用|急着用|急著用|很着急|很著急|非常着急|等不及|等不急' +
      '|(?:马上|馬上|立刻|立即|赶紧|趕緊|第一时间|第一時間|提前|早点|早點)(?:帮我|幫我|给我|給我)?' + ACT +
      '|(?:今天|明天|后天|後天|这几天|這幾天|这两天|這兩天|这周|這週|本周|本週)就?(?:要用|需要用?|要带|要帶|要' + ACT + '|' + ACT + ')' +
      '|(?:就|会|會|怕|要)?(?:来不及|來不及)了?(?![说說讲講做])|时间(?:很|太|比较|有点|非常)?(?:紧迫|緊迫|紧|緊)(?![张張])', 'g');
    (hay.match(SOON) || []).forEach(function (w) { if (found.indexOf(w) < 0) found.push(w); });
    return found;
  }

  function cleanFather(s) {
    return String(s || '').replace(/[（(][^）)]*[）)]?/g, '').replace(/[\s　]+/g, ' ').trim();
  }
  function surnameCheck(surname, father) {
    var sn = String(surname || '').trim();
    var fa = cleanFather(father);
    if (isBlank(sn)) return { ok: false, text: '新名字姓氏为空' };
    if (isBlank(fa)) return { ok: false, text: '父亲名字为空，无法核对姓氏' };
    if (/[A-Za-z]/.test(sn)) {
      var tokens = fa.toLowerCase().split(/[^a-zÀ-ɏ'-]+/);
      var want = sn.toLowerCase().split(/\s+/);
      var ok = want.every(function (w) { return tokens.indexOf(w) >= 0; });
      return ok ? { ok: true } : { ok: false, text: '英文姓氏「' + sn + '」与父亲「' + fa + '」不一致' };
    }
    var fs = fa.replace(/\s+/g, '');
    if (fs.indexOf(sn) === 0) return { ok: true };
    var alt = sn.split('').map(function (ch) { return VARIANT_LOOKUP[ch] || ch; }).join('');
    if (VARIANT_LOOKUP[sn]) alt = VARIANT_LOOKUP[sn];
    if (fs.indexOf(alt) === 0) return { ok: true, note: '姓氏简繁体不同（' + sn + ' / ' + fs.slice(0, alt.length) + '）' };
    return { ok: false, text: '姓氏「' + sn + '」与父亲「' + fa + '」不一致' };
  }

  // --- footer: 审核人 / 制表时间 / 回传时间 ---
  function parseDate(s) {
    var m = String(s || '').trim().match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/);
    return m ? { d: +m[1], m: +m[2], y: +m[3] } : null;
  }
  function fmtDate(o) { return o.d + '.' + o.m + '.' + o.y; } // 8.10.2026, as the team writes it
  function addDays(o, n) {
    var t = new Date(Date.UTC(o.y, o.m - 1, o.d + n));
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  function addMonth(o) {
    var y = o.y + (o.m === 12 ? 1 : 0), m = o.m === 12 ? 1 : o.m + 1;
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { y: y, m: m, d: Math.min(o.d, last) };
  }
  // 名正言顺 = one month; 手表 / 手链 / 戒指 / 耳环 / 吊坠 / 牌子 = 10 days.
  function returnRule(tool) {
    if (/名正言顺|名正言順/.test(tool)) return { label: '1 个月', calc: addMonth };
    if (/九合|吊坠|吊墜/.test(tool)) return { label: '7 天', calc: function (o) { return addDays(o, 7); } };
    return { label: '10 天', calc: function (o) { return addDays(o, 10); } };
  }
  var FOOTER_LABEL = /^(审核人|制表时间|回传时间)[:：]/;
  function isSlave(cell) { return cell.isMerged && cell.master && cell.master.address !== cell.address; }
  // Where the value after a footer label goes: an existing value cell if there is one; otherwise the
  // template's merged value block (dates only) when it starts within 2 columns (watch: 回传时间 U → W:Y), else the next cell.
  // Returns { cell, existing }.
  function valueCellRightOf(row, label, preferBlock) {
    var first = null, block = null, step = 0;
    for (var c = label.col + 1; c <= label.col + 8; c++) {
      var cell = row.getCell(c);
      if (isSlave(cell) && cell.master.address === label.address) continue; // inside the label's own merge
      if (isSlave(cell)) cell = cell.master;
      if (FOOTER_LABEL.test(cellText(cell).trim())) break; // never write over the next label
      step++;
      if (!first) first = cell;
      if (preferBlock && !block && step <= 2 && cell.isMerged && !isSlave(cell)) block = cell;
      if (!isBlank(cellText(cell))) return { cell: cell, existing: true };
    }
    return { cell: block || first, existing: false };
  }
  function putDate(cell, o) {
    cell.value = fmtDate(o);
  }
  function stampFooter(ws, fromRow, made, back, reviewer) {
    var done = { reviewer: false, made: false, back: false };
    for (var r = fromRow; r <= ws.rowCount; r++) {
      var row = ws.getRow(r), labels = [];
      row.eachCell({ includeEmpty: false }, function (c) {
        if (isSlave(c)) return;
        var t = cellText(c).trim();
        if (/^(审核人|制表时间|回传时间)[:：]/.test(t)) labels.push({ c: c, t: t });
      });
      labels.forEach(function (L) {
        var c = L.c, t = L.t, m;
        if ((m = t.match(/^审核人[:：]\s*(.*)$/))) {
          var v = m[1] ? null : valueCellRightOf(row, c);
          var wide = (ws.getColumn(c.col).width || 8.43) >= 18;
          // "审核人：daphne" in one cell, or label + name in the next cell, as the template already has it;
          // an empty template: one cell when the label column is wide enough, else the next cell.
          if (m[1] || (!v.existing && wide)) c.value = '审核人：' + reviewer;
          else v.cell.value = reviewer;
          done.reviewer = true;
        } else if (/^制表时间[:：]/.test(t)) { putDate(valueCellRightOf(row, c, true).cell, made); done.made = true; }
        else if (/^回传时间[:：]/.test(t)) { putDate(valueCellRightOf(row, c, true).cell, back); done.back = true; }
      });
    }
    return done;
  }

  // --- family names mentioned in 备注 / 总备注 ---
  var SURNAMES = '王李张張刘劉陈陳杨楊黄黃赵趙吴吳周徐孙孫马馬朱胡郭何高林罗羅郑鄭梁谢謝宋唐许許韩韓冯馮邓鄧曹彭曾肖蕭萧田董袁潘于蒋蔣蔡余杜叶葉程苏蘇魏吕呂丁任沈姚卢盧姜崔钟鍾鐘谭譚陆陸汪范金石廖贾賈夏韦韋付方白邹鄒孟熊秦邱江尹薛闫閆段雷侯龙龍史陶黎贺賀顾顧毛郝龚龔邵万萬钱錢严嚴覃武戴莫孔向汤湯常温溫康施文牛樊葛邢安齐齊易乔喬伍庞龐颜顏倪庄莊聂聶章鲁魯岳翟殷詹申欧歐耿关關兰蘭焦俞左柳甘祝包宁寧尚符舒阮柯纪紀梅童凌毕畢单單季裴霍涂成苗谷盛曲翁冉骆駱蓝藍路游辛靳管柴蒙鲍鮑华華喻祁蒲房滕屈饶饒解牟艾尤阳陽时時穆农農司卓古吉缪繆简簡车車项項连連芦蘆麦麥褚娄婁窦竇戚岑景党宫宮费費卜冷晏席卫衛米柏宗瞿桂全佟应應臧闵閔苟邬鄔边邊卞姬师師和仇栾欒隋商刁沙荣榮巫寇桑郎甄丛叢仲虞敖巩鞏明佘池查麻苑迟遲邝鄺官封谈談匡鞠惠荆荊乐樂冀郁胥南班储儲原栗燕楚鄢劳勞谌諶奚皮粟冼蓝邰楼樓闻聞';
  var KIN = '父亲|父親|母亲|母親|爸爸|妈妈|媽媽|爷爷|爺爺|奶奶|外公|外婆|公公|婆婆|老公|老婆|丈夫|妻子|太太|先生|伴侣|伴侶|儿子|兒子|女儿|女兒|孙子|孫子|孙女|孫女|哥哥|姐姐|弟弟|妹妹|兄长|兄長|孩子|小孩|女婿|媳妇|媳婦|岳父|岳母';
  var KIN_AFTER = new RegExp('([\\u4e00-\\u9fff]{2,4})\\s*[（(]\\s*(?:' + KIN + ')');
  var KIN_BEFORE = new RegExp('(?:' + KIN.replace('|先生|太太', '') + ')\\s*[:：是叫名为為]?\\s*([\\u4e00-\\u9fff]{2,3})', 'g');
  function familyNames(get) {
    var raw = [get('父亲名字'), get('母亲名字'), get('兄弟姐妹'), get('子女')].join(';');
    raw = raw.replace(/【([^】\-－]+)[^】]*】/g, ' $1 ')
      .replace(/[（(][^）)]*[）)]/g, ' ')
      .replace(/兄弟姐妹\s*[:：]|伴[侣侶]\s*[:：]|同父异母\s*[:：]?|同母异父\s*[:：]?/g, ';')
      .replace(new RegExp(KIN, 'g'), ' ');
    var names = {};
    (raw.match(/[\u4e00-\u9fff]{2,4}/g) || []).forEach(function (n) { names[n] = true; });
    raw.split(/[;；,，、\n]|\s-\s?|^-|:\s*half/i).forEach(function (part) {
      var t = part.split(':')[0].replace(/[^A-Za-z\s.'-]/g, ' ').replace(/\s+/g, ' ').trim();
      if (/^[A-Za-z.'-]+(\s+[A-Za-z.'-]+)+$/.test(t)) names[t] = true;
    });
    ['无', '無', '没有', '不详'].forEach(function (x) { delete names[x]; });
    return Object.keys(names);
  }
  function mentionedFamily(text, known, own) {
    var found = {}, hay = String(text || ''), low = hay.toLowerCase();
    var ownSet = {};
    String(own || '').replace(/[（(][^）)]*[）)]/g, ' ').split(/[\s\/／]+/).forEach(function (x) { if (x) ownSet[x] = true; });
    known.forEach(function (n) {
      if (ownSet[n]) return;
      if (/[A-Za-z]/.test(n) ? low.indexOf(n.toLowerCase()) >= 0 : hay.indexOf(n) >= 0) found[n] = true;
    });
    var m, re = new RegExp(KIN_AFTER.source, 'g');
    while ((m = re.exec(hay))) {
      var n = m[1];
      for (var i = 0; i < n.length - 1; i++) if (SURNAMES.indexOf(n[i]) >= 0) { n = n.slice(i); break; }
      if (SURNAMES.indexOf(n[0]) >= 0 && n.length >= 2 && !ownSet[n]) found[n] = true;
    }
    var en = /\bmy\s+(?:husband|wife|son|daughter|father|mother|dad|mum|mom|brother|sister|partner|children|kids?)\s*(?:is|,|:)?\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)/g;
    var hayEn = hay.replace(/\bmy\s+([A-Za-z])/gi, function (x, c) { return 'my ' + c.toLowerCase(); });
    while ((m = en.exec(hayEn))) if (!ownSet[m[1]]) found[m[1]] = true;
    KIN_BEFORE.lastIndex = 0;
    var hay2 = hay.replace(/老公司/g, '　　　');
    while ((m = KIN_BEFORE.exec(hay2))) {
      if (SURNAMES.indexOf(m[1][0]) >= 0 && !ownSet[m[1]]) found[m[1]] = true;
    }
    return Object.keys(found);
  }

  // A free-standing 3-character word that starts with a common surname: probably a person's name.
  var NOT_NAMES = {};
  '曾用名 曾经是 曾经的 华语名 华文名 中文名 英文名 高血压 高血糖 高血脂 金木水 文曲星 文昌星 万事兴 和万事 周岁的 何时能 时辰不 时间不 陈述的 林林总'.split(' ').forEach(function (w) { NOT_NAMES[w] = true; });
  // Words that read like a given name but are wishes (平安、如意 …): never a name on their own.
  var WISH_WORDS = '平安 健康 幸福 吉祥 如意 富贵 富貴 顺利 順利 美满 美滿 快乐 快樂 安康 和谐 和諧 发达 發達 兴旺 興旺 成功 长寿 長壽 万事 萬事 心想 事成 贵人 貴人 财富 財富 自由 圆满 圓滿 五福 临门 臨門 智慧 学业 學業 事业 事業 开心 開心 欢乐 歡樂 喜乐 喜樂 福气 福氣 好运 好運 美丽 美麗 聪明 聰明 孝顺 孝順 和睦 丰盛 豐盛 荣华 榮華 光明 天下 世界 文化 家庭 家人 一家 平顺 平順 顺遂 順遂 兴隆 興隆 发财 發財 进宝 進寶 吉利 康宁 康寧 安心 欣欣 向荣 向榮 永远 永遠 春风 春風 美好 成长 成長 学习 學習 工作 生意 前途 未来 未來 子孙 子孫 父母 姻缘 姻緣 桃花 正缘 正緣 关系 關系 關係 关係 人际 人際 沟通 溝通 恩爱 恩愛 夫妻 被动 被動 收入 留住 传承 傳承 奉献 奉獻 捐款 慈善 基金 帮助 幫助 福音 时间 時間 能力 身体 身體 心灵 心靈 健壮 健壯 强壮 強壯'.split(' ');
  var COMPOUND_SURNAMES = /(?:欧阳|歐陽|司马|司馬|上官|诸葛|諸葛|东方|東方|皇甫|慕容|令狐|尉迟|尉遲|公孙|公孫|夏侯|长孙|長孫|司徒|宇文|端木|爱新觉罗|愛新覺羅)[\u4e00-\u9fff]{1,2}/g;
  function givenName(full) {
    var n = String(full || '').trim(), m = n.match(/^(?:欧阳|歐陽|司马|司馬|上官|诸葛|諸葛|东方|東方|皇甫|慕容|令狐|尉迟|尉遲|公孙|公孫|夏侯|长孙|長孫|司徒|宇文|端木)/);
    var g = m ? n.slice(m[0].length) : SURNAMES.indexOf(n[0]) >= 0 ? n.slice(1) : '';
    return g.length >= 2 && WISH_WORDS.indexOf(g) < 0 ? g : '';
  }
  // Names the remark points at directly: 姓名：张国荣 / 家人：李四、王五 / 小名叫阿宝 / 李小龙的名字 / 欧阳小芳
  function cuedNames(text) {
    var out = [], t = String(text || ''), m;
    var wishy = function (n) { for (var i = 0; i < n.length - 1; i++) if (WISH_WORDS.indexOf(n.substr(i, 2)) >= 0) return true; return false; };
    var push = function (n) { if (n && !wishy(n) && !NOT_NAMES[n] && out.indexOf(n) < 0) out.push(n); };
    var re = /(姓名|名字|名叫|叫做|名为|名為|小名|乳名|艺名|藝名|英文名|中文名|本名|(?:家人|家属|家屬)(?=\s*(?:[:：]|是)))\s*(?:是|为|為|叫|叫做)?\s*[:：]?\s*((?:[\u4e00-\u9fff]{2,4}(?:\s*[、，,和与與及跟]\s*)?){1,6})/g;
    while ((m = re.exec(t))) {
      var any = /小名|乳名|艺名|藝名/.test(m[1]);
      m[2].split(/\s*[、，,和与與及跟]\s*/).forEach(function (n) {
        n = n.replace(/[都也是的]+$/, '').slice(0, 4);
        if (n.length >= 2 && (any || SURNAMES.indexOf(n[0]) >= 0)) push(n.length === 4 && !any && !/^(?:欧阳|歐陽|司马|上官|诸葛)/.test(n) ? n.slice(0, 3) : n);
      });
    }
    re = /(名字|姓名)/g;
    while ((m = re.exec(t))) {
      var before = t.slice(Math.max(0, m.index - 5), m.index).replace(/的$/, '');
      for (var L = 3; L >= 2; L--) {
        var cand = before.slice(-L);
        if (cand.length === L && /^[\u4e00-\u9fff]+$/.test(cand) && SURNAMES.indexOf(cand[0]) >= 0) { push(cand); break; }
      }
    }
    (t.match(COMPOUND_SURNAMES) || []).forEach(push);
    return out;
  }
  // 關系好 / 學習強 / 溝通佳: a wish word, or 「…好 / 強 / 佳」 at the end, reads as a wish, not a name
  function wishPhrase(n) {
    for (var i = 0; i < n.length - 1; i++) if (WISH_WORDS.indexOf(n.substr(i, 2)) >= 0) return true;
    return /[好强強佳棒]$/.test(n);
  }
  // 拿掉祝福字眼后什么都不剩 = 只是祝福（「陈大文身体不好」「大文的家庭」剩下字 → 不是）
  function onlyWish(t) {
    t = String(t || '').replace(/祝福|祝愿|祝願|祝|愿(?!意)|願(?!意)|保佑|希望|早日|康复|康復|痊愈|痊癒|生日|越来越|越來越|一切|天天|每天|永远|永遠|快快/g, '');
    WISH_WORDS.forEach(function (w) { if (w) t = t.split(w).join(''); });
    return !t.replace(/[\s,，。、；;：:！!？?~～…·.\-—]+/g, '').length;
  }
  function possibleNames(text, skip) {
    var out = [];
    String(text || '').split(/[\s,，。、；;：:！!？?（）()【】"“”'‘’\-—…·.\/＇]+/).forEach(function (seg) {
      if (/^[\u4e00-\u9fff]{3}$/.test(seg) && SURNAMES.indexOf(seg[0]) >= 0 && !skip[seg] && !NOT_NAMES[seg] && !/^祝(?:福|愿|願|贺|賀|你|您)|^祝(?:大家|全家)$/.test(seg) && out.indexOf(seg) < 0 && !wishPhrase(seg)) out.push(seg);
    });
    return out;
  }

  // --- 生肖 by 立春 ---
  // 立春 moment (Beijing time, MMDDHHMM) for 1900–2100, 8 chars per year.
  var LICHUN = '020413510204193902050138020507310205132402041915020501030205065802051247020418320205002702050610020511530204174202042329020505250205111302041657020422530205043902051026020416200204220602050400020509490204153602042138020503290205091602041508020420510205024002050829020414090204200302050148020507290204132502041914020501100205070702041249020418480205004002050622020412190204180302042350020505410204112202041720020423130205045202041045020416300204221702050411020409540204154902042142020503230204092202041517020421070205030402040846020414370204203002050207020407580204134502041925020501200204070402041259020418590205003902040633020412260204181202050009020405550204114502041739020423180204051102041107020416510204224202040427020410130204160802042148020403370204093002041512020421070204030102040856020414560204204002040228020408230204140502041956020401420204072702041318020419000204004902040647020412320204182202040013020406030204115802041745020323330204052802041114020417030203225802040450020410420204162602032210020404010204094602041530020321200204030802040858020414480203204102040240020408310204141902032011020402030204075202041339020319240204011202040658020412430203183502040030020406170204120302031752020323430204053502041122020317120203230702040455020410460203164102032233020404230204100702031553020321460204033002040914020315020203204802040236020408280203142002032021020402100204075602031351020319400204012902040719020313020203185602040042020406270203122502031811020323570204054502031128020317250203231402040457020310530203164102032229020404270203101702031616020322060204034502030941020315280203210802040259';
  var ANIMALS = '鼠牛虎兔龙蛇马羊猴鸡狗猪';
  var ANIMAL_ALIAS = {};
  // every animal in both 简体 and 繁体 (马/馬, 龙/龍, 鸡/雞, 猪/豬), plus 犬 for 狗
  '鼠牛虎兔龙蛇马羊猴鸡狗猪'.split('').forEach(function (a) { ANIMAL_ALIAS[a] = a; });
  ANIMAL_ALIAS['龍'] = '龙'; ANIMAL_ALIAS['馬'] = '马'; ANIMAL_ALIAS['雞'] = '鸡'; ANIMAL_ALIAS['豬'] = '猪'; ANIMAL_ALIAS['犬'] = '狗';
  function parseBirthday(s) {
    var t = String(s || '').trim(), m, b = null;
    if ((m = t.match(/(\d{4})\s*[年\-\/.]\s*(\d{1,2})\s*[月\-\/.]\s*(\d{1,2})/))) b = { y: +m[1], m: +m[2], d: +m[3] };
    // the team writes 日.月.年: 1.10.2026 / 01-10-2026
    else if ((m = t.match(/^(\d{1,2})\s*[\-\/.]\s*(\d{1,2})\s*[\-\/.]\s*(\d{4})$/))) b = { y: +m[3], m: +m[2], d: +m[1] };
    else if ((m = t.match(/^(\d{4})(\d{2})(\d{2})$/))) b = { y: +m[1], m: +m[2], d: +m[3] };
    // a date cell stored as a plain Excel day number (46296 = 2026-10-01)
    else if (/^\d{5}(\.0+)?$/.test(t) && +t > 20000 && +t < 80000) {
      var dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 864e5);
      b = { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
    }
    if (!b) return null;
    // 2月30日 is not a date: don't let Date roll it over to 3月2日
    var chk = new Date(Date.UTC(b.y, b.m - 1, b.d));
    return chk.getUTCMonth() === b.m - 1 && chk.getUTCDate() === b.d ? b : null;
  }
  // 还没取名的写法：新生儿 / 宝宝 / BB / baby / 婴儿 / 待产 …（单字「宝」不算：王宝强是真名）
  var NEWBORN_NAME = /新生儿|新生兒|宝宝|寶寶|婴儿|嬰兒|胎儿|胎兒|待产|待產|未出生|未出世|未取名|待定|预产|預產|男宝|女宝|(^|[^a-z])(bb|baby)([^a-z]|$)/;
  // 二宝 / 三宝 / 囡囡 也是真名（张三宝、陈囡囡）：整格只写这几个字才算还没取名
  var NEWBORN_ONLY = /^(大宝|二宝|三宝|小宝|囡囡|宝贝|寶貝)$/;
  function noNameYet(s) {
    var t = String(s || '').replace(/[\uff01-\uff5e]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xfee0); })
      .replace(/[\s\u3000]+/g, '').toLowerCase();
    return NEWBORN_NAME.test(t) || NEWBORN_ONLY.test(t);
  }
  // Rule: before 2月4日 → previous year's animal; after → this year's; on 2月4日 compare the exact
  // clock time with that year's 立春. Unknown time or only a 时辰 → this year's animal.
  function zodiacFor(b, timeText) {
    var y = b.y, why;
    if (b.m < 2 || (b.m === 2 && b.d < 4)) { y = b.y - 1; why = '2月4日前，算' + y + '年'; }
    else if (b.m === 2 && b.d === 4) {
      var t = /时辰|時辰|[子丑寅卯辰巳午未申酉戌亥]时|[子丑寅卯辰巳午未申酉戌亥]時/.test(timeText) ? null : parseTime(timeText);
      var i = (b.y - 1900) * 8, lc = b.y >= 1900 && b.y <= 2100 ? LICHUN.slice(i, i + 8) : null;
      if (!t || !lc) why = '2月4日，时间不详或只有时辰，算当年';
      else {
        var lcDay = +lc.slice(2, 4), lcMin = +lc.slice(4, 6) * 60 + +lc.slice(6, 8), born = t.h * 60 + t.m;
        var lcText = '立春 ' + lc.slice(0, 2) + '-' + lc.slice(2, 4) + ' ' + lc.slice(4, 6) + ':' + lc.slice(6, 8);
        var before = lcDay > 4 || (lcDay === 4 && born < lcMin);
        if (before) y = b.y - 1;
        why = '2月4日 ' + String(t.h).padStart(2, '0') + ':' + String(t.m).padStart(2, '0') + (before ? ' 在' : ' 在') + lcText + (before ? ' 之前，算' + y + '年' : ' 之后，算当年');
      }
    } else why = '2月4日后，算当年';
    return { animal: ANIMALS[((y - 4) % 12 + 12) % 12], why: why };
  }

  // How 新名字姓氏 relates to the surname in 使用人姓名: same / variant (简繁) / different.
  function surnameOwnKind(sn, own) {
    var names = String(own || '').replace(/[（(][^）)]*[）)]/g, ' ').split(/[\/／]/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (!names.length) return { kind: null, own: '' };
    var shown = names[names.length - 1];
    if (/[A-Za-z]/.test(sn)) {
      var w = sn.toLowerCase().split(/\s+/);
      var hit = names.some(function (n) { var t = n.toLowerCase().split(/[^a-z\u00c0-\u024f'-]+/); return w.every(function (x) { return t.indexOf(x) >= 0; }); });
      return { kind: hit ? 'same' : 'different', own: shown };
    }
    var alt = VARIANT_LOOKUP[sn] || sn.split('').map(function (ch) { return VARIANT_LOOKUP[ch] || ch; }).join('');
    if (names.some(function (n) { return n.replace(/\s+/g, '').indexOf(sn) === 0; })) return { kind: 'same', own: shown };
    if (alt !== sn && names.some(function (n) { return n.replace(/\s+/g, '').indexOf(alt) === 0; })) return { kind: 'variant', own: shown };
    return { kind: 'different', own: shown };
  }
  function isRedCell(cell) {
    var f = cell.font, v = cell.value;
    if (f && f.color && f.color.argb === RED) return true;
    return !!(v && typeof v === 'object' && v.richText && v.richText.some(function (r) { return r.font && r.font.color && r.font.color.argb === RED; }));
  }
  function unRed(cell) {
    var v = cell.value;
    if (v && typeof v === 'object' && v.richText) {
      cell.value = { richText: v.richText.map(function (r) {
        var rf = Object.assign({}, r.font || {});
        if (rf.color && rf.color.argb === RED) delete rf.color;
        return { text: r.text, font: rf };
      }) };
    }
    var f = Object.assign({}, cell.font || {});
    if (!f.color || f.color.argb !== RED) return;
    delete f.color;
    cell.style = Object.assign({}, cell.style, { font: f });
  }

  // 新名字姓氏 vs the student's own name (使用人姓名).
  function surnameVsOwn(surname, own) {
    var sn = String(surname || '').trim();
    if (isBlank(sn) || isBlank(own)) return null;
    var names = String(own).replace(/[（(][^）)]*[）)]/g, ' ').split(/[\/／]/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (/[A-Za-z]/.test(sn)) {
      var w = sn.toLowerCase().split(/\s+/);
      var ok = names.some(function (n) { var toks = n.toLowerCase().split(/[^a-z\u00c0-\u024f'-]+/); return w.every(function (x) { return toks.indexOf(x) >= 0; }); });
      return ok ? null : '英文姓氏「' + sn + '」和使用人姓名「' + own.trim() + '」对不上';
    }
    var alt = VARIANT_LOOKUP[sn] || sn.split('').map(function (ch) { return VARIANT_LOOKUP[ch] || ch; }).join('');
    var ok2 = names.some(function (n) { var t = n.replace(/\s+/g, ''); return t.indexOf(sn) === 0 || t.indexOf(alt) === 0; });
    return ok2 ? null : '姓氏「' + sn + '」和使用人姓名「' + own.trim() + '」对不上';
  }

  // Family as a tidy list for the reviewer: relation → name, mentioned ones marked.
  function familyTable(get, mentioned) {
    var rows = [];
    var push = function (rel, raw) {
      String(raw || '').replace(/【([^】\-－]+)[^】]*】/g, ' $1 ').split(/[，,、;；]|\s{2,}/).forEach(function (n) {
        n = n.replace(/^\s*[-–]\s*/, '').trim();
        if (!n || /^(无|無|-|没有)$/.test(n)) return;
        // "劉建宏 劉玲君 劉建志": several Chinese names separated by single spaces
        var parts = /^[\u4e00-\u9fff]{2,4}(\s+[\u4e00-\u9fff]{2,4})+$/.test(n) ? n.split(/\s+/) : [n];
        parts.forEach(function (x) { rows.push({ rel: rel, name: x, mentioned: mentioned.some(function (m) { return x.indexOf(m) >= 0; }) }); });
      });
    };
    push('父亲', get('父亲名字')); push('母亲', get('母亲名字'));
    var sib = get('兄弟姐妹'), mate = '';
    var mm = sib.match(/伴[侣侶]\s*[:：](.*)$/);
    if (mm) { mate = mm[1]; sib = sib.slice(0, mm.index); }
    push('兄弟姐妹', sib.replace(/兄弟姐妹\s*[:：]/, ''));
    push('伴侣', mate); push('子女', get('子女'));
    var listed = rows.map(function (r) { return r.name; }).join(' ');
    mentioned.forEach(function (m) { if (listed.indexOf(m) < 0) rows.push({ rel: '备注里', name: m, mentioned: true }); });
    return rows;
  }

  // Dates written in a remark, with days from the processing date.
  function datesIn(text, made) {
    var out = [], s = String(text || ''), m;
    var base = Date.UTC(made.y, made.m - 1, made.d);
    var nm = made.m === 12 ? Date.UTC(made.y + 1, 0, made.d) : Date.UTC(made.y, made.m, made.d);
    var monthDays = Math.round((nm - base) / 864e5);
    var push = function (y, mo, d, txt, at) {
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return;
      // 预产日期 / 出生日期 next to the date: a birth, not a deadline
      var ctx = s.slice(Math.max(0, at - 8), at + txt.length + 8);
      var days = Math.round((Date.UTC(y, mo - 1, d) - base) / 864e5);
      out.push({ text: txt.trim(), days: days, monthDays: monthDays,
        birth: /预产|預產|产期|產期|出生|生日|出世|诞生|誕生|生于|生於/.test(ctx),
        // 「2026-12-3，更改母亲的名称…」: the day something was changed, not a deadline
        // (only up to the day the sheet is made: a later date is a deadline, 「12月10日已经要了」)
        // …also when the change word comes later in the same sentence: 「2026-12-3 母亲名称改为…」
        log: days <= 0 && !/^\s*(?:之?前|以前|要|须|需)/.test(s.slice(at + txt.length)) && (/^[\s，,、:：。.;；)）]*(更改|修改|更正|改为|改成|改了|已经|已|补充|补上|新增|删除|记录|登记|变更|更新)/.test(s.slice(at + txt.length)) ||
          /更改|修改|更正|改为|改成|改名|改了|变更|补充|新增|删除|记录|登记/.test(s.slice(at + txt.length).split(/[。；;！!\n]/)[0].slice(0, 40))) });
    };
    var used = [];
    var re1 = /(\d{4})\s*[年\-\/.]\s*(\d{1,2})\s*[月\-\/.]\s*(\d{1,2})\s*[日号號]?/g;
    while ((m = re1.exec(s))) { push(+m[1], +m[2], +m[3], m[0], m.index); used.push([m.index, m.index + m[0].length]); }
    var re2 = /(\d{1,2})[\-\/.](\d{1,2})[\-\/.](\d{4})/g;
    while ((m = re2.exec(s))) { push(+m[3], +m[2], +m[1], m[0], m.index); used.push([m.index, m.index + m[0].length]); }
    var re3 = /(\d{1,2})\s*月\s*(\d{1,2})\s*[日号號]/g;
    while ((m = re3.exec(s))) {
      var at = m.index, inside = used.some(function (u) { return at >= u[0] && at < u[1]; });
      if (!inside) push(made.y, +m[1], +m[2], m[0], at);
    }
    return out;
  }

  // Tool name from the product titles in the sheet: 天祥手表（男款）(鸿运换购) → 天祥手表, 名正言顺命名 → 名正言顺.
  function productName(t) {
    t = String(t || '');
    // bundles / gifts name the real tool in brackets: "N1 健康套餐-赠品（名正言顺命名）" → 名正言顺
    if (/套餐|赠品|贈品|赠送|贈送|礼包|禮包|礼盒|禮盒|组合|組合|活动|活動/.test(t)) {
      var inner = (t.match(/[（(]([^）)]+)[）)]/g) || []).map(function (b) { return b.slice(1, -1).trim(); })
        .filter(function (b) { return b.length >= 2 && !/^(男款|女款|男女款|单品|單品)$|换购|換購/.test(b); })[0];
      if (inner) t = inner;
    }
    return t.replace(/[（(][^）)]*[）)]/g, '').replace(/单品|單品/g, '').replace(/命名$/, '').trim();
  }
  function toolFromSheet(ws, range, C) {
    var count = {};
    if (C['商品标题']) for (var r = range.first; r <= range.last; r++) {
      var n = productName(cellText(ws.getRow(r).getCell(C['商品标题'])));
      if (n) count[n] = (count[n] || 0) + 1;
    }
    var best = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; })[0];
    if (best) return best;
    var t = cellText(ws.getRow(1).getCell(1)).replace(/配制信息表|配置信息表/, '').trim();
    return t || null;
  }

  // 天希手表 vs 天希手表 / 许舒涵九合平衡牌 vs 九合平衡牌: the same tool when one name holds the other
  // 名正言順 / 鴻運手錶 written in 繁体 are the same tool as 名正言顺 / 鸿运手表
  var SIMP = { '順': '顺', '運': '运', '鴻': '鸿', '錶': '表', '澤': '泽', '貴': '贵', '寶': '宝', '親': '亲', '華': '华', '豐': '丰', '墜': '坠' };
  function simpTool(x) { return String(x || '').replace(/[順運鴻錶澤貴寶親華豐墜]/g, function (c) { return SIMP[c]; }); }
  function sameTool(a, b) {
    var n = function (x) { return simpTool(productName(x)).replace(/\s/g, ''); };
    a = n(a); b = n(b);
    return !a || !b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0;
  }
  // 「海外技术单 …」「今日技术单 …」name no tool
  var GENERIC_TOOL = /^\s*(海外|国内|國內|全部|今日|今天|所有|新|旧|舊|[（(]?第?\d+[份批]?[）)]?)\s*$/;
  // the tool a file NAME promises ("天希手表技术单 …" → 天希手表); '' for "技术单 20.11.2026.xlsx" / "海外技术单 …"
  function fileToolOf(name) {
    var t = toolName(name);
    return /技术单/.test(name) && !GENERIC_TOOL.test(t) && /[\u4e00-\u9fff]/.test(t) ? t : '';
  }
  // an order belongs in a file named after tool t when its tool matches, or its full 商品标题 names t
  // ("N1 鲟鱼肽健康套餐 - 赠品（名正言顺命名）" belongs in 鲟鱼肽健康套餐技术单 and in 名正言顺技术单)
  function fitsFileTool(t, product, title) { return !t || sameTool(t, product) || simpTool(title).indexOf(simpTool(t)) >= 0; }
  function toolName(fileName) {
    var base = String(fileName).replace(/\.xlsx$/i, '');
    var m = base.match(/^(.*?)技术单/);
    return (m ? m[1] : base.split(/\s/)[0]).replace(/^（单独发）/, '').replace(/^[\u4e00-\u9fff]{0,2}新生儿/, '').replace(/[（(](男款|女款|男女款)[）)]/g, '');
  }

  // --- subset files: keep only some data rows, pack them up, pull the footer up, keep merges intact ---
  function parseRef(ref) {
    var m = ref.match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    return { c1: m[1], r1: +m[2], c2: m[3], r2: +m[4] };
  }
  function snapRow(ws, r) {
    var row = ws.getRow(r), cells = [];
    row.eachCell({ includeEmpty: true }, function (c, col) {
      cells.push({ col: col, value: c.value, style: JSON.parse(JSON.stringify(c.style || {})) });
    });
    return { height: row.height, cells: cells };
  }
  function putRow(ws, r, snap) {
    var row = ws.getRow(r);
    row.eachCell({ includeEmpty: true }, function (c) { c.value = null; c.style = {}; });
    row.height = snap ? snap.height : undefined;
    if (snap) snap.cells.forEach(function (sc) { var c = row.getCell(sc.col); c.value = sc.value; c.style = sc.style; });
  }
  // Delete `drop` rows starting at `from`, moving everything below up (ExcelJS spliceRows leaves stale rows).
  function shiftUp(ws, from, drop) {
    var last = ws.rowCount;
    for (var r = from; r <= last; r++) putRow(ws, r, r + drop <= last ? snapRow(ws, r + drop) : null);
  }
  // Rebuild the data area from `keep` (row numbers, repeats allowed), renumbering 序号 with `seqs`;
  // the footer moves up or down and its merges follow.
  function keepRows(ws, range, keep, seqCol, seqs) {
    var total = range.last - range.first + 1;
    var snaps = keep.map(function (r) { return snapRow(ws, r); });
    var delta = keep.length - total;
    var refs = (ws.model.merges || []).map(parseRef).filter(function (m) { return m.r1 > range.last; });
    refs.forEach(function (m) { ws.unMergeCells(m.c1 + m.r1 + ':' + m.c2 + m.r2); });
    if (delta < 0) shiftUp(ws, range.first + keep.length, -delta);
    if (delta > 0) shiftDown(ws, range.last + 1, delta);
    snaps.forEach(function (sn, i) {
      putRow(ws, range.first + i, sn);
      if (seqCol && seqs) ws.getRow(range.first + i).getCell(seqCol).value = String(seqs[i]);
    });
    refs.forEach(function (m) { ws.mergeCells(m.c1 + (m.r1 + delta) + ':' + m.c2 + (m.r2 + delta)); });   // 行数没变也要合回去
  }
  function shiftDown(ws, from, n) {
    for (var r = ws.rowCount; r >= from; r--) putRow(ws, r + n, snapRow(ws, r));
  }

  function todayStr() {
    var d = new Date();
    return d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear();
  }
  // Name as a filename part: drop notes in brackets, keep the last of "a / b", no path characters.
  function personForFile(s) {
    var parts = String(s || '').replace(/[（(][^）)]*[）)]/g, '').split(/[\/／]/);
    return parts[parts.length - 1].replace(/[\\:*?"<>|]/g, '').replace(/\s+/g, ' ').trim();
  }
  // [学员（加急且只有一位时）] + 工具名称 + （女款/男款, only when the file holds one gender） + 技术单 + 日期 + （单数）[（特殊加急）]H
  // H = 海外: the uploaded file (or the zip it came in) ends in H → outputs keep H, otherwise no H.
  function isOverseasName(name) { return /(^|[^A-Za-z])H[\s_）)\]】]*\.(xlsx|zip)$/i.test(String(name || '')); }
  // The date written in an uploaded file's name (技术单_2026-10-14_H / 名正言顺技术单 13.10.2026) → "14.10.2026"
  function dateFromName(name) {
    var t = String(name || ''), m, d, mo, y;
    if ((m = t.match(/(20\d{2})[-._年](\d{1,2})[-._月](\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = t.match(/(?:^|[^\d])(\d{1,2})[.\-](\d{1,2})[.\-](20\d{2})(?!\d)/))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = t.match(/(?:^|[^\d])(20\d{2})(\d{2})(\d{2})(?!\d)/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else return null;
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? d + '.' + mo + '.' + y : null;
  }
  function outName(tool, gender, urgent, date, count, person, problem, newborn, overseas, solo, surname) {
    // 许舒涵九合平衡牌技术单（特殊加急）9.10.2026（1）H — normal files keep a space: 九合平衡牌技术单 9.10.2026（2）H
    // 新生儿 goes in front: 新生儿名正言顺技术单 14.10.2026（1）H
    // 新生儿 files never carry a student name (it is only 姓 + 新生儿), and a plain one never （特殊加急）:
    // 新生儿名正言顺技术单 19.10.2026（1）H / 新生儿名正言顺技术单（有问题）19.10.2026（1）H
    // （特殊加急）on a 新生儿 file only when the reviewer pressed 加急 (the grouping already drops 加急 words)
    if (newborn) person = '';
    // 单独发 goes in front: （单独发）李小明天祥手表技术单 6.11.2026（1） / （单独发）林欣沂名正言顺技术单（特殊加急）…
    var tags = (urgent ? '（特殊加急）' : '') + (problem ? '（有问题）' : '');
    // 单独发的新生儿只有一位使用人：写「姓氏 + 新生儿」（（单独发）王新生儿名正言顺技术单…）
    return (solo ? '（单独发）' : '') + (newborn ? (solo && surname ? surname : '') + '新生儿' : '') + ((urgent || problem || solo) && person ? person : '') + tool + (gender ? '（' + gender + '）' : '') + '技术单' + (tags || ' ') + date +
      '（' + count + '）' + (overseas ? 'H' : '') + '.xlsx';
  }

  // Some exports write document properties without their namespace prefix (<lastModifiedBy>),
  // which ExcelJS refuses. Add the prefix before reading; the sheet itself is untouched.
  async function sanitize(buffer) {
    var JSZip = getJSZip();
    if (!JSZip) return buffer;
    var zip = await JSZip.loadAsync(buffer);
    var core = zip.file('docProps/core.xml');
    if (!core) return buffer;
    var xml = await core.async('string');
    var fixed = xml.replace(/<(\/?)(lastModifiedBy|lastPrinted|revision|category|contentStatus|keywords|version|identifier|language)(\s|>|\/)/g, '<$1cp:$2$3');
    if (fixed === xml) return buffer;
    zip.file('docProps/core.xml', fixed);
    return zip.generateAsync({ type: 'arraybuffer' });
  }
  // ExcelJS 没有删批注的方法：c.note = undefined 会留下空批注，批注还另外存在格子的值里面；重设值才真的拿掉
  function dropNote(c) { var v = c.value; c._comment = undefined; c.value = v; }

  async function load(buffer) {
    var ExcelJS = getExcelJS();
    if (!ExcelJS) throw new Error('读 Excel 的组件没有载入（网络慢或被挡），请按 Ctrl+F5 重新整理页面再上传');
    var wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await sanitize(buffer));
    return wb;
  }

  async function processFile(file, opts) {
    var wb = await load(file.buffer);
    var ws = wb.worksheets[0];
    // 上次输出留下的家人批注、「说明」页：先拿掉，这次重新判断（家人颜色在下面标红那一段拿掉）
    var oldNote = wb.getWorksheet('说明');
    if (oldNote && wb.worksheets.length > 1) wb.removeWorksheet(oldNote.id);
    ws.eachRow(function (row) { row.eachCell(function (c) { if (c.note && /^家人订单/.test(typeof c.note === 'string' ? c.note : (c.note.texts || []).map(function (t) { return t.text; }).join(''))) dropNote(c); }); });
    var header = findHeader(ws);
    // the product title inside the sheet names the tool; the file name is only a fallback
    // (a re-uploaded output is already called "许舒涵九合平衡牌技术单（特殊加急）…" or "天富手表（男款）技术单…")
    var tool = null;
    var overseas = file.overseas != null ? !!file.overseas : isOverseasName(file.name);
    // 国内 / 海外 picked by the reviewer wins over the H in the file name
    if (opts.region === 'overseas') overseas = true; else if (opts.region === 'domestic') overseas = false;
    var result = { name: file.name, tool: tool, orders: [], outputs: [], error: null, overseas: overseas };
    if (!header) { result.error = '找不到表头（序号）'; return result; }
    var range = dataRowRange(ws, header);
    var C = header.cols;
    tool = toolFromSheet(ws, range, C) || toolName(file.name);
    // the tool the file NAME promises ("天希手表技术单 …"); empty for "技术单 20.11.2026.xlsx"
    var fileTool = fileToolOf(file.name);
    // one sheet can hold several products (天祥手表 + 天富手表 + 鸿运手表 …): each one gets its own file
    var products = [];
    if (C['商品标题']) for (var pr = range.first; pr <= range.last; pr++) {
      var pn = productName(cellText(ws.getRow(pr).getCell(C['商品标题'])));
      if (pn && products.indexOf(pn) < 0) products.push(pn);
    }
    var multi = products.length > 1;
    result.tool = multi ? products.join('、') : tool;
    // 国内 / 海外：表里「名册展示」写了简体 / 繁体 → 海外；有这一栏但都没写 → 国内；
    // 没有这一栏（手表、吊坠…）才看文件名的 H。说法跟 H 不一样就提醒审核人。
    var regCol = Object.keys(C).filter(function (h) { return /^名[册冊](展示|显示|顯示)/.test(h); })[0];
    if (regCol && opts.region !== 'overseas' && opts.region !== 'domestic') {
      var regYes = 0, regBlank = 0, regOdd = [];
      for (var rr = range.first; rr <= range.last; rr++) {
        if (isBlank(cellText(ws.getRow(rr).getCell(C['订单编号'] || 1)))) continue;
        var rv = squash(cellText(ws.getRow(rr).getCell(C[regCol])));
        if (!rv || /^(无|無|否|没有|沒有|不需要|-+|—+|\/|nil|n\/a|na)$/i.test(rv)) regBlank++;
        else if (/简|簡|繁/.test(rv)) regYes++;
        else if (regOdd.indexOf(rv) < 0) regOdd.push(rv);
      }
      var nameH = overseas, colH = regYes ? true : regOdd.length ? null : false;
      if (colH !== null) overseas = colH;
      if (colH !== null && colH !== nameH) result.regionNote = regCol + (colH ? '写了简体 / 繁体，当海外（文件名没有 H）' : '都没写简体 / 繁体，当国内（文件名有 H）') + '，请确认';
      else if (colH === null) result.regionNote = regCol + '写了「' + regOdd.join('、') + '」看不懂，照文件名当' + (nameH ? '海外' : '国内') + '，请确认';
      else if (regYes && regBlank) result.regionNote = '有 ' + regBlank + ' 行' + regCol + '是空的，整个文件当海外，请确认';
      result.overseas = overseas;
    }
    var isWatch = /手表/.test(tool) || !!C['刻名字'];
    var isNaming = !!(C['新名字姓氏'] && C['父亲名字']);
    var brandSplit = function (t) { return isWatch && opts.splitWatchBrands.some(function (b) { return b && String(t).indexOf(b) >= 0; }); };
    var splitBrand = multi ? products.some(brandSplit) : brandSplit(tool);

    var made = parseDate(opts.date) || parseDate(todayStr());
    // file names keep the date the uploaded file (or its zip) already carries; the footer uses 制表日期
    // opts.nameDate: the reviewer typed a date for the file names on the download page (wins over the uploaded name)
    var nameDate = opts.nameDate || file.nameDate || dateFromName(file.name) || opts.date || todayStr();
    result.nameDate = nameDate;

    // Reviewer edits (opts.edits["file|订单编号"] = {表头: 新值}) go in first, in red, so every check sees them.
    var reds = opts.reds || {};
    var edits = opts.edits || {}, keyCol = C['订单编号'], originals = {}, eseen = {};
    for (var er = range.first; er <= range.last; er++) {
      var erow = ws.getRow(er);
      var ekey = keyCol ? cellText(erow.getCell(keyCol)) : 'row' + er;
      if (keyCol && ekey && C['使用人姓名']) ekey = orderKey(ekey, cellText(erow.getCell(C['使用人姓名'])), eseen);
      var ed = edits[file.name + '|' + ekey];
      if (!ed) continue;
      Object.keys(ed).forEach(function (h) {
        if (!C[h] || C[h] === keyCol) return;
        var c = erow.getCell(C[h]);
        originals[ekey] = originals[ekey] || {};
        if (!(h in originals[ekey])) originals[ekey][h] = cellText(c);
        if (cellText(c) === ed[h]) return;
        c.value = ed[h] === '' ? null : ed[h];
        paintRed(c);
      });
    }
    // Cells that arrive with a coloured box in the order rows become red text instead.
    var filledCells = {};
    for (var fr = range.first; fr <= range.last; fr++) {
      ws.getRow(fr).eachCell({ includeEmpty: false }, function (c) {
        if (!hasFill(c) || isSlave(c)) return;
        // 上次输出留下的家人颜色：拿掉，这次重新判断（不然一个人的文件也会一直有颜色）
        if (isFamilyFill(c)) c.style = Object.assign({}, c.style, { fill: { type: 'pattern', pattern: 'none' } });
        else { filledCells[c.address] = true; paintRed(c); }
      });
    }
    var headerOrder = Object.keys(C).sort(function (a, b) { return C[a] - C[b]; });

    var byOrder = {}, orderList = [], kseen = {};
    for (var r = range.first; r <= range.last; r++) {
      var row = ws.getRow(r);
      var get = function (h) { return C[h] ? cellText(row.getCell(C[h])) : ''; };
      var cell = function (h) { return C[h] ? row.getCell(C[h]) : null; };
      var key = get('订单编号') ? orderKey(get('订单编号'), get('使用人姓名'), kseen) : 'row' + r;
      var o = byOrder[key];
      if (!o) {
        o = byOrder[key] = { key: key, seq: get('序号'), person: get('使用人姓名'), surname: (String(get('新名字姓氏') || '').replace(/[（(][^）)]*[）)]/g, '').match(/[\u4e00-\u9fff]+/) || [''])[0].slice(0, 2), title: get('商品标题'),
          rows: [], flags: [], urgent: false, newborn: false, gender: '', changes: 0, product: productName(get('商品标题')) || tool };
        orderList.push(o);
      }
      o.rows.push(r);
      var first = o.rows.length === 1;
      // 同一个文件里同一单整行一模一样又出现一次（序号除外、不计空格）→ 重复了；名正言顺本来一人两行，第三行才算
      // （双胞胎 / 三胞胎同一单，是否双胞胎、备注、生日不同，不会一样）
      var sig = headerOrder.filter(function (h) { return h !== '序号'; }).map(function (h) { return get(h).replace(/\s/g, ''); }).join('\u0001');
      if (first) { o.sig = sig; o.sameRows = [r]; } else if (sig === o.sig) o.sameRows.push(r);
      if (o.sameRows.length >= (isNaming ? 3 : 2)) {
        if (!o.dupRow) o.flags.push(o.dupRow = { kind: 'dup-row', level: 'high', problem: true, who: '审核人' });
        o.dupRow.text = '这一单在这个文件里有 ' + o.sameRows.length + ' 行一模一样（第 ' + o.sameRows.join('、') + ' 行）— 重复了，请删掉多的那行' + (isNaming ? '（名正言顺留两行）' : '');
      }
      var add = function (f) { if (first) o.flags.push(f); };
      // 生日写错：第二行写错也算有问题（两行写一样只记一次）
      var addAnyRow = function (f) {
        if (o.flags.some(function (g) { return g.text === f.text || g.text === f.text + '（第二行）'; })) return;
        if (!first) f.text += '（第二行）';
        o.flags.push(f);
      };
      if (first) {
        var orig = originals[key] || {};
        o.fields = headerOrder.map(function (h) {
          var v = get(h);
          return { h: h, value: v, orig: h in orig ? orig[h] : v, edited: h in orig && orig[h] !== v, locked: h === '订单编号' || h === '序号' };
        });
        Object.keys(orig).forEach(function (h) {
          if (orig[h] !== get(h)) add({ kind: 'edited', level: 'info', text: '已改「' + h + '」：' + (orig[h] || '（空）') + ' → ' + (get(h) || '（空）') + '（已标红）' });
        });
        // 同一单（同订单号、同产品）在别的文件也有 → 重复：先放有问题，审核人决定要不要这一单
        var dupOf = (opts.fileDups || {})[orderNo14(key) + '|' + simpTool(o.product)];
        // 审核人按了「不是重复，保留」: keep the note, but it no longer makes the order 有问题 (other problems still do)
        var keptDup = dupOf && (opts.notDups || {})[file.name + '|' + key];
        if (dupOf) add({ kind: 'dup-order', level: keptDup ? 'info' : 'high', problem: !keptDup, who: '审核人', text: '这一单在《' + dupOf.file + '》也有（同一个订单号、同样是' + o.product + '）— ' + (keptDup ? '你选了保留，不是重复' : '重复了，确认后可以不要这一单') });
        // 文件名是天希手表，这一单却是鸿运手表 → 可能放错文件（照样另开鸿运手表文件）
        else if (!fitsFileTool(fileTool, o.product, get('商品标题'))) add({ kind: 'wrong-file', level: 'high', text: '这一单是「' + o.product + '」，文件名却是「' + fileTool + '」— 会另开' + o.product + '文件；请确认没有放错文件' });
      }

      // 海外技术单: these products must be checked before they can be made → 有问题
      var prodText = squash(get('商品标题') + ' ' + tool).replace(/[澤]/g, '泽').replace(/[運]/g, '运').replace(/[戒]/g, '戒');
      var askProd = !overseas ? [] : (opts.askFirstProducts || []).filter(function (p) { return p && prodText.indexOf(squash(p)) >= 0; });
      if (askProd.length) add({ kind: 'product', level: 'high', problem: true, who: '能不能做', text: '海外单有「' + askProd.join('、') + '」— 先问能不能做',
        // ready-to-send line, e.g. "A26092650602475 葉宛蓉 福运戒指（男款），这个需确认能不能做？"
        copy: get('订单编号').trim() + ' ' + (get('使用人姓名').trim() || get('会员姓名').trim()) + ' ' + get('商品标题').trim() + '，这个需确认能不能做？' });

      // 换购 must come with the original order number → 有问题, ask the service centre
      var origNo = null;
      if (/换购|換購/.test(get('商品标题'))) {
        // an order number (letter + 14 digits) other than this order's own, or "原订单号 …数字"
        var own = get('订单编号').trim();
        var txt = [get('备注'), get('总备注'), get('订单状态备注')].join('\n');
        var ids = (txt.match(/[A-Za-z]\d{14}/g) || []).filter(function (x) { return x.toUpperCase() !== own.toUpperCase(); });
        var labelled = txt.match(/原(?:订单|訂單|单|單)(?:号|號|编号|編號)?\s*[:：是为為]?\s*([A-Za-z]?\d{6,})/);
        origNo = ids[0] || (labelled && labelled[1]) || null;
        // the sheet's own 原订单编号 column decides when the template has one
        var origCol = Object.keys(C).filter(function (k) { return /原订单|原訂單/.test(k); })[0];
        if (origCol) origNo = isBlank(get(origCol)) ? null : get(origCol).trim();
      }
      if (origNo) {
        add({ kind: 'exchange-ok', level: 'info', text: '换购单，已提供原订单号 ' + origNo + ' — 没问题' });
      } else if (/换购|換購/.test(get('商品标题'))) {
        add({ kind: 'exchange', level: 'high', problem: true, who: '服务中心', text: '换购单，原订单编号是空的 — 和服务中心确认',
          copy: get('订单编号').trim() + ' ' + (get('使用人姓名').trim() || get('会员姓名').trim()) + ' ' + get('商品标题').trim() + '，换购的都需要提供原订单号，这个需和服务中心确认' });
      }

      var remarkHeads = ['备注', '总备注'];
      var remarks = get('备注') + '\n' + get('总备注');
      var redHeads = {}, pend = [];
      var redCell = function (h) { var c = cell(h); if (c && !isBlank(cellText(c))) { paintRed(c); o.changes++; redHeads[h] = true; } };
      // A rule about the whole row (繁体 / 子时) wants 备注 red too. When 备注 itself says something
      // relevant it turns red at once; when it is only wishes / 祝福语 the reviewer decides (待确认).
      var pendRed = function (h, why, relevant) {
        if (isBlank(get(h))) return;
        if (relevant.test(get(h))) redCell(h); else pend.push({ h: h, why: why });
      };
      var redRemarksMatching = function (test) { remarkHeads.forEach(function (h) { if (test(get(h))) redCell(h); }); };
      var ask = function (text, who) { add({ kind: 'ask', level: 'high', problem: true, who: who, text: text + ' — 问' + who }); };

      // 子时: 前子时 23:00–23:59 (birthday +1 day), 后子时 00:00–00:59 (no extra day).
      var zFlag = squash(get('是否子时'));
      var zYes = !isBlank(zFlag) && zFlag !== '否';
      var tText = get('农历时辰').trim(), t = parseTime(tText);
      var tUnknown = !C['农历时辰'] ? false : (isBlank(tText) || /不详|不詳|不清楚|未知/.test(tText));
      var tZi = t ? (t.h === 23 || t.h === 0) : /子时|子時/.test(tText);
      var ziKind = t ? (t.h === 23 ? '前子时' : t.h === 0 ? '后子时' : '') : (/前子/.test(zFlag + tText) ? '前子时' : /后子|後子/.test(zFlag + tText) ? '后子时' : '');
      if (C['农历时辰'] && tZi && !zYes) ask('出生时间 ' + tText + ' 是子时，但「是否子时」写否', '下单者');
      if (C['农历时辰'] && zYes && !tZi) ask('「是否子时」写是，但出生时间' + (tUnknown ? '不详' : ' ' + tText + ' 不是子时'), '下单者');
      if (zYes) {
        ['是否子时', '农历时辰'].forEach(redCell);
        pendRed('备注', '子时', /子时|子時|加一天|多一天|出生|时辰|時辰|生日/);
        if (ziKind === '前子时' || /前子/.test(zFlag)) {
          var added = /加一天|加多一天|添加多一天|多加一天|已加一天|多一天|\+\s*1\s*天/.test(remarks + get('订单状态备注'));
          add({ kind: 'zishi', level: 'high', text: '前子时（' + (tText || zFlag) + '）— 公历生日要加一天' + (added ? '，备注写已加' : '，请确认已加') + '；时间已标红' });
        } else if (ziKind === '后子时' || /后子|後子/.test(zFlag)) {
          add({ kind: 'zishi', level: 'mid', text: '后子时（' + (tText || zFlag) + '）— 00:00–00:59 不用加一天；时间已标红' });
        } else add({ kind: 'zishi', level: 'mid', text: '子时 — 时间已标红' });
      } else if (/子时|子時/.test(remarks)) {
        add({ kind: 'zishi-note', level: 'info', text: '备注里提到子时，但「是否子时」是否，请核对' });
      }

      // 暂缓 / 暂停 anywhere in the order → 有问题: it must not go out to the experts
      var holdHeads = Object.keys(C).filter(function (h) { return /暂缓|暂停|暫緩|暫停/.test(get(h)); });
      if (holdHeads.length) {
        holdHeads.forEach(function (h) { redCell(h); });
        // 戒指尺寸「暂缓」(size sent later) is fine: red only, the order still goes out
        var SIZE_COL = /尺寸|尺码|尺碼|size|#/i;
        var holdOrder = holdHeads.filter(function (h) { return !SIZE_COL.test(h); });
        if (holdOrder.length) add({ kind: 'hold', level: 'high', problem: true, who: '服务中心', text: holdOrder.join('、') + ' 写了暂缓 / 暂停 — 已标红，放有问题文件，不导出给专家' });
        if (holdOrder.length < holdHeads.length) add({ kind: 'holdsize', level: 'mid', text: holdHeads.filter(function (h) { return SIZE_COL.test(h); }).join('、') + ' 写了暂缓 — 尺寸晚点给，只标红，照常导出' });
      }

      // 订单状态备注 asks for 加急 → 加急 like the remarks (own file, student's name in the file name)
      // 「不用加急」「不急」 say the opposite
      var statusUrgent = urgentHits([get('订单状态备注').replace(/(?:不用|不需要?|无需|無需|不必|不要)\s*(?:加急|急)|不急/g, '')], opts.urgentWords);

      // 名册展示 繁体 → red
      if (C['名册展示'] && /繁/.test(get('名册展示'))) {
        redCell('名册展示');
        pendRed('备注', '名册展示繁体', /繁体|繁體|繁字|繁写|繁寫|繁中|正体|正體/);
        add({ kind: 'trad', level: 'info', text: '名册展示：繁体 — 已标红' });
      }

      // 双胞胎 / 三胞胎 → red
      var twin = squash(get('是否双胞胎'));
      if (C['是否双胞胎'] && !isBlank(twin) && !/^(否|不是|无|無|no)$/i.test(twin)) {
        redCell('是否双胞胎');
        // 老大 → 父亲生日 also red; 老二 → 母亲生日; 老三 → both
        var also = '';
        if (/老大|大的|老一|长子|長子|长女|長女/.test(twin)) { redCell('父亲生日'); also = '，父亲生日也标红'; }
        if (/老二|二的|次子|次女/.test(twin)) { redCell('母亲生日'); also = '，母亲生日也标红'; }
        if (/老三|三的/.test(twin)) { redCell('父亲生日'); redCell('母亲生日'); also = '，父亲生日和母亲生日都标红'; }
        add({ kind: 'twin', level: 'mid', text: '双胞胎 / 三胞胎（' + get('是否双胞胎').trim() + '）— 已标红' + also });
      }
      if (/双胞胎|雙胞胎|三胞胎|多胞胎/.test(remarks)) {
        redRemarksMatching(function (x) { return /双胞胎|雙胞胎|三胞胎|多胞胎/.test(x); });
        if (!(C['是否双胞胎'] && !isBlank(twin) && !/^(否|不是|无|無|no)$/i.test(twin))) add({ kind: 'twin', level: 'mid', text: '备注提到双胞胎 / 三胞胎 — 已标红' });
      }

      // 订单状态备注 has content → red
      if (!isBlank(get('订单状态备注'))) {
        redCell('订单状态备注');
        add({ kind: 'status', level: 'mid', text: '订单状态备注有内容 — 已标红' });
      }

      // 总备注 copied from 备注 → clear
      if (!isBlank(get('总备注')) && squash(get('总备注')) === squash(get('备注'))) {
        cell('总备注').value = null; o.changes++;
        add({ kind: 'dup', level: 'info', text: '总备注与备注完全相同 — 已清空总备注' });
        remarkHeads = ['备注'];
      }

      // Any person's name in 备注 / 总备注 → red; family listed neatly for the reviewer.
      var fam = familyNames(get), famHits = [], otherHits = [], selfWish = [];
      var own = {};
      [get('使用人姓名'), get('会员姓名')].join(' ').replace(/[（(][^）)]*[）)]/g, ' ').split(/[\s\/／]+/).forEach(function (x) { if (x && !noNameYet(x)) own[x] = true; });
      // the student's own name, or only the given name (葉宛蓉 → 宛蓉)
      var selfForms = [];
      Object.keys(own).forEach(function (n) { if (n.length >= 2) selfForms.push(n); var g = givenName(n); if (g) selfForms.push(g); });
      // everyone else in the same file (使用人姓名 / 会员姓名 of the other orders)
      var others = ((opts.fileFamily || {}).names || []).filter(function (n) { return !own[n] && n.length >= 2 && WISH_WORDS.indexOf(n) < 0; });
      remarkHeads.forEach(function (h) {
        var txt = get(h);
        if (isBlank(txt)) return;
        var f = mentionedFamily(txt, fam.concat(others), ''), skip = {};
        f.forEach(function (n) { skip[n] = true; if (famHits.indexOf(n) < 0 && !own[n]) famHits.push(n); });
        var p = possibleNames(txt, skip).concat(cuedNames(txt).filter(function (n) { return !skip[n]; }));
        p.forEach(function (n) { if (otherHits.indexOf(n) < 0 && famHits.indexOf(n) < 0) otherHits.push(n); });
        var me = selfForms.filter(function (n) { return txt.indexOf(n) >= 0; });
        me.forEach(function (n) { if (otherHits.indexOf(n) < 0) otherHits.push(n); own[n] = true; });
        // 只写了学员本人名字的祝福（祝陈大文早日康复）→ 不红
        var rest = me.reduce(function (t, n) { return t.split(n).join(''); }, txt);
        if (me.length && !f.length && !p.length && onlyWish(rest)) { selfWish.push(h); me = []; }
        if (f.length || p.length || me.length) redCell(h);
      });
      if (famHits.length) add({ kind: 'family', level: 'high', text: '备注提到家人姓名（' + famHits.join('、') + '）— 已标红' });
      var selfHits = otherHits.filter(function (n) { return own[n]; });
      otherHits = otherHits.filter(function (n) { return !own[n]; });
      var selfFlag = null;
      if (selfHits.length) add(selfFlag = { kind: 'selfname', level: 'info', who: selfHits.join('、'), text: '备注写了学员本人名字（' + selfHits.join('、') + '）— 已标红' });
      if (otherHits.length) add({ kind: 'name', level: 'high', text: '备注有人名（' + otherHits.join('、') + '）— 已标红，请核对是谁' });
      if (famHits.length || otherHits.length) o.family = familyTable(get, famHits.concat(otherHits));

      // 备注写了订单号（原订单号 / 之前的单）→ red
      var ownNo = get('订单编号').trim().toUpperCase();
      var idsIn = function (x) {
        return (String(x || '').match(/[A-Za-z]?\d{14,}/g) || []).filter(function (n) { return n.length <= 15 && n.toUpperCase() !== ownNo && n.toUpperCase().slice(-14) !== ownNo.slice(-14); });
      };
      var nos = [];
      remarkHeads.forEach(function (h) { var ids = idsIn(get(h)); if (ids.length) { redCell(h); ids.forEach(function (n) { if (nos.indexOf(n) < 0) nos.push(n); }); } });
      if (nos.length) add({ kind: 'orderno', level: 'mid', text: '备注有订单号（' + nos.join('、') + '）— 已标红' });

      // 曾用名、原来的名字、后来改名为…（「这次改名字希望…」说的是这次起名，不算）
      var OLDNAME = /曾用名|原名|旧名|舊名|以前的名字|以前名字|改名前|原[来來本]的?名字?|本名|(?:后来|後來|已经|已經|之前|曾经|曾經|曾|有)改(?:过|過|了)?.{0,3}名|改名(?:为|為|成|叫|做)|改(?:过|過|了).{0,3}名|更名/;
      // 备注 / 总备注 说到名册展示（简体 / 繁体）→ red
      var SCRIPT = /简体|簡體|简體|繁体|繁體|名册展示|名冊展示/;
      if (remarkHeads.some(function (h) { return SCRIPT.test(get(h)); })) {
        redRemarksMatching(function (x) { return SCRIPT.test(x); });
        add({ kind: 'scriptnote', level: 'mid', text: '备注提到简体 / 繁体（名册展示）— 已标红' });
      }
      // 备注 / 总备注 说到某个字怎么写（「宮崎」的「崎」字请用右上方为「立」的字形）→ red
      var CHARFORM = /字形|字型|写法|寫法|异体|異體|部首|已用字|的\s*[「『“"‘']?(?![名数數文汉漢打识識写寫十])[\u4e00-\u9fff][」』”"’']?\s*字(?![母幕])|这个字|這個字|那个字|那個字|哪个字|哪個字/;
      if (remarkHeads.some(function (h) { return CHARFORM.test(get(h)); })) {
        redRemarksMatching(function (x) { return CHARFORM.test(x); });
        add({ kind: 'charform', level: 'mid', text: '备注说到某个字的写法 / 字形 — 已标红，提醒专家' });
      }
      // 总备注 说到名字（姓名、改名、名字……）→ red
      if (remarkHeads.indexOf('总备注') >= 0 && /名字|姓名|改名|更名|名册|名冊|曾用名|原名/.test(get('总备注'))) {
        redCell('总备注');
        add({ kind: 'namenote', level: 'mid', text: '总备注提到名字 — 已标红' });
      }

      // 要求保留某个字 / 名（例如：尽量保留"诗"这个名）→ red so the expert sees it
      var KEEP = /(保留|保持|沿用|不要改|不改|不换)[^，。；;\n]{0,10}(字|名)|(字|名)[^，。；;\n]{0,6}(保留|不要改|不改|不换)/;
      if (KEEP.test(remarks)) {
        redRemarksMatching(function (x) { return KEEP.test(x); });
        var km = remarks.match(/[“"「『”']([\u4e00-\u9fff]{1,3})[”"」』“']/);
        add({ kind: 'keepname', level: 'high', text: '备注要求保留' + (km ? '「' + km[1] + '」' : '某个字 / 名') + ' — 已标红，提醒专家如果适合、匹配尽量保留' });
      }

      // 备注写了出生时间（出生时间：0300am / 05:35AM / 晚上11点出生）→ red
      var BIRTH = /出生(?:时间|時間|时辰|時辰)|几点出生|幾點出生|\d{1,2}\s*[:：.]?\s*\d{2}\s*(?:am|pm|a\.m\.|p\.m\.)|[早晚上下午凌晨]{1,2}\s*\d{1,2}\s*[点點时時](?:\d{1,2}分?)?\s*(?:出生|生)/i;
      if (BIRTH.test(remarks)) {
        redRemarksMatching(function (x) { return BIRTH.test(x); });
        var bm = remarks.match(/出生(?:时间|時間|时辰|時辰)\s*[:：]?\s*([^，。；;\n]{1,16})/) || remarks.match(/(\d{1,2}\s*[:：.]?\s*\d{2}\s*(?:am|pm))/i);
        add({ kind: 'birthnote', level: 'mid', text: '备注写了出生时间' + (bm ? '（' + bm[1].trim() + '）' : '') + ' — 已标红，请和出生时间栏核对' });
      }

      // 起名要求（名字尽量少笔画 / 好写 / 不要用某字 …）→ red so the expert sees it
      var NAMEWISH = /同音|谐音|諧音|笔画|筆畫|筆劃|笔划|好写|好寫|好读|好讀|好念|好唸|易写|易寫|简单的字|簡單的字|名字(?:要|尽量|盡量|最好|希望|不要|别|別)|不要用.{0,6}字|避免.{0,6}字|不用.{0,4}(?:字|偏旁)|偏旁|名[一二三四1-4]\s*(?:字\s*)?(?:一定|必须|必需|务必|務必|要是|要用|要有|要\s*[“"「『‘'＂]|用\s*[“"「『‘'＂])|(?<!姓)名字(?:里|裡|中)?\s*(?:一定|必须|必需|务必|務必|要)|(?:一定|必须|必需|务必|務必)要?(?:是|有|用|带|帶)\s*[“"「『‘'＂]\s*[\u4e00-\u9fff]\s*[”"」』’'＂]|(?:跟回|用回|改回|换回|換回|恢复|恢復)(?:原本|原来|原來|之前|以前|本来|本來)的?\s*(?:[“"「『‘'＂]\s*[\u4e00-\u9fff]{1,2}\s*[”"」』’'＂]|字|名)/;
      if (NAMEWISH.test(remarks)) {
        redRemarksMatching(function (x) { return NAMEWISH.test(x); });
        var nw = remarks.split(/[，。；;\n,]/).filter(function (x) { return NAMEWISH.test(x); })[0] || '';
        add({ kind: 'namewish', level: 'high', text: '备注有起名要求（' + nw.trim().slice(0, 20) + '）— 已标红，提醒专家' });
      }

      // 曾用名 / 原来的名字 / 后来改名 → red
      if (OLDNAME.test(remarks)) {
        redRemarksMatching(function (x) { return OLDNAME.test(x); });
        add({ kind: 'oldname', level: 'mid', text: '备注有曾用名 / 改过名 — 已标红' });
      }

      // 刻名字 empty on a watch
      if (isWatch && C['刻名字'] && isBlank(get('刻名字'))) {
        add({ kind: 'engrave', level: 'high', text: '刻名字为空 — 请查新名字是否已下来' });
      }
      // 刻名字 says 刻新名字: the new name is not out yet — remind, nothing to ask
      if (C['刻名字'] && /刻新名字/.test(get('刻名字'))) {
        redCell('刻名字');
        add({ kind: 'engrave-new', level: 'mid', text: '刻名字写「刻新名字」— 新名字还没下来，已标红' });
      }
      // 刻名字 is an order number instead of a name → ask the service centre
      if (C['刻名字'] && /[A-Za-z]?\d{8,}/.test(squash(get('刻名字')))) {
        redCell('刻名字');
        add({ kind: 'engrave-no', level: 'high', problem: true, who: '服务中心', text: '刻名字写的是订单号（' + get('刻名字').trim() + '）— 和服务中心确认',
          copy: get('订单编号').trim() + ' ' + (get('使用人姓名').trim() || get('会员姓名').trim()) + ' ' + get('商品标题').trim() + '，刻名字：' + get('刻名字').trim() + '，这个要和服务中心确认' });
      }

      // 加急 only when someone wrote it (加急 / 急 / 快 …) → red + own file. Dates in 备注 are only marked red:
      // the boss's rule — a date alone never makes an order 加急.
      var hits = urgentHits([get('备注'), get('总备注')], opts.urgentWords);
      remarkHeads.forEach(function (h) {
        var u = urgentHits([get(h)], opts.urgentWords);
        if (u.length) redCell(h);
      });
      var near = [], far = [], births = [], logs = [];
      remarkHeads.forEach(function (h) {
        var ds = datesIn(get(h), made);
        if (!ds.length) return;
        redCell(h);
        ds.forEach(function (d) { (d.birth ? births : d.log ? logs : d.days >= 0 && d.days <= d.monthDays ? near : far).push(d.text); });
      });
      if (hits.length || statusUrgent.length) {
        o.urgent = true;
        add({ kind: 'urgent', level: 'high', text: '加急（' + hits.concat(statusUrgent.map(function (x) { return '订单状态备注：' + x; })).join('、') + '）— 已标红，单独开文件' });
      }
      if (near.length) add({ kind: 'date', level: 'mid', text: '备注有日期（' + near.join('、') + '）在一个月内 — 只标红；没写加急就不加急' });
      if (births.length) add({ kind: 'date', level: 'mid', text: '备注有预产 / 出生日期（' + births.join('、') + '）— 只标红，不加急' });
      if (logs.length) add({ kind: 'date', level: 'mid', text: '备注的日期（' + logs.join('、') + '）是哪天改了资料的记录，不是交期 — 只标红，不加急' });
      if (far.length) add({ kind: 'date', level: 'mid', text: '备注有日期（' + far.join('、') + '）不在一个月内 — 只标红，不加急' });

      // 使用人姓名 still says 新生儿 / 宝宝 / BB … (no real name yet) → red, and the order is a 新生儿 order
      var nbName = noNameYet(get('使用人姓名'));
      if (nbName) {
        redCell('使用人姓名');
        if (!o.newborn) { o.newborn = true; add({ kind: 'newborn', level: 'high', text: '使用人姓名写「' + get('使用人姓名').trim() + '」（还没有名字）— 已标红，新生儿单独开文件' }); }
        else add({ kind: 'newborn-name', level: 'mid', text: '使用人姓名写「' + get('使用人姓名').trim() + '」（还没有名字）— 已标红' });
      }

      // 新生儿: born within one year before the processing date, or not born yet (预产期 written as the birthday)
      var bdText = get('公历生日').trim(), bd = parseBirthday(bdText);
      var madeT = Date.UTC(made.y, made.m - 1, made.d), yearAgo = Date.UTC(made.y - 1, made.m - 1, made.d);
      var nb = function (why) { if (!o.newborn) { o.newborn = true; add({ kind: 'newborn', level: 'high', text: '新生儿（' + why + '）— 单独开文件' }); } };
      if (bd) {
        var bdT = Date.UTC(bd.y, bd.m - 1, bd.d);
        if (bdT > yearAgo && bdT <= madeT) nb(bdText + '，未满一岁');
        else if (bdT > madeT && bdT <= madeT + 300 * 864e5) nb(bdText + '，还没出生');
        else if (bdT > madeT || bd.y < 1900) { redCell('公历生日'); addAnyRow({ kind: 'birth-odd', level: 'high', problem: true, who: '下单者', text: '公历生日「' + bdText + '」年份不对（' + (bd.y < 1900 ? '1900 年以前' : '是很久以后的日期') + '）— 问下单者' }); }
        // 名字栏像新生儿，生日却已满一岁：两边说法不同，问清楚再做
        if (nbName && bdT <= yearAgo) add({ kind: 'ask', level: 'high', problem: true, who: '下单者', text: '使用人姓名写「' + get('使用人姓名').trim() + '」像新生儿，但公历生日 ' + bdText + ' 已满一岁 — 问下单者是不是新生儿' });
      } else if (!isBlank(bdText)) {
        if (/未出生|未出世|待产|待產|预产|預產|待定|还没出生|還沒出生/.test(bdText)) nb('公历生日写「' + bdText + '」');
        else { redCell('公历生日'); addAnyRow({ kind: 'birth-odd', level: 'high', problem: true, who: '下单者', text: '公历生日「' + bdText + '」日期格式不对（会不会是新生儿）— 问下单者' }); }
      }
      var bdOk = bd && bd.y >= 1900 && Date.UTC(bd.y, bd.m - 1, bd.d) <= madeT + 300 * 864e5;
      // 父亲生日 / 母亲生日 …：写了却读不出日期、或年份不对 → 标红，有问题（不详 / 无 / 已故 / 写农历的不算错）
      Object.keys(C).forEach(function (h) {
        if (!/生日/.test(h) || h === '公历生日' || /农历|農曆|阴历|陰曆/.test(h)) return;
        var v = get(h).trim(), pb = /农历|農曆|阴历|陰曆/.test(v) ? null : parseBirthday(v);
        if (pb) {
          // 父母的生日：比学员早 80 年以上（学员生日不可信时：1850 年以前）、比制作日期晚、或不比学员早 → 年份不对
          var pT = Date.UTC(pb.y, pb.m - 1, pb.d);
          var tooOld = bdOk && /父|母/.test(h) ? bd.y - pb.y > 80 : pb.y < 1850; // 老人学员的父母可以早于 1900
          var why = tooOld ? (bdOk && /父|母/.test(h) ? '比学员早 ' + (bd.y - pb.y) + ' 年' : '1850 年以前') : pT > madeT ? '是以后的日期' : bdOk && /父|母/.test(h) && pT >= Date.UTC(bd.y, bd.m - 1, bd.d) ? '不比学员公历生日 ' + bdText + ' 早' : '';
          if (why) { redCell(h); addAnyRow({ kind: 'ask', level: 'high', problem: true, who: '下单者', text: h + '「' + v + '」年份不对（' + why + '）— 问下单者' }); }
          return;
        }
        if (isBlank(v) || /不详|不詳|不清楚|未知|不知道|不记得|不記得|忘记|忘記|已故|过世|過世|去世|农历|農曆|阴历|陰曆|^(无|無|没有|沒有|否|\/|n\/?a|nil)$/i.test(v)) return;
        redCell(h);
        addAnyRow({ kind: 'ask', level: 'high', problem: true, who: '下单者', text: h + '「' + v + '」日期格式不对 — 问下单者' });
      });
      // 名字和生日都空，备注写了预产期 → 还没出生的新生儿
      if (!o.newborn && !bd && /预产|預產/.test(remarks) && (nbName || isBlank(get('使用人姓名')))) nb('备注写了预产期');

      // gender for split watches
      var g = /男女款/.test(get('商品标题')) ? '' : /男款/.test(get('商品标题')) ? '男款' : /女款/.test(get('商品标题')) ? '女款' : (get('性别').trim() === '男' ? '男款' : get('性别').trim() === '女' ? '女款' : '');
      o.gender = g;
      o.titleGender = /男女款/.test(get('商品标题')) ? '' : /男款/.test(get('商品标题')) ? '男款' : /女款/.test(get('商品标题')) ? '女款' : '';

      // 父亲名字 = 母亲名字 → red, ask
      if (C['父亲名字'] && C['母亲名字'] && !isBlank(get('父亲名字')) && squash(get('父亲名字')) === squash(get('母亲名字'))) {
        redCell('父亲名字'); redCell('母亲名字');
        ask('父亲名字和母亲名字一样（' + get('父亲名字').trim() + '）', '下单者');
      }

      // 生肖 vs 公历生日 (立春)
      if (C['生肖'] && !isBlank(get('生肖')) && bd) {
        var given = squash(get('生肖')).split('').map(function (ch) { return ANIMAL_ALIAS[ch]; }).filter(Boolean)[0];
        if (given) {
          var z = zodiacFor(bd, get('农历时辰'));
          // 生肖 is right (立春前 → 上一年 included): an upstream highlight on it is cleared, not turned red
          if (z.animal === given && cell('生肖') && filledCells[cell('生肖').address]) {
            unRed(cell('生肖'));
            if (/前/.test(z.why)) add({ kind: 'zodiac-ok', level: 'info', text: '立春前出生，生肖「' + given + '」已核对正确（' + z.why + '）— 不标红' });
          }
          if (z.animal !== given) {
            redCell('生肖');
            add({ kind: 'zodiac', level: 'high', problem: true, who: '下单者 → 督导', text: '生肖填「' + get('生肖').trim() + '」，按立春应为「' + z.animal + '」（' + z.why + '）— 先问下单者，没问题再问督导' });
          }
        }
      }

      // 新名字姓氏: 和父亲不同 → 认祖归宗 红字给专家 / 否则问下单者。
      // 和使用人姓名的姓氏比：一样 → 不红；简繁不同 → 红；学员更换姓氏 → 红。
      if (isNaming) {
        var sn = get('新名字姓氏').trim();
        var snCell = cell('新名字姓氏');
        var rz = /认祖归宗|認祖歸宗|认祖歸宗|認祖归宗/.test(remarks + get('订单状态备注'));
        // 原本有颜色也不算：姓氏对就不红（跟生肖一样）
        var keepRed = !!(originals[key] && '新名字姓氏' in originals[key]);
        if (/\d/.test(sn)) {
          redCell('新名字姓氏'); keepRed = true;
          ask('新名字姓氏写的是「' + sn + '」，不像姓氏（像编号）', '下单者');
        } else if (!isBlank(sn)) {
          // 英文姓氏专家要特别处理：跟使用人 / 父亲一样也标红
          if (/[A-Za-z]/.test(sn)) {
            redCell('新名字姓氏'); keepRed = true;
            add({ kind: 'surname-en', level: 'mid', text: '新名字姓氏是英文「' + sn + '」— 已标红' });
          }
          var chk = surnameCheck(sn, get('父亲名字'));
          if (!chk.ok) {
            redCell('新名字姓氏'); keepRed = true;
            if (rz) {
              redRemarksMatching(function (x) { return /认祖归宗|認祖歸宗|认祖歸宗|認祖归宗/.test(x); });
              add({ kind: 'surname-rz', level: 'mid', text: chk.text + ' — 备注有认祖归宗，姓氏已标红给专家' });
            } else ask(chk.text + '，备注没有认祖归宗', '下单者');
          }
          // 使用人姓名 is only 新生儿 / 宝宝 (no name yet): nothing to compare the surname with
          var ok2 = noNameYet(get('使用人姓名')) ? { kind: null } : surnameOwnKind(sn, get('使用人姓名'));
          if (ok2.kind === 'variant') {
            redCell('新名字姓氏'); keepRed = true;
            add({ kind: 'surname-variant', level: 'mid', text: '姓氏简繁体不同（新名字姓氏「' + sn + '」/ 使用人姓名「' + ok2.own + '」）— 已标红' });
          } else if (ok2.kind === 'different') {
            redCell('新名字姓氏'); keepRed = true;
            add({ kind: 'surname-change', level: 'mid', text: '学员更换姓氏（使用人姓名「' + ok2.own + '」→ 新名字姓氏「' + sn + '」）— 已标红' });
          }
          if (ok2.kind === 'same' && !keepRed && snCell) {
            unRed(snCell);
            if (filledCells[snCell.address]) add({ kind: 'surname-ok', level: 'info', text: '新名字姓氏「' + sn + '」原本有颜色，姓氏和使用人姓名、父亲一样 — 不标红' });
          }
        }
      }

      // 家人订单 → the family's colour on 订单编号 / 使用人姓名
      var fg = ((opts.fileFamily || {}).byNo || {})[orderNo14(get('订单编号'))];
      if (fg) {
        // the whole row of the table (序号 … last header column), like a hand-coloured sheet
        var lastCol = Math.max.apply(null, Object.keys(C).map(function (h) { return C[h]; }));
        for (var fc = 1; fc <= lastCol; fc++) {
          var c = row.getCell(fc);
          if (!isSlave(c)) c.style = Object.assign({}, c.style, { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: fg.color } } });
        }
        var others = fg.members.filter(function (m) { return orderNo14(m.id) !== orderNo14(get('订单编号')); })
          .map(function (m) { return m.person + '（' + m.tool + '）'; });
        o.famN = fg.n;
        var because = (fg.why || []).join('；');
        add({ kind: 'famgroup', level: 'info', group: { n: fg.n, label: fg.label, css: fg.css, colorName: fg.colorName },
          text: '家人订单 第' + fg.n + '组 ' + fg.label + '（' + fg.colorName + '）：同组还有 ' + others.join('、') + (because ? '。为什么：' + because : '') });

      }

      // 只有本人名字的祝福：其他规则都跑完了还没红，才说「不标红」
      if (selfFlag && selfWish.length && selfWish.every(function (h) { return !redHeads[h]; }))
        selfFlag.text = '备注写了学员本人名字（' + selfFlag.who + '）— 是祝福，不标红';
      // 待确认的备注 + the reviewer's own 标红 / 不标红 per cell (opts.reds wins over every rule)
      var choice = reds[file.name + '|' + key] || {};
      pend.forEach(function (p) {
        var pc = cell(p.h);
        if (redHeads[p.h] || !pc || filledCells[pc.address] || isRedCell(pc)) return; // already red (rule or source)
        (o.pendCells = o.pendCells || []).push({ h: p.h, row: o.rows.length, why: '「' + p.why + '」要备注跟着红，但备注看来只是祝福语' });   // 每一行都记（检查页第二行要用）
        var on = choice[p.h] === true, decided = Object.prototype.hasOwnProperty.call(choice, p.h);
        add({ kind: 'pending', level: 'mid', pending: { h: p.h, on: on, decided: decided },
          text: o.pendCells[o.pendCells.length - 1].why + ' — ' + (decided ? (on ? '已选：标红' : '已选：不标红') : '要不要标红？（现在没标红）') });
      });
      Object.keys(choice).forEach(function (h) {
        var c = cell(h);
        if (!c || !C[h]) return;
        if (choice[h]) { if (!isBlank(cellText(c))) paintRed(c); } else unRed(c);
      });
      if (first) o.fields.forEach(function (f) { var c = cell(f.h); f.red = !!(c && isRedCell(c)); f.manual = Object.prototype.hasOwnProperty.call(choice, f.h) ? !!choice[f.h] : null; });
    }
    // 有问题: automatic from flags, the reviewer's own choice (opts.problems) wins.
    var marks = opts.problems || {}, urgs = opts.urgents || {}, solos = opts.solos || {};
    orderList.forEach(function (o) {
      o.autoProblem = o.flags.some(function (f) { return f.problem; });
      var mk = file.name + '|' + o.key;
      o.problem = Object.prototype.hasOwnProperty.call(marks, mk) ? !!marks[mk] : o.autoProblem;
      // 加急 / 不加急: the reviewer's button (opts.urgents) wins over the 加急 words and dates
      o.autoUrgent = !!o.urgent;
      if (Object.prototype.hasOwnProperty.call(urgs, mk)) o.urgent = !!urgs[mk];
      // 新生儿: only the reviewer's 加急 button opens a 新生儿（特殊加急）file; 加急 words alone keep it in the 新生儿 file
      o.babyUrgent = !!(o.newborn && urgs[mk]);
      // 单独发: the reviewer wants this one order in its own file for the expert
      o.solo = !!solos[mk];
      // 重复的单，审核人按了「不要这一单」: no output file carries it
      // only while it still is an open repeat: after the files change, a stale choice never hides an order
      o.skip = !!(opts.skips || {})[mk] && o.flags.some(function (f) { return f.kind === 'dup-order' && f.problem; });
    });
    result.orders = orderList.map(function (o) {
      return { key: o.key, seq: o.seq, person: o.person, title: o.title, flags: o.flags, urgent: o.urgent, autoUrgent: o.autoUrgent, babyUrgent: o.babyUrgent, solo: o.solo, skip: o.skip, gender: o.gender,
        autoProblem: o.autoProblem, problem: o.problem, newborn: !!o.newborn, family: o.family || null, fields: o.fields || [], pendCells: o.pendCells || [] };
    });
    result.isWatch = isWatch; result.splitBrand = splitBrand;

    var rule = returnRule(tool), back = rule.calc(made);
    var stamped = stampFooter(ws, range.last + 1, made, back, opts.reviewer || 'martin');
    result.footer = { reviewer: opts.reviewer || 'martin', made: fmtDate(made), back: fmtDate(back), rule: rule.label, stamped: stamped };

    var processed = await wb.xlsx.writeBuffer();

    // 家人订单 sit together, and the families one right after another (blue family, then green …) with no
    // other order in between, starting where the first family order was; the rest keep their order around them
    var famOrder = [], firstFam = -1;
    orderList.forEach(function (o, i) { if (o.famN && firstFam < 0) firstFam = i; });
    if (firstFam >= 0) {
      var fams = [], byN = {};
      orderList.forEach(function (o) { if (!o.famN) return; if (!byN[o.famN]) { byN[o.famN] = []; fams.push(byN[o.famN]); } byN[o.famN].push(o); });
      orderList.forEach(function (o, i) {
        if (i === firstFam) fams.forEach(function (f) { famOrder.push.apply(famOrder, f); });
        if (!o.famN) famOrder.push(o);
      });
    } else famOrder = orderList.slice();
    var reordered = famOrder.some(function (o, i) { return o !== orderList[i]; });

    // Partition into output files.
    var groups = {};
    famOrder.forEach(function (o) {
      if (o.skip) return;
      var tags = [];
      if (o.problem) tags.push('有问题');
      // 新生儿 (not 有问题) share one 新生儿 file, urgent words or not — unless the reviewer pressed 加急
      var babyOnly = o.newborn && !o.problem && !o.babyUrgent;
      if (o.urgent && !babyOnly) tags.push('加急');
      if (o.newborn) tags.push('新生儿');
      var sb = brandSplit(multi ? o.product : tool);
      if (sb && !o.problem) tags.push(o.gender || '款式未知');
      if (multi) tags.unshift(o.product);
      if (o.solo) tags.push('单独发 ' + o.key);
      var k = tags.join('|');
      var gp0 = groups[k] = groups[k] || { tags: tags, urgent: o.urgent && !babyOnly, newborn: o.newborn, problem: o.problem, solo: o.solo, rows: [], count: 0, genders: {}, persons: {}, surnames: {}, product: multi ? o.product : tool, sb: sb };
      // 名正言顺: every student has two identical rows; add the copy when only one came in.
      var rows = isNaming && o.rows.length === 1 ? [o.rows[0], o.rows[0]] : o.rows;
      if (rows.length !== o.rows.length) gp0.changed = true;
      gp0.rows.push.apply(gp0.rows, rows);
      gp0.seqs = gp0.seqs || [];
      gp0.count++;
      rows.forEach(function () { gp0.seqs.push(gp0.count); });
      gp0.genders[o.titleGender || '-'] = true;
      gp0.persons[personForFile(o.person)] = true;
      gp0.surnames[o.surname || ''] = true;
    });
    var rank = function (k) { return k.indexOf('有问题') >= 0 ? 0 : k.indexOf('加急') >= 0 ? 1 : k.indexOf('新生儿') >= 0 ? 2 : 3; };
    var keys = Object.keys(groups).sort(function (a, b) { return rank(a) - rank(b) || a.localeCompare(b); });
    for (var i = 0; i < keys.length; i++) {
      var gp = groups[keys[i]], buf;
      // 新生儿名正言顺 is due back in 7 days, not a month; a product in a mixed sheet keeps its own 回传 rule
      var back7 = isNaming && gp.newborn;
      var gBack = back7 ? addDays(made, 7) : returnRule(gp.product).calc(made);
      var restamp = fmtDate(gBack) !== fmtDate(back);
      if (keys.length === 1 && !gp.changed && !reordered && !restamp) buf = processed;
      else {
        var sub = await load(processed);
        var sws = sub.worksheets[0];
        if (keys.length > 1 || gp.changed || reordered) keepRows(sws, range, gp.rows, C['序号'], gp.seqs);
        if (restamp) stampFooter(sws, range.first, made, gBack, opts.reviewer || 'martin');
        buf = await sub.xlsx.writeBuffer();
      }
      buf = await familyNotes(buf, (opts.fileFamily || {}).byNo || {});
      var gs = Object.keys(gp.genders);
      var gender = gp.sb && gs.length === 1 && gs[0] !== '-' ? gs[0] : ''; // only 天威 / 天富 carry 男款 / 女款
      var ps = Object.keys(gp.persons);
      var person = ps.length === 1 ? ps[0] : '';
      var sns = Object.keys(gp.surnames);
      result.outputs.push({ back: fmtDate(gBack), nameDate: nameDate, name: outName(gp.product, gender, gp.urgent, nameDate, gp.count, person, gp.problem, gp.newborn, overseas, gp.solo, sns.length === 1 ? sns[0] : ''), overseas: overseas, tool: gp.product, tags: gp.tags, urgent: gp.urgent, solo: !!gp.solo, problem: gp.problem, newborn: !!gp.newborn, gender: gender, orders: gp.count, buffer: buf });
    }
    return result;
  }

  // 家人订单的颜色、批注、说明，都在每个输出文件拆好之后才定：同一个文件里有 2 张以上同一家的单才上色
  // （一个人的文件不上色）；订单编号加批注（同组是谁、为什么），有上色才多一页「说明」
  async function familyNotes(buf, byNo) {
    if (!Object.keys(byNo).length) return buf;
    var wb = await load(buf), ws = wb.worksheets[0], header = findHeader(ws);
    var C = header && header.cols, col = C && C['订单编号'];
    if (!col) return buf;
    var range = dataRowRange(ws, header), lastCol = Math.max.apply(null, Object.keys(C).map(function (h) { return C[h]; }));
    // 这个文件里每组有几张单（名正言顺一人两行，按订单编号算）
    var inFile = [], seen = {};
    for (var r = range.first; r <= range.last; r++) {
      var n0 = orderNo14(cellText(ws.getRow(r).getCell(col))), g0 = byNo[n0];
      if (!g0 || seen[n0]) continue;
      seen[n0] = true; g0._here = (inFile.indexOf(g0) < 0 ? (inFile.push(g0), 0) : g0._here) + 1;
    }
    var here = inFile.filter(function (g) { return g._here >= 2; }), changed = false;
    for (r = range.first; r <= range.last; r++) {
      var row = ws.getRow(r), c = row.getCell(col), g = byNo[orderNo14(cellText(c))];
      if (!g) continue;
      if (here.indexOf(g) < 0) {
        // 同一个文件里没有他的家人：不上色、不加批注
        for (var fc = 1; fc <= lastCol; fc++) {
          var cc = row.getCell(fc), f = cc.fill;
          if (!isSlave(cc) && f && f.fgColor && String(f.fgColor.argb).toUpperCase() === g.color) { cc.style = Object.assign({}, cc.style, { fill: { type: 'pattern', pattern: 'none' } }); changed = true; }
        }
        continue;
      }
      var others = g.members.filter(function (m) { return orderNo14(m.id) !== orderNo14(cellText(c)); }).map(function (m) { return m.person + '（' + m.tool + '）'; });
      c.note = '家人订单 第' + g.n + '组（' + g.colorName + '）\n同组还有：' + others.join('、') + (g.why && g.why.length ? '\n为什么：' + g.why.join('；') : '');
      changed = true;
    }
    inFile.forEach(function (g) { delete g._here; });
    // 重新上传的输出文件已经有旧的「说明」：先拿掉，不然会重复加、或留着上次的家人
    var old = wb.getWorksheet('说明');
    if (old) { wb.removeWorksheet(old.id); changed = true; }
    if (here.length) {
      var sh = wb.addWorksheet('说明');
      sh.columns = [{ width: 18 }, { width: 90 }];
      sh.addRow(['红字', '请专家注意的地方（规则标出来的，或客服改过的格子）']);
      sh.addRow(['有底色的整行', '家人订单：同一个文件里，同一个颜色是同一家；滑鼠移到订单编号看同组是谁']);
      sh.addRow([]);
      here.forEach(function (g) {
        var row = sh.addRow(['第' + g.n + '组（' + g.colorName + '）', g.members.map(function (m) { return m.person + '（' + m.tool + '）'; }).join('、') + (g.why && g.why.length ? '\n为什么：' + g.why.join('；') : '')]);
        row.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: g.color } };
        row.getCell(2).alignment = { wrapText: true, vertical: 'top' };
      });
    }
    return changed ? wb.xlsx.writeBuffer() : buf;
  }

  // 家人订单: an order whose sheet (父母 / 兄弟姐妹 / 子女 / 备注 …) names another uploaded order (its order number, or its 使用人姓名)
  // belongs to the same family. Families of 2+ orders share one fill colour on 订单编号 / 使用人姓名.
  var FAMILY_COLORS = [
    { argb: 'FFBDD7EE', name: '蓝色', css: '#BDD7EE' }, { argb: 'FFC6EFCE', name: '绿色', css: '#C6EFCE' },
    { argb: 'FFFFEB9C', name: '黄色', css: '#FFEB9C' }, { argb: 'FFF8CBAD', name: '橙色', css: '#F8CBAD' },
    { argb: 'FFD9C3E9', name: '紫色', css: '#D9C3E9' }, { argb: 'FFB7E4E0', name: '青色', css: '#B7E4E0' },
    { argb: 'FFF4CCE0', name: '粉色', css: '#F4CCE0' }, { argb: 'FFD9D9D9', name: '灰色', css: '#D9D9D9' }
  ];
  function isFamilyFill(cell) {
    var f = cell.fill, c = f && f.fgColor && f.fgColor.argb;
    return !!c && FAMILY_COLORS.some(function (x) { return x.argb === String(c).toUpperCase(); });
  }
  // 同一个订单号、不同使用人（一单两个人）→ 各算一单：第二个人的 key 是「订单号（名字）」。
  // seen 记每个订单号第一个不空的使用人；空的、只差空格的算同一个人。审核、改格子、检查三处都用这个。
  function orderKey(no, person, seen) {
    var p = String(person || '').replace(/\s/g, '');
    if (!p) return no;
    if (!seen[no]) { seen[no] = p; return no; }
    return seen[no] === p ? no : no + '（' + p + '）';
  }
  function orderNo14(x) { var m = String(x || '').match(/\d{14}/); return m ? m[0] : ''; }
  // names in 父亲名字 / 母亲名字 / 兄弟姐妹 / 子女: "兄弟姐妹:林鼎伦 （名正言顺订单号：A…）;伴侣:NIL" → 林鼎伦
  // (3+ characters only: a 2-character name is too easily part of ordinary words)
  var REL_LABELS = /外祖父|外祖母|爷爷|奶奶|外公|外婆|姥姥|姥爷|祖父|祖母|大伯|大娘|叔叔|婶婶|阿姨|舅舅|舅妈|姑姑|姑父|老名字|现用名|現用名|曾用名|原来的名字|原來的名字|原名|现名|現名|旧名|舊名|本名|全名|名字|姓名|兄弟姐妹|兄弟|姐妹|伴侣|伴侶|配偶|子女|父亲|父親|母亲|母親|哥哥|姐姐|弟弟|妹妹|儿子|兒子|女儿|女兒|丈夫|妻子|名正言顺|订单号|訂單號|订单|訂單/g;
  var REL_NONAME = /不详|不詳|没有|沒有|未知|暂无|暫無|已故|过世|過世|离婚|離婚|单亲|單親/;
  function relNames(s) {
    return (String(s || '').replace(/[（(][^）)]*[）)]/g, ' ').replace(REL_LABELS, ' ').match(/[\u4e00-\u9fff]+/g) || [])
      .filter(function (x) { return x.length >= 3 && x.length <= 4 && !REL_NONAME.test(x); });
  }
  // 「新生儿」「薛新生儿」「宝宝」是还没取名的占位字，不是名字：不然每张新生儿单都会互相连成一家、备注也会被当成写了本人名字
  function ownNames(s) {
    return String(s || '').replace(/[（(][^）)]*[）)]/g, ' ').split(/[\s\/／,，、]+/).map(function (x) { return x.trim(); })
      .filter(function (x) { return /^[\u4e00-\u9fff]{2,4}$/.test(x) && !noNameYet(x); });
  }
  var SELF_COLS = /^(序号|订单时间|订单编号|原订单编号|原訂單編號|会员编号|会员姓名|服务中心编号|商品标题|加工序号|产品配置编号|股东名称|新名字姓氏|使用人姓名|新名|新名拼音|名册展示|配置人|审核人|性别|生肖|公历生日|农历时辰|是否子时|是否双胞胎|数字|颜色|刻名字)$/;
  // 家人订单只在同一个文件里找：每个文件单独审核，不跟别的工具的单连起来
  async function scanFamilies(files) {
    var groups = [], byFile = [], scanned = [];
    for (var i = 0; i < files.length; i++) {
      var orders = scanned[i] = [], byNo = {};
      try {
        var wb = await load(files[i].buffer), ws = wb.worksheets[0], header = findHeader(ws);
        if (!header) continue;
        var range = dataRowRange(ws, header), C = header.cols, tool = toolFromSheet(ws, range, C) || toolName(files[i].name);
        for (var r = range.first; r <= range.last; r++) {
          var row = ws.getRow(r), g = function (h) { return C[h] ? cellText(row.getCell(C[h])) : ''; };
          var no = orderNo14(g('订单编号'));
          if (!no || byNo[no]) continue;
          var snm = (g('新名字姓氏').match(/[\u4e00-\u9fff]/) || [])[0];
          var o = { no: no, id: g('订单编号').trim(), surname: snm || '', person: g('使用人姓名').trim() || g('会员姓名').trim(), tool: tool, product: productName(g('商品标题')) || tool, title: g('商品标题'),
            names: ownNames(g('使用人姓名')).concat(ownNames(g('会员姓名'))),
            rel: relNames([g('父亲名字'), g('母亲名字'), g('兄弟姐妹'), g('子女')].join(' ')),
            // every column can carry a relative (父亲名字 / 母亲名字 / 兄弟姐妹 / 子女 / 备注 …), except the order's own identity
            text: Object.keys(C).filter(function (h) { return !SELF_COLS.test(h); }).map(g).join('\n') };
          byNo[no] = o; orders.push(o);
        }
      } catch (e) { continue; /* the file is reported by processFile */ }
      var parent = {};
      var find = function (x) { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
      var join = function (a, b) { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
      orders.forEach(function (o) { parent[o.no] = o.no; });
      // 每一条连线都记下「为什么」：员工一看就知道判断对不对
      var why = {}, link = function (o, p, text) { join(o.no, p.no); var k = find(o.no); (why[k] = why[k] || []).push(text); };
      orders.forEach(function (o) {
        (o.text.match(/\d{14}/g) || []).forEach(function (n) { if (n !== o.no && byNo[n]) link(o, byNo[n], o.person + ' 的单里写了 ' + byNo[n].person + ' 的订单号'); });
        orders.forEach(function (p) {
          if (p === o) return;
          var hit = function (n) { return o.names.indexOf(n) < 0 && o.text.indexOf(n) >= 0; };
          var n1 = p.names.filter(hit)[0], n2 = n1 ? null : p.rel.filter(hit)[0];
          if (n1) link(o, p, o.person + ' 的单里写了「' + n1 + '」');
          // a parent / sibling / child of p is named in o (same parents, or 总备注 listing the relatives) → one family
          else if (n2) link(o, p, o.person + ' 和 ' + p.person + ' 的单都写了「' + n2 + '」');
        });
      });
      var comps = {}, list = [];
      orders.forEach(function (o) { var k = find(o.no); if (!comps[k]) { comps[k] = []; list.push(comps[k]); } comps[k].push(o); });
      var map = {}, names = [];
      // colours restart per file: inside one file, each family gets its own colour
      list.filter(function (g) { return g.length > 1; }).forEach(function (g, k) {
        var count = {};
        g.forEach(function (o) { var sn = o.surname || o.person.charAt(0); count[sn] = (count[sn] || 0) + 1; });
        var sns = Object.keys(count).sort(function (a, b) { return count[b] - count[a]; });
        var col = FAMILY_COLORS[k % FAMILY_COLORS.length];
        var reasons = [];
        Object.keys(why).forEach(function (k) { if (find(k) === find(g[0].no)) why[k].forEach(function (t) { if (reasons.indexOf(t) < 0) reasons.push(t); }); });
        var grp = { n: groups.length + 1, file: files[i].name, label: sns.join(' / ') + ' 家', color: col.argb, colorName: col.name, css: col.css, why: reasons,
          members: g.map(function (o) { return { id: o.id, person: o.person, tool: o.tool }; }) };
        groups.push(grp);
        grp.members.forEach(function (m) { map[orderNo14(m.id)] = grp; });
      });
      orders.forEach(function (o) { o.names.forEach(function (n) { if (names.indexOf(n) < 0) names.push(n); }); });
      byFile[i] = { byNo: map, names: names };
    }
    return { groups: groups, byFile: byFile, scanned: scanned };
  }

  // the same order (订单号 + 产品) in two files: one copy is extra. The copy sitting in another tool's file
  // (鸿运手表 inside 天希手表技术单) is the extra one; otherwise the later file's copy.
  function findDups(files, scanned) {
    var dups = files.map(function () { return {}; }), seen = {};
    var misplaced = function (c) { return !fitsFileTool(fileToolOf(files[c.i].name), c.o.product, c.o.title); };
    (scanned || []).forEach(function (orders, i) {
      (orders || []).forEach(function (o) {
        var k = o.no + '|' + simpTool(o.product), cur = { i: i, o: o }, prev = seen[k];
        if (!prev) { seen[k] = cur; return; }
        if (prev.i === i) return;
        var extra = cur, keep = prev;
        if (misplaced(prev) && !misplaced(cur)) { extra = prev; keep = cur; seen[k] = cur; }
        dups[extra.i][k] = { file: files[keep.i].name };
      });
    });
    return dups;
  }
  // 同一个学员、同一个工具、不同订单号：可能真的买了两次，也可能重复下单 → 只提醒，不拦
  // (还没取名的「新生儿 / 宝宝」不算同一个人)
  function findRepeatBuys(files, scanned) {
    var by = {}, out = [];
    (scanned || []).forEach(function (orders, i) {
      (orders || []).forEach(function (o) {
        var who = String(o.person || '').replace(/\s/g, '');
        if (who.length < 2 || noNameYet(who)) return;
        var k = who + '|' + simpTool(o.product), g = by[k];
        if (!g) { g = by[k] = { person: who, product: o.product, orders: [] }; out.push(g); }
        if (!g.orders.some(function (x) { return x.no === o.no; })) g.orders.push({ no: o.no, id: o.id || o.no, file: files[i].name });
      });
    });
    return out.filter(function (g) { return g.orders.length > 1; });
  }

  async function processFiles(files, options) {
    var opts = Object.assign({}, DEFAULTS, options || {});
    var out = [];
    opts.families = await scanFamilies(files);
    out.families = opts.families.groups;
    var fileDups = findDups(files, opts.families.scanned);
    out.repeatBuys = findRepeatBuys(files, opts.families.scanned);
    for (var i = 0; i < files.length; i++) {
      if (opts.onStep) await opts.onStep(i, files.length);   // 告诉页面做到第几个
      // each file is reviewed on its own: only its own family groups and names
      try { out.push(await processFile(files[i], Object.assign({}, opts, { fileFamily: opts.families.byFile[i], fileDups: fileDups[i] }))); }
      catch (e) { out.push({ name: files[i].name, tool: toolName(files[i].name), orders: [], outputs: [], error: String(e && e.message || e) }); }
    }
    return out;
  }

  // ---------- 检查员工自己做的技术单 ----------
  // staff paint with Excel's 红色 (FFFF0000) or 深红 (FFC00000): both are red text
  var STAFF_RED = /^FF(FF0000|C00000)$/i;
  function staffRed(cell) {
    var f = cell.font, v = cell.value, red = function (x) { return x && x.color && STAFF_RED.test(String(x.color.argb || '')); };
    return red(f) || !!(v && typeof v === 'object' && v.richText && v.richText.some(function (r) { return red(r.font); }));
  }
  function stripRed(cell) {
    var v = cell.value;
    if (v && typeof v === 'object' && v.richText) cell.value = { richText: v.richText.map(function (r) {
      var rf = Object.assign({}, r.font || {}); if (rf.color && STAFF_RED.test(String(rf.color.argb || ''))) delete rf.color;
      return { text: r.text, font: rf };
    }) };
    var f = Object.assign({}, cell.font || {});
    if (f.color && STAFF_RED.test(String(f.color.argb || ''))) { delete f.color; cell.style = Object.assign({}, cell.style, { font: f }); }
  }
  // 制表时间 20/11/2026 or 2026/11/20 → the same as 20.11.2026
  function footerDate(t) {
    var s = String(t || '').trim();
    // Excel 把日期存成「1899-12-30 起第几天」（46358 = 2.12.2026）；格式没被认出来时读到的就是这个数字
    if (/^\d{5}(\.\d+)?$/.test(s) && +s > 36525 && +s < 73051) { var d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5); return d.getUTCDate() + '.' + (d.getUTCMonth() + 1) + '.' + d.getUTCFullYear(); }
    return dateFromName(s.replace(/\//g, '-'));
  }
  // 页脚三格：审核人 / 制表时间 / 回传时间（值写在同一格冒号后，或右边的格子）
  // (only below the data: the header row has its own 审核人 column)
  function readFooter(ws, fromRow) {
    var out = {}, KEY = { '审核人': 'reviewer', '制表时间': 'made', '回传时间': 'back' };
    ws.eachRow(function (row, r) {
      if (r < fromRow) return;
      row.eachCell({ includeEmpty: false }, function (c) {
        if (isSlave(c)) return;
        var m = cellText(c).trim().match(/^(审核人|制表时间|回传时间)\s*[:：]?\s*(.*)$/);
        if (!m) return;
        var v = m[2].trim();
        if (!v) { var x = valueCellRightOf(row, c); v = x.existing ? cellText(x.cell).trim() : ''; }
        out[KEY[m[1]]] = v;
      });
    });
    return out;
  }
  // every data cell of a sheet, keyed 订单编号|第几行|栏名 (rows can be moved around; a 名正言顺 student has two rows)
  async function sheetCells(buffer) {
    var wb = await load(buffer), ws = wb.worksheets[0], header = findHeader(ws);
    if (!header || !header.cols['订单编号']) return null;
    var range = dataRowRange(ws, header), C = header.cols, heads = Object.keys(C).filter(function (h) { return h !== '序号'; });
    var cells = {}, orders = {}, list = [], kseen = {};
    for (var r = range.first; r <= range.last; r++) {
      var row = ws.getRow(r), key = cellText(row.getCell(C['订单编号']));
      if (isBlank(key)) continue;
      if (C['使用人姓名']) key = orderKey(key, cellText(row.getCell(C['使用人姓名'])), kseen);   // 跟审核那边一样
      var o = orders[key];
      if (!o) { o = orders[key] = { key: key, rows: 0, person: ((C['使用人姓名'] ? cellText(row.getCell(C['使用人姓名'])) : '').trim() || (C['会员姓名'] ? cellText(row.getCell(C['会员姓名'])) : '').trim()) }; list.push(o); }
      var n = ++o.rows;
      heads.forEach(function (h) {
        var c = row.getCell(C[h]); if (isSlave(c)) c = c.master;
        var v = cellText(c).trim();
        cells[key + '|' + n + '|' + h] = { v: v, red: !isBlank(v) && staffRed(c) };
      });
    }
    // orders under a blank row: the review never reads them, so the staff member's file can't be checked there
    var lost = 0;
    for (var q = range.last + 1; q <= ws.rowCount; q++) {
      var qr = ws.getRow(q);
      if (FOOTER_LABEL.test(cellText(qr.getCell(1)).trim()) || /^(审核人|制表时间|回传时间)/.test(cellText(qr.getCell(1)).trim())) break;
      if (/\d{6,}/.test(cellText(qr.getCell(C['订单编号'])))) lost++;
    }
    return { cells: cells, orders: orders, list: list, lost: lost, footer: readFooter(ws, range.last + 1) };
  }
  // A staff member made the files by hand. For each one: run the rules on a copy with all red taken out,
  // then compare with what the staff member handed in.
  //   errors   — against the rules: red text, rows, content, file name, footer, handed in twice
  //   confirms — 有问题 / 加急 differ from what the rules would do: the staff member may have asked someone
  async function checkFiles(files, options) {
    var opts = Object.assign({}, DEFAULTS, options || {}), step = opts.onStep; opts.onStep = null;   // 里面还会叫 processFiles，不要重复报
    var scan = await scanFamilies(files), dups = findDups(files, scan.scanned), out = [];
    for (var i = 0; i < files.length; i++) {
      if (step) await step(i, files.length);
      var f = files[i], rep = { name: f.name, errors: [], red: [], pending: [], confirms: [], expected: [], orders: 0 };
      out.push(rep);
      try {
        var staff = await sheetCells(f.buffer);
        if (!staff) { rep.errors.push('读不出来：找不到表头（序号 / 订单编号）'); continue; }
        rep.orders = staff.list.length;
        if (!rep.orders) { rep.errors.push('读不到任何订单：表头下面第一行的订单编号是空的？'); continue; }
        if (staff.lost) rep.errors.push('有 ' + staff.lost + ' 单在空行下面，审核读不到 — 把中间的空行删掉');
        staff.list.forEach(function (o) { if (!o.person) rep.errors.push('订单 ' + o.key + '：没有使用人姓名（会员姓名也空）'); });
        var who = function (k) { return (staff.orders[k] && staff.orders[k].person) || k; };
        Object.keys(dups[i] || {}).forEach(function (k) { rep.errors.push('订单 ' + k.split('|')[0] + '（' + k.split('|')[1] + '）在《' + dups[i][k].file + '》也有 — 交了两次'); });
        // the copy the rules start from: no red at all
        var wb = await load(f.buffer), hidden = [], bad = [];
        // 只审第一张：别的工作表有资料（尤其有订单编号）就说
        wb.worksheets.slice(1).filter(function (ws) { return ws.name !== '说明' && ws.state !== 'hidden' && ws.state !== 'veryHidden'; }).forEach(function (ws) {   // 说明 是审核台自己加的
          var t = []; ws.eachRow(function (row) { row.eachCell({ includeEmpty: false }, function (c) { t.push(cellText(c)); }); });
          t = t.join(' ');
          if (/订单编号/.test(t)) rep.errors.push('工作表「' + ws.name + '」也有资料，里面有订单编号 — 审核只看第一张，订单要放在同一张');
          else if (t.trim()) rep.confirms.push('工作表「' + ws.name + '」也有资料，审核只看第一张 — 确认里面没有订单？');
        });
        var noCol = 0, sci = [];
        wb.worksheets[0].eachRow(function (row, r) {
          if (row.hidden) hidden.push(r);
          // 订单编号：存成数字（超过 15 位后几位会变 0）或科学记号，订单就对不上了
          if (noCol) { var nv = row.getCell(noCol).value; if ((typeof nv === 'number' && nv >= 1e15) || /^\d(\.\d+)?E\+\d+$/i.test(String(nv == null ? '' : nv).trim())) sci.push('第 ' + r + ' 行「' + String(nv) + '」'); }
          else row.eachCell({ includeEmpty: false }, function (c, col) { if (!noCol && cellText(c).trim() === '订单编号') noCol = col; });
          // 员工自己把整行涂成同一个底色 = 家人颜色（不是客人标记的格子）→ 拿掉，不然规则会要每一格都红
          // （整行已经是红字 = 客人整行标记、员工已改红 → 不动；只拿掉主要那个颜色，单格别的颜色照样要红）
          var by = {}, cells = 0, filled = 0, reds = 0;
          row.eachCell({ includeEmpty: false }, function (c) {
            if (isSlave(c)) return; cells++;
            if (!hasFill(c)) return; filled++; if (staffRed(c)) reds++;
            var k = JSON.stringify(c.fill.fgColor || {}); by[k] = (by[k] || 0) + 1;
          });
          var main = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; })[0];
          if (main && by[main] >= 3 && by[main] >= cells * 0.8 && reds < filled / 2)
            row.eachCell(function (c) { if (!isSlave(c) && hasFill(c) && JSON.stringify(c.fill.fgColor || {}) === main) c.style = Object.assign({}, c.style, { fill: { type: 'pattern', pattern: 'none' } }); });
          row.eachCell({ includeEmpty: false }, function (c) {
            var v = c.value, er = v && typeof v === 'object' && (v.error || (v.result && v.result.error));
            if (er && !isSlave(c)) bad.push(c.address + '「' + er + '」');
            if (!isSlave(c)) stripRed(c);
          });
        });
        if (hidden.length) rep.confirms.push('第 ' + hidden.slice(0, 8).join('、') + (hidden.length > 8 ? ' 等 ' + hidden.length + ' 行' : ' 行') + '被隐藏了 — 打开看看里面是不是订单');
        if (sci.length) rep.errors.push('订单编号被 Excel 改成数字 / 科学记号：' + sci.slice(0, 5).join('、') + (sci.length > 5 ? ' 等 ' + sci.length + ' 格' : '') + ' — 后几位会变 0，订单对不上；先把栏位设成「文字」再贴');
        if (bad.length) rep.errors.push('有格子是 Excel 错误值：' + bad.slice(0, 5).join('、') + (bad.length > 5 ? ' 等 ' + bad.length + ' 格' : '') + ' — 公式坏了，改成文字');
        var clean = Object.assign({}, f, { buffer: await wb.xlsx.writeBuffer() }); // keeps a zip's H / date
        var made = footerDate(staff.footer.made), base = { date: made || opts.date, reviewer: staff.footer.reviewer || opts.reviewer, region: 'auto' };
        // the staff member's own choices, read from the file name
        var tagP = /[（(]有问题[）)]/.test(f.name), tagU = /[（(]特殊加急[）)]/.test(f.name), solo = /^（单独发）/.test(f.name);
        var mine = { problems: {}, urgents: {}, solos: {} };
        staff.list.forEach(function (o) { var mk = f.name + '|' + o.key; mine.problems[mk] = tagP; mine.urgents[mk] = tagU; if (solo) mine.solos[mk] = true; });
        var rules = (await processFiles([clean], Object.assign({}, opts, base, { solos: mine.solos })))[0];
        var asMade = (await processFiles([clean], Object.assign({}, opts, base, mine)))[0];
        if (rules.error || asMade.error) { rep.errors.push('读不出来：' + (rules.error || asMade.error)); continue; }
        // 1) 有问题 / 加急: rules vs the staff member's choice → 请确认
        rules.orders.forEach(function (o) {
          var why = o.flags.filter(function (x) { return x.problem; }).map(function (x) { return x.text; }).join('；');
          if (o.problem && !tagP) rep.confirms.push(who(o.key) + '：规则会放「有问题」（' + why + '），你放在普通文件 — 问过了吗？');
          if (!o.problem && tagP) rep.confirms.push(who(o.key) + '：规则看不出有问题，你放了「有问题」— 原因要写清楚');
          var u = o.newborn ? !!o.babyUrgent : !!o.urgent;
          var uf = o.flags.filter(function (x) { return x.kind === 'urgent'; })[0];
          if (u && !tagU && !o.newborn) rep.confirms.push(who(o.key) + '：规则会设特殊加急（' + (uf ? uf.text.replace(/ — [^—]*$/, '') : '备注 / 订单状态备注写了要急着拿') + '），你没有加急 — 确认不用加急？');
          if (!u && tagU && !o.newborn) rep.confirms.push(who(o.key) + '：规则看不出要加急，你设了特殊加急 — 确认要加急？');
        });
        // 2) file name and split, as the rules would make it with the staff member's own choices
        rep.expected = asMade.outputs.map(function (o) { return o.name; });
        if (asMade.outputs.length > 1) rep.errors.push('这个文件应该分成 ' + asMade.outputs.length + ' 个：' + rep.expected.join('、'));
        else if (asMade.outputs.length === 1) {
          // 文件名不是重点：有日期、单数对、新生儿有写就好（工具名、空格、日期写法不管）
          var want1 = rep.expected[0], nd = dateFromName(f.name), wd = dateFromName(want1);
          var nc = ((f.name.match(/（\s*(\d+)\s*）/g) || f.name.match(/\(\s*(\d+)\s*\)/g) || []).pop() || '').replace(/\D/g, ''), wc = (want1.match(/（(\d+)）H?\.xlsx$/) || [])[1];
          if (!nd) rep.errors.push('文件名没有日期（例如 ' + wd + '）');
          if (!nc) rep.errors.push('文件名没有单数，最后要写（' + wc + '）');
          else if (wc && +nc !== +wc) rep.errors.push('文件名的单数写（' + nc + '），这份有（' + wc + '）');
          var out0 = asMade.outputs[0], ng = (f.name.split(out0.tool || '\u0000').join('').match(/男款|女款/) || [])[0];   // 工具名本身带「女款」不算
          if (out0.gender && ng !== out0.gender) rep.errors.push(ng ? '文件名写了（' + ng + '），这份是（' + out0.gender + '）' : '文件名要写（' + out0.gender + '）');
          if (!out0.gender && ng && !/男女款/.test(f.name)) rep.errors.push('这份不分男女款，文件名不要写（' + ng + '）');
          if (out0.tool && f.name.indexOf(out0.tool) < 0) rep.confirms.push('文件名没看到工具名「' + out0.tool + '」— 确认是这个工具的单？');
          if (/H\.xlsx$/.test(want1) !== isOverseasName(f.name)) rep.errors.push(/H\.xlsx$/.test(want1) ? '文件名最后要有 H（海外）' : '这份是国内，文件名不要有 H');
          if (/新生儿/.test(want1) !== /新生儿/.test(f.name)) rep.errors.push(/新生儿/.test(want1) ? '文件名要写「新生儿」' : '这份不是新生儿单，文件名不要写「新生儿」');
        }
        // 3) footer
        var ft = staff.footer, want = { back: asMade.outputs[0] && asMade.outputs[0].back || (asMade.footer || {}).back };
        if (!ft.reviewer) rep.errors.push('页脚：审核人没写');
        if (!ft.made) rep.errors.push('页脚：制表时间没写');
        else if (!made) rep.errors.push('页脚：制表时间「' + ft.made + '」看不懂，请写成 日.月.年');
        else if (options && options.date) {
          var dt = function (x) { var p = x.split('.'); return Date.UTC(+p[2], +p[1] - 1, +p[0]); }, ago = Math.round((dt(options.date) - dt(made)) / 864e5);
          if (ago < 0) rep.confirms.push('页脚：制表时间 ' + made + ' 比今天还晚 — 写错日期？');
          else if (ago > 30) rep.confirms.push('页脚：制表时间 ' + made + ' 是 ' + ago + ' 天前 — 是旧单吗？');
        }
        if (!ft.back) rep.errors.push('页脚：回传时间没写' + (want.back ? '，应该是 ' + want.back : ''));
        else if (made && !want.back) rep.errors.push('页脚：回传时间无法核对');
        else if (made && footerDate(ft.back) !== want.back) rep.errors.push('页脚：回传时间应该是 ' + want.back + '，你写「' + ft.back + '」');
        // 4) red text, rows, content — cell by cell against the rules' own files
        var exp = { cells: {}, orders: {} };
        for (var j = 0; j < asMade.outputs.length; j++) {
          var e = await sheetCells(asMade.outputs[j].buffer);
          if (!e) { rep.errors.push('规则做出来的「' + asMade.outputs[j].name + '」读不出来，这部分没核对'); continue; }
          Object.assign(exp.cells, e.cells);
          Object.keys(e.orders).forEach(function (k) { exp.orders[k] = e.orders[k]; });
        }
        Object.keys(exp.orders).forEach(function (k) {
          var a = staff.orders[k], b = exp.orders[k];
          if (!a) rep.errors.push('少了「' + (b.person || k) + '」这一单');
          if (a && a.rows < b.rows) rep.errors.push(who(k) + '：少了 ' + (b.rows - a.rows) + ' 行（应该有 ' + b.rows + ' 行）');
          if (a && a.rows > b.rows) rep.errors.push(who(k) + '：多了 ' + (a.rows - b.rows) + ' 行');
        });
        // why the rules want a cell red: the order's flags that name that column (else all its notes)
        var redWhy = function (key, h) {
          var o = asMade.orders.filter(function (x) { return x.key === key; })[0];
          var fs = o ? o.flags.filter(function (x) { return x.text && x.kind !== 'famgroup' && x.level !== 'info'; }) : [];
          var mine = fs.filter(function (x) { return x.text.indexOf(h) >= 0 || (/备注/.test(h) && x.kind === 'urgent'); });
          if (!mine.length) mine = fs.filter(function (x) { return /红/.test(x.text); });
          return mine.length ? mine.map(function (x) { return x.text; }).join('；') : '规则要红（详情看审核台的订单）';
        };
        Object.keys(exp.cells).forEach(function (k) {
          var want = exp.cells[k], got = staff.cells[k], p = k.split('|');
          if (!got) return;
          if (want.v !== got.v) rep.errors.push(who(p[0]) + ' 的「' + p[2] + '」应该是「' + (want.v || '（空）') + '」，你写「' + (got.v || '（空）') + '」');
          // 待确认（规则交给审核人选的格子）：员工红不红都不算错，另外列出来
          var po = asMade.orders.filter(function (x) { return x.key === p[0]; })[0];
          // 这一行的待确认（按行记；asMade 是从员工的文件做的，行数一样）
          var pf = po ? (po.pendCells || []).filter(function (x) { return x.h === p[2] && x.row === +p[1]; }) : [];
          // 规则要红的格子（例如第二行备注写了子时出生）照样算，不能藏进待确认
          if (pf.length && !want.red) { rep.pending.push({ key: p[0], person: who(p[0]), row: +p[1], h: p[2], value: got.v, red: got.red, why: pf.map(function (x) { return x.why; }).join('；') }); return; }
          if (want.red !== got.red) rep.red.push({ key: p[0], person: who(p[0]), row: +p[1], h: p[2], value: got.v, want: want.red, why: want.red ? redWhy(p[0], p[2]) : '规则看不出这一格要红' });
        });
      } catch (err) { rep.errors.push('检查失败：' + (err && err.message || err)); }
    }
    return out;
  }

  return { processFiles: processFiles, checkFiles: checkFiles, DEFAULTS: DEFAULTS, todayStr: todayStr, isOverseasName: isOverseasName, dateFromName: dateFromName, _mentionedFamily: mentionedFamily, _zodiacFor: zodiacFor, _surnameVsOwn: surnameVsOwn, _surnameCheck: surnameCheck, _ziShi: ziShi, _load: load, _keepRows: keepRows };
});
