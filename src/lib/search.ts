interface SearchResult {
  url: string;
  excerpt: string;
  meta: {
    title?: string;
    description?: string;
    tags?: string[];
    category?: string;
    date?: string;
  };
}

interface Pagefind {
  init(): Promise<void>;
  search(query: string): Promise<{ results: { data(): Promise<SearchResult> }[] }>;
}

// Pagefind 在构建后才存在。弹窗和搜索页共用加载中的 Promise，失败后允许重试。
let loading: Promise<Pagefind> | undefined;
export function loadSearch() {
  const url = '/pagefind/pagefind.js';
  return loading ??= import(/* @vite-ignore */ url).then(async (mod) => {
    const index: Pagefind = mod.default ?? mod;
    await index.init();
    return index;
  }).catch((error) => {
    loading = undefined;
    throw error;
  });
}

function span(className: string, text: string) {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
}

function resultLink({ url, meta, excerpt }: SearchResult, dialog: boolean) {
  const link = document.createElement('a');
  link.href = url;
  link.className = dialog ? 'sr-item' : 'sp-item';
  const prefix = dialog ? 'sr-' : 'sp-item-';
  link.append(span(prefix + 'title', meta.title || excerpt.replace(/<\/?mark>/g, '')));
  if (meta.description) link.append(span(dialog ? 'sr-desc' : 'sp-item-excerpt', meta.description));
  const info = span(prefix + 'meta', '');
  if (meta.category) info.append(span(prefix + 'tag', meta.category));
  if (meta.date) info.append(span('', meta.date));
  if (Array.isArray(meta.tags)) {
    for (const tag of meta.tags.slice(0, 3)) info.append(span(prefix + 'tag', tag));
  }
  link.append(info);
  return link;
}

/** 输入清空或关闭弹窗时让旧请求失效，避免慢查询覆盖新结果。 */
export function bindSearch(input: HTMLInputElement, output: HTMLElement, dialog = false) {
  const initial = Array.from(output.childNodes);
  let timer = 0;
  let revision = 0;
  function hint(text: string) {
    const message = document.createElement('p');
    message.className = dialog ? 'sr-empty' : 'sp-hint';
    message.textContent = text;
    output.replaceChildren(message);
  }
  function reset() {
    revision++;
    clearTimeout(timer);
    output.replaceChildren(...initial);
  }
  input.addEventListener('input', () => {
    const query = input.value.trim();
    if (!query) return reset();
    const current = ++revision;
    clearTimeout(timer);
    timer = window.setTimeout(async () => {
      try {
        const index = await loadSearch();
        const { results } = await index.search(query);
        const items = await Promise.all(results.slice(0, dialog ? 20 : 30).map((r) => r.data()));
        if (current !== revision) return;
        if (!items.length) {
          hint(document.documentElement.lang === 'en' ? 'No results found.' : '没有找到相关内容，换个关键词试试？');
          return;
        }
        output.replaceChildren(...items.map((item) => resultLink(item, dialog)));
      } catch (error) {
        if (current !== revision) return;
        console.warn('[search] 搜索失败', error);
        hint(document.documentElement.lang === 'en' ? 'Search index unavailable.' : '搜索索引不可用，请在完整构建后重试。');
      }
    }, 220);
  });
  return reset;
}
