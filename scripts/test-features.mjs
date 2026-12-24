// 使用本次构建的 dist/。默认启动独立预览服务，BASE_URL 可指定已有服务。
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { preview } from 'astro';
import { chromium } from 'playwright';
import { readMarkdown } from '../src/editor/markdown.ts';
import { features, site } from '../src/config/site.ts';
import { extraFeeds, summaryFeed } from '../src/lib/feeds.ts';

const server = process.env.BASE_URL ? null : await preview({
  server: { host: '127.0.0.1', port: 0 }, logLevel: 'error',
});
const base = process.env.BASE_URL || `http://127.0.0.1:${server.port}`;
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const page = await browser.newPage({ baseURL: base, viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // 不让评论服务等第三方网络影响本地回归测试。
  await page.route('**/*', (route) => {
    const { origin } = new URL(route.request().url());
    return origin === new URL(base).origin ? route.continue() : route.abort();
  });
  const visit = async (path) => {
    const response = await page.goto(path, { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200, path);
  };

  await visit('/');
  const before = await page.locator('html').getAttribute('class');
  await page.click('#theme-toggle');
  assert.notEqual(await page.locator('html').getAttribute('class'), before);
  await page.keyboard.press('Control+k');
  await page.locator('#search-dialog[open]').waitFor();
  const query = process.env.SEARCH_QUERY || '博客';
  await page.fill('#search-input', query);
  await page.locator('.sr-item').first().waitFor();
  await page.keyboard.press('Escape');
  await visit('/search/');
  await page.fill('#sp-input', query);
  await page.locator('.sp-item').first().click();
  await page.locator('article [data-pagefind-body]').waitFor();
  console.log('✓ 主题切换、搜索弹窗、搜索页及文章跳转');

  await page.click('#lang-toggle');
  await page.locator('html[lang="en"]').waitFor();
  assert.equal(await page.locator('#write-entry').getAttribute('href'), '/write/');
  await page.click('#write-entry');
  await page.locator('#f-body').waitFor();
  assert.equal(new URL(page.url()).pathname, '/write/');
  console.log('✓ 英文文章与写作台导航');

  await page.fill('#f-title', '写作测试');
  await page.fill('#f-body', '## 小标题\n\n**正文**\n\n<style>body {display:none}</style>');
  await page.locator('#preview-area h2').waitFor();
  assert.equal(await page.textContent('#preview-area strong'), '正文');
  assert.equal(await page.locator('#preview-area style').count(), 0);
  await page.click('#btn-preview');
  await page.click('#btn-preview-back');
  await page.keyboard.press('Control+s');
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await page.inputValue('#f-title'), '写作测试');
  await page.locator('#preview-area h2').waitFor();
  console.log('✓ 实时预览、过滤 HTML、保存与恢复');

  const markdown = '---\ntitle: 导入测试\ncategory: 工程\ntags: [导入, 测试]\nupdatedDate: 2026-01-02\n---\n测试正文';
  await page.setInputFiles('#file-input', {
    name: 'sample.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown),
  });
  await page.waitForFunction(() => document.querySelector('#f-title').value === '导入测试');
  assert.equal(await page.inputValue('#f-category'), '工程');
  assert.equal(await page.inputValue('#f-tags'), '导入, 测试');
  const downloading = page.waitForEvent('download');
  await page.click('#btn-export');
  const download = await downloading;
  const doc = readMarkdown(await readFile(await download.path(), 'utf8'), download.suggestedFilename(), '');
  assert.equal(doc.extra.updatedDate, '2026-01-02');
  assert.equal(doc.body.trim(), '测试正文');
  await page.fill('#f-body', '清空前有待保存的修改');
  page.once('dialog', (dialog) => dialog.accept());
  await page.click('#btn-reset');
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await page.inputValue('#f-body'), '');
  assert.equal(await page.evaluate(() => localStorage.getItem('editor:draft:current')), null);
  console.log('✓ 导入、导出、清空草稿');

  if (features.rss) {
    // 在隔离页面中模拟授权和拒绝，不写入运行测试的机器的系统剪贴板。
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: {
        async writeText(text) {
          if (document.documentElement.lang === 'en') throw new Error('Denied');
          window.copiedFeed = text;
        },
      } });
    });
    await visit('/');
    const discovery = page.locator('link[rel="alternate"][type="application/rss+xml"]');
    assert.equal(await discovery.first().getAttribute('href'), summaryFeed.path);
    await page.click('.m3-topbar__nav a[href="/rss/"]');
    const feeds = [summaryFeed, ...extraFeeds];
    await page.locator('#summary button').waitFor();
    assert.equal(await discovery.count(), feeds.length);
    for (const { path } of feeds) {
      const row = page.locator('[data-feed]').filter({ has: page.locator(`a[href="${path}"]`) });
      await row.locator('button').click();
      await row.locator('[data-done]').waitFor();
      assert.equal(await page.evaluate(() => window.copiedFeed), new URL(path, site.url).href);
    }
    await page.setViewportSize({ width: 360, height: 780 });
    await visit('/en/');
    await page.click('#mobile-menu-toggle');
    await page.click('#mobile-drawer a[href="/en/rss/"]');
    await page.click('#full button');
    await page.locator('#full [data-manual]').waitFor();
    assert.equal(await page.evaluate(() => String(window.getSelection())), site.url + '/rss/full.xml');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log('✓ RSS 自动发现、订阅地址、移动端菜单和手动复制');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server?.stop();
}
