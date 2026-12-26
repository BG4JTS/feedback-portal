# OhMyTab (OMT) AI 结构化反馈解析适配规范（`omt-feedback` v1）

> **文档用途**：交付给 **Feedback Portal**（`f:\Feedback`）开发团队 / AI 编程助手，用于在新建反馈页（`src/components/NewIssueView.tsx`）实现 **「粘贴 AI 整理的结构化反馈 → 自动解析并回填表单」** 能力。  
> **配套扩展端实现**：`f:\ohmy-tab\src\utils\ai-feedback-prompt.ts`、`src/components/help/AiFeedbackCard.tsx`  
> **协议版本**：`omt_feedback_version: 1`

---

## 1. 用户端工作流

1. 用户在 OhMyTab 扩展端打开 **反馈与 AI 诊断**（帮助中心 `?` → 反馈与关于 / 快速上手 / 主题工坊右上角气泡按钮 / 画布右键菜单 / OmniBar `> feedback`）。
2. 用户点击 **「复制 AI 反馈提示词」**，得到一段包含**脱敏环境信息**（白名单字段，无书签/URL/历史/CSS/API Key）的完整提示词。
3. 用户将提示词发给**任意 AI**（ChatGPT / Claude / Gemini / DeepSeek / Kimi / Qwen / 本地模型等），描述遇到的问题、建议或疑问。
4. AI 会分轮追问关键细节，直到信息完整，最终输出**一个**带 ```` ```omt-feedback ```` 标记的结构化反馈块。
5. 用户复制该代码块（即使误带了前后聊天废话，或漏复制外层反引号）并粘贴到 **Feedback Portal** 的 `/ohmy-tab/issues/new` 页面。
6. Feedback Portal 自动解析该文本，切换场景（Bug / Feature / Question），回填标题、标签、版本号、浏览器、脱敏环境摘要以及所有引导式表单字段，用户核对后直接提交。

---

## 2. `omt-feedback` v1 协议规范

### 2.1 标准文本格式

````markdown
```omt-feedback
---
omt_feedback_version: 1
type: bug
title: [Bug]: OmniBar 在中文输入法按回车时提前触发搜索
area: OmniBar & Keyboard Shortcuts
severity: normal
version: v1.0.0
browser: Edge 131
labels: bug, triage
---
### Steps to Reproduce
1. 打开新标签页并聚焦 OmniBar
2. 使用中文输入法输入拼音并按回车确认候选词
3. 观察到直接跳走了搜索页

### Expected Behavior
回车仅确认输入法候选词，不触发跳转搜索

### Actual Behavior
输入法组合未结束就触发了搜索跳转

### Sanitized Environment
- **Version**: v1.0.0
- **Browser**: Edge 131
- **Platform**: Windows
- **Viewport**: 1920x1080 @1x
- **Locale**: zh-CN
- **Theme**: zen-bento (system -> dark)
- **Wallpaper**: bing
- **Desktop Items**: 8 (apps=4, widgets=4, sandbox=0)
- **Safe Style Mode**: off
- **Developer Mode**: off
- **Optional Perms**: bookmarks=no, topSites=no, favicon=no
```
````

### 2.2 Frontmatter 字段契约

位于两行 `---` 之间，采用扁平单行 `key: value` 格式（不要求 YAML 复杂嵌套，兼容所有大模型）：

| Key | 必填 | 允许值 / 格式 | 说明与兜底 |
| :--- | :---: | :--- | :--- |
| `omt_feedback_version` | 是 | `1` | 协议版本号（目前仅 `1`） |
| `type` | 是 | `bug` \| `feature` \| `question` | 未知值时可兜底 `question`，或按 `title` 前缀 `[Bug]:` / `[Feature]:` 推断 |
| `title` | 是 | 单行文本（裁剪至 `256` 字符） | 若缺少前缀不影响回填，保留用户/AI 原标题 |
| `area` | 否 | 见下方 7 项枚举 | 映射到 `NewIssueView.tsx` 的 `FEATURE_AREAS` |
| `severity` | 否 | `low` \| `normal` \| `high` \| `critical` | 仅 `bug` 常见；若仓库无对应 label，可保留显示提示或追加至补充说明 |
| `version` | 否 | 单行文本（如 `v1.0.0`） | 映射到 `prefilledVersion` |
| `browser` | 否 | 单行文本（如 `Edge 131`） | 映射到 `prefilledBrowser` |
| `labels` | 否 | 逗号分隔标签名（如 `bug, triage`） | 建议与 `project.defaultLabels` 合并去重，并限制最大数量（如 8 个）与单标签长度 |

### 2.3 `area` 枚举与 `NewIssueView.tsx` 映射表

| 协议值（`area`） | 映射到 `FEATURE_AREAS` |
| :--- | :--- |
| `Theme & Style Studio` | `Theme & Style Studio (主题与样式工作室)` |
| `Wallpaper Engine & Showcase` | `Wallpaper Engine & Showcase (壁纸引擎与赏画模式)` |
| `Bento Grid & Widgets` | `Bento Grid & Widgets (桌面网格与小组件)` |
| `OmniBar & Keyboard Shortcuts` | `OmniBar & Keyboard Shortcuts (搜索栏与快捷键)` |
| `Onboarding, Help & i18n` | `Onboarding, Help & i18n (引导、帮助与多语言)` |
| `Developer Sandbox & Widget SDK` | `Developer Sandbox & Widget SDK (开发者沙箱与 SDK)` |
| `Other` | `Other (其他)` |

*(建议做大小写不敏感匹配，并兼容包含括号中文后缀的写法；无法匹配时兜底为 `Other (其他)`。)*

### 2.4 Markdown 小节标题契约（含中文容错别名）

| `type` | 标准英文小节标题 | 容错中文别名 | 映射到 `NewIssueView.tsx` 状态 |
| :--- | :--- | :--- | :--- |
| `bug` | `### Steps to Reproduce` | `复现步骤` | `bugSteps` |
| `bug` | `### Expected Behavior` | `预期行为` | `bugExpected` |
| `bug` | `### Actual Behavior` | `实际表现` | `bugActual` |
| `feature` | `### Problem or Motivation` | `痛点与使用场景` / `痛点` / `背景` | `featureProblem` |
| `feature` | `### Proposed Solution` | `期望方案` / `解决方案` | `featureProposal` |
| `feature` | `### Additional Context` | `补充说明` | 追加到 `featureProposal` 或 `freeBody`（若有独立状态则直接写入） |
| `question` | `### Description` | `问题描述` / `咨询内容` | `freeBody` |
| 全部 | `### Sanitized Environment` | `脱敏环境摘要` / `脱敏环境` | `prefilledEnv`（同时设置 `includeDiagnostics = true`） |

> 若正文出现未识别的小节标题，不要丢弃内容：建议将其保留并追加到 `freeBody`（`question`）或 `Additional Context` / `bugActual` 的末尾，防止信息丢失。

---

## 3. 容错与安全解析要求

1. **提取优先级**：
   - 优先匹配外层代码围栏：`` ```omt-feedback\s*\n([\s\S]*?)``` ``（不区分大小写，兼容 3 个及以上反引号与 `CRLF` / `LF`）。
   - 若用户误删外层围栏，回退匹配从 `---\n` 到文档末尾中包含 `omt_feedback_version:` 的区块。
   - **重要**：正则中注意正文内可能本身含有普通 ```` ``` ```` 代码块，因此优先用 ````` ```omt-feedback ```` 开头 + **最后一个**单独成行的 ```` ``` ```` 或至少匹配到块外围栏；若只有一对围栏则直接取其内容。
2. **安全边界**：
   - 输入总长度上限：`<= 32_000` 字符（超长直接拒绝或提示截断）。
   - 剥离 NUL（`\u0000`）等危险控制字符，保留 `\n` / `\t`。
   - 禁止 `eval` / 动态执行，不把解析结果当 HTML 渲染（`NewIssueView` 受控 React state 与现有安全 Markdown 渲染器天然安全）。
   - `title` 最大 `256` 字符；`version` / `browser` 最大 `80` 字符；`labels` 过滤空串与非法字符，最多保留 `8` 个。
   - 未知 `type` 仅允许回退为 `'bug' | 'feature' | 'question'` 三者之一。
3. **不覆盖保护**：
   - 若 `prefilledEnv` 解析为空，保留用户此前已从 URL `?env=` 带入的脱敏信息，不要清空！同理 `version` / `browser` 为空时保留 URL 预填值。

---

## 4. 参考实现（可直接复制到 `f:\Feedback\src\lib\parse-ai-feedback.ts`）

零外部依赖，可直接投入生产使用：

```ts
export type AiFeedbackScenario = 'bug' | 'feature' | 'question';

export interface ParsedAiFeedback {
  protocolVersion: 1;
  scenario: AiFeedbackScenario;
  title: string;
  area?: string;
  severity?: 'low' | 'normal' | 'high' | 'critical';
  version?: string;
  browser?: string;
  labels: string[];
  env?: string;
  // Bug fields
  bugSteps?: string;
  bugExpected?: string;
  bugActual?: string;
  // Feature fields
  featureProblem?: string;
  featureProposal?: string;
  additionalContext?: string;
  // Question / fallback body
  freeBody?: string;
  // Raw body after frontmatter (for markdown-mode fallback)
  rawBody: string;
  // Warnings surfaced in UI (e.g., partial fields or unknown severity)
  warnings: string[];
}

const MAX_INPUT_CHARS = 32_000;
const MAX_TITLE_CHARS = 256;
const MAX_META_CHARS = 80;
const MAX_LABELS = 8;

const AREA_MAP: Record<string, string> = {
  'theme & style studio': 'Theme & Style Studio (主题与样式工作室)',
  'wallpaper engine & showcase': 'Wallpaper Engine & Showcase (壁纸引擎与赏画模式)',
  'bento grid & widgets': 'Bento Grid & Widgets (桌面网格与小组件)',
  'omnibar & keyboard shortcuts': 'OmniBar & Keyboard Shortcuts (搜索栏与快捷键)',
  'onboarding, help & i18n': 'Onboarding, Help & i18n (引导、帮助与多语言)',
  'developer sandbox & widget sdk': 'Developer Sandbox & Widget SDK (开发者沙箱与 SDK)',
  other: 'Other (其他)',
};

function sanitizeText(raw: string): string {
  return raw.replace(/\r\n?/g, '\n').replaceAll('\u0000', '');
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractBlock(input: string): string | null {
  const text = sanitizeText(input);
  const startMatch = text.match(/^(`{3,})omt-feedback[ \t]*\n/im);
  if (startMatch && startMatch.index !== undefined) {
    const outerFenceLen = startMatch[1].length;
    const bodyStart = startMatch.index + startMatch[0].length;
    const lines = text.slice(bodyStart).split('\n');
    let nestedDepth = 0;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const fenceLine = line.match(/^(`{3,})(.*)$/);
      if (!fenceLine) continue;
      const len = fenceLine[1].length;
      const info = fenceLine[2].trim();
      if (info.length > 0) {
        nestedDepth += 1;
      } else if (nestedDepth > 0) {
        nestedDepth -= 1;
      } else if (len >= outerFenceLen) {
        return lines.slice(0, i).join('\n');
      }
    }
    return lines.join('\n');
  }

  // Fallback: raw block copied without outer backticks
  const rawMatch = text.match(/---\n([\s\S]*?omt_feedback_version:\s*1[\s\S]*?)\n---/);
  if (rawMatch && rawMatch.index !== undefined) {
    return text.slice(rawMatch.index);
  }
  return null;
}

function normalizeArea(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (AREA_MAP[cleaned]) return AREA_MAP[cleaned];
  const withoutParen = cleaned.replace(/\s*\([^)]*\)\s*$/, '').trim();
  if (AREA_MAP[withoutParen]) return AREA_MAP[withoutParen];
  return undefined;
}

function parseSections(body: string): Array<{ heading: string; content: string }> {
  const lines = body.split('\n');
  const sections: Array<{ heading: string; content: string }> = [];
  let currentHeading = '';
  let buffer: string[] = [];

  const flush = () => {
    const content = buffer.join('\n').trim();
    if (currentHeading || content) {
      sections.push({ heading: currentHeading, content });
    }
    buffer = [];
  };

  for (const line of lines) {
    const match = line.match(/^###\s+(.+?)\s*$/);
    if (match) {
      flush();
      currentHeading = match[1].trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return sections;
}

function classifyHeading(
  heading: string,
):
  | 'steps'
  | 'expected'
  | 'actual'
  | 'problem'
  | 'proposal'
  | 'context'
  | 'description'
  | 'env'
  | 'unknown' {
  const h = heading.toLowerCase();
  if (h.includes('steps to reproduce') || h.includes('复现步骤')) return 'steps';
  if (h.includes('expected behavior') || h.includes('预期行为')) return 'expected';
  if (h.includes('actual behavior') || h.includes('实际表现')) return 'actual';
  if (
    h.includes('problem or motivation') ||
    h.includes('痛点') ||
    h.includes('使用场景')
  ) {
    return 'problem';
  }
  if (h.includes('proposed solution') || h.includes('期望方案') || h.includes('解决方案')) {
    return 'proposal';
  }
  if (h.includes('additional context') || h.includes('补充说明')) return 'context';
  if (h.includes('sanitized environment') || h.includes('脱敏环境')) return 'env';
  if (h.includes('description') || h.includes('问题描述') || h.includes('咨询内容')) {
    return 'description';
  }
  return 'unknown';
}

export function isLikelyAiFeedback(raw: string): boolean {
  if (!raw || raw.length > MAX_INPUT_CHARS) return false;
  return /```omt-feedback\b/i.test(raw) || /omt_feedback_version:\s*1\b/.test(raw);
}

export function parseAiFeedback(raw: string): ParsedAiFeedback | null {
  if (!raw || raw.length > MAX_INPUT_CHARS) return null;
  const block = extractBlock(raw);
  if (!block) return null;

  const fmMatch = block.trimStart().match(/^---\n([\s\S]*?)\n---\s*(?:\n([\s\S]*))?$/);
  if (!fmMatch) return null;

  const meta: Record<string, string> = {};
  for (const line of fmMatch[1].split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = stripOuterQuotes(line.slice(idx + 1));
    if (key && val) meta[key] = val;
  }

  if (meta.omt_feedback_version !== '1') return null;

  const warnings: string[] = [];
  const rawBody = (fmMatch[2] ?? '').trim();

  // Determine scenario
  let scenario: AiFeedbackScenario = 'question';
  const rawType = (meta.type ?? '').toLowerCase();
  if (rawType === 'bug' || rawType === 'feature' || rawType === 'question') {
    scenario = rawType;
  } else if (/^\[bug\]/i.test(meta.title ?? '')) {
    scenario = 'bug';
  } else if (/^\[feature\]/i.test(meta.title ?? '')) {
    scenario = 'feature';
  } else {
    warnings.push(`Unrecognized type "${meta.type ?? ''}", defaulted to question.`);
  }

  const title = (meta.title ?? '').slice(0, MAX_TITLE_CHARS).trim();
  if (!title) warnings.push('Missing title field.');

  const severityRaw = (meta.severity ?? '').toLowerCase();
  const severity =
    severityRaw === 'low' ||
    severityRaw === 'normal' ||
    severityRaw === 'high' ||
    severityRaw === 'critical'
      ? severityRaw
      : undefined;

  const labels = (meta.labels ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length <= 40)
    .slice(0, MAX_LABELS);

  const area = normalizeArea(meta.area);
  if (meta.area && !area) {
    warnings.push(`Unknown area "${meta.area}", kept default.`);
  }

  const result: ParsedAiFeedback = {
    protocolVersion: 1,
    scenario,
    title,
    area,
    severity,
    version: meta.version?.slice(0, MAX_META_CHARS),
    browser: meta.browser?.slice(0, MAX_META_CHARS),
    labels,
    rawBody,
    warnings,
  };

  const extraSections: string[] = [];
  for (const section of parseSections(rawBody)) {
    const kind = classifyHeading(section.heading);
    switch (kind) {
      case 'steps':
        result.bugSteps = section.content;
        break;
      case 'expected':
        result.bugExpected = section.content;
        break;
      case 'actual':
        result.bugActual = section.content;
        break;
      case 'problem':
        result.featureProblem = section.content;
        break;
      case 'proposal':
        result.featureProposal = section.content;
        break;
      case 'context':
        result.additionalContext = section.content;
        break;
      case 'description':
        result.freeBody = section.content;
        break;
      case 'env':
        result.env = section.content;
        break;
      case 'unknown':
        if (section.heading && section.content) {
          extraSections.push(`### ${section.heading}\n${section.content}`);
        } else if (section.content) {
          extraSections.push(section.content);
        }
        break;
    }
  }

  if (extraSections.length > 0) {
    const joined = extraSections.join('\n\n');
    result.freeBody = result.freeBody ? `${result.freeBody}\n\n${joined}` : joined;
  }

  return result;
}
```

---

## 5. `NewIssueView.tsx` 集成建议（最小改动）

### 5.1 字段回填函数示例

```ts
function applyParsedAiFeedback(parsed: ParsedAiFeedback) {
  setScenario(parsed.scenario);
  setEditorMode('guided');
  if (parsed.title) setTitle(parsed.title);

  if (parsed.version) setPrefilledVersion(parsed.version);
  if (parsed.browser) setPrefilledBrowser(parsed.browser);
  if (parsed.env) {
    setPrefilledEnv(parsed.env);
    setIncludeDiagnostics(true);
  }

  const defaults = project.defaultLabels ?? [];
  if (parsed.labels.length > 0) {
    setSelectedLabels(Array.from(new Set([...defaults, ...parsed.labels])));
  }

  if (parsed.scenario === 'bug') {
    if (parsed.bugSteps) setBugSteps(parsed.bugSteps);
    if (parsed.bugExpected) setBugExpected(parsed.bugExpected);
    if (parsed.bugActual) setBugActual(parsed.bugActual);
  } else if (parsed.scenario === 'feature') {
    if (parsed.area) setFeatureArea(parsed.area);
    if (parsed.featureProblem) setFeatureProblem(parsed.featureProblem);
    const proposalParts = [parsed.featureProposal, parsed.additionalContext].filter(Boolean);
    if (proposalParts.length > 0) setFeatureProposal(proposalParts.join('\n\n'));
  } else {
    setFreeBody(parsed.freeBody || parsed.rawBody);
  }
}
```

### 5.2 推荐 UI 入口（2 种交互同时支持）
1. **顶部「导入 AI 整理结果」折叠条 / 按钮**：
   - 展开一个紧凑 `<textarea>`，支持粘贴任意 AI 回复文本（可包含前后聊天文字）。
   - 提供「解析并回填表单」按钮（也可在 `onPaste` 检测到 `isLikelyAiFeedback(text)` 时自动解析并提示）。
   - 解析成功后自动折叠输入框，并显示状态条：`已自动识别为 Bug 报告并回填 N 个字段，请核对后提交`（若 `warnings.length > 0` 一并轻提示）。
   - 解析失败时显示友好错误：`未识别到有效的 omt-feedback v1 代码块，请确认已完整复制 AI 输出`。
2. **智能粘贴拦截（可选增强）**：
   - 在 Markdown 编辑模式或标题输入框触发 `onPaste` 时，若剪贴板文本满足 `isLikelyAiFeedback(pasted)`，自动弹出确认条或直接调用 `parseAiFeedback` 并回填，避免用户把一整段块误粘进单行标题框。

---

## 6. 建议单测覆盖清单

- [ ] **标准 Bug 块**（带 ```` ```omt-feedback ```` 围栏 + 聊天前后废话）→ 准确提取 `bug`、`title`、`version`、`browser`、`bugSteps`、`bugExpected`、`bugActual`、`env`、`labels`。
- [ ] **标准 Feature 块** → `area` 准确映射为带中文后缀的 `FEATURE_AREAS` 选项，`additionalContext` 合并保留。
- [ ] **标准 Question 块** → 准确填充 `freeBody`。
- [ ] **漏复制外层反引号**（仅复制 `---\nomt_feedback_version: 1...`）→ 回退提取仍成功。
- [ ] **中文小节标题**（`### 复现步骤` / `### 预期行为` / `### 实际表现`）→ 兼容识别。
- [ ] **CRLF 换行与引号包裹值** → 正确规范化。
- [ ] **正文包含普通 Markdown 代码块**（如 ```` ```css ````）→ 不会提前截断，解析完整。
- [ ] **空 `env` 不覆盖已有 URL 预填信息** → 保持原有 `prefilledEnv`。
- [ ] **超长文本（> 32,000 字符）与错误版本（`omt_feedback_version: 99`）** → 返回 `null`，不抛异常。
