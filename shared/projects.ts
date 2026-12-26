import type { ProjectConfig } from './types';

/**
 * 默认多项目配置。
 * 修改这里的项目列表，或在 Cloudflare Pages 环境变量中设置 `PROJECTS_JSON` 覆盖。
 */
export const DEFAULT_PROJECTS: ProjectConfig[] = [
  {
    slug: 'ohmy-tab',
    name: 'OhMyTab',
    tagline: '生来顺手，生而由你 · Chrome & Edge 新标签页',
    repo: 'BG4JTS/ohmy-tab',
    description:
      '开源、零追踪、极致轻量的 Chrome & Edge 新标签页 — 支持三套设计范式、壁纸引擎 3.0 与 Bento 声明式小组件。',
    accentColor: '#2563eb',
    homepage: 'https://bg4jts.github.io/ohmy-tab/',
    defaultLabels: ['triage'],
    roadmapLabels: {
      planned: ['planned', 'accepted', 'confirmed'],
      inProgress: ['in-progress', 'in progress', 'wip'],
    },
    templates: [
      {
        id: 'bug_report.yml',
        name: 'Bug Report / 问题反馈',
        description: '报告 OhMyTab 的故障或异常表现（兼容扩展内「帮助 → 反馈」自动预填）',
        titlePrefix: '[Bug]: ',
        labels: ['bug', 'triage'],
        bodyTemplate: `### OhMyTab Version / 版本号
{{version}}

### Browser & OS / 浏览器与操作系统
{{browser}}

### Sanitized Environment Summary / 脱敏环境摘要
{{env}}

### Steps to Reproduce / 复现步骤
1. 打开新标签页
2. 点击 ...
3. 观察到 ...

### Expected Behavior / 预期行为


### Actual Behavior / 实际表现
`,
      },
      {
        id: 'feature_request.yml',
        name: 'Feature Request / 功能建议',
        description: '提出新功能、主题范式、壁纸或小组件建议',
        titlePrefix: '[Feature]: ',
        labels: ['enhancement', 'triage'],
        bodyTemplate: `### Feature Area / 所属模块
- [ ] Theme & Style Studio (主题与样式工作室)
- [ ] Wallpaper Engine & Showcase (壁纸引擎与赏画模式)
- [ ] Bento Grid & Widgets (桌面网格与小组件)
- [ ] OmniBar & Keyboard Shortcuts (搜索栏与快捷键)
- [ ] Onboarding, Help & i18n (引导、帮助与多语言)
- [ ] Developer Sandbox & Widget SDK (开发者沙箱与 SDK)
- [ ] Other (其他)

### Problem or Motivation / 痛点与使用场景


### Proposed Solution / 期望方案


### Additional Context / 补充说明（可选）
`,
      },
    ],
  },
];

const SLUG_REGEX = /^[a-z0-9][a-z0-9-_]{0,63}$/i;
const REPO_REGEX = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;

export function validateProject(p: unknown): p is ProjectConfig {
  if (!p || typeof p !== 'object') return false;
  const obj = p as Record<string, unknown>;
  if (typeof obj.slug !== 'string' || !SLUG_REGEX.test(obj.slug)) return false;
  if (typeof obj.name !== 'string' || obj.name.trim().length === 0) return false;
  if (typeof obj.repo !== 'string' || !REPO_REGEX.test(obj.repo)) return false;
  if (typeof obj.description !== 'string') return false;
  return true;
}

export function resolveProjects(projectsJson?: string): ProjectConfig[] {
  if (!projectsJson || !projectsJson.trim()) {
    return DEFAULT_PROJECTS;
  }
  try {
    const parsed = JSON.parse(projectsJson);
    if (!Array.isArray(parsed)) return DEFAULT_PROJECTS;
    const valid = parsed.filter(validateProject);
    return valid.length > 0 ? valid : DEFAULT_PROJECTS;
  } catch {
    return DEFAULT_PROJECTS;
  }
}

export function findProjectBySlug(projects: ProjectConfig[], slug: string): ProjectConfig | undefined {
  return projects.find((p) => p.slug.toLowerCase() === slug.toLowerCase());
}
