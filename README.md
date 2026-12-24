# lnzfz’s blog

[个人博客](https://zfzblog.pages.dev)，使用 Astro 7、TypeScript 和 Tailwind CSS 4 构建，部署到 Cloudflare Pages。文章、动态和友链随仓库管理，站点由静态文件组成。

## 本地开发

推荐使用 Node.js 24，与 `.nvmrc` 和 GitHub Actions 一致。项目最低要求为 Node.js 22.23.4。

```sh
npm ci --include=dev
npm run dev
```

开发服务器默认地址为 `http://localhost:4321/`。修改文章、样式或写作台后可直接预览。英文页面及 Pagefind 索引在完整构建时生成，验证这两项请使用生产预览。

```sh
SKIP_TRANSLATE=1 npm run verify
npm run preview
```

这里的 `SKIP_TRANSLATE=1` 允许使用已有词典和缓存，禁止向翻译接口发送新文案。去掉它会启用在线翻译。构建产物在 `dist/`。

### 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm run check` | Astro 和 TypeScript 类型检查 |
| `npm test` | 使用 Node 测试文章处理、写作台导入导出、翻译和链接校验 |
| `npm run build` | 依次生成静态站点、分享图、英文页面和 Pagefind 索引 |
| `npm run check:links` | 根据 `dist/` 检查站内链接、页面锚点和 HTML 引用的资源 |
| `npm run check:rss` | 核对构建后的订阅源、文章页、分类和动态锚点 |
| `npm run verify` | 顺序执行类型检查、单元测试、生产构建、链接和 RSS 检查 |
| `npm run test:browser` | 为已有的 `dist/` 启动临时预览，使用 Chromium 测试搜索、换肤、语言切换和写作台 |
| `npm run shots` | 对已启动的本地站点截图，默认写入 `shots/` |

浏览器测试和截图需要先执行 `npx playwright install chromium`，也可用 `CHROMIUM_PATH` 指定本机浏览器。通过 `BASE_URL` 可指定已运行的站点。浏览器测试默认搜索“博客”，更换文章后可通过 `SEARCH_QUERY` 设置已有关键词。

从旧版本更新时无需再执行 `npm run editor` 或 `npm run generate`。写作台由 Astro 按页面打包，摘要和推荐在构建文章页时计算。

## 内容与配置

| 路径 | 职责 |
| --- | --- |
| [src/config/site.ts](src/config/site.ts) | 站点身份、域名、导航、分类、功能开关、Live2D 和评论 |
| [src/config/theme.ts](src/config/theme.ts) | 主题预设，支持 `shirone`、`sakura`、`snow` 和 `mono` |
| [src/content.config.ts](src/content.config.ts) | 使用 Zod 校验文章和友链 |
| [src/content/blog/](src/content/blog/) | Markdown 或 MDX 文章，可按子目录组织 |
| [src/content/about.md](src/content/about.md) | 关于页正文 |
| [src/data/](src/data/) | 动态、友链、英文界面词典和已有译文 |
| [src/pages/](src/pages/) | Astro 文件路由和 RSS |
| [src/layouts/BaseLayout.astro](src/layouts/BaseLayout.astro) | 全站布局、横幅、侧栏和页面元数据 |
| [src/components/](src/components/) 和 [src/styles/](src/styles/) | UI 组件和全局样式 |
| [src/editor/](src/editor/) | 写作台表单、草稿、Markdown 预览和文件处理 |
| [src/lib/](src/lib/) | 文章筛选、阅读时间、推荐、搜索、Markdown 插件等 |
| [scripts/](scripts/) 和 [tests/](tests/) | 构建后处理、回归测试和开发辅助工具 |

文章至少需要标题和发布日期。以下示例可保存为 `src/content/blog/example.md`。

```md
---
title: 第一篇算法笔记
pubDate: 2026-12-01
category: OI
tags: [算法, 数据结构]
draft: true
---

## 正文

支持 KaTeX 数学公式与 Shiki 代码高亮。
```

- 发布前将 `draft` 改为 `false`。草稿不会生成文章页，也不会出现在列表、RSS、搜索和推荐中。公开仓库中的源文件仍可被读取。
- `/write/` 用本机浏览器保存草稿，通过 Marked 和 DOMPurify 预览 Markdown，导出时保留原始正文。自定义容器、注音、交互答题等扩展语法请在 Astro 页面验证。
- `/admin/` 使用 Sveltia CMS 管理 GitHub 上的内容，仓库、分支和 OAuth 代理配置在 [public/admin/config.yml](public/admin/config.yml)。
- 文章摘要按词频与句子位置抽取，相关推荐按 TF-IDF 余弦相似度排序并用标签补足。两者均在本地计算。评论使用 Giscus。

## RSS 订阅

在[订阅页](https://zfzblog.pages.dev/rss/)复制需要的地址，粘贴到阅读器的“添加订阅”中。中文和英文页面共用中文订阅源。

| 订阅地址 | 内容 |
| --- | --- |
| [`/rss.xml`](https://zfzblog.pages.dev/rss.xml) | 全部文章摘要，兼容已有订阅 |
| [`/rss/full.xml`](https://zfzblog.pages.dev/rss/full.xml) | 文章全文，保留代码、图片和绝对链接，数学公式使用 TeX |
| [`/rss/moments.xml`](https://zfzblog.pages.dev/rss/moments.xml) | 独立的动态时间线，链接定位到对应动态 |
| `/rss/oi.xml`、`/rss/ai.xml`、`/rss/engineering.xml`、`/rss/essays.xml`、`/rss/contests.xml` | OI、AI、工程、随笔、比赛的文章摘要，空分类也可订阅 |

正常发布文章后，Astro 会重新生成 XML。摘要优先使用 `description`，缺失时按站点摘要设置自动提取。含密码、加密区块或隐藏文字的文章只提供公开元数据和原文链接，请勿在标题、简介或标签中写入私密信息。修订时更新 `updatedDate`，保持文件路径和 `pubDate` 不变，阅读器可通过原文地址识别同一篇文章。

订阅地址集中在 [src/lib/feeds.ts](src/lib/feeds.ts)，生成逻辑在 [src/lib/rss.ts](src/lib/rss.ts)。新增分类时为其分配一个稳定的英文路径。`features.rss` 控制导航入口和自动发现，关闭后已发布的地址仍可访问。`features.moments` 同时控制动态源。使用 `SKIP_TRANSLATE=1 npm run verify` 检查构建结果，使用 `npm run test:browser` 检查订阅页操作。

## 构建与发布

[GitHub Actions](.github/workflows/deploy.yml) 对提交到 `main` 的变更和目标为 `main` 的拉取请求执行 `npm run verify`。拉取请求跳过在线翻译和部署。仅在 `main` 上推送或手动运行工作流且验证成功后，才发布到 Cloudflare Pages 项目 `zfzblog`。仓库需要配置 `CLOUDFLARE_ACCOUNT_ID` 和 `CLOUDFLARE_API_TOKEN` 两个 Actions secrets。

切换域名后同步更新 `src/config/site.ts`、`public/robots.txt`、CMS 配置和 OAuth 回调。可选的 Netlify 静态构建配置在 [netlify.toml](netlify.toml)。

| 环境变量 | 作用 |
| --- | --- |
| `SKIP_TRANSLATE=1` | 仅用本地译文，仍生成 `/en/`，缺失的内容保留中文 |
| `TRANSLATE_CONCURRENCY` | 在线翻译并发数，默认 3 |
| `SKIP_SUMMARIES=1` | 隐藏文章摘要 |
| `SKIP_SIMILARITIES=1` | 仅按标签推荐文章 |
| `OG_FONT_PATH` | 指定生成分享图的单文件中文字体，支持 TTF 或 OTF |
| `OG_SKIP=1` | 使用已有分享图或默认图 |

构建时 `scripts/translate-en.mjs` 会将本地词典和缓存未覆盖的公开页面文案发送给 MyMemory。成功的译文缓存在 `src/data/cache/`，该目录不提交。界面译文可在 [i18n-ui-en.json](src/data/i18n-ui-en.json) 中修订。

分享图根据已生成文章的元数据写入 `dist/og/`。如无可用字体，优先复用 `public/og/` 中已有图片。可在构建后执行 `npm run og -- --slug welcome` 单独重新生成。

## Live2D

看板娘使用 PixiJS 8 和 Cubism 4，按需加载。模型和 Cubism Core 位于本地 `public/models/`，该目录不提交。部署工作流尝试下载配置的资源，缺少运行时或模型时会显示静态立绘。放置说明见 [scripts/setup-live2d.sh](scripts/setup-live2d.sh)。

大肥鱼（DeepSeek-chan）原画及拆分为神宫凉子，Live2D 建模为霓虹猫_NeonNeko。允许个人直播、视频创作及收益。禁止二次销售和擅自重新分发模型文件。Cubism Core 为 Live2D Inc. 专有软件。
