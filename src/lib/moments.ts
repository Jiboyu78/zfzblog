import momentsRaw from '@/data/moments.json';

/** 一条静态动态 */
export interface Moment {
  /** ISO 8601 时间字符串，同时作为唯一 id */
  id: string;
  /** 正文 */
  content: string;
  /** 配图（相对 public/ 或完整 URL） */
  images?: string[];
  /** 标签 */
  tags?: string[];
  /** 心情标记（emoji 风格：happy / calm / tired ...） */
  mood?: string;
}

/**
 * 按时间倒序返回全部动态。
 * 统一为时间戳后再比较，兼容不同时区。
 */
export function getMoments(): Moment[] {
  const moments: Moment[] = [...momentsRaw];
  return moments.sort((a, b) => Date.parse(b.id) - Date.parse(a.id));
}
