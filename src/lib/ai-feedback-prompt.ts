import type { ProjectConfig } from '../../shared/types';

export const AI_FEEDBACK_PROTOCOL_VERSION = 1;
export const AI_FEEDBACK_FENCE_TAG = 'omt-feedback';

const AI_PROMPT_AREAS = [
  'Theme & Style Studio',
  'Wallpaper Engine & Showcase',
  'Bento Grid & Widgets',
  'OmniBar & Keyboard Shortcuts',
  'Onboarding, Help & i18n',
  'Developer Sandbox & Widget SDK',
  'Other',
] as const;

export interface BuildPortalAiPromptOptions {
  project: ProjectConfig;
  version?: string;
  browser?: string;
  env?: string;
}

/**
 * Generates a self-contained AI feedback intake prompt right inside the portal,
 * matching the `omt-feedback` v1 protocol so any AI chat output can be pasted
 * directly back into NewIssueView for auto-parsing.
 */
export function buildPortalAiPrompt({
  project,
  version,
  browser,
  env,
}: BuildPortalAiPromptOptions): string {
  const isOhMyTab = project.slug.toLowerCase() === 'ohmy-tab';
  const cleanVersion = version?.trim() || '';
  const cleanBrowser = browser?.trim() || '';
  const cleanEnv = env?.trim() || '';
  const hasEnv = Boolean(cleanEnv);
  const areasList = AI_PROMPT_AREAS.join(' | ');

  const envBlock = hasEnv
    ? [
        '下面是我附带的脱敏环境信息（不含网址、书签、搜索记录、API Key 或自定义 CSS）：',
        '',
        '```markdown',
        cleanEnv,
        '```',
        '',
      ]
    : cleanVersion || cleanBrowser
      ? [
          '已知基础环境信息：',
          cleanVersion ? `- Version: ${cleanVersion}` : '',
          cleanBrowser ? `- Browser: ${cleanBrowser}` : '',
          '',
        ].filter(Boolean)
      : [
          '（当前未附带扩展诊断摘要；如有需要，你可以礼貌询问我的版本号与浏览器，但不要索要隐私信息。）',
          '',
        ];

  const envSectionRule = hasEnv
    ? '- `### Sanitized Environment` 原样保留上面的脱敏信息，不要编造或删减。'
    : '- 若对话中未提供环境信息，请省略 `### Sanitized Environment` 小节，不要编造。';

  const envTemplate = hasEnv
    ? ['', '### Sanitized Environment', cleanEnv]
    : [];

  return [
    `你是 ${project.name}（${project.repo}）的反馈整理助手。`,
    ...envBlock,
    '## 你的工作流程（请严格遵守）',
    '1. 先听我描述遇到的问题、功能建议或疑问，判断属于哪一类：`bug`（故障）、`feature`（功能建议）还是 `question`（咨询/其他）。',
    '2. 在信息尚不完整时，**不要急着生成最终反馈**。请用简洁友好的中文分轮向我提问（每轮最多 2～3 个关键问题），直到你认为信息足够开发者直接定位问题或评估需求：',
    '   - 若是 `bug`：确认触发场景、具体复现步骤、预期行为 vs 实际表现、出现频率（必现/偶现）以及版本号/浏览器。',
    '   - 若是 `feature`：确认所属模块、当前痛点与使用场景、期望交互/方案、可选补充说明。',
    '   - 若是 `question`：确认具体想了解的内容与已尝试过的操作。',
    '3. **隐私与安全披露约束**：',
    '   - 不要向我索要密码、API Key、Cookie、个人网址、书签内容、搜索历史、私人笔记或包含隐私的截图；若我不小心粘贴了敏感凭据，提醒我先删掉再继续。',
    `   - **关键**：如果我描述的是安全漏洞、0-day、XSS、远程代码执行、权限绕过、注入或数据泄露等可被利用的风险，**立即停止生成** \`${AI_FEEDBACK_FENCE_TAG}\` 公开代码块，明确提醒我不要公开发布在 Issue 里，并引导我改用私密漏洞上报通道：https://github.com/${project.repo}/security/advisories/new`,
    '4. 当信息足够完整（或我说“可以生成了 / 总结吧”）时，请先用一句话确认核心结论，然后**严格只输出一个**带有 `omt-feedback` 标记的代码块，方便我直接复制回反馈站自动解析填入表单：',
    '',
    `\`\`\`${AI_FEEDBACK_FENCE_TAG}`,
    '---',
    `omt_feedback_version: ${AI_FEEDBACK_PROTOCOL_VERSION}`,
    'type: bug | feature | question',
    'title: [Bug]: 简洁清晰的标题（若是 feature 用 [Feature]: ，若是 question 用 [Question]: ）',
    isOhMyTab ? `area: ${areasList}` : 'area: Other',
    'severity: low | normal | high | critical',
    `version: ${cleanVersion || '（如已知请填写，否则留空或省略）'}`,
    `browser: ${cleanBrowser || '（如已知请填写，否则留空或省略）'}`,
    'labels: bug, triage',
    '---',
    '（若 type 为 bug，使用下面三个标题）',
    '### Steps to Reproduce',
    '1. ...',
    '',
    '### Expected Behavior',
    '...',
    '',
    '### Actual Behavior',
    '...',
    '',
    '（若 type 为 feature，改用：### Problem or Motivation / ### Proposed Solution / ### Additional Context）',
    '（若 type 为 question，改用：### Description）',
    ...envTemplate,
    '```',
    '',
    '格式规则：',
    '- `---` 之间保持单行 `key: value`（不要加引号、不要写 JSON）。',
    isOhMyTab
      ? '- `area` 必须严格从上面的英文枚举值中选一个；`labels` 按类型填写（bug 用 `bug, triage`，feature 用 `enhancement, triage`，question 用 `triage`）；`severity` 仅在 bug 时保留。'
      : '- `labels` 按类型填写（bug 用 `bug, triage`，feature 用 `enhancement, triage`，question 用 `triage`）；`severity` 仅在 bug 时保留。',
    envSectionRule,
    '- 代码块内使用上述标准英文小节标题（方便解析器 100% 自动识别），小节正文内容请使用中文。',
    '',
    '现在请先简单打招呼，并问我遇到了什么问题或有什么想法。',
  ].join('\n');
}
