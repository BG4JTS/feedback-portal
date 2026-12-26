export type AiFeedbackScenario = 'bug' | 'feature' | 'question';
export type AiFeedbackSeverity = 'low' | 'normal' | 'high' | 'critical';

export interface ParsedAiFeedback {
  protocolVersion: 1;
  scenario: AiFeedbackScenario;
  title: string;
  area?: string;
  severity?: AiFeedbackSeverity;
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
  // Warnings surfaced in UI (e.g., partial fields or unknown values)
  warnings: string[];
}

export const FEATURE_AREAS = [
  'Theme & Style Studio (主题与样式工作室)',
  'Wallpaper Engine & Showcase (壁纸引擎与赏画模式)',
  'Bento Grid & Widgets (桌面网格与小组件)',
  'OmniBar & Keyboard Shortcuts (搜索栏与快捷键)',
  'Onboarding, Help & i18n (引导、帮助与多语言)',
  'Developer Sandbox & Widget SDK (开发者沙箱与 SDK)',
  'Other (其他)',
] as const;

export const MAX_AI_FEEDBACK_CHARS = 32_000;
const MAX_TITLE_CHARS = 256;
const MAX_META_CHARS = 80;
const MAX_LABELS = 8;
const MAX_LABEL_CHARS = 40;

const AREA_MAP: Record<string, string> = {
  'theme & style studio': FEATURE_AREAS[0],
  'wallpaper engine & showcase': FEATURE_AREAS[1],
  'bento grid & widgets': FEATURE_AREAS[2],
  'omnibar & keyboard shortcuts': FEATURE_AREAS[3],
  'onboarding, help & i18n': FEATURE_AREAS[4],
  'developer sandbox & widget sdk': FEATURE_AREAS[5],
  other: FEATURE_AREAS[6],
};

function sanitizeText(raw: string): string {
  // Normalize line endings and strip NUL / dangerous C0 control characters (keep \n and \t).
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function extractBlock(input: string): string | null {
  const text = sanitizeText(input);

  // 1) Prefer fenced ```omt-feedback ... ``` block (supports 3+ backticks and nested code fences).
  const startMatch = text.match(/^(`{3,})omt-feedback[ \t]*\n/im);
  if (startMatch && startMatch.index !== undefined) {
    const outerFenceLen = startMatch[1].length;
    const bodyStart = startMatch.index + startMatch[0].length;
    const lines = text.slice(bodyStart).split('\n');
    let nestedDepth = 0;

    for (let i = 0; i < lines.length; i += 1) {
      const fenceLine = lines[i].match(/^(`{3,})(.*)$/);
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

  // 2) Fallback: raw block copied without outer backticks (linear scan, no backtracking risk).
  const versionLineMatch = text.match(/^omt_feedback_version:[ \t]*1[ \t]*$/im);
  if (versionLineMatch && versionLineMatch.index !== undefined) {
    const before = text.slice(0, versionLineMatch.index);
    const fmStartMatches = Array.from(before.matchAll(/(?:^|\n)---[ \t]*\n/g));
    const lastStart = fmStartMatches[fmStartMatches.length - 1];
    if (lastStart && lastStart.index !== undefined) {
      const startIdx = lastStart[0].startsWith('\n') ? lastStart.index + 1 : lastStart.index;
      const afterVersion = text.slice(versionLineMatch.index + versionLineMatch[0].length);
      if (/(?:^|\n)---[ \t]*(?:\n|$)/.test(afterVersion)) {
        return text.slice(startIdx);
      }
    }
  }

  return null;
}

function splitFrontmatter(block: string): { frontmatter: string; body: string } | null {
  const trimmed = block.trimStart();
  if (!/^---[ \t]*\n/.test(trimmed)) return null;
  const openEnd = trimmed.indexOf('\n');
  if (openEnd === -1) return null;

  const rest = trimmed.slice(openEnd + 1);
  const closeMatch = rest.match(/(?:^|\n)---[ \t]*(?:\n|$)/);
  if (!closeMatch || closeMatch.index === undefined) return null;

  const frontmatter = rest.slice(0, closeMatch.index);
  const body = rest.slice(closeMatch.index + closeMatch[0].length).trim();
  return { frontmatter, body };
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
  let inFence = false;
  let activeFenceLen = 0;

  const flush = () => {
    const content = buffer.join('\n').trim();
    if (currentHeading || content) {
      sections.push({ heading: currentHeading, content });
    }
    buffer = [];
  };

  for (const line of lines) {
    const fenceMatch = line.match(/^(`{3,})(.*)$/);
    if (fenceMatch) {
      const len = fenceMatch[1].length;
      const info = fenceMatch[2].trim();
      if (!inFence) {
        inFence = true;
        activeFenceLen = len;
      } else if (info.length === 0 && len >= activeFenceLen) {
        inFence = false;
        activeFenceLen = 0;
      }
      buffer.push(line);
      continue;
    }

    if (!inFence) {
      const headingMatch = line.match(/^###[ \t]+(.+?)[ \t]*$/);
      if (headingMatch) {
        flush();
        currentHeading = headingMatch[1].trim();
        continue;
      }
    }

    buffer.push(line);
  }

  flush();
  return sections;
}

type SectionKind =
  | 'steps'
  | 'expected'
  | 'actual'
  | 'problem'
  | 'proposal'
  | 'context'
  | 'description'
  | 'env'
  | 'unknown';

function classifyHeading(heading: string): SectionKind {
  const h = heading.toLowerCase();
  if (h.includes('steps to reproduce') || h.includes('复现步骤')) return 'steps';
  if (h.includes('expected behavior') || h.includes('预期行为')) return 'expected';
  if (h.includes('actual behavior') || h.includes('实际表现')) return 'actual';
  if (
    h.includes('problem or motivation') ||
    h.includes('problem / motivation') ||
    h.includes('痛点') ||
    h.includes('使用场景') ||
    h.includes('背景')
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
  if (!raw || raw.length > MAX_AI_FEEDBACK_CHARS) return false;
  return /`{3,}omt-feedback\b/i.test(raw) || /omt_feedback_version:[ \t]*1\b/i.test(raw);
}

export function parseAiFeedback(raw: string): ParsedAiFeedback | null {
  if (!raw || raw.length > MAX_AI_FEEDBACK_CHARS) return null;

  const block = extractBlock(raw);
  if (!block) return null;

  const parts = splitFrontmatter(block);
  if (!parts) return null;

  const meta: Record<string, string> = {};
  for (const line of parts.frontmatter.split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim().toLowerCase();
    const val = stripOuterQuotes(line.slice(idx + 1));
    if (key && val) {
      meta[key] = val;
    }
  }

  if (meta.omt_feedback_version !== '1') return null;

  const warnings: string[] = [];
  const rawBody = parts.body;

  // Determine scenario
  let scenario: AiFeedbackScenario = 'question';
  const rawType = (meta.type ?? '').toLowerCase();
  if (rawType === 'bug' || rawType === 'feature' || rawType === 'question') {
    scenario = rawType;
  } else if (/^\[bug\]/i.test(meta.title ?? '')) {
    scenario = 'bug';
    warnings.push(`未识别的 type "${meta.type ?? ''}"，已按标题推断为 bug。`);
  } else if (/^\[feature\]/i.test(meta.title ?? '')) {
    scenario = 'feature';
    warnings.push(`未识别的 type "${meta.type ?? ''}"，已按标题推断为 feature。`);
  } else if (/^\[question\]/i.test(meta.title ?? '')) {
    scenario = 'question';
    warnings.push(`未识别的 type "${meta.type ?? ''}"，已按标题推断为 question。`);
  } else {
    warnings.push(`未识别的 type "${meta.type ?? ''}"，已回退为 question。`);
  }

  const title = (meta.title ?? '').slice(0, MAX_TITLE_CHARS).trim();
  if (!title) {
    warnings.push('缺少 title 字段，请手动补充标题。');
  }

  const severityRaw = (meta.severity ?? '').toLowerCase();
  let severity: AiFeedbackSeverity | undefined;
  if (
    severityRaw === 'low' ||
    severityRaw === 'normal' ||
    severityRaw === 'high' ||
    severityRaw === 'critical'
  ) {
    severity = severityRaw;
  } else if (meta.severity) {
    warnings.push(`未识别的 severity "${meta.severity}"，已忽略。`);
  }

  const seenLabels = new Set<string>();
  const labels: string[] = [];
  for (const part of (meta.labels ?? '').split(',')) {
    const label = part.trim();
    if (!label || label.length > MAX_LABEL_CHARS) continue;
    // Allow printable characters except control/newline/angle brackets.
    if (/[<>]/.test(label)) continue;
    const lower = label.toLowerCase();
    if (seenLabels.has(lower)) continue;
    seenLabels.add(lower);
    labels.push(label);
    if (labels.length >= MAX_LABELS) break;
  }

  const area = normalizeArea(meta.area);
  if (meta.area && !area) {
    warnings.push(`未识别的模块 area "${meta.area}"，已保留当前默认模块。`);
  }

  const version = meta.version?.slice(0, MAX_META_CHARS).trim() || undefined;
  const browser = meta.browser?.slice(0, MAX_META_CHARS).trim() || undefined;

  const result: ParsedAiFeedback = {
    protocolVersion: 1,
    scenario,
    title,
    area,
    severity,
    version,
    browser,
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
        if (section.content) result.env = section.content;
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
