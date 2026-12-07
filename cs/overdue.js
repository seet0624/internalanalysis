// 超期报告：读青色系统导出的「【海外超期】供应商B_SY广州仓库_2026-11-13.xls」这种文件，只算数字。
// 学员姓名、订单编号读过就丢，不会存起来。浏览器和 node（cs/test.js）都用这一份。
(function (root) {
  var ORDER = /^[A-Z]{1,3}\d{8,}$/i;   // 订单编号：A26092084182080、D26080733333452

  // 文件名 → { region, supplier, period }，看不懂就丢错误（宁可叫人改名，也不要存错周、错供应商）
  function fromName(filename) {
    var n = String(filename || '').replace(/^.*[\\/]/, '').replace(/\.(xlsx?|csv)$/i, '');
    var region = (n.match(/国内|海外/) || [])[0];
    if (!region) throw new Error('文件名里看不出是「国内」还是「海外」超期');
    var d = n.match(/(20\d\d)[-._年](\d{1,2})[-._月](\d{1,2})/);
    if (!d) throw new Error('文件名里找不到日期（要像 2026-11-13）');
    var mm = +d[2], dd = +d[3];
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) throw new Error('文件名里的日期不对：' + d[0]);
    var period = d[1] + '-' + (mm < 10 ? '0' : '') + mm + '-' + (dd < 10 ? '0' : '') + dd;
    var at = n.indexOf('供应商');
    if (at < 0) throw new Error('文件名里找不到「供应商」');
    var s = n.slice(at + 3).split(/_?下发给|_?20\d\d[-._年]\d/)[0];
    var supplier = s.replace(/[【】\[\]]/g, '').replace(/[_\s]+/g, ' ').trim();
    if (!supplier) throw new Error('文件名里「供应商」后面没有名字');
    return { region: region, supplier: supplier.slice(0, 80), period: period };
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
  function parse(filename, buf, XLSX) {
    var head = fromName(filename);
    var wb = XLSX.read(buf, { type: 'array' });
    var c = count(wb.SheetNames.map(function (n) { return { name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '' }) }; }));
    if (!c.items) c.warn.push('这个文件一笔超期都没数到，请确认是不是对的文件');
    return { period: head.period, region: head.region, supplier: head.supplier, items: c.items, orders: c.orders, products: c.products, warn: c.warn };
  }

  var api = { fromName: fromName, count: count, parse: parse };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Overdue = api;
})(this);
