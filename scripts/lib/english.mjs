import { parse, serialize } from 'parse5';
import { attribute, setAttribute, walk } from './html.mjs';

const SKIP = new Set([
  'script', 'style', 'pre', 'code', 'kbd', 'samp', 'var', 'textarea',
  'svg', 'math', 'noscript', 'template',
]);
const TEXT_ATTRS = new Set(['title', 'aria-label', 'alt', 'placeholder']);
const META = new Set(['description', 'og:title', 'og:description', 'twitter:title', 'twitter:description']);
const CJK = /[\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;

/** 收集和写回共用同一套遍历规则，转义由 parse5 在序列化时处理。 */
function mapText(document, translate) {
  function replace(text) {
    const core = text.trim();
    if (!CJK.test(core)) return text;
    const src = core.startsWith('#') ? core.slice(1) : core;
    return text.replace(src, () => translate(src) ?? src);
  }

  walk(document, (node) => {
    if (SKIP.has(node.tagName) || attribute(node, 'data-no-translate')
        || attribute(node, 'class')?.value.split(/\s+/).includes('katex')) return false;
    if (node.nodeName === '#text') node.value = replace(node.value);
    const meta = node.tagName === 'meta' &&
      META.has((attribute(node, 'name') ?? attribute(node, 'property'))?.value);
    for (const attr of node.attrs ?? []) {
      if (TEXT_ATTRS.has(attr.name) || (meta && attr.name === 'content')) {
        attr.value = replace(attr.value);
      }
    }
  });
}

export function collectStrings(html, strings) {
  mapText(parse(html), (text) => { strings.add(text); });
}

/** 只改写真正生成了英文页的链接。保留查询参数、锚点和中文独有的写作台。 */
export function englishPage(html, zhPath, routes, dict, site) {
  const document = parse(html);
  const canonical = new URL('/en' + zhPath, site).href;
  mapText(document, (text) => dict.get(text));
  walk(document, (node) => {
    if (node.tagName === 'html') setAttribute(node, 'lang', 'en');
    if (node.tagName === 'link' && attribute(node, 'rel')?.value === 'canonical') {
      setAttribute(node, 'href', canonical);
    }
    if (node.tagName === 'meta') {
      const property = attribute(node, 'property')?.value;
      if (property === 'og:url') setAttribute(node, 'content', canonical);
      if (property === 'og:locale') setAttribute(node, 'content', 'en_US');
    }
    if (node.tagName !== 'a') return;
    const href = attribute(node, 'href');
    if (!href) return;
    if (attribute(node, 'id')?.value === 'lang-toggle') {
      href.value = zhPath;
      setAttribute(node, 'title', '切换到中文版');
      setAttribute(node, 'aria-label', 'Switch to Chinese');
      node.childNodes = [{ nodeName: '#text', value: '中文', parentNode: node }];
      return;
    }
    if (!href.value.startsWith('/') || href.value.startsWith('//')) return;
    const path = href.value.split(/[?#]/, 1)[0];
    if (routes.has(decodeURI(path))) href.value = '/en' + href.value;
  });
  return serialize(document);
}

/** MyMemory 按 UTF-8 字节限长，分段时不要切断汉字或 emoji。 */
export function splitChunks(text, limit = 500) {
  const chunks = [];
  let chunk = '';
  for (const sentence of text.split(/(?<=[。！？；.!?;\n])/u)) {
    if (chunk && Buffer.byteLength(chunk + sentence) > limit) {
      chunks.push(chunk);
      chunk = '';
    }
    if (Buffer.byteLength(sentence) <= limit) {
      chunk += sentence;
      continue;
    }
    for (const char of sentence) {
      if (Buffer.byteLength(chunk + char) > limit) {
        chunks.push(chunk);
        chunk = '';
      }
      chunk += char;
    }
  }
  if (chunk) chunks.push(chunk);
  return chunks;
}
