import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { SyntaxValidator } from 'fast-xml-validator';
import { features, site } from '../src/config/site.ts';
import { summaryFeed, fullFeed, momentsFeed, extraFeeds, categoryFeeds } from '../src/lib/feeds.ts';
import { inspectPage } from './lib/links.mjs';

const parser = new XMLParser({
  ignoreAttributes: false, parseTagValue: false,
  isArray: (tag) => tag === 'item' || tag === 'category',
});

function readFeed(feed) {
  const xml = readFileSync('dist' + feed.path, 'utf8');
  assert.equal(SyntaxValidator.validate(xml), true, feed.path);
  const { rss } = parser.parse(xml);
  assert.equal(rss['@_version'], '2.0');
  const channel = rss.channel;
  assert.equal(channel.title, feed.title);
  assert.equal(channel['atom:link']['@_href'], new URL(feed.path, site.url).href);
  const items = channel.item ?? [];
  let previous = Infinity;
  for (const item of items) {
    assert.ok(item.title && item.description, `缺少标题或摘要 · ${item.link}`);
    assert.equal(item.guid['#text'], item.link);
    assert.equal(new URL(item.link).origin, new URL(site.url).origin);
    const date = Date.parse(item.pubDate);
    assert.ok(date <= previous, `日期无效或顺序有误 · ${item.link}`);
    previous = date;
    if (feed !== fullFeed) assert.equal(item['content:encoded'], undefined);
  }
  const links = items.map((item) => item.link);
  assert.equal(new Set(links).size, links.length, `重复的 GUID · ${feed.path}`);
  return items;
}

const feeds = [summaryFeed, ...extraFeeds];
const results = new Map(feeds.map((feed) => [feed, readFeed(feed)]));
const links = (feed) => results.get(feed).map((item) => item.link);
const posts = readdirSync('dist/blog', { recursive: true })
  .filter((file) => file.endsWith('/index.html'))
  .map((file) => new URL('/blog/' + file.slice(0, -'index.html'.length), site.url).href);
assert.deepEqual(links(summaryFeed).sort(), posts.sort(), 'RSS 必须与公开文章页一一对应');
assert.deepEqual(links(fullFeed), links(summaryFeed), '全文和摘要源的文章顺序应一致');
for (const feed of categoryFeeds) {
  const expected = results.get(summaryFeed)
    .filter((item) => item.category[0] === feed.category).map((item) => item.link);
  assert.deepEqual(links(feed), expected, feed.path);
}
assert.deepEqual(categoryFeeds.flatMap(links).sort(), posts, '每篇文章应出现在一个分类源中');
if (features.moments) {
  const { ids } = inspectPage(readFileSync('dist/moments/index.html', 'utf8'));
  const anchors = links(momentsFeed).map((link) => decodeURIComponent(new URL(link).hash.slice(1)));
  assert.deepEqual(anchors, [...ids].filter((id) => id.startsWith('moment-')), '动态锚点与时间线不符');
}
console.log(`✓ 已校验 ${feeds.length} 个 RSS 源和 ${posts.length} 篇文章`);
