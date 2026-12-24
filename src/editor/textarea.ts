import DOMPurify from 'dompurify';
import { marked } from 'marked';

export function renderPreview(markdown: string, preview: HTMLElement) {
  try {
    const html = marked.parse(markdown, { gfm: true, breaks: true, async: false });
    // 拖入的文件也能包含 HTML。只清理预览，不改动导出内容。
    preview.innerHTML = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
      FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea'],
      FORBID_ATTR: ['style', 'id', 'name'],
      ALLOW_DATA_ATTR: false,
    });
  } catch {
    preview.textContent = markdown;
  }
}

export function bindTools(ta: HTMLTextAreaElement) {
  function insert(text: string, selection?: [number, number]) {
    ta.setRangeText(text, ta.selectionStart, ta.selectionEnd, 'end');
    if (selection) ta.setSelectionRange(...selection);
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function wrap(before: string, after: string, placeholder: string) {
    const start = ta.selectionStart;
    const selected = ta.value.slice(start, ta.selectionEnd);
    const first = start + before.length;
    insert(before + (selected || placeholder) + after,
      selected ? undefined : [first, first + placeholder.length]);
  }

  const tools: Record<string, () => void> = {
    bold: () => wrap('**', '**', '粗体'),
    italic: () => wrap('_', '_', '斜体'),
    code: () => wrap('`', '`', '代码'),
    link: () => wrap('[', '](https://)', '链接文字'),
    h2: () => insert('\n## 小标题\n'),
    quote: () => insert('\n> 引用\n'),
    list: () => insert('\n- 列表项\n'),
    codeblock: () => insert('\n```cpp\n// 代码\n```\n'),
    table: () => insert('\n| 列 | 列 |\n| --- | --- |\n| 值 | 值 |\n'),
    hr: () => insert('\n---\n'),
  };
  document.querySelectorAll<HTMLButtonElement>('.wp-toolbar [data-tool]').forEach((button) => {
    button.addEventListener('click', () => tools[button.dataset.tool!]?.());
  });
  ta.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    const mod = event.metaKey || event.ctrlKey;
    if (key === 'tab' && !event.shiftKey && !mod && !event.altKey) {
      event.preventDefault();
      insert('  ');
    } else if (mod && (key === 'b' || key === 'i')) {
      event.preventDefault();
      tools[key === 'b' ? 'bold' : 'italic']();
    }
  });
}

/** 两栏按照可滚动距离同步，避免来回触发滚动事件。 */
export function syncScroll(editor: HTMLElement, preview: HTMLElement) {
  let syncing = false;
  function sync(from: HTMLElement, to: HTMLElement) {
    const maxFrom = from.scrollHeight - from.clientHeight;
    const maxTo = to.scrollHeight - to.clientHeight;
    if (syncing || maxFrom <= 0 || maxTo <= 0) return;
    syncing = true;
    to.scrollTop = (from.scrollTop / maxFrom) * maxTo;
    requestAnimationFrame(() => { syncing = false; });
  }
  editor.addEventListener('scroll', () => sync(editor, preview), { passive: true });
  preview.addEventListener('scroll', () => sync(preview, editor), { passive: true });
}
