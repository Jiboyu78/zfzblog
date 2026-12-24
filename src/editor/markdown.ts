import { parse, stringify } from 'yaml';
import { categories } from '../config/site.ts';

export interface EditorDoc {
  title: string;
  date: string;
  description: string;
  category: string;
  tags: string;
  cover: string;
  aiTag: string;
  featured: boolean;
  draft: boolean;
  body: string;
  // 保留写作台没有表单控件的字段，例如 updatedDate、series、weight。
  extra?: Record<string, unknown>;
}

export function parseTags(raw: string): string[] {
  return raw.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
}

export function readMarkdown(text: string, filename: string, today: string): EditorDoc {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const header = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(source);
  const data = header ? parse(header[1], { maxAliasCount: 0 }) : {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('文章开头必须是 YAML 对象');
  }
  const {
    title, description, pubDate, category, tags, cover, aiTag, featured, draft, ...extra
  } = data;
  const date = String(pubDate ?? '').slice(0, 10);
  // 表单只显示日期和逗号分隔的标签。未编辑时保留原时间和标签边界。
  if (typeof pubDate === 'string' && pubDate.length > 10) extra.pubDate = pubDate;
  if (Array.isArray(tags) && tags.some((tag) => /[,，]/.test(tag))) extra.tags = tags;
  return {
    title: String(title ?? filename.replace(/\.[^.]+$/, '')),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : today,
    description: String(description ?? ''),
    category: categories.includes(category) ? category : '随笔',
    tags: Array.isArray(tags) ? tags.join(', ') : String(tags ?? ''),
    cover: String(cover ?? extra.heroImage ?? ''),
    aiTag: ['human', 'co', 'ai'].includes(aiTag) ? aiTag : 'human',
    featured: featured === true || featured === 'true',
    draft: draft === true || draft === 'true',
    body: header ? source.slice(header[0].length) : source,
    extra,
  };
}

export function buildMarkdown(doc: EditorDoc): string {
  const original = doc.extra ?? {};
  const tags = Array.isArray(original.tags) && original.tags.join(', ') === doc.tags
    ? original.tags : parseTags(doc.tags);
  const yaml = stringify({
    ...doc.extra,
    title: doc.title.trim() || '未命名文章',
    pubDate: typeof original.pubDate === 'string' && original.pubDate.slice(0, 10) === doc.date
      ? original.pubDate : doc.date,
    description: doc.description.trim() || undefined,
    tags: tags.length ? tags : undefined,
    category: doc.category,
    aiTag: doc.aiTag,
    cover: doc.cover.trim() || undefined,
    featured: doc.featured || undefined,
    draft: doc.draft || undefined,
  }, { lineWidth: 0 });
  return '---\n' + yaml + '---\n' + doc.body + (doc.body.endsWith('\n') ? '' : '\n');
}
