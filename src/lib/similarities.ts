/**
 * R6c · 本地 TF-IDF 余弦相似度（零依赖，替代 transformers.js）
 *
 * 说明：
 *   - 语料为正文纯文本（经 stripMarkdown 剥离 frontmatter/代码/HTML/图片）；
 *   - 分词复用 summaries.ts 的 tokenize（中文 2-gram + 英文/数字单词）；
 *   - TF 用 0.5 + 0.5 * (f / max f) 归一化，IDF 用 log((N+1)/(df+1)) + 1；
 *   - 余弦相似度，取每篇 Top-K，过滤低于 minScore 的噪声。
 *
 * 这样既有「语义相近」的排序效果，又完全本地、可重复、构建期秒级完成，
 * 不引入 25MB 级模型文件。
 */

import { stripMarkdown, tokenize } from './summaries.ts';

/** 文档向量：term -> tf-idf 权重 */
type Vector = Map<string, number>;

function buildVectors(bodies: string[]): Vector[] {
  const tokenized = bodies.map((body) => tokenize(stripMarkdown(body)));
  const N = bodies.length;
  // df：每个 term 在多少篇文档中出现
  const df = new Map<string, number>();
  for (const tokens of tokenized) {
    const seen = new Set(tokens);
    for (const t of seen) df.set(t, (df.get(t) ?? 0) + 1);
  }
  return tokenized.map((tokens) => {
    if (tokens.length === 0) return new Map();
    const counts = new Map<string, number>();
    let maxF = 0;
    for (const t of tokens) {
      const c = (counts.get(t) ?? 0) + 1;
      counts.set(t, c);
      if (c > maxF) maxF = c;
    }
    const vec: Vector = new Map();
    for (const [t, f] of counts) {
      const idf = Math.log((N + 1) / ((df.get(t) ?? 0) + 1)) + 1;
      const tfNorm = 0.5 + (0.5 * f) / maxF;
      vec.set(t, tfNorm * idf);
    }
    // 每个向量只归一化一次，余弦相似度随后只需点积。
    let sum = 0;
    for (const w of vec.values()) sum += w * w;
    const length = Math.sqrt(sum);
    for (const [term, w] of vec) vec.set(term, w / length);
    return vec;
  });
}

function cosine(a: Vector, b: Vector): number {
  if (a.size === 0 || b.size === 0) return 0;
  // 遍历较小的向量
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [t, w] of small) {
    const w2 = large.get(t);
    if (w2 !== undefined) dot += w * w2;
  }
  return dot;
}

/** 为一批已发布文章构建一次索引。优先匹配正文，再按共有标签数补足。 */
export function getRelatedPosts<T extends {
  id: string;
  body?: string;
  data: { tags: string[]; password?: string };
}>(posts: T[], useSimilarity = true, limit = 5) {
  const vectors = useSimilarity
    ? buildVectors(posts.map(({ body, data }) => data.password ? '' : body ?? ''))
    : [];
  const index = new Map(posts.map((post, i) => [post.id, i]));
  return (post: T): T[] => {
    const i = index.get(post.id);
    if (i === undefined) return [];
    const tags = new Set(post.data.tags);
    return posts
      .map((other, j) => {
        const score = useSimilarity && i !== j ? cosine(vectors[i], vectors[j]) : 0;
        const overlap = other.data.tags.filter((tag) => tags.has(tag)).length;
        return { other, score: score >= 0.03 ? score : 0, overlap };
      })
      .filter(({ other, score, overlap }) => other.id !== post.id && (score || overlap))
      .sort((a, b) => b.score - a.score || b.overlap - a.overlap)
      .slice(0, limit)
      .map(({ other }) => other);
  };
}
