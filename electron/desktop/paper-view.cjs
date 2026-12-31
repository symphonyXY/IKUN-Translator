// 主窗口内嵌 OmniPaper 本机工作台（WebContentsView）：严格隔离在 loopback、按需创建、同步深浅色与强调色主题、支持原生文件下载。
const path = require('node:path');

const THEME_TOKENS = {
  light: {
    scheme: 'light',
    bg: '#F5F5F7',
    card: '#FFFFFF',
    subtle: '#F0F1F4',
    ink: '#1D1D1F',
    muted: '#5E5E63',
    line: 'rgba(29, 29, 31, 0.13)',
    inputBg: '#FFFFFF',
    inputBorder: 'rgba(29, 29, 31, 0.18)',
    btnBg: '#FFFFFF',
    btnHover: '#F0F1F4',
    scrollbar: 'rgba(60, 60, 67, 0.28)',
  },
  dark: {
    scheme: 'dark',
    bg: '#121214',
    card: '#1D1D20',
    subtle: '#252529',
    ink: '#F5F5F7',
    muted: '#A1A1A6',
    line: 'rgba(255, 255, 255, 0.13)',
    inputBg: '#161619',
    inputBorder: 'rgba(255, 255, 255, 0.18)',
    btnBg: '#252529',
    btnHover: '#2E2E34',
    scrollbar: 'rgba(255, 255, 255, 0.24)',
  },
  eyecare: {
    scheme: 'dark',
    bg: '#161618',
    card: '#212124',
    subtle: '#29282B',
    ink: '#E6E4DF',
    muted: '#A8A6A1',
    line: 'rgba(220, 217, 210, 0.14)',
    inputBg: '#1A1A1D',
    inputBorder: 'rgba(220, 217, 210, 0.18)',
    btnBg: '#29282B',
    btnHover: '#323135',
    scrollbar: 'rgba(220, 217, 210, 0.24)',
  },
};

const PALETTE_ACCENTS = {
  graphite: {
    light: { accent: '#1D1D1F', onAccent: '#FFFFFF', soft: 'rgba(29, 29, 31, 0.09)' },
    dark: { accent: '#E5E5EA', onAccent: '#141416', soft: 'rgba(229, 229, 234, 0.14)' },
    eyecare: { accent: '#D4D2CD', onAccent: '#18181A', soft: 'rgba(212, 210, 205, 0.14)' },
  },
  blue: {
    light: { accent: '#006CE0', onAccent: '#FFFFFF', soft: 'rgba(0, 108, 224, 0.11)' },
    dark: { accent: '#2997FF', onAccent: '#081524', soft: 'rgba(41, 151, 255, 0.16)' },
    eyecare: { accent: '#64AEFF', onAccent: '#0C1826', soft: 'rgba(100, 174, 255, 0.16)' },
  },
  indigo: {
    light: { accent: '#5856D6', onAccent: '#FFFFFF', soft: 'rgba(88, 86, 214, 0.11)' },
    dark: { accent: '#8380FF', onAccent: '#12112B', soft: 'rgba(131, 128, 255, 0.16)' },
    eyecare: { accent: '#9492F2', onAccent: '#141329', soft: 'rgba(148, 146, 242, 0.16)' },
  },
  teal: {
    light: { accent: '#007A87', onAccent: '#FFFFFF', soft: 'rgba(0, 122, 135, 0.11)' },
    dark: { accent: '#40C8E0', onAccent: '#081D24', soft: 'rgba(64, 200, 224, 0.16)' },
    eyecare: { accent: '#63C4D4', onAccent: '#0B1D22', soft: 'rgba(99, 196, 212, 0.16)' },
  },
};

function resolveEffectiveTheme(prefs, systemInfo) {
  if (prefs.theme === 'eyecare') return 'eyecare';
  if (prefs.theme === 'dark') return 'dark';
  if (prefs.theme === 'light') return 'light';
  return systemInfo?.dark ? 'dark' : 'light';
}

function buildPaperThemeCss(effectiveTheme, paletteName) {
  const t = THEME_TOKENS[effectiveTheme] || THEME_TOKENS.light;
  const pal =
    (PALETTE_ACCENTS[paletteName] || PALETTE_ACCENTS.graphite)[effectiveTheme] ||
    PALETTE_ACCENTS.graphite.light;
  const isDark = t.scheme === 'dark';
  const chevronColor = encodeURIComponent(t.muted);
  const chevronSvg = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12' fill='none'%3E%3Cpath d='M3 4.5L6 7.5L9 4.5' stroke='${chevronColor}' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;
  return `
:root {
  color-scheme: ${t.scheme};
  --ink: ${t.ink} !important;
  --muted: ${t.muted} !important;
  --line: ${t.line} !important;
  --brand: ${pal.accent} !important;
  --mint: ${pal.soft} !important;
  --paper: ${t.card} !important;
}
html, body {
  background: ${t.bg} !important;
  color: ${t.ink} !important;
  font-family: "SF Pro Display", "SF Pro Text", "Segoe UI Variable", "Microsoft YaHei UI", sans-serif !important;
}
body {
  padding: 16px 24px 32px !important;
}
nav {
  padding: 12px 0 16px !important;
  margin-bottom: 18px !important;
  border-bottom-color: ${t.line} !important;
}
.brand svg {
  background: ${pal.accent} !important;
  color: ${pal.onAccent} !important;
}
h1 {
  border-left-color: ${t.line} !important;
}
article {
  background: ${t.card} !important;
  border-color: ${t.line} !important;
  border-radius: 16px !important;
  box-shadow: ${isDark ? '0 10px 28px -12px rgba(0, 0, 0, 0.45)' : '0 6px 20px -10px rgba(0, 0, 0, 0.08)'} !important;
}
label {
  color: ${t.ink} !important;
}
input:not([type="checkbox"]):not([type="file"]), select, textarea {
  background-color: ${t.inputBg} !important;
  border: 1px solid ${t.inputBorder} !important;
  color: ${t.ink} !important;
  border-radius: 10px !important;
  height: 36px !important;
  transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease !important;
}
textarea {
  height: auto !important;
}
select {
  appearance: none !important;
  -webkit-appearance: none !important;
  padding: 0 34px 0 12px !important;
  height: 36px !important;
  line-height: 34px !important;
  background-image: ${chevronSvg} !important;
  background-repeat: no-repeat !important;
  background-position: right 11px center !important;
  background-size: 12px 12px !important;
  box-shadow: ${isDark ? 'inset 0 1px 0 rgba(255,255,255,0.05)' : '0 1px 2px rgba(0,0,0,0.04)'} !important;
}
select#period {
  height: 30px !important;
  line-height: 28px !important;
  padding: 0 28px 0 10px !important;
  background-position: right 9px center !important;
  font-size: 12px !important;
}
select optgroup {
  background: ${t.subtle} !important;
  color: ${t.muted} !important;
  font-weight: 600 !important;
  font-style: normal !important;
}
select option {
  background: ${t.inputBg} !important;
  color: ${t.ink} !important;
  font-weight: 400 !important;
  padding: 6px 10px !important;
}
@supports (appearance: base-select) {
  select,
  ::picker(select) {
    appearance: base-select !important;
  }
  select {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    gap: 8px !important;
    width: 100% !important;
    min-width: 0 !important;
    padding: 0 11px !important;
    line-height: 1.3 !important;
    white-space: nowrap !important;
    overflow: hidden !important;
    background-image: none !important;
  }
  select#period {
    display: inline-flex !important;
    width: auto !important;
    min-width: 118px !important;
    padding: 0 10px !important;
  }
  select::picker-icon {
    color: ${t.muted} !important;
    font-size: 10px !important;
    margin-left: auto !important;
    flex: none !important;
    transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1) !important;
  }
  select:open::picker-icon {
    transform: rotate(180deg) !important;
  }
  select::picker(select) {
    margin-block: 6px !important;
    padding: 6px !important;
    min-width: max(anchor-size(width), 224px) !important;
    max-width: min(340px, 90vw) !important;
    max-height: min(340px, 56vh) !important;
    overflow-y: auto !important;
    border-radius: 14px !important;
    border: 1px solid ${t.line} !important;
    background: ${isDark ? '#222226' : '#FFFFFF'} !important;
    box-shadow: ${
      isDark
        ? '0 20px 44px -10px rgba(0, 0, 0, 0.65), 0 4px 12px rgba(0, 0, 0, 0.35)'
        : '0 16px 38px -10px rgba(0, 0, 0, 0.16), 0 2px 8px rgba(0, 0, 0, 0.06)'
    } !important;
    color: ${t.ink} !important;
  }
  select::picker(select)::-webkit-scrollbar {
    width: 6px !important;
  }
  select::picker(select)::-webkit-scrollbar-button {
    display: none !important;
    width: 0 !important;
    height: 0 !important;
  }
  select::picker(select)::-webkit-scrollbar-track {
    background: transparent !important;
  }
  select::picker(select)::-webkit-scrollbar-thumb {
    background: ${t.scrollbar} !important;
    border-radius: 999px !important;
  }
  select optgroup {
    background: transparent !important;
    color: ${t.muted} !important;
    font-size: 11px !important;
    font-weight: 600 !important;
    padding: 8px 0 4px !important;
    margin-top: 6px !important;
    border-top: 1px solid ${t.line} !important;
  }
  select optgroup:first-child {
    margin-top: 0 !important;
    padding-top: 4px !important;
    border-top: 0 !important;
  }
  select optgroup > legend {
    padding: 2px 10px 6px !important;
    font-size: 11px !important;
    font-weight: 600 !important;
    color: ${t.muted} !important;
  }
  select option {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    gap: 10px !important;
    padding: 7px 10px !important;
    margin: 2px 0 !important;
    border-radius: 8px !important;
    background: transparent !important;
    color: ${t.ink} !important;
    font-size: 13px !important;
    font-weight: 450 !important;
    line-height: 1.35 !important;
    outline: none !important;
    transition: background-color 110ms ease, color 110ms ease !important;
  }
  select optgroup > option:first-of-type {
    margin-top: 5px !important;
  }
  select option:hover {
    background: ${isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(29, 29, 31, 0.06)'} !important;
  }
  select option:checked {
    background: ${pal.soft} !important;
    color: ${pal.accent} !important;
    font-weight: 600 !important;
  }
  select option:focus,
  select option:focus-visible {
    outline: none !important;
    outline-offset: 0 !important;
    box-shadow: inset 0 0 0 1.5px ${isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(29, 29, 31, 0.18)'} !important;
  }
  select option::checkmark {
    order: 1 !important;
    margin-left: auto !important;
    color: ${pal.accent} !important;
    font-size: 12px !important;
  }
}
#providerFields .row {
  align-items: flex-end !important;
}
select:hover:not(:disabled), input:not([type="checkbox"]):not([type="file"]):hover:not(:disabled) {
  border-color: ${isDark ? 'rgba(255,255,255,0.28)' : 'rgba(29,29,31,0.32)'} !important;
  background-color: ${isDark ? '#1B1B1F' : '#FAFAFC'} !important;
}
select:focus-visible, input:not([type="checkbox"]):not([type="file"]):focus-visible, textarea:focus-visible {
  outline: none !important;
  border-color: ${pal.accent} !important;
  box-shadow: 0 0 0 3px ${pal.soft} !important;
}
:focus-visible {
  outline-color: ${pal.accent} !important;
}
label.local {
  display: flex !important;
  align-items: center !important;
  flex-wrap: nowrap !important;
  gap: 8px !important;
  padding: 9px 12px !important;
  margin: 2px 0 14px !important;
  border-radius: 11px !important;
  background: ${t.subtle} !important;
  border: 1px solid ${t.line} !important;
  font-size: 12.5px !important;
  color: ${t.ink} !important;
  white-space: nowrap !important;
  transition: background-color 140ms ease, border-color 140ms ease !important;
}
label.local:hover {
  border-color: ${isDark ? 'rgba(255,255,255,0.24)' : 'rgba(29,29,31,0.22)'} !important;
}
label.local:has(input:checked) {
  background: ${pal.soft} !important;
  border-color: ${pal.accent} !important;
}
label.local input[type="checkbox"] {
  margin: 0 !important;
  width: 15px !important;
  height: 15px !important;
  flex: none !important;
}
label.local #hyLabel {
  flex: 1 1 auto !important;
  min-width: 0 !important;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
  white-space: nowrap !important;
  line-height: 1.3 !important;
}
.ikun-local-pill {
  flex: none;
  margin-left: auto;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  color: ${t.muted};
  background: ${t.card};
  border: 1px solid ${t.line};
  white-space: nowrap;
}
.ikun-zotero-tip {
  margin-top: 12px !important;
  border-top: 1px solid ${t.line} !important;
}
.ikun-zotero-tip summary {
  padding: 10px 0 4px !important;
  font-size: 12.5px !important;
  font-weight: 550 !important;
  color: ${t.muted} !important;
}
.ikun-zotero-tip[open] summary {
  color: ${t.ink} !important;
}
.ikun-zotero-tip ul {
  margin: 6px 0 2px !important;
  padding-left: 18px !important;
  font-size: 12px !important;
  line-height: 1.65 !important;
  color: ${t.muted} !important;
}
.ikun-zotero-tip li + li {
  margin-top: 4px !important;
}
.ikun-zotero-tip b {
  color: ${t.ink} !important;
  font-weight: 600 !important;
}
.ikun-output-path {
  display: block;
  margin-top: 4px;
  padding: 6px 9px;
  border-radius: 8px;
  background: ${t.subtle};
  border: 1px solid ${t.line};
  color: ${t.ink};
  font-family: "Cascadia Code", "JetBrains Mono", Consolas, monospace;
  font-size: 11.5px;
  line-height: 1.5;
  word-break: break-all;
  user-select: text;
}
.ikun-tier-badge {
  display: inline-flex;
  align-items: center;
  margin-left: 8px;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  vertical-align: 1px;
  line-height: 1.6;
}
.ikun-tier-badge.free {
  background: ${isDark ? 'rgba(48, 209, 88, 0.16)' : 'rgba(52, 199, 89, 0.14)'};
  color: ${isDark ? '#5EE081' : '#1B7332'};
  border: 1px solid ${isDark ? 'rgba(48, 209, 88, 0.34)' : 'rgba(52, 199, 89, 0.32)'};
}
.ikun-tier-badge.paid {
  background: ${isDark ? 'rgba(255, 159, 10, 0.16)' : 'rgba(255, 149, 0, 0.13)'};
  color: ${isDark ? '#FFB340' : '#A85400'};
  border: 1px solid ${isDark ? 'rgba(255, 159, 10, 0.35)' : 'rgba(255, 149, 0, 0.32)'};
}
.ikun-tier-badge.local {
  background: ${isDark ? 'rgba(41, 151, 255, 0.16)' : 'rgba(0, 108, 224, 0.11)'};
  color: ${isDark ? '#64AEFF' : '#005BBF'};
  border: 1px solid ${isDark ? 'rgba(41, 151, 255, 0.34)' : 'rgba(0, 108, 224, 0.28)'};
}
input::placeholder, textarea::placeholder {
  color: ${t.muted} !important;
}
button, a, #source::file-selector-button {
  background: ${t.btnBg} !important;
  border-color: ${t.inputBorder} !important;
  color: ${t.ink} !important;
  border-radius: 10px !important;
}
button:hover:not(:disabled), a:hover, #source:hover::file-selector-button {
  background: ${t.btnHover} !important;
  filter: none !important;
}
#go, #read, #resume, #setupTex, #files a:first-child {
  background: ${pal.accent} !important;
  border-color: ${pal.accent} !important;
  color: ${pal.onAccent} !important;
}
#pause, #recheck {
  background: ${pal.soft} !important;
  border-color: transparent !important;
  color: ${pal.accent} !important;
}
${
  isDark
    ? `
pre, code, .log, .box, .card, .item, details, summary, table, th, td, .pill, .badge, .notice, .banner {
  border-color: ${t.line} !important;
}
pre, code, .log, .preview, .pane, .card-sub, .box, .notice, .banner, .progress, .bar, #metrics, progress {
  background-color: ${t.subtle} !important;
  color: ${t.ink} !important;
}
progress::-webkit-progress-bar {
  background: ${t.subtle} !important;
}
progress::-webkit-progress-value {
  background: ${pal.accent} !important;
}
#metrics div {
  color: ${t.muted} !important;
}
#metrics b {
  color: ${t.ink} !important;
}
summary {
  color: ${t.muted} !important;
}
summary:hover {
  color: ${t.ink} !important;
}
#stop, #clear {
  background: ${t.btnBg} !important;
  border-color: rgba(255, 69, 58, 0.35) !important;
  color: #FF8A80 !important;
}
#stop:hover, #clear:hover {
  background: rgba(255, 69, 58, 0.16) !important;
}
.error, .warn, .bad {
  background-color: rgba(255, 69, 58, 0.14) !important;
  border-color: rgba(255, 69, 58, 0.32) !important;
  color: #FF8A80 !important;
}
.ok, .good, .done {
  background-color: rgba(48, 209, 88, 0.14) !important;
  border-color: rgba(48, 209, 88, 0.30) !important;
  color: #6CE58D !important;
}
`
    : ''
}
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-button { display: none; width: 0; height: 0; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: ${t.scrollbar}; border-radius: 999px; }
`;
}

/** 仅在渲染层增强下拉分组、单行混元开关、真实完整输出路径与 Zotero 绑定说明，不改动上游源码。 */
function buildEnhanceScript(outputDir) {
  const safeOutputDir = JSON.stringify(String(outputDir || ''));
  return `(() => {
  const OUTPUT_DIR = ${safeOutputDir};
  const select = document.getElementById('preset');
  if (select && select.dataset.ikunGrouped !== '1') {
    select.dataset.ikunGrouped = '1';

    const FREE_IDS = new Set(['hybrid-free', 'index-translate', 'bing']);
    const LOCAL_IDS = new Set(['ollama', 'xinference']);
    // 选项名保持简洁无重复，费用与 Key 要求由分组标题与右侧实时徽章统一表达
    const LABELS = {
      'hybrid-free': 'Hybrid Free（B站 + Bing）',
      'index-translate': 'Bilibili 翻译',
      'bing': 'Bing 必应翻译',
      'deepseek': 'DeepSeek 官方（推荐）',
      'siliconflow': '硅基流动 SiliconFlow',
      'zhipu': '智谱 GLM',
      'dashscope': '阿里云百炼 DashScope',
      'openai': 'OpenAI',
      'gemini': 'Google Gemini',
      'deepl': 'DeepL',
      'tencent': '腾讯翻译 Tencent',
      'azure': 'Azure Translator',
      'azure-openai': 'Azure OpenAI',
      'openrouter': 'OpenRouter',
      'modelscope': '魔搭 ModelScope',
      'grok': 'xAI Grok',
      'groq': 'Groq',
      'qwen-mt': '通义千问 Qwen-MT',
      'opencode-go': 'OpenCode Go',
      'anythingllm': 'AnythingLLM',
      'dify': 'Dify',
      'claudecode': 'Claude Code（本机 CLI）',
      'custom': '自定义 OpenAI 兼容接口',
      'ollama': 'Ollama（需另行安装）',
      'xinference': 'Xinference（需另行安装）',
    };

    const currentValue = select.value;
    const allOptions = Array.from(select.querySelectorAll('option'));
    const makeGroup = (title) => {
      const g = document.createElement('optgroup');
      g.label = title;
      return g;
    };
    const freeGroup = makeGroup('免费免 Key（开箱试译）');
    const paidGroup = makeGroup('在线 API / 收费服务（需填 Key）');
    const localGroup = makeGroup('自建本机服务（需另装软件）');

    for (const opt of allOptions) {
      const val = opt.value;
      if (LABELS[val]) opt.textContent = LABELS[val];
      if (FREE_IDS.has(val)) freeGroup.appendChild(opt);
      else if (LOCAL_IDS.has(val)) localGroup.appendChild(opt);
      else paidGroup.appendChild(opt);
    }

    select.textContent = '';
    if (freeGroup.children.length) select.appendChild(freeGroup);
    if (paidGroup.children.length) select.appendChild(paidGroup);
    if (localGroup.children.length) select.appendChild(localGroup);
    select.value = currentValue;

    const label = select.closest('label');
    let badge = document.getElementById('ikunTierBadge');
    if (label && !badge) {
      badge = document.createElement('span');
      badge.id = 'ikunTierBadge';
      badge.className = 'ikun-tier-badge';
      label.insertBefore(badge, select);
    }

    const updateBadge = () => {
      if (!badge) return;
      const val = select.value;
      if (FREE_IDS.has(val)) {
        badge.className = 'ikun-tier-badge free';
        badge.textContent = '免费 · 免 Key';
      } else if (LOCAL_IDS.has(val)) {
        badge.className = 'ikun-tier-badge local';
        badge.textContent = '需另装本机服务';
      } else if (val === 'zhipu') {
        badge.className = 'ikun-tier-badge paid';
        badge.textContent = '需 API Key（含免费模型）';
      } else if (val === 'claudecode') {
        badge.className = 'ikun-tier-badge paid';
        badge.textContent = '需本机登录 / 消耗额度';
      } else {
        badge.className = 'ikun-tier-badge paid';
        badge.textContent = '收费 API · 需 Key';
      }
    };

    const prevOnChange = select.onchange;
    select.onchange = function (...args) {
      const ret = typeof prevOnChange === 'function' ? prevOnChange.apply(this, args) : undefined;
      updateBadge();
      return ret;
    };
    select.addEventListener('change', updateBadge);
    updateBadge();
  }

  // 2. 单行呈现「本地离线模型 · 混元 Hy-MT3」
  const hyRow = document.querySelector('label.local');
  const hyLabel = document.getElementById('hyLabel');
  if (hyRow && hyLabel && !document.getElementById('ikunLocalPill')) {
    hyLabel.textContent = '本地离线模型 · 混元 Hy-MT3';
    const pill = document.createElement('span');
    pill.id = 'ikunLocalPill';
    pill.className = 'ikun-local-pill';
    pill.textContent = '首次使用自动下载 ~2 GB';
    hyRow.appendChild(pill);
  }

  // 3. 将右侧底部输出路径替换为实际完整本地绝对路径
  if (OUTPUT_DIR) {
    const smalls = Array.from(document.querySelectorAll('aside > small'));
    for (const el of smalls) {
      if (el.dataset.ikunPathUpdated === '1') continue;
      if (el.textContent && el.textContent.includes('server/translated/omni-paper')) {
        el.dataset.ikunPathUpdated = '1';
        el.innerHTML = '';
        const title = document.createElement('span');
        title.textContent = '译文与导出工程完整保存路径（下载的工程含原文资源，仅编译可信工程）：';
        const code = document.createElement('code');
        code.className = 'ikun-output-path';
        code.textContent = OUTPUT_DIR;
        el.appendChild(title);
        el.appendChild(code);
      }
    }
  }

  // 4. 在「选择论文」卡片加入可展开的 Zotero 绑定说明
  const arxivInput = document.getElementById('arxiv');
  const paperCard = arxivInput?.closest('article');
  if (paperCard && !document.getElementById('ikunZoteroTip')) {
    const tip = document.createElement('details');
    tip.id = 'ikunZoteroTip';
    tip.className = 'ikun-zotero-tip';
    const sum = document.createElement('summary');
    sum.textContent = 'arXiv 编号 / 链接是如何和 Zotero 绑定的？';
    const list = document.createElement('ul');
    const items = [
      '<b>从 Zotero 右键发起（自动绑定并回挂）</b>：在 Zotero 右键论文条目选择「用 OmniPaper 翻译 arXiv 论文」（或按 Alt+P），插件会自动识别 arXiv 编号并与该文献绑定，翻完后译文 PDF 自动挂回原论文下方。',
      '<b>在此工作台手输编号或传压缩包（独立翻译）</b>：不经过 Zotero 发起时不会自动写入文献库，翻完后可直接在右侧下载 PDF / Markdown / LaTeX 工程，或在译文目录找到文件后拖入 Zotero。',
      '<b>两边互通的内容</b>：此处保存的请求设置、按需安装的 TinyTeX 排版环境以及翻译段落缓存，都会与 Zotero 自动共享，无需重复配置。',
    ];
    for (const html of items) {
      const li = document.createElement('li');
      li.innerHTML = html;
      list.appendChild(li);
    }
    tip.appendChild(sum);
    tip.appendChild(list);
    paperCard.appendChild(tip);
  }
})();`;
}

function isSafeZoteroLink(rawUrl) {
  return /^zotero:\/\/select\/(?:library|groups\/[1-9]\d{0,15})\/items\/[A-Z0-9]{8}$/i.test(
    String(rawUrl || ''),
  );
}

function isAllowedPaperNavigation(rawUrl, port) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:') return false;
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost') return false;
    if (Number(parsed.port) !== Number(port)) return false;
    return (
      parsed.pathname === '/paper' ||
      parsed.pathname.startsWith('/paper/') ||
      parsed.pathname.startsWith('/api/omni-paper/') ||
      parsed.pathname.startsWith('/translatedFile/')
    );
  } catch {
    return false;
  }
}

function isSafeExternalHttps(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null;
  const x = Math.round(Number(bounds.x));
  const y = Math.round(Number(bounds.y));
  const width = Math.round(Number(bounds.width));
  const height = Math.round(Number(bounds.height));
  if (![x, y, width, height].every(Number.isFinite)) return null;
  if (width < 120 || height < 120 || x < 0 || y < 0) return null;
  return { x, y, width, height };
}

function createPaperView({
  WebContentsView,
  win,
  app,
  shell,
  sidecar,
  settings,
  system,
  dataDir = '',
  send,
  errorNotice,
}) {
  let outputDir = dataDir ? path.join(dataDir, 'translated', 'omni-paper') : '';
  let view = null;
  let attached = false;
  let desiredVisible = false;
  let lastBounds = null;
  let loadedUrl = '';
  let insertedCssKey = '';
  let destroyed = false;

  const notifyState = (payload) => {
    if (typeof send === 'function') send('paper:state', payload);
  };

  function currentTargetUrl() {
    const state = sidecar.snapshot();
    if (state.status !== 'running') return '';
    return `http://127.0.0.1:${state.port}/paper`;
  }

  async function applyTheme() {
    if (destroyed || !view || view.webContents.isDestroyed()) return;
    const prefs = settings.snapshot();
    const effective = resolveEffectiveTheme(prefs, system());
    const tokens = THEME_TOKENS[effective] || THEME_TOKENS.light;
    try {
      view.setBackgroundColor(tokens.bg);
    } catch {}
    const css = buildPaperThemeCss(effective, prefs.palette);
    try {
      const prev = insertedCssKey;
      insertedCssKey = await view.webContents.insertCSS(css);
      if (prev) {
        await view.webContents.removeInsertedCSS(prev).catch(() => {});
      }
    } catch {}
  }

  function ensureView() {
    if (destroyed || !win || win.isDestroyed()) return null;
    if (view && !view.webContents.isDestroyed()) return view;
    const prefs = settings.snapshot();
    const effective = resolveEffectiveTheme(prefs, system());
    const tokens = THEME_TOKENS[effective] || THEME_TOKENS.light;

    view = new WebContentsView({
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        partition: 'persist:omni-paper',
      },
    });
    try {
      view.setBackgroundColor(tokens.bg);
    } catch {}

    const wc = view.webContents;
    wc.setWindowOpenHandler(({ url }) => {
      if (isSafeExternalHttps(url) || isSafeZoteroLink(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    wc.on('will-navigate', (event, url) => {
      const port = sidecar.snapshot().port;
      if (isAllowedPaperNavigation(url, port)) return;
      event.preventDefault();
      if (isSafeExternalHttps(url) || isSafeZoteroLink(url)) void shell.openExternal(url);
    });
    wc.on('did-finish-load', () => {
      insertedCssKey = '';
      void applyTheme();
      void wc.executeJavaScript(buildEnhanceScript(outputDir)).catch(() => {});
      notifyState({ status: 'ready', url: loadedUrl });
    });
    wc.on('did-fail-load', (_event, code, description) => {
      if (code === -3) return; // ERR_ABORTED
      notifyState({
        status: 'error',
        url: loadedUrl,
        message: `工作台加载失败（${code}）：${description || '请确认本地引擎运行正常'}`,
      });
    });

    const ses = wc.session;
    if (!ses.__ikunPaperDownloadBound) {
      ses.__ikunPaperDownloadBound = true;
      ses.on('will-download', (_event, item, webContents) => {
        if (!view || webContents !== view.webContents) return;
        const filename = item.getFilename() || 'omni-paper-export';
        item.setSaveDialogOptions({
          title: '保存 OmniPaper 导出文件',
          defaultPath: path.join(app.getPath('downloads'), filename),
        });
        item.once('done', (_e, state) => {
          if (state === 'completed') {
            const saved = item.getSavePath();
            if (typeof send === 'function') {
              send('paper:downloaded', {
                fileName: path.basename(saved || filename),
                filePath: saved,
              });
            }
          }
        });
      });
    }

    return view;
  }

  function detach() {
    if (!attached || !view || !win || win.isDestroyed()) {
      attached = false;
      return;
    }
    try {
      win.contentView.removeChildView(view);
    } catch {}
    attached = false;
  }

  function sync(options = {}) {
    if (destroyed || !win || win.isDestroyed()) return { visible: false };
    desiredVisible = Boolean(options.visible);
    if (options.bounds) lastBounds = sanitizeBounds(options.bounds);
    const targetUrl = currentTargetUrl();

    if (!desiredVisible || !targetUrl || !lastBounds) {
      detach();
      return { visible: false };
    }

    const v = ensureView();
    if (!v) return { visible: false };

    if (!attached) {
      try {
        win.contentView.addChildView(v);
        attached = true;
      } catch (error) {
        errorNotice?.('无法挂载 OmniPaper 工作台视图：' + String(error));
        return { visible: false };
      }
    }
    try {
      v.setBounds(lastBounds);
    } catch {}

    if (loadedUrl !== targetUrl) {
      loadedUrl = targetUrl;
      notifyState({ status: 'loading', url: targetUrl });
      void v.webContents.loadURL(targetUrl).catch(() => {});
    }
    return { visible: true, url: targetUrl };
  }

  function reload() {
    const targetUrl = currentTargetUrl();
    if (!targetUrl) throw Error('本地翻译引擎尚未运行，请先启动引擎');
    const v = ensureView();
    if (!v) return false;
    loadedUrl = targetUrl;
    notifyState({ status: 'loading', url: targetUrl });
    void v.webContents.loadURL(targetUrl).catch(() => {});
    return true;
  }

  async function openInBrowser() {
    const targetUrl = currentTargetUrl();
    if (!targetUrl) throw Error('本地翻译引擎尚未运行，请先启动引擎');
    await shell.openExternal(targetUrl);
    return targetUrl;
  }

  function handleEngineStatus(state) {
    if (destroyed) return;
    if (state.status !== 'running') {
      loadedUrl = '';
      detach();
      notifyState({ status: 'offline', url: '' });
      return;
    }
    if (desiredVisible && lastBounds) {
      sync({ visible: true, bounds: lastBounds });
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    detach();
    if (view && !view.webContents.isDestroyed()) {
      try {
        view.webContents.close({ waitForBeforeUnload: false });
      } catch {}
    }
    view = null;
  }

  function setDataDir(nextDir) {
    outputDir = nextDir ? path.join(nextDir, 'translated', 'omni-paper') : '';
    loadedUrl = '';
    if (desiredVisible && lastBounds && currentTargetUrl()) {
      sync({ visible: true, bounds: lastBounds });
    }
  }

  return {
    sync,
    hide: () => sync({ visible: false }),
    reload,
    openInBrowser,
    applyTheme,
    handleEngineStatus,
    setDataDir,
    destroy,
  };
}

module.exports = {
  createPaperView,
  buildPaperThemeCss,
  buildEnhanceScript,
  resolveEffectiveTheme,
  isAllowedPaperNavigation,
  isSafeZoteroLink,
  sanitizeBounds,
};
