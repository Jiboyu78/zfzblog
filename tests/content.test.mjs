import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSummary } from '../src/lib/summaries.ts';
import { getRelatedPosts } from '../src/lib/similarities.ts';
import { buildMarkdown, readMarkdown } from '../src/editor/markdown.ts';

test('摘要保留英文单词间隔，过滤元数据、代码和加密内容', () => {
  const article = '---\ntitle: 页面标题\n---\nHello world!\n\n```js\nconsole.log(123)\n```';
  assert.equal(extractSummary(article), 'Hello world!');
  assert.equal(extractSummary(':::encrypted{password="example"}\n隐藏文字\n:::'), '');
  assert.equal(extractSummary(''), '');
});

test('摘要长度包含省略号，截断时不拆开 emoji', () => {
  const summary = extractSummary('关于🌸的文字'.repeat(20), 4);
  assert.equal(summary, '关于…');
  assert.ok(extractSummary('算法笔记'.repeat(100)).length <= 120);
});

test('同名文件按完整 ID 区分，正文推荐优先，再按标签补足并排除自身', () => {
  const a = { id: 'oi/notes', body: '树链剖分 线段树', data: { tags: ['OI'] } };
  const b = { id: 'life/notes', body: '', data: { tags: ['OI'] } };
  const c = { id: 'tree', body: '树链剖分 线段树', data: { tags: [] } };
  const d = { id: 'other', body: '旅游生活', data: { tags: [] } };
  const posts = [a, b, c, d];
  const related = getRelatedPosts(posts);
  assert.deepEqual(related(a), [c, b]);
  assert.deepEqual(related(d), []);
  assert.deepEqual(getRelatedPosts(posts, false)(a), [b]);
  assert.deepEqual(getRelatedPosts(posts, true, 1)(a), [c]);
});

test('写作台往返保留复杂 YAML、未展示字段、布尔值和正文分隔线', () => {
  const source = [
    '---', 'title: \'C++: "IO"\'', 'pubDate: 2026-12-01', 'updatedDate: 2026-12-22',
    'description: |-', '  第一行', '  第二行', 'category: 工程', 'aiTag: co',
    'tags:', '  - 编程', '  - C++', 'featured: true', 'draft: false',
    'series: 开发日志', 'weight: 1.5', 'tocNumbering: false', '---', '', '段落', '---', '正文', '',
  ].join('\r\n');
  const doc = readMarkdown('\uFEFF' + source, 'sample.md', '2026-01-01');
  assert.equal(doc.title, 'C++: "IO"');
  assert.equal(doc.description, '第一行\n第二行');
  assert.equal(doc.tags, '编程, C++');
  assert.equal(doc.featured, true);
  assert.equal(doc.draft, false);
  assert.equal(doc.extra.updatedDate, '2026-12-22');
  assert.deepEqual(readMarkdown(buildMarkdown(doc), 'sample.md', ''), doc);
});

test('纯文本按文件名初始化，损坏的 YAML 不覆盖草稿', () => {
  const plain = readMarkdown('正文\n---\n结尾', '日记.md', '2026-12-01');
  assert.equal(plain.title, '日记');
  assert.equal(plain.date, '2026-12-01');
  assert.equal(plain.draft, false);
  assert.throws(() => readMarkdown('---\ntags: [\n---\n', 'bad.md', ''));
});

test('保留时间戳与含逗号的标签，表单修改后以新值为准', () => {
  const original = '---\npubDate: 2026-11-01T09:00:00+08:00\ntags: ["A,B", C]\n---\n正文';
  const doc = readMarkdown(original, 'test.md', '');
  const exported = readMarkdown(buildMarkdown(doc), 'test.md', '');
  assert.equal(exported.extra.pubDate, '2026-11-01T09:00:00+08:00');
  assert.deepEqual(exported.extra.tags, ['A,B', 'C']);
  doc.date = '2026-11-02';
  doc.tags = '算法，数学';
  const edited = readMarkdown(buildMarkdown(doc), 'test.md', '');
  assert.equal(edited.date, '2026-11-02');
  assert.equal(edited.tags, '算法, 数学');
  assert.equal(edited.extra.pubDate, undefined);
});
