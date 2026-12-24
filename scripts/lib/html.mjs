/** 用 parse5 的节点树处理 HTML，避免将脚本模板、注释和代码示例当成页面链接。 */
export function walk(node, visit) {
  if (visit(node) === false) return;
  for (const child of node.childNodes ?? []) walk(child, visit);
}

export function attribute(node, name) {
  return node.attrs?.find((attr) => attr.name === name);
}

export function setAttribute(node, name, value) {
  const attr = attribute(node, name);
  if (attr) attr.value = value;
  else node.attrs.push({ name, value });
}

/** 文件路径使用 / 分隔。保留 404.html 这类非目录式页面。 */
export function pagePath(file) {
  return ('/' + file).replace(/\/index\.html$/, '/');
}
