import assert from 'node:assert/strict';
import test from 'node:test';
import { checkLinks, inspectPage } from '../scripts/lib/links.mjs';
import { collectStrings, englishPage, splitChunks } from '../scripts/lib/english.mjs';
import { hasEnglishPage, sitePath } from '../src/lib/locale.ts';

const site = 'https://example.org';

test('跨页锚点按目标页面校验，支持相对路径、编码和查询参数', () => {
  const pages = new Map([
    ['index.html', inspectPage(`
      <a href="/archive/#2026">归档</a>
      <a href="/archive/?tag=test#%E4%B8%AD">中文</a>
      <a href="https://example.net/#external">外部链接</a>
      <script>const html = '<a href="template">';</script>
      <!-- <img src="/missing.png"> -->
    `)],
    ['archive/index.html', inspectPage("<h2 id='2026'></h2><p id='中'></p><img src='../img.png?v=1'>")],
  ]);
  const files = new Set([...pages.keys(), 'img.png']);
  assert.deepEqual(checkLinks(files, pages, site), []);
  pages.set('index.html', inspectPage(`
    <h2 id="local"></h2>
    <a href="/archive/#local"></a>
    <a href="#missing"></a>
    <img src="/missing.png">
    <meta property="og:image" content="https://example.org/missing-og.png">
  `));
  assert.deepEqual(checkLinks(files, pages, site), [
    '[锚点失效] / → /archive/#local',
    '[锚点失效] / → #missing',
    '[死链] / → /missing.png',
    '[死链] / → https://example.org/missing-og.png',
  ]);
});

test('语言切换和站内导航只指向实际构建的页面', () => {
  assert.equal(sitePath('/404/'), '/404.html');
  assert.equal(hasEnglishPage('/admin/'), false);
  assert.equal(hasEnglishPage('/write/'), false);
  assert.equal(hasEnglishPage('/writer/'), true);
  const html = `<html lang="zh-CN"><head><link rel="canonical" href="${site}/"></head><body>
    <a href="/write/">写作</a><a href="/archive/?x=1#2026">归档</a>
    <a href="/tags/%E4%B8%AD/">中文</a>
    <a href="/en/" id="lang-toggle" data-no-translate title="英文" aria-label="英文">EN</a>
    <script>const text = '正文 <a href="/archive/">';</script>
    <code>代码</code><div class="katex">公式</div><p data-no-translate>原文</p>
  </body></html>`;
  const strings = new Set();
  collectStrings(html, strings);
  assert.deepEqual([...strings], ['写作', '归档', '中文']);
  const result = englishPage(html, '/', new Set(['/', '/archive/', '/tags/中/']),
    new Map([['归档', 'Archive & <more>']]), site);
  assert.match(result, /lang="en"/);
  assert.ok(result.includes(`rel="canonical" href="${site}/en/"`));
  assert.ok(result.includes('href="/en/archive/?x=1#2026">Archive &amp; &lt;more&gt;'));
  assert.ok(result.includes('href="/en/tags/%E4%B8%AD/"'));
  assert.ok(result.includes('href="/" id="lang-toggle"'));
  assert.ok(result.includes('href="/write/"'));
  assert.ok(result.includes('正文 <a href="/archive/">'));
  assert.ok(!result.includes('/en/write/'));
});

test('翻译按 UTF-8 字节分段，长句不丢字、不拆开 Unicode 码点', () => {
  const original = '这是一句中文。' + '⚡英文 mixed 🌸'.repeat(80);
  const chunks = splitChunks(original);
  assert.ok(chunks.every((chunk) => Buffer.byteLength(chunk) <= 500 && chunk.isWellFormed()));
  assert.equal(chunks.join(''), original);
});
