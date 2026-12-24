import { getCollection } from 'astro:content';

/** 列表、路由、侧栏和 RSS 使用同一套发布规则，日期相同时按文章 ID 排序。 */
export async function getPublishedPosts() {
  const posts = await getCollection('blog', ({ data }) => !data.draft);
  return posts.sort((a, b) =>
    b.data.pubDate.getTime() - a.data.pubDate.getTime() || a.id.localeCompare(b.id, 'zh-CN')
  );
}
