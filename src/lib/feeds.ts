import { categories, features, site } from '../config/site.ts';

/** 稳定的订阅地址独立于展示名和文章数量，分类暂时清空时仍可刷新。 */
const categorySlugs: Record<typeof categories[number], string> = {
  OI: 'oi', AI: 'ai', 工程: 'engineering', 随笔: 'essays', 比赛: 'contests',
};

export const summaryFeed = {
  path: '/rss.xml', title: site.title, description: site.description,
};

export const fullFeed = {
  path: '/rss/full.xml', title: `${site.title} · 全文`, description: '在阅读器中直接阅读文章正文。',
};

export const momentsFeed = {
  path: '/rss/moments.xml', title: `${site.title} · 动态`, description: '零碎的日常与想法。',
};

export const categoryFeeds = categories.map((category) => ({
  path: `/rss/${categorySlugs[category]}.xml`,
  title: `${site.title} · ${category}`,
  description: `${category} 分类的文章摘要。`,
  category,
}));

export const extraFeeds = [
  fullFeed, ...(features.moments ? [momentsFeed] : []), ...categoryFeeds,
];

export type Feed = typeof extraFeeds[number];
