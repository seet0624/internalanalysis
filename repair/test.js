// 维修价目的考题（只用假资料，不放真实价钱）。跑法：node repair/test.js
const assert = require('assert');
const RP = require('./view.js');

const DATA = {
  version: '2000-01-01',
  cats: [{ id: 'watch', name: '手表' }, { id: 'pendant', name: '吊坠' }],
  products: [
    { name: '甲手表', cat: 'watch', images: [], groups: [{ part: '表把', items: [{ q: '表把脱落（已丢失）', price: 300, note: '' }, { q: '表把歪了', price: 100, note: '' }] }] },
    { name: '乙手表', cat: 'watch', images: [], groups: [{ part: '表把', items: [{ q: '表把脱落（已丢失）', price: 1200, note: '' }] }] },
    { name: '丙手表', cat: 'watch', images: [], groups: [{ part: '表把', items: [{ q: '表把脱落（已丢失）', price: '时价', note: '' }] }] },
    { name: '丁吊坠', cat: 'pendant', images: [], groups: [{ part: '', items: [
      { q: '小钻掉钻（钻丢失）', price: '100/颗（新价钱：900）', note: '' }, { q: '表面变形', price: '重做', note: '无法维修' },
      { q: '内部变色', price: '免费', note: '' }, { q: '封条断裂', price: '无法维修', note: '' }, { q: '修改尺寸', price: 50, note: '备注：只能扩大半号' }] }] }
  ]
};

let n = 0; const t = (name, fn) => { fn(); n++; console.log('✓ ' + name); };

t('价钱显示：数字加 ¥ 和千分位；免费、无法维修、时价 / 重做、特别写法分开', () => {
  assert.deepStrictEqual(RP.priceInfo(1598), { text: '¥1,598', kind: 'num', value: 1598 });
  assert.strictEqual(RP.priceInfo('623').text, '¥623');
  assert.strictEqual(RP.priceInfo('免费（重新组装）').kind, 'free');
  assert.strictEqual(RP.priceInfo('没得维修').kind, 'none');
  assert.strictEqual(RP.priceInfo('时价').kind, 'ask');
  assert.strictEqual(RP.priceInfo('重做').kind, 'ask');
  const odd = RP.priceInfo('100/颗（新价钱：900）');
  assert.strictEqual(odd.kind, 'text'); assert.strictEqual(odd.text, '100/颗（新价钱：900）'); assert.strictEqual(odd.value, 100);
});
t('搜寻：每个字都要对到（产品、部件、问题、备注），可以限定分类', () => {
  assert.strictEqual(RP.search(DATA, '表把').length, 4);
  assert.deepStrictEqual(RP.search(DATA, '甲 已丢失').map((r) => r.product.name + r.item.q), ['甲手表表把脱落（已丢失）']);
  assert.strictEqual(RP.search(DATA, '半号').length, 1);   // 备注也搜得到
  assert.strictEqual(RP.search(DATA, '掉钻', 'watch').length, 0);
  assert.strictEqual(RP.search(DATA, '  ').length, 0);
});
t('同类对比：同一类、同一个问题，便宜的排前面，时价排最后，标出自己', () => {
  const c = RP.compare(DATA, '乙手表', '表把', '表把脱落（已丢失）');
  assert.deepStrictEqual(c.map((x) => x.name), ['甲手表', '乙手表', '丙手表']);
  assert.strictEqual(c[1].me, true);
  assert.strictEqual(RP.compare(DATA, '没有这个', '表把', '表把歪了').length, 0);
});
t('复制话术：数字写人民币、文字照原文、有备注附上', () => {
  const w = DATA.products[0], p = DATA.products[3];
  assert.strictEqual(RP.copyText(w.name, '表把', w.groups[0].items[0]), '甲手表「表把脱落（已丢失）」，维修费用人民币 300');
  assert.strictEqual(RP.copyText(p.name, '', p.groups[0].items[3]), '丁吊坠「封条断裂」：无法维修');
  assert.strictEqual(RP.copyText(p.name, '', p.groups[0].items[2]), '丁吊坠「内部变色」：免费');
  assert.strictEqual(RP.copyText(p.name, '', p.groups[0].items[4]), '丁吊坠「修改尺寸」，维修费用人民币 50（备注：只能扩大半号）');
  assert.strictEqual(RP.copyText(p.name, '', p.groups[0].items[0]), '丁吊坠「小钻掉钻（钻丢失）」，维修费用：100/颗（新价钱：900）');
});

t('图片只收 data:image 的 base64，其他（会执行程序的）一律丢掉', () => {
  assert.strictEqual(RP.safeImg('data:image/webp;base64,AAAA+/=='), 'data:image/webp;base64,AAAA+/==');
  assert.strictEqual(RP.safeImg('x" onerror="alert(1)'), '');
  assert.strictEqual(RP.safeImg('javascript:alert(1)'), '');
  assert.strictEqual(RP.safeImg('data:image/svg+xml;base64,AAAA'), '');   // svg 可以带程序
  assert.strictEqual(RP.safeImg(null), '');
});
t('免费 / 无法维修也带上备注', () => {
  assert.strictEqual(RP.copyText('戊', '', { q: '组装', price: '免费', note: '保修期内' }), '戊「组装」：免费（保修期内）');
  assert.strictEqual(RP.copyText('戊', '', { q: '变形', price: '无法维修', note: '只能重做' }), '戊「变形」：无法维修（只能重做）');
});
t('国内每一页的左栏都要有同一套入口（加新页面时漏了哪一页会在这里抓到）', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const PAGES = ['cs', 'name', 'tech', 'manual', 'repair', 'pack', 'overdue'];   // 保健品分督导在「文件整理」里面、五行审核在「技术单 · 五行」里面，没有自己的入口
  for (const page of PAGES.concat('wuxing')) {
    const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
    for (const want of PAGES) {
      const href = want === page ? '(\\./|\\.\\./' + want + '/)' : '\\.\\./' + want + '/';
      assert.match(html, new RegExp('class="g-sys" href="' + href + '"'), page + '/ 左栏少了 ' + want + '/ 的入口');
    }
  }
});
t('国内每一页上方的「切换审核系统」按钮列都要有三个审核系统', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const TOOLS = ['name', 'tech', 'pack'];
  for (const page of ['cs', 'name', 'tech', 'wuxing', 'manual', 'repair', 'pack']) {
    const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
    for (const want of TOOLS) {
      const href = want === page ? '(\\./|\\.\\./' + want + '/)' : '\\.\\./' + want + '/';
      assert.match(html, new RegExp('class="g-btn3d" href="' + href + '"'), page + '/ 上方按钮列少了 ' + want + '/');
    }
  }
});
t('国内每一页都不用浏览器的 alert / confirm / prompt（统一用 HQAuth.say / ask / input 的系统提醒框）', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  for (const page of ['cs', 'name', 'tech', 'wuxing', 'manual', 'repair', 'pack']) {
    const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
    const hit = html.match(/(^|[^\w.$'"-])(window\.)?(alert|confirm|prompt)\(/m);
    assert.strictEqual(hit, null, page + '/ 还在用浏览器的 ' + (hit && hit[0].trim()));
  }
});
t('文件整理 · 保健品是一页：三张卡片切换三个工具；旧网址 bjp/、factory/ 跳到对应卡片', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'pack', 'index.html'), 'utf8');
  assert.doesNotMatch(html, /class="g-subtabs"/, 'pack 不该再有分页标签');
  for (const [id, name] of [['pack', '合并 / 打包'], ['bjp', '保健品分督导'], ['factory', '工厂单加急']]) {
    assert.match(html, new RegExp('role="tab" id="t-' + id + '" aria-controls="p-' + id + '"[^>]*>(?:(?!</button>)[\\s\\S])*' + name.replace(/\//g, '\\/')), '少了「' + name + '」卡片');
    assert.match(html, new RegExp('id="p-' + id + '" role="tabpanel"'), '少了「' + name + '」的内容');
  }
  for (const id of ['bjp', 'factory']) {
    const stub = fs.readFileSync(path.join(root, id, 'index.html'), 'utf8');
    assert.match(stub, new RegExp("location\\.replace\\('\\.\\./pack/#" + id + "'\\)"), id + '/ 没有跳到 pack/#' + id);
  }
  assert.doesNotMatch(html, /class="g-sys" href="[^"]*bjp\/"/, '左栏不该再有保健品分督导');
});
t('文件整理 · 保健品：搬进来的工具找的每个元素都在页面上（id 都加了 bjp- / factory- 前缀）', () => {
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'pack', 'index.html'), 'utf8');
  for (const pre of ['bjp', 'factory']) {
    const start = html.indexOf("getElementById('" + pre + "-' + id)");
    assert.ok(start > 0, pre + ' 的 $ 没有加前缀');
    const js = html.slice(start, html.indexOf('</script>', start));
    const ids = [...new Set([...js.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]))];
    assert.ok(ids.length >= 3, pre + ' 找不到 $() 呼叫');
    for (const id of ids) assert.ok(html.includes('id="' + pre + '-' + id + '"'), pre + ' 程序要找 ' + pre + '-' + id + '，页面上没有');
  }
});
t('技术单和五行审核两页都有同一组分页标签；每一页的左栏、上方按钮都只剩「技术单 · 五行」一个入口', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  for (const [page, here] of [['tech', '技术单审核'], ['wuxing', '五行审核']]) {
    const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
    const nav = (html.match(/<nav class="g-subtabs"[\s\S]*?<\/nav>/) || [''])[0];
    assert.match(nav, /href="(\.\/|\.\.\/tech\/)"[^>]*>技术单审核</); assert.match(nav, /href="(\.\/|\.\.\/wuxing\/)"[^>]*>五行审核</);
    assert.match(nav, new RegExp('aria-current="page">' + here), page + ' 没有标出现在这页');
  }
  for (const page of ['name', 'tech', 'wuxing', 'manual', 'repair', 'pack']) {
    const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /class="g-(sys|btn3d)" href="[^"]*wuxing\/"/, page + ' 左栏 / 上方不该再有五行审核');
    assert.doesNotMatch(html, /class="g-(sys|btn3d)"[^>]*>(?:(?!<\/a>)[\s\S])*五行审核<\/a>/, page + ' 左栏 / 上方不该再有五行审核');
    assert.match(html, /class="g-sys" href="[^"]*"[^>]*>(?:(?!<\/a>)[\s\S])*技术单 · 五行<\/a>/, page + ' 左栏的名称要改成「技术单 · 五行」');
    assert.match(html, /class="g-btn3d" href="[^"]*"[^>]*>(?:(?!<\/a>)[\s\S])*技术单 · 五行<\/a>/, page + ' 上方按钮的名称要改成「技术单 · 五行」');
  }
});
t('首页（cs/）列出所有功能：左栏、分页里的每个功能首页都要有卡片；每一页都有放个人选单的位置', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
  const home = fs.readFileSync(path.join(root, 'cs', 'index.html'), 'utf8');
  const hrefs = new Set([...home.matchAll(/href: '([^']+)'/g)].map((m) => m[1]));
  for (const want of ['../name/', '../tech/', '../wuxing/', '../pack/', '../pack/#bjp', '../pack/#factory', '../manual/', '../repair/', '../docs/dongfang/', 'https://shuyitoolguidance.netlify.app/']) assert.ok(hrefs.has(want), '首页少了 ' + want);
  for (const page of ['cs', 'name', 'tech', 'wuxing', 'manual', 'repair', 'pack']) {
    const html = fs.readFileSync(path.join(root, page, 'index.html'), 'utf8');
    assert.match(html, /id="gUser"/, page + ' 顶栏少了个人选单的位置（#gUser）');
    assert.doesNotMatch(html, /\$\('gUser'\)\.innerHTML|getElementById\('gUser'\)\.innerHTML/, page + ' 不要自己写 #gUser，个人选单由 auth.js 放');
  }
  const hb = fs.readFileSync(path.join(root, 'handbook', 'index.html'), 'utf8');   // 海外客服门户：跟国内同一套提醒框、个人选单
  assert.match(hb, /hq\/gold\.css\?v=/, '海外门户要载入 gold.css'); assert.match(hb, /HQAuth\.profile\(\)/, '海外门户要放个人选单');
  assert.doesNotMatch(hb, /(^|[^\w.$'"-])(window\.)?(alert|confirm|prompt)\(/m, '海外门户不要用浏览器的 alert / confirm / prompt');
  const auth = fs.readFileSync(path.join(root, 'hq', 'auth.js'), 'utf8');
  assert.match(auth, /cs: \[[^\]]*'cs\/'/, '国内客服的权限要有 cs/');
});
console.log(`全部通过（${n} 项）`);
