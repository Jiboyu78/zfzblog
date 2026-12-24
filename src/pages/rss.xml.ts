import { getPublishedPosts } from '@/lib/posts';
import { summaryFeed } from '@/lib/feeds';
import { feedResponse, postItem } from '@/lib/rss';

export async function GET() {
  const posts = await getPublishedPosts();
  return feedResponse(summaryFeed, await Promise.all(posts.map((post) => postItem(post))));
}
