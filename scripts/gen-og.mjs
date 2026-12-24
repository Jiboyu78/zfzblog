// 从实际生成的文章页读取元数据，避免重复解析 YAML 或自行猜测文章 ID。
// npm run og [-- --slug xxx]，需要先运行 astro build。
import { copyFileSync, readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { parse } from 'parse5';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';
import { site } from '../src/config/site.ts';
import { attribute, walk } from './lib/html.mjs';

const CONTENT_DIR = './dist/blog';
const OUT_DIR = './dist/og';
const SITE_NAME = site.title;
const SITE_SUB = site.subtitle;

mkdirSync(OUT_DIR, { recursive: true });

// ── 字体加载 ────────────────────────────────────────────────
// 只认「单文件」+「含中文字形」的字体：Arial.ttf 之类没有中文，
// 用它渲染中文标题会得到一排豆腐块，比沿用已提交的图片更糟，故跳过。
const CJK_HINT = /(unicode|noto[-_]?sans[-_]?cjk|source[-_]?han|cjk|wqy|songti|pingfang|wqy|hei)/i;

function loadFonts() {
  // 注意：Satori 不支持 .ttc（TrueType Collection），必须是单个 .ttf / .otf
  const candidates = process.env.OG_FONT_PATH
    ? [process.env.OG_FONT_PATH]
    : [
        // macOS：Arial Unicode 是单个 TTF 且含中日韩字形
        '/System/Library/Fonts/Supplemental/Arial Unicode.ttf',
        '/System/Library/Fonts/Supplemental/Songti.ttc',
        // Linux 常见（Debian/Ubuntu 的 fonts-noto-cjk 只提供 .ttc，故不列）
        '/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf',
        '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc',
        '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
      ];
  const found = candidates.filter((p) => existsSync(p) && !p.toLowerCase().endsWith('.ttc'));
  const hasCJK = process.env.OG_FONT_PATH ? true : found.some((p) => CJK_HINT.test(p));
  if (!found.length || !hasCJK) {
    return { fonts: [], hasCJK: false, found };
  }
  const fonts = found.map((path) => ({
    name: 'main',
    data: readFileSync(path),
    weight: 400,
    style: 'normal',
  }));
  console.log(`[og] 使用字体：${found.join(', ')}`);
  return { fonts, hasCJK, found };
}

const fonts = process.env.OG_SKIP === '1' ? [] : loadFonts().fonts;
if (!fonts.length) console.log('[og] 跳过渲染，优先复用 public/og，缺图时使用默认图');

function postMeta(file) {
  const meta = new Map();
  walk(parse(readFileSync(file, 'utf8')), (node) => {
    if (node.tagName === 'body') return false;
    if (node.tagName === 'meta') {
      const property = attribute(node, 'property')?.value;
      if (property) meta.set(property, attribute(node, 'content')?.value);
    }
  });
  return meta;
}

const slugOnly = process.argv.includes('--slug')
  ? process.argv[process.argv.indexOf('--slug') + 1]
  : null;

const files = readdirSync(CONTENT_DIR, { recursive: true })
  .filter((file) => file.endsWith(sep + 'index.html'));

const CATEGORY_COLOR = {
  OI: '#38bdf8',
  AI: '#a855f7',
  工程: '#0ea5e9',
  随笔: '#f59e0b',
  比赛: '#f43f5e',
};

let count = 0;
for (const file of files) {
  const slug = dirname(file).split(sep).join('/');
  if (slugOnly && slug !== slugOnly) continue;
  const output = join(OUT_DIR, slug + '.png');
  mkdirSync(dirname(output), { recursive: true });
  // 即使未安装字体或单篇渲染失败，站内分享链接也应指向有效的图片。
  if (!existsSync(output)) copyFileSync(join(OUT_DIR, 'default.png'), output);
  if (!fonts.length) continue;

  const meta = postMeta(join(CONTENT_DIR, file));
  const title = meta.get('og:title') || '未命名文章';
  const description = meta.get('og:description') || '';
  const category = meta.get('article:section') || '随笔';
  const accent = CATEGORY_COLOR[category] || '#38bdf8';
  const date = meta.get('article:published_time');
  const dateStr = date
    ? new Date(date).toLocaleDateString('zh-CN', {
        year: 'numeric', month: 'long', day: 'numeric', timeZone: site.timezone,
      })
    : '';

  // 按视觉长度自适应字号：中文按 1 个字宽 ≈ 1 个英文字母宽
  const visualLen = [...title].reduce((n, ch) => n + (/[一-龥　-〿＀-￯]/.test(ch) ? 1 : 0.55), 0);
  const titleSize = visualLen > 44 ? 46 : visualLen > 34 ? 54 : visualLen > 26 ? 62 : 68;
  // 超长标题截断
  const shortTitle = visualLen > 46 ? [...title].slice(0, 30).join('') + '…' : title;
  const shortDesc = description.length > 78 ? description.slice(0, 78) + '…' : description;

  const element = {
    type: 'div',
    props: {
      style: {
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '72px 80px',
        background: 'linear-gradient(135deg, #0b1220 0%, #122339 55%, #1b1533 100%)',
        fontFamily: 'main',
        position: 'relative',
      },
      children: [
        // 顶部：站点标识 + 分类
        {
          type: 'div',
          props: {
            style: { display: 'flex', alignItems: 'center', gap: '18px', fontSize: '28px' },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    width: '52px', height: '52px', borderRadius: '14px',
                    background: accent, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#0b1220', fontSize: '32px', fontWeight: 700,
                  },
                  children: site.alternate[0].toUpperCase(),
                },
              },
              {
                type: 'div',
                props: {
                  style: { display: 'flex', flexDirection: 'column' },
                  children: [
                    { type: 'div', props: { style: { fontSize: '30px', color: '#e2e8f0', fontWeight: 700 }, children: SITE_NAME } },
                    { type: 'div', props: { style: { fontSize: '20px', color: '#64748b' }, children: SITE_SUB } },
                  ],
                },
              },
              {
                type: 'div',
                props: {
                  style: {
                    marginLeft: 'auto', padding: '10px 26px', borderRadius: '999px',
                    background: accent + '22', border: `2px solid ${accent}66`,
                    color: accent, fontSize: '24px', fontWeight: 600,
                  },
                  children: category,
                },
              },
            ],
          },
        },
        // 中部：标题 + 摘要
        {
          type: 'div',
          props: {
            style: { display: 'flex', flexDirection: 'column', gap: '24px' },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    fontSize: `${titleSize}px`,
                    fontWeight: 800, color: '#f1f5f9', lineHeight: 1.25, letterSpacing: '-0.02em',
                    // 关键：限制宽度，防止长标题溢出画布
                    width: 1040,
                    display: 'flex',
                  },
                  children: shortTitle,
                },
              },
              ...(description
                ? [{
                    type: 'div',
                    props: {
                      style: {
                        fontSize: '26px', color: '#94a3b8', lineHeight: 1.6,
                        width: 1000, display: 'flex',
                      },
                      children: shortDesc,
                    },
                  }]
                : []),
            ],
          },
        },
        // 底部：日期 + 装饰
        {
          type: 'div',
          props: {
            style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
            children: [
              { type: 'div', props: { style: { fontSize: '24px', color: '#64748b' }, children: dateStr } },
              {
                type: 'div',
                props: {
                  style: { width: '280px', height: '8px', borderRadius: '999px', background: '#1e293b' },
                  children: [
                    {
                      type: 'div',
                      props: {
                        style: {
                          width: '120px', height: '8px', borderRadius: '999px',
                          background: `linear-gradient(90deg, ${accent}, #a855f7)`,
                        },
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      ],
    },
  };

  try {
    const svg = await satori(element, { width: 1200, height: 630, fonts });
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
    writeFileSync(output, png);
    console.log(`✓ ${slug}.png`);
    count++;
  } catch (e) {
    console.warn(`✗ ${slug}: ${e.message}`);
  }
}

console.log(`\n生成完成：${count} 张 OG 图 → ${OUT_DIR}`);

// ── 站点默认 OG 图（首页 / 列表页共用）────────────────────
if (!slugOnly && fonts.length) {
  const siteEl = {
    type: 'div',
    props: {
      style: {
        width: '100%', height: '100%', display: 'flex', flexDirection: 'column',
        justifyContent: 'center', padding: '80px',
        background: 'linear-gradient(135deg, #0b1220 0%, #122339 55%, #1b1533 100%)',
        fontFamily: 'main',
      },
      children: [
        { type: 'div', props: { style: { fontSize: '30px', color: '#38bdf8', fontWeight: 600, marginBottom: '24px' }, children: SITE_SUB } },
        { type: 'div', props: { style: { fontSize: '84px', fontWeight: 800, color: '#f1f5f9', lineHeight: 1.2, letterSpacing: '-0.02em' }, children: SITE_NAME } },
        { type: 'div', props: { style: { fontSize: '30px', color: '#94a3b8', marginTop: '28px', width: '960px', display: 'flex', lineHeight: 1.6 }, children: site.bio } },
        {
          type: 'div',
          props: { style: { display: 'flex', gap: '12px', marginTop: '44px' } },
          children: site.keywords.slice(0, 3).map((t) => ({
            type: 'div',
            props: { style: { padding: '12px 28px', borderRadius: '999px', background: '#1e293b', border: '2px solid #334155', color: '#cbd5e1', fontSize: '24px' }, children: t },
          })),
        },
      ],
    },
  };
  try {
    const svg = await satori(siteEl, { width: 1200, height: 630, fonts });
    writeFileSync(join(OUT_DIR, 'default.png'), new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng());
    console.log('✓ default.png');
  } catch (e) {
    console.warn(`✗ default.png: ${e.message}`);
  }
}
