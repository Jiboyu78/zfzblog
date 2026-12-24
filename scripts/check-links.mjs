import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { site } from '../src/config/site.ts';
import { checkLinks, inspectPage } from './lib/links.mjs';

const DIST = './dist';
const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(DIST, join(entry.parentPath, entry.name)).split(sep).join('/'));
const htmlFiles = files.filter((file) => file.endsWith('.html'));
if (!htmlFiles.length) throw new Error('dist/ 为空，请先运行 npm run build');
console.log(`扫描 ${htmlFiles.length} 个 HTML 文件...`);

const pages = new Map(htmlFiles.map((file) => [
  file, inspectPage(readFileSync(join(DIST, file), 'utf8')),
]));
const problems = checkLinks(new Set(files), pages, site.url);

console.log('\n===== 检查结果 =====');
if (problems.length === 0) {
  console.log('✓ 无死链、无锚点失效、无资源缺失');
} else {
  const uniq = [...new Set(problems)];
  uniq.forEach((p) => console.log(p));
  console.log(`\n共 ${uniq.length} 个问题`);
}

// 统计体积
const sizes = files.map((f) => ({ f, s: statSync(join(DIST, f)).size }));
const total = sizes.reduce((a, b) => a + b.s, 0);
const css = sizes.filter((x) => x.f.endsWith('.css'));
const js = sizes.filter((x) => x.f.endsWith('.js'));
const html = sizes.filter((x) => x.f.endsWith('.html'));

console.log('\n===== 体积统计 =====');
console.log(`总计:      ${(total / 1024).toFixed(0)} KB`);
console.log(`HTML:     ${(html.reduce((a, b) => a + b.s, 0) / 1024).toFixed(0)} KB (${html.length} 个)`);
console.log(`CSS:      ${(css.reduce((a, b) => a + b.s, 0) / 1024).toFixed(0)} KB (${css.length} 个)`);
console.log(`JS:       ${(js.reduce((a, b) => a + b.s, 0) / 1024).toFixed(0)} KB (${js.length} 个)`);
console.log('\n--- 最大的 8 个 JS/CSS ---');
sizes
  .filter((x) => x.f.endsWith('.js') || x.f.endsWith('.css'))
  .sort((a, b) => b.s - a.s)
  .slice(0, 8)
  .forEach((x) => console.log(`  ${(x.s / 1024).toFixed(1).padStart(7)} KB  ${x.f}`));

process.exit(problems.length > 0 ? 1 : 0);
