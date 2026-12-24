import type { APIContext } from 'astro';
import { render } from 'astro:content';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import mdxRenderer from '@astrojs/mdx/server.js';
import { extraFeeds, fullFeed, momentsFeed, type Feed } from '@/lib/feeds';
import { getMoments } from '@/lib/moments';
import { getPublishedPosts } from '@/lib/posts';
import { feedResponse, momentItem, postItem } from '@/lib/rss';

export function getStaticPaths() {
  return extraFeeds.map((feed) => ({
    params: { feed: feed.path.slice('/rss/'.length, -'.xml'.length) },
    props: { feed },
  }));
}

export async function GET({ props: { feed } }: APIContext<{ feed: Feed }>) {
  if (feed.path === momentsFeed.path) {
    return feedResponse(feed, getMoments().map(momentItem));
  }

  const posts = await getPublishedPosts();
  const selected = 'category' in feed ? posts.filter((p) => p.data.category === feed.category) : posts;
  const container = feed.path === fullFeed.path ? await AstroContainer.create() : null;
  container?.addServerRenderer({ renderer: mdxRenderer });
  const items = await Promise.all(selected.map((post) => postItem(post, container
    ? async (entry) => container.renderToString((await render(entry)).Content)
    : undefined)));
  return feedResponse(feed, items);
}
