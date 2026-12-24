import assert from 'node:assert/strict';
import test from 'node:test';
import { XMLParser } from 'fast-xml-parser';
import { SyntaxValidator } from 'fast-xml-validator';
import { renderToString } from 'katex';
import { site } from '../src/config/site.ts';
import { fullFeed, momentsFeed, summaryFeed } from '../src/lib/feeds.ts';
import { feedHtml, feedResponse, momentItem, postItem } from '../src/lib/rss.ts';

const article = {
  id: 'oi/区间和', body: '树状数组可以维护前缀和。',
  data: {
    title: 'A & B < C', pubDate: new Date('2025-01-01'), updatedDate: new Date('2025-01-03'),
    category: 'OI', tags: ['OI', '算法', '算法'],
  },
};

async function channel(feed, entries) {
  const response = await feedResponse(feed, entries);
  assert.match(response.headers.get('content-type'), /^application\/rss\+xml/);
  const xml = await response.text();
  assert.equal(SyntaxValidator.validate(xml), true);
  return new XMLParser({ ignoreAttributes: false }).parse(xml).rss.channel;
}

test('原文地址、GUID、发布日期在修订和切换订阅源后保持一致', async () => {
  const summary = await channel(summaryFeed, [await postItem(article)]);
  const full = await channel(fullFeed, [await postItem(article, async () => '<p>正文</p>')]);
  assert.equal(full.item.title, article.data.title);
  assert.equal(full.item.link, new URL('/blog/oi/区间和/', site.url).href);
  assert.equal(summary.item.guid['#text'], full.item.link);
  assert.deepEqual(full.item.category, ['OI', '算法']);
  assert.equal(summary.item.pubDate, article.data.pubDate.toUTCString());
  assert.equal(summary.lastBuildDate, article.data.updatedDate.toUTCString());
  assert.equal(full.item['atom:updated'], article.data.updatedDate.toISOString());
  assert.equal(full.item['content:encoded'], '<p>正文</p>');
  assert.equal(summary.item['content:encoded'], undefined);
  if (process.env.SKIP_SUMMARIES !== '1') assert.equal(summary.item.description, article.body);
});

test('受保护的文章只使用公开简介，不抽取正文或执行全文渲染', async () => {
  for (const post of [
    { ...article, data: { ...article.data, password: 'pass', description: '公开简介' } },
    { ...article, body: ':::encrypted{password="pass"}\n隐藏文字\n:::' },
    { ...article, body: '!!隐藏文字!!' },
  ]) {
    const item = await postItem(post, () => assert.fail('不应渲染正文'));
    assert.equal(item.content, undefined);
    assert.equal(item.description, post.data.description ?? '请前往博客阅读原文。');
  }
});

test('全文保留代码、公式与绝对资源地址，移除脚本、事件及交互数据', () => {
  const html = feedHtml(`<a href="../other/#part">链接</a><img src="/img/a.png" onload="x()">
    <script>secret</script><a href="javascript:void(0)">文字</a>
    <pre data-quiz="secret"><code>x &lt; 2</code></pre>${renderToString('a^2+b^2')}`,
    'https://example.org/blog/post/');
  assert.ok(html.includes('href="https://example.org/blog/other/#part"'));
  assert.ok(html.includes('src="https://example.org/img/a.png"'));
  assert.ok(html.includes('<pre><code>x &lt; 2</code></pre>'));
  assert.ok(html.includes('<code>a^2+b^2</code>'));
  assert.doesNotMatch(html, /secret|script|onload|data-quiz|katex/);
});

test('空订阅源有效，动态按时间戳定位并保留文本换行和配图', async () => {
  const empty = await channel(momentsFeed, []);
  assert.equal(empty.item, undefined);
  assert.equal(empty.lastBuildDate, undefined);
  const id = '2026-11-08T09:30:00+08:00';
  const item = momentItem({ id, content: '日常\n随记', images: ['/img/avatar.jpg'] });
  assert.equal(decodeURIComponent(new URL(item.link).hash), '#moment-' + id);
  assert.equal(item.pubDate.toISOString(), '2026-11-08T01:30:00.000Z');
  assert.ok(item.description.includes('日常<br>随记'));
  assert.ok(item.description.includes(site.url + '/img/avatar.jpg'));
});
