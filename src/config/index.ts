/**
 * 配置统一出口
 *
 * 组件里统一从 `@/config` 导入，不要从具体文件导入，
 * 这样以后要重构配置结构，只需改这个文件。
 */

export { site, social, socialIcons, socialKeys, personas, nav, banners, HOME_BANNER, features, live2d, comments, gallery, categories } from './site';
export type { NavItem, SocialKey, BannerConfig } from './site';

export { PRESETS, getPreset } from './theme';
export type { PresetId, Palette, ThemePreset } from './theme';

import { categories } from './site';
import type { NavItem } from './site';

/**
 * 从实际文章中派生「有内容的分类」列表。
 *
 * 直接用 categories 会为没有文章的分类生成死链（例如分类里列了「随笔」
 * 但一篇随笔都没有，/archive/随笔/ 就不存在）。
 * 这个函数让分类导航永远跟随真实内容。
 */
export function activeCategories(
  posts: { data: { category: string } }[]
): string[] {
  const names = new Set(posts.map((p) => p.data.category));
  const ordered = categories.filter((name) => names.delete(name));
  return [...ordered, ...names];
}

/** 导航是否命中当前路径 */
export function isNavActive(item: NavItem, pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (item.href === '/') return clean === '/';
  return clean === item.href.replace(/\/+$/, '') || clean.startsWith(item.href);
}
