import { parse } from 'parse5';
import { attribute, pagePath, walk } from './html.mjs';

/** 只保存 ID 和 URL，页面遍历完毕即可释放 HTML 树。 */
export function inspectPage(html) {
  const ids = new Set();
  const links = new Set();
  walk(parse(html), (node) => {
    if (node.tagName === 'meta' && (attribute(node, 'property')?.value === 'og:image'
        || attribute(node, 'name')?.value === 'twitter:image')) {
      const image = attribute(node, 'content')?.value;
      if (image) links.add(image);
    }
    for (const { name, value } of node.attrs ?? []) {
      if (name === 'id' || (node.tagName === 'a' && name === 'name')) ids.add(value);
      if (name === 'href' || name === 'src' || name === 'poster') links.add(value);
    }
  });
  return { ids, links };
}

export function checkLinks(files, pages, site) {
  const problems = [];
  for (const [file, { links }] of pages) {
    const page = pagePath(file);
    const base = new URL(page, site);
    for (const link of links) {
      let path, hash;
      try {
        const url = new URL(link, base);
        if (url.origin !== base.origin) continue;
        path = decodeURIComponent(url.pathname).slice(1);
        hash = decodeURIComponent(url.hash.slice(1));
      } catch {
        problems.push(`[无效 URL] ${page} → ${link}`);
        continue;
      }

      const candidates = path.endsWith('/') || !path
        ? [path + 'index.html']
        : [path, path + '/index.html', path + '.html'];
      const target = candidates.find((candidate) => files.has(candidate));
      if (!target) {
        problems.push(`[死链] ${page} → ${link}`);
      } else if (hash && hash.toLowerCase() !== 'top' && pages.has(target) && !pages.get(target).ids.has(hash)) {
        problems.push(`[锚点失效] ${page} → ${link}`);
      }
    }
  }
  return problems;
}
