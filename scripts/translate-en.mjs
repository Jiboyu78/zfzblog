/**
 * 构建后生成英文版（自动翻译）
 *
 * 做法：把 dist/ 里每个已经渲染好的中文页面，原样复制一份到 dist/en/，
 * 再把其中的可见文字（正文、标题、导航、按钮文案、alt / title / aria-label）
 * 逐段送去做机器翻译。好处：
 *   - 英文版是真实存在的静态页面（/en/blog/xxx/），秒开、可分享、可被搜索引擎收录；
 *   - 页面结构 / 样式 / 脚本完全复用，不存在「中英两套模板」的不同步问题；
 *   - 翻译结果按 md5 缓存在 src/data/cache/translations-en.json，
 *     只有新增或改动的文案才会重新请求接口，重复构建几乎零开销。
 *
 * 翻译接口：MyMemory（免 key、允许跨域/服务端调用）。
 * 失败策略：单条失败保留中文原文并继续；整体失败（SKIP_TRANSLATE=1 或接口全挂）
 *           仍使用本地词典与缓存，剩余文案保留中文。
 *
 * 用法：
 *   node scripts/translate-en.mjs            # 翻译并写入 dist/en/
 *   SKIP_TRANSLATE=1 node scripts/translate-en.mjs   # 只复制，不请求接口
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { site } from '../src/config/site.ts';
import { hasEnglishPage } from '../src/lib/locale.ts';
import { collectStrings, englishPage, splitChunks } from './lib/english.mjs';
import { pagePath } from './lib/html.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '../../');
const DIST = join(ROOT, 'dist');
const OUT_DIR = join(DIST, 'en');
const CACHE_FILE = join(ROOT, 'src/data/cache/translations-en.json');
const BASE_TRANSLATIONS = join(ROOT, 'src/data/translations-en.json');
const UI_DICT_FILE = join(ROOT, 'src/data/i18n-ui-en.json');

const SKIP = process.env.SKIP_TRANSLATE === '1';
const CONCURRENCY = Math.max(1, Math.min(8, Number(process.env.TRANSLATE_CONCURRENCY) || 3));

/* ───────────────────────── 缓存 ───────────────────────── */
function loadCache() {
  // 新检出的仓库复用已有译文，后续生成的缓存只写入本地。
  const base = JSON.parse(readFileSync(BASE_TRANSLATIONS, 'utf8'));
  try {
    return { ...base, ...JSON.parse(readFileSync(CACHE_FILE, 'utf8')) };
  } catch {
    return base;
  }
}
function saveCache(cache) {
  mkdirSync(dirname(CACHE_FILE), { recursive: true });
  const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(CACHE_FILE, JSON.stringify(sorted, null, 2) + '\n');
}
const md5 = (s) => createHash('md5').update(s).digest('hex');

/* ───────────────────────── 本地文案（不进接口） ───────────────────────── */
/**
 * 两三个字的导航名、单位、按钮，机器翻译几乎必出乱码（"文章" → "Elementor Posts"、
 * "关于" → "For"），所以固定文案走 src/data/i18n-ui-en.json 的人工对照；
 * 带数字的模板文案（字数、分钟、日期）走下面的正则规则。
 */
function loadUiDict() {
  try {
    const j = JSON.parse(readFileSync(UI_DICT_FILE, 'utf8'));
    delete j._comment;
    return j;
  } catch {
    return {};
  }
}
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const RULES = [
  [/^(\d+)\s*字$/, (m) => `${m[1]} chars`],
  [/^(\d+)\s*分钟$/, (m) => `${m[1]} min`],
  [/^(\d+)\s*篇$/, (m) => `${m[1]} posts`],
  [/^共\s*(\d+)\s*篇文章$/, (m) => `${m[1]} posts`],
  [/^共\s*(\d+)\s*个标签$/, (m) => `${m[1]} tags`],
  [/^共\s*(\d+)\s*篇，按时间倒序$/, (m) => `${m[1]} posts, newest first`],
  [/^共\s*(\d+)\s*篇文章，按时间倒序$/, (m) => `${m[1]} posts, newest first`],
  [/^(\d{4})\s*年$/, (m) => m[1]],
  [/^(\d{4})年(\d{1,2})月(\d{1,2})日$/, (m) => `${MONTHS[+m[2] - 1]} ${+m[3]}, ${m[1]}`],
];
function applyRules(src) {
  for (const [re, fn] of RULES) {
    const m = re.exec(src);
    if (m) return fn(m);
  }
  return null;
}

/* ───────────────────────── 翻译接口 ───────────────────────── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 配额耗尽后不再重试整批文案，构建仍会保留词典和已完成的译文。
let quotaExceeded = false;
async function callApi(text) {
  const url =
    'https://api.mymemory.translated.net/get?q=' +
    encodeURIComponent(text) +
    '&langpair=zh-CN|en';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (quotaExceeded) throw new Error('quota exhausted');
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'oiblog-translate/1.0' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.status === 429) quotaExceeded = true;
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const out = data?.responseData?.translatedText;
      // 配额用尽时它会把警告塞进译文里
      if (Number(data?.responseStatus) === 429 || /MYMEMORY WARNING/i.test(out)) {
        quotaExceeded = true;
        throw new Error('quota exhausted');
      }
      if (!out?.trim() || Number(data?.responseStatus) !== 200) throw new Error('empty translation');
      return out.trim();
    } catch (err) {
      if (quotaExceeded || attempt === 2) throw err;
      await sleep(600 * (attempt + 1));
    }
  }
}

async function translateText(text) {
  const parts = splitChunks(text);
  const out = [];
  for (const p of parts) {
    out.push(await callApi(p));
  }
  return out.join(' ');
}

/* ───────────────────────── 主流程 ───────────────────────── */
function listHtml(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (p === OUT_DIR) continue; // 跳过自己上一轮的产物
      listHtml(p, out);
    } else if (entry.name.endsWith('.html')) {
      out.push(p);
    }
  }
  return out;
}

/** dist/blog/x/index.html → /blog/x/ ；dist/index.html → / ；dist/404.html → /404.html */
function urlPathOf(file) {
  return pagePath(relative(DIST, file).split(sep).join('/'));
}

async function main() {
  if (!existsSync(DIST)) {
    throw new Error('[en] 没有 dist/，先跑 astro build');
  }

  const files = listHtml(DIST).filter((file) => hasEnglishPage(urlPathOf(file)));
  if (!files.length) {
    console.log('[en] 没有可翻译的页面');
    return;
  }

  // 第一遍：收集所有待翻译字符串（跨页面去重）
  const pages = files.map((file) => ({ file, html: readFileSync(file, 'utf8'), zhPath: urlPathOf(file) }));
  const strings = new Set();
  for (const p of pages) collectStrings(p.html, strings);

  const cache = loadCache();
  const ui = loadUiDict();
  const dict = new Map();
  const todo = [];
  let localCount = 0;
  for (const s of strings) {
    // 1) 带数字的模板文案 → 正则规则；2) 固定界面文案 → 人工对照表
    const local = applyRules(s) ?? ui[s];
    if (local) {
      dict.set(s, local);
      localCount++;
      continue;
    }
    // 3) 机器翻译缓存 → 4) 现调接口
    const hit = cache[md5(s)];
    if (hit) dict.set(s, hit);
    else todo.push(s);
  }
  console.log(
    `[en] ${pages.length} 个页面，${strings.size} 条文案（本地 ${localCount}，缓存 ${dict.size - localCount}，待翻译 ${todo.length}）`
  );

  // 调试：把所有文案和当前译文导出成 TSV，方便人工校对 / 补充 UI 词典
  if (process.env.DUMP === '1') {
    const lines = [...strings]
      .sort((a, b) => a.length - b.length)
      .map((s) => `${JSON.stringify(s)}\t${JSON.stringify(dict.get(s) ?? '')}`);
    writeFileSync(process.env.DUMP_FILE || '/tmp/i18n-dump.tsv', lines.join('\n') + '\n');
    console.log(`[en] 已导出 ${strings.size} 条到 ${process.env.DUMP_FILE || '/tmp/i18n-dump.tsv'}`);
    return;
  }

  if (todo.length && !SKIP) {
    let done = 0;
    let failed = 0;
    let next = 0;
    const worker = async () => {
      while (!quotaExceeded && next < todo.length) {
        const src = todo[next++];
        try {
          const en = await translateText(src);
          dict.set(src, en);
          cache[md5(src)] = en;
        } catch {
          failed++;
        }
        done++;
        if (done % 20 === 0 || done === todo.length) {
          console.log(`[en] 翻译进度 ${done}/${todo.length}（失败 ${failed}）`);
        }
        await sleep(120); // 轻微限速，别把免费额度打爆
      }
    };
    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    failed += todo.length - next;
    saveCache(cache);
    if (failed) console.log(`[en] ⚠️ ${failed} 条翻译失败，已保留中文原文`);
  } else if (todo.length) {
    console.log('[en] SKIP_TRANSLATE=1，未翻译的文案保留中文原文');
  }

  // 第二遍：写出 dist/en/
  rmSync(OUT_DIR, { recursive: true, force: true });
  const routes = new Set(pages.map((page) => page.zhPath));
  let written = 0;
  for (const p of pages) {
    const en = englishPage(p.html, p.zhPath, routes, dict, site.url);
    const target = join(OUT_DIR, relative(DIST, p.file));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, en);
    written++;
  }
  console.log(`[en] 已生成 ${written} 个英文页面 → dist/en/`);
}

// 接口失败时在上面逐条回退，文件读写或渲染出错则中止发布。
await main();
