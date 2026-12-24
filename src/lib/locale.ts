/** Astro 用 /404/ 渲染错误页，但生成的是 dist/404.html。 */
export function sitePath(pathname: string) {
  return pathname === '/404/' || pathname === '/404' ? '/404.html' : pathname;
}

export function hasEnglishPage(pathname: string) {
  return !/^\/(?:write|admin|en)(?:\/|$)/.test(pathname);
}
