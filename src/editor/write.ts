import { buildMarkdown, parseTags, readMarkdown, type EditorDoc } from './markdown';
import { bindTools, renderPreview, syncScroll } from './textarea';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;

const title = $<HTMLInputElement>('#f-title');
const desc = $<HTMLTextAreaElement>('#f-desc');
const tags = $<HTMLInputElement>('#f-tags');
const cover = $<HTMLInputElement>('#f-cover');
const category = $<HTMLSelectElement>('#f-category');
const aiTag = $<HTMLSelectElement>('#f-ai');
const date = $<HTMLInputElement>('#f-date');
const featured = $<HTMLInputElement>('#f-featured');
const draft = $<HTMLInputElement>('#f-draft');

const previewBody = $('#preview-area');
const pvTitle = $('#pv-title');
const pvMeta = $('#pv-meta');
const pvDesc = $('#pv-desc');
const pvEmpty = $('#pv-empty');
const pvScroll = $('#pv-scroll');
const pvMode = $('#pv-mode');
const count = $('#md-count');
const statusEl = $('#wp-status');
const body = $<HTMLTextAreaElement>('#f-body');
const grid = $('#wp-grid');

const DRAFT_KEY = 'editor:draft:current';
let extra: EditorDoc['extra'];
function today() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

function setStatus(text: string, saved = false) {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.classList.toggle('is-saved', saved);
}

/** 预览区顶部的元信息行（标题 / 日期 / 分类 / 标签） */
function renderMeta() {
  pvTitle.textContent = title.value.trim() || '预览标题';
  const bits: string[] = [];
  if (date.value) bits.push(date.value);
  if (category.value) bits.push(category.value);
  const tg = parseTags(tags.value);
  if (tg.length) bits.push(tg.map((t) => `#${t}`).join(' '));
  if (draft.checked) bits.push('草稿');
  if (featured.checked) bits.push('精选');
  pvMeta.textContent = bits.join(' · ');
  pvMeta.hidden = bits.length === 0;
  const d = desc.value.trim();
  pvDesc.textContent = d;
  pvDesc.hidden = !d;
}

function updateBody() {
  renderPreview(body.value, previewBody);
  const text = body.value;
  const chars = text.replace(/\s/g, '').length;
  const minutes = Math.max(1, Math.round(chars / 400));
  count.textContent = `${chars} 字 · 约 ${minutes} 分钟`;
  pvEmpty.hidden = text.trim().length > 0;
}

function setDoc(doc: EditorDoc) {
  title.value = doc.title;
  date.value = doc.date;
  desc.value = doc.description;
  category.value = doc.category;
  tags.value = doc.tags;
  cover.value = doc.cover;
  aiTag.value = doc.aiTag;
  draft.checked = doc.draft;
  featured.checked = doc.featured;
  body.value = doc.body;
  extra = doc.extra;
  renderMeta();
  updateBody();
}

// ── 草稿：每次改动后节流写入 localStorage ──────────────────
let saveTimer = 0;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveDraft, 600);
}

function currentDoc(): EditorDoc {
  return {
    title: title.value,
    date: date.value || today(),
    description: desc.value,
    category: category.value,
    tags: tags.value,
    cover: cover.value,
    aiTag: aiTag.value,
    body: body.value,
    extra,
    draft: draft.checked,
    featured: featured.checked,
  };
}

function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  try {
    localStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ doc: currentDoc(), updatedAt: Date.now() })
    );
    setStatus(`草稿已保存 ${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`, true);
  } catch {
    setStatus('草稿无法保存（浏览器禁用了本地存储）');
  }
}

date.value = today();
const emptyDoc = currentDoc();
renderMeta();
try {
  const saved = localStorage.getItem(DRAFT_KEY);
  if (saved) {
    const { doc } = JSON.parse(saved);
    if (typeof doc?.body === 'string') {
      setDoc({ ...emptyDoc, ...doc });
      setStatus('已恢复上次草稿', true);
    }
  }
} catch {
  setStatus('无法读取本地草稿');
}

bindTools(body);
syncScroll(body, pvScroll);
body.addEventListener('input', () => {
  updateBody();
  scheduleSave();
});
for (const field of [title, desc, tags, cover, category, date, aiTag, featured, draft]) {
  field.addEventListener('input', () => {
    renderMeta();
    scheduleSave();
  });
}
document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    saveDraft();
  }
});
window.addEventListener('pagehide', () => {
  if (saveTimer) saveDraft();
});

// ── 方式切换 / 拖拽导入 ───────────────────────────────────
const dz = $('#drop-zone');
const fileInput = $<HTMLInputElement>('#file-input');

document.querySelectorAll<HTMLButtonElement>('.wp-mode[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll<HTMLButtonElement>('.wp-mode[data-mode]').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
      b.setAttribute('aria-selected', String(b === btn));
    });
    dz.classList.toggle('is-active', btn.dataset.mode === 'upload');
  });
});

async function handleFile(file: File) {
  if (!/\.(md|markdown|txt)$/i.test(file.name) && !file.type.includes('markdown')) {
    setStatus('只支持 .md / .markdown / .txt 文件');
    return;
  }
  try {
    const doc = readMarkdown(await file.text(), file.name, today());
    setDoc(doc);
    scheduleSave();
    setStatus('已导入 ' + file.name, true);
  } catch {
    setStatus('导入失败，请检查文件内容和 YAML 格式');
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) handleFile(file);
  fileInput.value = '';
});

['dragenter', 'dragover'].forEach((ev) =>
  dz.addEventListener(ev, (e) => {
    e.preventDefault();
    dz.classList.add('is-over');
  })
);
['dragleave', 'drop'].forEach((ev) =>
  dz.addEventListener(ev, (e) => {
    e.preventDefault();
    dz.classList.remove('is-over');
  })
);
dz.addEventListener('drop', (e) => {
  const f = (e as DragEvent).dataTransfer?.files?.[0];
  if (f) handleFile(f);
});

function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .trim()
      .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'post'
  );
}

const exportTip = $('#export-tip');

document.getElementById('btn-export')?.addEventListener('click', () => {
  const mdText = buildMarkdown(currentDoc());
  const blob = new Blob([mdText], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugify(title.value || 'post')}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  exportTip.hidden = false;
  setStatus(`已导出 ${a.download}`, true);
});

document.getElementById('btn-copy')?.addEventListener('click', async () => {
  const btn = document.getElementById('btn-copy')!;
  const orig = btn.textContent;
  const text = buildMarkdown(currentDoc());
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = '✓ 已复制全文';
    setTimeout(() => (btn.textContent = orig), 1800);
  } catch {
    const output = $<HTMLTextAreaElement>('#copy-output');
    output.value = text;
    output.hidden = false;
    output.focus();
    output.select();
    output.addEventListener('blur', () => { output.hidden = true; }, { once: true });
    setStatus('浏览器未允许自动复制，已选中全文，请按 Ctrl/Cmd + C');
  }
});

const previewBtn = document.getElementById('btn-preview')!;
const previewBack = document.getElementById('btn-preview-back')!;
/** 预览模式：编辑器整列收起，预览占满；回到编辑的按钮必须放在预览区里，
    否则编辑器一隐藏就再也点不到了。 */
function setPreviewOnly(on: boolean) {
  grid.classList.toggle('is-preview-only', on);
  pvMode.textContent = on ? '预览模式' : '编辑中';
  previewBack.hidden = !on;
}
previewBtn.addEventListener('click', () =>
  setPreviewOnly(!grid.classList.contains('is-preview-only'))
);
previewBack.addEventListener('click', () => setPreviewOnly(false));

document.getElementById('btn-reset')?.addEventListener('click', () => {
  if (!confirm('确定清空当前内容？本机保存的草稿也会被删除。')) return;
  clearTimeout(saveTimer);
  saveTimer = 0;
  setDoc({ ...emptyDoc, date: today() });
  exportTip.hidden = true;
  try {
    localStorage.removeItem(DRAFT_KEY);
    setStatus('已清空');
  } catch {
    setStatus('已清空编辑区，无法删除本地草稿');
  }
});
