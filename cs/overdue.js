// 超期报告：读青色系统导出的「【海外超期】供应商B_SY广州仓库_2026-11-13.xls」「（海外超期） 供应商D：TSR手表（下发给：特殊工厂单）.xls」这种文件，只算数字。
// 学员姓名、订单编号读过就丢，不会存起来。浏览器和 node（cs/test.js）都用这一份。
(function (root) {
  var ORDER = /^[A-Z]{1,3}\d{8,}$/i;   // 订单编号：A26092084182080、D26080733333452

  // 文件名 → { region, supplier, period, dated }，看不懂就丢错误（宁可叫人改名，也不要存错周、错供应商）
  // fileTime：文件存下来的时间（浏览器 File.lastModified）。文件名完全没日期（下发给特殊工厂单的就没有）才用它，dated 会是 false
  function fromName(filename, fileTime, now) {
    var n = String(filename || '').replace(/^.*[\\/]/, '').replace(/\.xlsx?$/i, '').replace(/\s*[（(]\d+[)）]\s*$/, '');   // 同一个文件下载两次会变「…(1).xls」
    var region = (n.match(/国内|海外/) || [])[0];
    if (!region) throw new Error('文件名里看不出是「国内」还是「海外」超期');
    var d = n.match(/(20\d\d)[-._年](\d{1,2})[-._月](\d{1,2})/), dated = !!d;
    if (!d && /20\d\d/.test(n)) throw new Error('文件名里的日期看不懂（要像 2026-11-13）');   // 有写日期却看不懂：叫人改名，不要偷偷用文件日期
    if (!d && fileTime > 0) {
      var ft = new Date(fileTime), age = ((now || Date.now()) - fileTime) / 864e5;
      // 电脑时间错、或很旧的文件：不猜，叫人在文件名加日期
      if (!(age > -1 && age < 56)) throw new Error('文件名没有日期，文件存下来的日期（' + ft.getFullYear() + '-' + (ft.getMonth() + 1) + '-' + ft.getDate() + '）又不像这几周的。请在文件名加上日期（像 2026-11-13）再上传');
      d = ['', ft.getFullYear(), ft.getMonth() + 1, ft.getDate()];   // 用本地日期（北京时间）
    }
    if (!d) throw new Error('文件名里找不到日期（要像 2026-11-13）');
    var day = new Date(Date.UTC(+d[1], +d[2] - 1, +d[3]));
    if (day.getUTCMonth() !== +d[2] - 1 || day.getUTCDate() !== +d[3]) throw new Error('文件名里的日期不对：' + d[0]);
    // 同一周（星期一到星期日）哪天导出都算同一周，记成那周的星期五（手册：每周五或周六做超期处理）
    day.setUTCDate(day.getUTCDate() + 5 - ((day.getUTCDay() + 6) % 7 + 1));
    var period = day.toISOString().slice(0, 10);
    var at = n.indexOf('供应商');
    if (at < 0) throw new Error('文件名里找不到「供应商」');
    var rest = n.slice(at + 3).split(/_?20\d\d[-._年]\d/)[0];
    var parts = rest.split(/下发给/), clean = function (x) { return x.replace(/[【】\[\]（）()：:]/g, ' ').replace(/[_\s]+/g, ' ').trim(); };
    var supplier = clean(parts[0]);
    if (!supplier) throw new Error('文件名里「供应商」后面没有名字');
    if (parts.length > 1) supplier += '（' + (clean(parts.slice(1).join(' ')) || '下发') + '）';   // 一般单和「下发给特殊工厂单」分开存，不要互相取代
    return { region: region, supplier: supplier.slice(0, 80), period: period, dated: dated };
  }

  // rowsBySheet：[{ name: '天富手表（10）', rows: [[...], ...] }]，rows 就是每一列的格子
  function count(rowsBySheet) {
    var products = {}, ids = {}, items = 0, warn = [];
    rowsBySheet.forEach(function (sh) {
      var rows = sh.rows || [], h = -1, c = -1;
      for (var i = 0; i < rows.length && h < 0; i++) {
        var j = (rows[i] || []).map(function (x) { return String(x).trim(); }).indexOf('订单编号');
        if (j >= 0) { h = i; c = j; }
      }
      if (h < 0) { if (rows.some(function (r) { return (r || []).some(function (x) { return String(x).trim(); }); })) warn.push('「' + sh.name + '」找不到「订单编号」栏，没算进去'); return; }
      var name = String(sh.name).replace(/[（(]\s*\d+\s*[)）]\s*$/, '').trim() || sh.name;
      var n = 0, odd = 0;
      rows.slice(h + 1).forEach(function (r) {
        var id = String((r || [])[c] == null ? '' : r[c]).trim();
        if (!id) return;
        if (ORDER.test(id)) { n++; ids[id.toUpperCase()] = 1; } else odd++;
      });
      if (odd) warn.push('「' + sh.name + '」有 ' + odd + ' 行订单编号认不出来，没算进去');
      var said = String(sh.name).match(/[（(]\s*(\d+)\s*[)）]\s*$/);
      if (said && +said[1] !== n) warn.push('「' + sh.name + '」括号写 ' + said[1] + ' 笔，实际数到 ' + n + ' 笔（用实际的）');
      if (n) { products[name] = (products[name] || 0) + n; items += n; }
    });
    return { items: items, orders: Object.keys(ids).length, products: products, warn: warn };
  }

  // XLSX：SheetJS（vendor/xlsx.full.min.js）。回传一笔要存云端的资料 + 提醒
  function parse(filename, buf, XLSX, fileTime, now) {
    var head = fromName(filename, fileTime, now);
    var wb; try { wb = XLSX.read(buf, { type: 'array' }); } catch (e) { throw new Error('文件打不开，请确认是青色系统导出的 Excel'); }
    var c = count(wb.SheetNames.map(function (n) { return { name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }) }; }));
    if (!c.items) throw new Error('一笔超期都没数到（' + (c.warn.join('；') || '工作表是空的') + '），没有存，免得盖掉这周原本的数字');
    return { period: head.period, region: head.region, supplier: head.supplier, dated: head.dated, items: c.items, orders: c.orders, products: c.products, warn: c.warn };
  }

  // 超期监控（overdue/）：云端每周的资料 → 周 / 月 / 年报表。unit：'week' | 'month' | 'year'；region：'国内' | '海外' | '全部'
  // 超期是每周盘点的「存量」，同一单连续超期几周就会出现几次，所以月 / 年不加总，用「平均每周笔数」，另外给最高一周
  function summarize(rows, unit, region) {
    var r1 = function (x) { return Math.round(x * 10) / 10; };
    var weeks = Object.create(null);
    (rows || []).forEach(function (r) {
      if (region !== '全部' && r.region !== region) return;
      var name = region === '全部' ? r.region + ' · ' + r.supplier : r.supplier;
      var w = weeks[r.period] || (weeks[r.period] = { period: r.period, total: 0, sup: Object.create(null), prod: Object.create(null) });
      w.total += r.items; w.sup[name] = (w.sup[name] || 0) + r.items;
      Object.keys(r.products || {}).forEach(function (k) { w.prod[k] = (w.prod[k] || 0) + (+r.products[k] || 0); });
    });
    var buckets = Object.create(null);
    Object.keys(weeks).sort().forEach(function (p) {
      var k = unit === 'year' ? p.slice(0, 4) : unit === 'month' ? p.slice(0, 7) : p;
      (buckets[k] || (buckets[k] = [])).push(weeks[p]);
    });
    return Object.keys(buckets).sort().map(function (k) {
      var ws = buckets[k], n = ws.length, avg = function (field) {
        var m = Object.create(null); ws.forEach(function (w) { Object.keys(w[field]).forEach(function (x) { m[x] = (m[x] || 0) + w[field][x]; }); });
        return Object.keys(m).filter(function (x) { return m[x] > 0; }).map(function (x) { return { name: x, value: r1(m[x] / n) }; }).sort(function (a, b) { return b.value - a.value || (a.name < b.name ? -1 : 1); });
      };
      var total = ws.reduce(function (s, w) { return s + w.total; }, 0);
      var peak = ws.reduce(function (a, w) { return w.total > a.total ? w : a; }, ws[0]);
      return { key: k, weeks: ws, value: unit === 'week' ? total : r1(total / n), peak: { period: peak.period, total: peak.total }, suppliers: avg('sup'), products: avg('prod') };
    });
  }

  // 读云端全部超期资料。Supabase 一次最多回 max_rows 笔（预设 1000），所以一页一页拿，拿到空的一页才停
  // rest = HQAuth.cloudRest；回 null 表示云端没登入
  function fetchAll(rest, select) {
    var all = [];
    function page() {
      return rest('cs_overdue?select=' + select + '&order=period.asc,region.asc,supplier.asc&offset=' + all.length).then(function (r) {
        if (!r) return null;
        if (!r.ok) throw new Error(r.status);
        return r.json().then(function (j) {
          if (!Array.isArray(j)) throw new Error('bad');
          all = all.concat(j);
          return j.length && all.length < 200000 ? page() : all.filter(function (x) { return x && /^\d{4}-\d\d-\d\d$/.test(x.period) && typeof x.items === 'number' && isFinite(x.items); });
        });
      });
    }
    return page();
  }

  var api = { fromName: fromName, count: count, parse: parse, summarize: summarize, fetchAll: fetchAll };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Overdue = api;
})(this);
