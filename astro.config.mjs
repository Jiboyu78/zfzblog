// @ts-check
import { defineConfig } from 'astro/config';
import { features, site } from './src/config/site.ts';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import remarkDirective from 'remark-directive';
import { remarkShoka, shokaHandler } from './src/lib/markdown/remark-shoka.ts';
import { remarkEncrypted } from './src/lib/markdown/remark-encrypted.ts';
import { rehypeEncrypted } from './src/lib/markdown/rehype-encrypted.ts';
import { remarkRuby } from './src/lib/markdown/remark-ruby.ts';
import { remarkSpoiler } from './src/lib/markdown/remark-spoiler.ts';
import { remarkInlineEffects } from './src/lib/markdown/remark-inline-effects.ts';
import { remarkQuiz } from './src/lib/markdown/remark-quiz.ts';
import { resolveModels } from './src/lib/live2d.ts';

const LIVE2D_ENABLED = resolveModels().length > 0;
if (features.live2d && !LIVE2D_ENABLED) {
  console.log('[live2d] 未检测到 Cubism Core 或模型，将使用静态立绘。放置说明见 scripts/setup-live2d.sh');
}

// https://astro.build/config
export default defineConfig({
  // canonical / OG / sitemap / RSS 共用站点地址。
  site: site.url,
  // 中文站优先编码 UTF-8，构建时压缩 HTML
  compressHTML: true,
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !page.includes('/admin') && !page.includes('/write'),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
    define: {
      // 编译期常量：false 时 Pixi 相关代码会被完全 tree-shake
      __LIVE2D_ENABLED__: JSON.stringify(LIVE2D_ENABLED),
    },
  },
  build: {
    format: 'directory',
    inlineStylesheets: 'auto',
  },
  markdown: {
    // Astro 7 默认使用 Sütterlin 处理器；要启用 remark/rehype 插件
    // （如 KaTeX 公式渲染），必须显式切回 unified。
    // Astro 7：所有 remark/rehype 插件与 remarkRehype 都必须传进 unified({...})
    // 处理器：unified({ remarkPlugins, rehypePlugins, remarkRehype })
    // 顺序至关重要（见 docs/模板开发说明.md R4.2）：
    // directive 最先（容器语法依赖）→ math 在 ruby/effects 之前（保护 $x^2$）→ 加密块最后
    processor: unified({
      remarkPlugins: [
        remarkDirective,      // 1. directive 必须最先（容器语法依赖它）
        remarkMath,           // 2. 数学必须在 ruby/effects 之前
        remarkRuby,           // 3. {文字^注音}
        remarkSpoiler,        // 4. !!隐藏!!
        remarkInlineEffects,  // 5. ++下划线++ ==高亮== ~下标~ ^上标^
        remarkQuiz,           // 6. ```quiz 答题块
        remarkShoka,          // 7. :::tip 等容器（标记 + 紧凑展开）
        remarkEncrypted,      // 8. :::encrypted（标记）
      ],
      rehypePlugins: [
        rehypeKatex,
        rehypeEncrypted,      // 加密块必须最后（加密的是已渲染完毕的 HTML）
      ],
      remarkRehype: {
        // Shoka 容器依赖 remark-directive 的 containerDirective 节点，
        // 需要自定义 handler 转成 hast（正文递归渲染）。
        handlers: { containerDirective: shokaHandler },
      },
    }),
    shikiConfig: {
      theme: 'github-dark-default',
      wrap: true,
    },
  },
});
