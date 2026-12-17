/**
 * 写作台编辑器（轻量版）—— 原生 textarea + marked 实时预览。
 * 不引入 CodeMirror（那会 +800KB），写作台首屏 JS 控制在 ~40KB。
 * 输出 IIFE 挂 window.OiEditor。
 *
 * 对外 API（write.astro 依赖）：
 *   value (get/set) · insert(text) · wrap(before, after, placeholder)
 *   element · focus() · destroy()
 */
import { marked } from 'marked';

marked.setOptions({ gfm: true, breaks: true });

export function mount({ mountEl, previewEl, initial, onChange, onScroll }) {
  const ta = document.createElement('textarea');
  ta.className = 'oi-editor-textarea';
  ta.spellcheck = false;
  ta.value = initial || '';
  ta.setAttribute('aria-label', 'Markdown 编辑器');
  mountEl.appendChild(ta);

  function render(text) {
    if (previewEl) {
      try {
        previewEl.innerHTML = marked.parse(text || '');
      } catch {
        previewEl.textContent = text;
      }
    }
    if (onChange) onChange(text);
  }

  ta.addEventListener('input', () => render(ta.value));
  // Tab 插入两个空格（不切换焦点，写作时不打断思路）
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const s = ta.selectionStart;
      const en = ta.selectionEnd;
      ta.setRangeText('  ', s, en, 'end');
      render(ta.value);
    }
  });
  if (onScroll) ta.addEventListener('scroll', () => onScroll(ta), { passive: true });

  render(ta.value);

  return {
    get value() {
      return ta.value;
    },
    set value(v) {
      ta.value = v;
      render(v);
    },
    /** 编辑区 DOM（滚动同步 / 快捷键要用） */
    get element() {
      return ta;
    },
    /** 在光标处插入一段文本 */
    insert(text) {
      const s = ta.selectionStart;
      const en = ta.selectionEnd;
      ta.setRangeText(text, s, en, 'end');
      ta.focus();
      render(ta.value);
    },
    /** 用 before/after 包住选区；没有选区时插入占位符并选中它 */
    wrap(before, after = before, placeholder = '') {
      const s = ta.selectionStart;
      const en = ta.selectionEnd;
      const hadSel = en > s;
      const sel = ta.value.slice(s, en) || placeholder;
      ta.setRangeText(before + sel + after, s, en, 'end');
      if (!hadSel && placeholder) {
        ta.setSelectionRange(s + before.length, s + before.length + placeholder.length);
      }
      ta.focus();
      render(ta.value);
    },
    focus() {
      ta.focus();
    },
    destroy() {
      ta.remove();
    },
  };
}

window.OiEditor = { mount };
