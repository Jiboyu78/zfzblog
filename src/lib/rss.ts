import rss, { type RSSFeedItem } from '@astrojs/rss';
import type { CollectionEntry } from 'astro:content';
import sanitizeHtml from 'sanitize-html';
import { features, site } from '../config/site.ts';
import type { Feed } from './feeds.ts';
import type { Moment } from './moments.ts';
import { extractSummary } from './summaries.ts';

type Post = CollectionEntry<'blog'>;
type Entry = RSSFeedItem & { pubDate: Date; updatedDate?: Date };

/** customData 由 XML 片段组成，其他字段交给 @astrojs/rss 编码。 */
function escapeText(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

/** 阅读器脱离站点运行，链接和图片需要绝对地址，公式只保留一份 TeX。 */
export function feedHtml(html: string, base: string) {
  return sanitizeHtml(html, {
    allowedTags: [...sanitizeHtml.defaults.allowedTags, 'img', 'ruby', 'rt', 'rp'],
    allowedAttributes: { a: ['href', 'title'], img: ['src', 'alt', 'title'] },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: { img: ['http', 'https'] },
    nonTextTags: ['style', 'script', 'textarea', 'option', 'xmp', 'template', 'iframe', 'mrow', 'rss-omit'],
    transformTags: {
      '*': (tagName, attribs) => {
        if (attribs.class?.split(/\s+/).includes('katex-html')) {
          return { tagName: 'rss-omit', attribs: {} };
        }
        if (tagName === 'annotation' && attribs.encoding === 'application/x-tex') {
          return { tagName: 'code', attribs: {} };
        }
        const attr = tagName === 'a' ? 'href' : tagName === 'img' ? 'src' : null;
        if (attr && attribs[attr]) {
          try {
            attribs[attr] = new URL(attribs[attr], base).href;
          } catch {
            delete attribs[attr];
          }
        }
        return { tagName, attribs };
      },
    },
    exclusiveFilter: (frame) => frame.tag === 'img' && !frame.attribs.src,
  });
}

/** 受保护的正文既不传给全文渲染器，也不参与摘要抽取。 */
export async function postItem(post: Post, renderBody?: (post: Post) => Promise<string>): Promise<Entry> {
  const { data, id, body = '' } = post;
  const link = new URL(`/blog/${id}/`, site.url).href;
  const protectedBody = !!data.password || /:{3,}\s*encrypted\b|!![^!]+!!/i.test(body);
  const autoSummary = !protectedBody && features.aiSummary && process.env.SKIP_SUMMARIES !== '1';
  const description = data.description?.trim() || (autoSummary && extractSummary(body)) || '请前往博客阅读原文。';
  return {
    title: data.title,
    link,
    pubDate: data.pubDate,
    updatedDate: data.updatedDate,
    description: escapeText(description),
    categories: [...new Set([data.category, ...data.tags].map((tag) => tag.trim()).filter(Boolean))],
    content: renderBody && !protectedBody ? feedHtml(await renderBody(post), link) || undefined : undefined,
  };
}

export function momentItem(moment: Moment): Entry {
  const link = new URL(`/moments/#moment-${encodeURIComponent(moment.id)}`, site.url).href;
  const text = moment.content.trim();
  const characters = Array.from(text.replace(/\s+/g, ' '));
  const images = (moment.images ?? []).map((src) => `<img src="${escapeText(src)}" alt="">`);
  return {
    title: characters.slice(0, 40).join('') + (characters.length > 40 ? '…' : '') || '动态',
    pubDate: new Date(moment.id),
    link,
    description: escapeText(text).replace(/\r?\n/g, '<br>') + feedHtml(images.join(''), link),
    categories: moment.tags,
  };
}

export async function feedResponse(feed: Feed, entries: Entry[]) {
  const self = new URL(feed.path, site.url).href;
  const latest = entries.reduce((date, { pubDate, updatedDate }) =>
    Math.max(date, pubDate.getTime(), updatedDate?.getTime() ?? -Infinity), -Infinity);
  const response = await rss({
    site: site.url,
    title: feed.title,
    description: feed.description,
    xmlns: { atom: 'http://www.w3.org/2005/Atom', dc: 'http://purl.org/dc/elements/1.1/' },
    customData: [
      '<language>zh-CN</language>',
      `<atom:link href="${escapeText(self)}" rel="self" type="application/rss+xml"/>`,
      Number.isFinite(latest) ? `<lastBuildDate>${new Date(latest).toUTCString()}</lastBuildDate>` : '',
      `<image><url>${escapeText(new URL(site.avatar, site.url).href)}</url>` +
        `<title>${escapeText(feed.title)}</title><link>${escapeText(site.url)}/</link></image>`,
    ].join(''),
    // 保留以原文网址为 GUID 的行为，修订不会产生第二篇文章。
    items: entries.map(({ updatedDate, ...entry }) => ({
      ...entry,
      customData: `<dc:creator>${escapeText(site.author)}</dc:creator>` +
        (updatedDate ? `<atom:updated>${updatedDate.toISOString()}</atom:updated>` : ''),
    })),
  });
  response.headers.set('Content-Type', 'application/rss+xml; charset=utf-8');
  return response;
}
