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
 *           也照样产出 /en/ 页面，只是里面还是中文 —— 构建永远不会因为翻译而失败。
 *
 * 用法：
 *   node scripts/translate-en.mjs            # 翻译并写入 dist/en/
 *   SKIP_TRANSLATE=1 node scripts/translate-en.mjs   # 只复制，不请求接口
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '../../');
const DIST = join(ROOT, 'dist');
const OUT_DIR = join(DIST, 'en');
const CACHE_FILE = join(ROOT, 'src/data/cache/translations-en.json');
const BASE_TRANSLATIONS = join(ROOT, 'src/data/translations-en.json');
const UI_DICT_FILE = join(ROOT, 'src/data/i18n-ui-en.json');

const SKIP = process.env.SKIP_TRANSLATE === '1';
const CONCURRENCY = Number(process.env.TRANSLATE_CONCURRENCY || 3);
/** MyMemory 单次查询上限 500 字节，按 420 字符切句更稳妥 */
const CHUNK_LIMIT = 420;

const SITE = (() => {
  try {
    return /url:\s*'([^']+)'/.exec(readFileSync(join(ROOT, 'src/config/site.ts'), 'utf8'))?.[1] ?? '';
  } catch {
    return '';
  }
})();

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

async function callApi(text) {
  const url =
    'https://api.mymemory.translated.net/get?q=' +
    encodeURIComponent(text) +
    '&langpair=zh-CN|en';
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'oiblog-translate/1.0' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.status === 429) throw new Error('rate limited');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const out = data?.responseData?.translatedText;
      // 配额用尽时它会把警告塞进译文里
      if (!out || /MYMEMORY WARNING/i.test(out)) throw new Error('empty / quota');
      return out.trim();
    } catch (err) {
      if (attempt === 2) throw err;
      await sleep(600 * (attempt + 1));
    }
  }
}

/** 长文本按句切块（句末标点留在前一句里），再逐块翻译后拼回去 */
function splitChunks(text) {
  if (text.length <= CHUNK_LIMIT) return [text];
  const sentences = text.split(/(?<=[。！？；.!?;])\s*|\n+/).filter(Boolean);
  const chunks = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && (cur + s).length > CHUNK_LIMIT) {
      chunks.push(cur);
      cur = s;
    } else {
      cur += s;
    }
  }
  if (cur) chunks.push(cur);
  // 极端情况：单句超长，硬切
  const hard = new RegExp('[\\s\\S]{1,' + CHUNK_LIMIT + '}', 'g');
  return chunks.flatMap((c) => (c.length <= CHUNK_LIMIT ? [c] : c.match(hard) ?? [c]));
}

async function translateText(text) {
  const parts = splitChunks(text);
  const out = [];
  for (const p of parts) {
    out.push(await callApi(p));
  }
  return out.join(' ');
}

/* ───────────────────────── HTML 文本抽取 ───────────────────────── */
const CJK = /[\u3000-\u303f\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;
/** 这些标签里的内容不翻译：代码、公式、脚本、矢量图 */
const SKIP_TAGS = new Set([
  'script',
  'style',
  'pre',
  'code',
  'kbd',
  'samp',
  'var',
  'textarea',
  'svg',
  'math',
  'noscript',
  'template',
]);
const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);
/** 需要翻译的属性 */
const TEXT_ATTRS = /(\s(?:title|aria-label|alt|placeholder))="([^"]*)"/g;

const decodeEntities = (s) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
const encodeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const encodeAttr = (s) => encodeText(s).replace(/"/g, '&quot;');

/**
 * 遍历 HTML：把「标签之间的文本」和「白名单属性值」收集进 collect()，
 * 再用 apply() 把译文写回去。跳过 pre/code/katex/data-no-translate 等区域。
 */
function walk(html, onText, onAttr) {
  const TAG_RE = /<[^>]*>/g;
  let out = '';
  let last = 0;
  const stack = [];
  let skipDepth = 0;
  let noTDepth = 0;
  let m;

  while ((m = TAG_RE.exec(html))) {
    const tag = m[0];
    const text = html.slice(last, m.index);
    last = TAG_RE.lastIndex;
    const frozen = skipDepth > 0 || noTDepth > 0;
    out += frozen ? text : onText(text);

    if (tag.startsWith('<!') || tag.startsWith('<?')) {
      out += tag;
      continue;
    }
    const nameM = /^<\/?([a-zA-Z][\w:-]*)/.exec(tag);
    const name = nameM ? nameM[1].toLowerCase() : '';
    const isClose = tag[1] === '/';
    const isSelf = tag.endsWith('/>') || VOID_TAGS.has(name);

    if (isClose) {
      // 弹到最近的同名标签，兼容未闭合的 HTML
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].name === name) {
          for (let j = stack.length - 1; j >= i; j--) {
            if (stack[j].skip) skipDepth--;
            if (stack[j].noT) noTDepth--;
          }
          stack.length = i;
          break;
        }
      }
      out += tag;
      continue;
    }

    const skip = SKIP_TAGS.has(name) || /\bclass="[^"]*\bkatex\b/.test(tag);
    const noT = /\bdata-no-translate\b/.test(tag);
    if (!isSelf) {
      stack.push({ name, skip, noT });
      if (skip) skipDepth++;
      if (noT) noTDepth++;
    }
    out += frozen || skip || noT ? tag : onAttr(tag, name);
  }
  out += html.slice(last);
  return out;
}

/** 收集：返回需要翻译的字符串集合 */
function collectStrings(html, sink) {
  walk(
    html,
    (text) => {
      const core = text.trim();
      if (core && CJK.test(core)) {
        sink.add(decodeEntities(core));
        // 「#标签」整体送去翻译基本是乱码，额外登记不带 # 的本体，运行时再拼回去
        if (core.startsWith('#')) sink.add(decodeEntities(core.slice(1)));
      }
      return text;
    },
    (tag, name) => {
      let t = tag.replace(TEXT_ATTRS, (mm, attr, val) => {
        const v = decodeEntities(val);
        if (CJK.test(v)) sink.add(v);
        return mm;
      });
      if (name === 'meta') {
        t = t.replace(/\scontent="([^"]*)"/, (mm, val) => {
          const v = decodeEntities(val);
          if (CJK.test(v) && /name="description"|property="og:(title|description)"|name="twitter:(title|description)"/.test(t)) {
            sink.add(v);
          }
          return mm;
        });
      }
      return t;
    }
  );
}

/** 应用：把译文写回 HTML */
function applyTranslations(html, dict) {
  const t = (src) => {
    // 「#标签」始终拆成「# + 本体」再拼回去，避免整体送翻译时出的乱码
    if (src.startsWith('#')) return '#' + t(src.slice(1));
    return dict.get(src) ?? src;
  };
  return walk(
    html,
    (text) => {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(text);
      const core = m[2];
      if (!core || !CJK.test(core)) return text;
      return m[1] + encodeText(t(decodeEntities(core))) + m[3];
    },
    (tag, name) => {
      let out = tag.replace(TEXT_ATTRS, (mm, attr, val) => {
        const v = decodeEntities(val);
        return CJK.test(v) ? `${attr}="${encodeAttr(t(v))}"` : mm;
      });
      if (name === 'meta') {
        out = out.replace(/\scontent="([^"]*)"/, (mm, val) => {
          const v = decodeEntities(val);
          if (CJK.test(v) && /name="description"|property="og:(title|description)"|name="twitter:(title|description)"/.test(out)) {
            return ` content="${encodeAttr(t(v))}"`;
          }
          return mm;
        });
      }
      return out;
    }
  );
}

/* ───────────────────────── 英文页面的链接 / 头部改写 ───────────────────────── */
/** 这些前缀是资源文件，不是页面，不加 /en */
const ASSET_PREFIX = /^\/(img|fonts|_astro|models|og|pagefind|admin|editor)\//;

function toEnglishPage(html, zhPath) {
  const enPath = '/en' + zhPath;

  // 站内页面链接 → 英文版对应地址（资源、锚点、已是 /en 的不动）
  html = html.replace(/\bhref="(\/[^"#?]*)([?#][^"]*)?"/g, (mm, path, tail = '') => {
    if (ASSET_PREFIX.test(path)) return mm;
    if (path === '/en' || path.startsWith('/en/')) return mm;
    if (/\.(xml|json|txt|png|jpe?g|svg|webp|css|js|ico)$/i.test(path)) return mm;
    return `href="/en${path}${tail}"`;
  });

  // 语言切换按钮：指向中文版，文案换成「中文」
  // （必须放在链接改写之后，否则刚改好的中文地址又会被加上 /en）
  html = html.replace(
    /(<a\b[^>]*id="lang-toggle"[^>]*>)([\s\S]*?)(<\/a>)/,
    (_m, open, _inner, close) =>
      open
        .replace(/href="[^"]*"/, `href="${zhPath}"`)
        .replace(/title="[^"]*"/, 'title="切换到中文版"')
        .replace(/aria-label="[^"]*"/, 'aria-label="Switch to Chinese"') +
      '中文' +
      close
  );

  // <html lang> + 不让 Pagefind 把英文页当中文索引
  html = html.replace(/<html\b([^>]*)>/, (mm, attrs) => {
    const a = attrs
      .replace(/\blang="[^"]*"/, 'lang="en"')
      .replace(/\bdata-pagefind-noindex\b/g, '')
      .trim();
    return `<html ${a} data-pagefind-noindex>`;
  });

  // canonical 指向英文版自己 + 互指 hreflang
  if (SITE) {
    html = html.replace(
      /<link rel="canonical" href="[^"]*"/,
      `<link rel="canonical" href="${SITE}${enPath}"`
    );
    html = html.replace(
      '</head>',
      `<link rel="alternate" hreflang="en" href="${SITE}${enPath}">` +
        `<link rel="alternate" hreflang="zh-CN" href="${SITE}${zhPath}">` +
        '</head>'
    );
  }
  return html;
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
  const rel = relative(DIST, file).split(sep).join('/');
  if (rel === 'index.html') return '/';
  if (rel.endsWith('/index.html')) return '/' + rel.slice(0, -'index.html'.length);
  return '/' + rel;
}

async function main() {
  if (!existsSync(DIST)) {
    console.log('[en] 没有 dist/，先跑 astro build');
    return;
  }

  const files = listHtml(DIST).filter((f) => {
    const p = urlPathOf(f);
    // 写作室 / 后台 / 搜索结果页没有英文版
    return !p.startsWith('/write') && !p.startsWith('/admin');
  });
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
    const queue = [...todo];
    const worker = async () => {
      while (queue.length) {
        const src = queue.shift();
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
    await Promise.all(Array.from({ length: Math.max(1, CONCURRENCY) }, worker));
    saveCache(cache);
    if (failed) console.log(`[en] ⚠️ ${failed} 条翻译失败，已保留中文原文`);
  } else if (todo.length) {
    console.log('[en] SKIP_TRANSLATE=1，未翻译的文案保留中文原文');
  }

  // 第二遍：写出 dist/en/
  rmSync(OUT_DIR, { recursive: true, force: true });
  let written = 0;
  for (const p of pages) {
    const en = toEnglishPage(applyTranslations(p.html, dict), p.zhPath);
    const target = join(OUT_DIR, relative(DIST, p.file));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, en);
    written++;
  }
  console.log(`[en] 已生成 ${written} 个英文页面 → dist/en/`);
}

main().catch((err) => {
  console.error('[en] 生成英文版失败（不影响主站）：', err);
  process.exitCode = 0;
});
