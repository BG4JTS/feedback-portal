import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  Loader2,
  ShieldAlert,
  Sparkles,
  Tag,
} from 'lucide-react';
import { checkSensitiveContent } from '../../shared/sensitiveCheck';
import type {
  AuthStatusResponse,
  FeedbackIssue,
  FeedbackLabel,
  ProjectConfig,
} from '../../shared/types';
import { createIssue, fetchIssues, fetchProjectLabels } from '../lib/api';
import {
  FEATURE_AREAS,
  isLikelyAiFeedback,
  parseAiFeedback,
  type ParsedAiFeedback,
} from '../lib/parse-ai-feedback';
import {
  AiFeedbackAssistant,
  type AiImportStatus,
  type AiPanelTab,
} from './AiFeedbackAssistant';
import { GitHubMarkIcon } from './GhIcons';
import { LabelPill } from './LabelPill';
import { MarkdownBody } from './MarkdownBody';
import { TurnstileWidget } from './TurnstileWidget';

type ScenarioId = 'bug' | 'feature' | 'question';

function parseEnvPairs(envText: string): Array<{ key: string; value: string }> {
  if (!envText.trim()) return [];
  const pairs: Array<{ key: string; value: string }> = [];
  for (const rawLine of envText.split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = line.match(/^-\s+\*\*([^*]+)\*\*:\s*(.+)$/);
    if (match) {
      pairs.push({ key: match[1].trim(), value: match[2].trim() });
    }
  }
  return pairs;
}

interface NewIssueViewProps {
  project: ProjectConfig;
  auth: AuthStatusResponse | null;
  isDark: boolean;
  onNavigate: (path: string) => void;
}

export function NewIssueView({ project, auth, isDark, onNavigate }: NewIssueViewProps) {
  const [scenario, setScenario] = useState<ScenarioId>('bug');
  const [editorMode, setEditorMode] = useState<'guided' | 'markdown'>('guided');
  const [mdTab, setMdTab] = useState<'write' | 'preview'>('write');

  // Common fields (NEVER disabled so typing always works immediately)
  const [title, setTitle] = useState('');
  const [guestName, setGuestName] = useState(() => localStorage.getItem('fb_guest_name') || '');
  const [selectedLabels, setSelectedLabels] = useState<string[]>(project.defaultLabels ?? []);
  const [repoLabels, setRepoLabels] = useState<FeedbackLabel[]>([]);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [confirmPublicSecurity, setConfirmPublicSecurity] = useState(false);

  // Auto-prefilled OMT diagnostics from URL
  const [prefilledVersion, setPrefilledVersion] = useState('');
  const [prefilledBrowser, setPrefilledBrowser] = useState('');
  const [prefilledEnv, setPrefilledEnv] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);

  // Guided fields
  const [bugSteps, setBugSteps] = useState('');
  const [bugActual, setBugActual] = useState('');
  const [bugExpected, setBugExpected] = useState('');
  const [featureArea, setFeatureArea] = useState<string>(FEATURE_AREAS[0]);
  const [featureProblem, setFeatureProblem] = useState('');
  const [featureProposal, setFeatureProposal] = useState('');
  const [freeBody, setFreeBody] = useState('');

  // Raw Markdown fallback
  const [rawBody, setRawBody] = useState('');

  // AI-assisted import / prompt panel
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTab, setAiTab] = useState<AiPanelTab>('import');
  const [aiStatus, setAiStatus] = useState<AiImportStatus | null>(null);
  const [pendingMdAiFeedback, setPendingMdAiFeedback] = useState<ParsedAiFeedback | null>(null);

  // Similar issues duplicate hint
  const [similarIssues, setSimilarIssues] = useState<FeedbackIssue[]>([]);
  const [searchingSimilar, setSearchingSimilar] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize from URL query parameters strictly once per project slug + search string
  const initializedKeyRef = useRef<string>('');
  useEffect(() => {
    const key = `${project.slug}:${window.location.search}`;
    if (initializedKeyRef.current === key) return;
    initializedKeyRef.current = key;

    const params = new URLSearchParams(window.location.search);
    const tplParam = (params.get('template') || '').toLowerCase();
    const versionParam = params.get('version')?.trim() || '';
    const browserParam = params.get('browser')?.trim() || '';
    const envParam = params.get('env')?.trim() || '';
    const titleParam = params.get('title')?.trim() || '';
    const bodyParam = params.get('body')?.trim() || '';
    const labelsParam = params.get('labels')?.trim() || '';
    const aiParam = (params.get('ai') || '').toLowerCase();

    if (aiParam === 'import') {
      setAiOpen(true);
      setAiTab('import');
    } else if (aiParam === '1' || aiParam === 'true' || aiParam === 'prompt') {
      setAiOpen(true);
      setAiTab('prompt');
    }

    setPrefilledVersion(versionParam);
    setPrefilledBrowser(browserParam);
    setPrefilledEnv(envParam);
    setIncludeDiagnostics(Boolean(versionParam || browserParam || envParam));

    const defaults = project.defaultLabels ?? [];
    if (tplParam.includes('feature')) {
      setScenario('feature');
      setSelectedLabels(Array.from(new Set(['enhancement', ...defaults])));
    } else if (tplParam.includes('bug')) {
      setScenario('bug');
      setSelectedLabels(Array.from(new Set(['bug', ...defaults])));
    } else if (bodyParam) {
      setScenario('question');
      setEditorMode('markdown');
      setRawBody(bodyParam);
      const qLabels = labelsParam
        ? labelsParam.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      setSelectedLabels(Array.from(new Set([...defaults, ...qLabels])));
    } else {
      setScenario('bug');
      setSelectedLabels(Array.from(new Set(['bug', ...defaults])));
    }

    if (titleParam) setTitle(titleParam);
  }, [project.slug, project.defaultLabels]);

  useEffect(() => {
    let active = true;
    fetchProjectLabels(project.slug)
      .then((res) => {
        if (active) setRepoLabels(res.labels);
      })
      .catch(() => {
        if (active) setRepoLabels([]);
      });
    return () => {
      active = false;
    };
  }, [project.slug]);

  // Debounced similar issues detection
  useEffect(() => {
    const cleanTitle = title.replace(/^\[(Bug|Feature)\]:\s*/i, '').trim();
    if (cleanTitle.length < 4) {
      setSimilarIssues([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearchingSimilar(true);
      fetchIssues({
        slug: project.slug,
        state: 'all',
        q: cleanTitle,
        page: 1,
        perPage: 3,
      })
        .then((res) => setSimilarIssues(res.items.slice(0, 3)))
        .catch(() => setSimilarIssues([]))
        .finally(() => setSearchingSimilar(false));
    }, 500);

    return () => window.clearTimeout(timer);
  }, [title, project.slug]);

  const envPairs = useMemo(() => parseEnvPairs(prefilledEnv), [prefilledEnv]);
  const hasDiagnostics = Boolean(prefilledVersion || prefilledBrowser || prefilledEnv);

  function selectScenario(next: ScenarioId) {
    setScenario(next);
    const defaults = project.defaultLabels ?? [];
    if (next === 'bug') {
      setSelectedLabels(Array.from(new Set(['bug', ...defaults])));
    } else if (next === 'feature') {
      setSelectedLabels(Array.from(new Set(['enhancement', ...defaults])));
    } else {
      setSelectedLabels(Array.from(new Set(['question', ...defaults])));
    }
  }

  function applyParsedAiFeedback(parsed: ParsedAiFeedback) {
    let filledCount = 0;

    setScenario(parsed.scenario);
    setEditorMode('guided');
    setPendingMdAiFeedback(null);

    if (parsed.title) {
      setTitle(parsed.title);
      filledCount += 1;
    }

    // Preserve URL-prefilled diagnostics when the parsed block omits them.
    if (parsed.version) {
      setPrefilledVersion(parsed.version);
      filledCount += 1;
    }
    if (parsed.browser) {
      setPrefilledBrowser(parsed.browser);
      filledCount += 1;
    }
    if (parsed.env) {
      setPrefilledEnv(parsed.env);
      setIncludeDiagnostics(true);
      filledCount += 1;
    }

    const defaults = project.defaultLabels ?? [];
    if (parsed.labels.length > 0) {
      setSelectedLabels(Array.from(new Set([...defaults, ...parsed.labels])));
      filledCount += 1;
    } else {
      const scenarioLabel =
        parsed.scenario === 'bug'
          ? 'bug'
          : parsed.scenario === 'feature'
            ? 'enhancement'
            : 'question';
      setSelectedLabels(Array.from(new Set([scenarioLabel, ...defaults])));
    }

    if (parsed.scenario === 'bug') {
      if (parsed.bugSteps) {
        setBugSteps(parsed.bugSteps);
        filledCount += 1;
      }
      if (parsed.bugExpected) {
        setBugExpected(parsed.bugExpected);
        filledCount += 1;
      }
      const actualParts = [parsed.bugActual, parsed.additionalContext, parsed.freeBody].filter(
        Boolean,
      );
      if (actualParts.length > 0) {
        setBugActual(actualParts.join('\n\n'));
        filledCount += 1;
      }
    } else if (parsed.scenario === 'feature') {
      if (parsed.area) {
        setFeatureArea(parsed.area);
        filledCount += 1;
      }
      if (parsed.featureProblem) {
        setFeatureProblem(parsed.featureProblem);
        filledCount += 1;
      }
      const proposalParts = [
        parsed.featureProposal,
        parsed.additionalContext,
        parsed.freeBody,
      ].filter(Boolean);
      if (proposalParts.length > 0) {
        setFeatureProposal(proposalParts.join('\n\n'));
        filledCount += 1;
      }
    } else {
      const details = parsed.freeBody || parsed.rawBody;
      if (details) {
        setFreeBody(details);
        filledCount += 1;
      }
    }

    const severityHasMatchingLabel = parsed.severity
      ? repoLabels.some((lbl) => {
          const lower = lbl.name.toLowerCase();
          return lower === parsed.severity || lower === `severity:${parsed.severity}`;
        })
      : undefined;

    setAiStatus({
      scenario: parsed.scenario,
      filledCount,
      severity: parsed.severity,
      severityHasMatchingLabel,
      warnings: parsed.warnings,
    });
    setAiOpen(false);
    setError(null);
  }

  function handleTitlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text');
    if (!pasted || !isLikelyAiFeedback(pasted)) return;
    const parsed = parseAiFeedback(pasted);
    if (!parsed) return;
    e.preventDefault();
    applyParsedAiFeedback(parsed);
  }

  function handleMarkdownPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = e.clipboardData.getData('text');
    if (!pasted || !isLikelyAiFeedback(pasted)) return;
    const parsed = parseAiFeedback(pasted);
    if (!parsed) return;
    setPendingMdAiFeedback(parsed);
  }

  function composeMarkdownBody(): string {
    if (editorMode === 'markdown') {
      return rawBody.trim();
    }

    const sections: string[] = [];

    if (scenario === 'bug') {
      if (includeDiagnostics && hasDiagnostics) {
        if (prefilledVersion) sections.push(`### Version\n${prefilledVersion}`);
        if (prefilledBrowser) sections.push(`### Browser & OS\n${prefilledBrowser}`);
        if (prefilledEnv) {
          sections.push(`### Environment Summary\n${prefilledEnv}`);
        }
      }
      if (bugSteps.trim()) sections.push(`### Steps to Reproduce\n${bugSteps.trim()}`);
      if (bugActual.trim()) sections.push(`### Actual Behavior\n${bugActual.trim()}`);
      if (bugExpected.trim()) sections.push(`### Expected Behavior\n${bugExpected.trim()}`);
      return sections.join('\n\n');
    }

    if (scenario === 'feature') {
      sections.push(`### Feature Area\n${featureArea}`);
      if (featureProblem.trim()) {
        sections.push(`### Problem / Motivation\n${featureProblem.trim()}`);
      }
      if (featureProposal.trim()) {
        sections.push(`### Proposed Solution\n${featureProposal.trim()}`);
      }
      if (includeDiagnostics && hasDiagnostics) {
        if (prefilledVersion) sections.push(`### Version\n${prefilledVersion}`);
        if (prefilledBrowser) sections.push(`### Browser & OS\n${prefilledBrowser}`);
        if (prefilledEnv) sections.push(`### Environment Summary\n${prefilledEnv}`);
      }
      return sections.join('\n\n');
    }

    if (freeBody.trim()) sections.push(freeBody.trim());
    if (includeDiagnostics && hasDiagnostics) {
      if (prefilledVersion) sections.push(`### Version\n${prefilledVersion}`);
      if (prefilledBrowser) sections.push(`### Browser & OS\n${prefilledBrowser}`);
      if (prefilledEnv) sections.push(`### Environment Summary\n${prefilledEnv}`);
    }
    return sections.join('\n\n');
  }

  function composeFinalTitle(): string {
    const trimmed = title.trim();
    if (!trimmed) return '';
    if (scenario === 'bug' && !/^\[Bug\]/i.test(trimmed)) return `[Bug]: ${trimmed}`;
    if (scenario === 'feature' && !/^\[Feature\]/i.test(trimmed)) return `[Feature]: ${trimmed}`;
    return trimmed;
  }

  function buildGitHubFallbackUrl(): string {
    const qs = new URLSearchParams();
    const finalTitle = composeFinalTitle();
    const finalBody = composeMarkdownBody();
    if (finalTitle) qs.set('title', finalTitle);
    if (finalBody) qs.set('body', finalBody.slice(0, 6000));
    if (selectedLabels.length > 0) qs.set('labels', selectedLabels.join(','));
    return `https://github.com/${project.repo}/issues/new?${qs.toString()}`;
  }

  async function handleCopyMarkdown() {
    const content = `# ${composeFinalTitle() || 'Feedback'}\n\n${composeMarkdownBody()}`.trim();
    await navigator.clipboard.writeText(content).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  function switchEditorMode() {
    if (editorMode === 'guided') {
      const assembled = composeMarkdownBody();
      if (assembled) setRawBody(assembled);
      setEditorMode('markdown');
    } else {
      setEditorMode('guided');
    }
  }

  const canDirectSubmit = Boolean(auth?.user || auth?.anonymousEnabled);
  const canPickLabels = Boolean(!auth?.user || auth?.isAdmin || auth?.demoMode);
  const needTurnstile = Boolean(!auth?.user && auth?.turnstileSiteKey && !auth?.demoMode);
  const securityReportUrl = `https://github.com/${project.repo}/security/advisories/new`;
  const sensitiveCheck = useMemo(
    () =>
      checkSensitiveContent(
        `${title}\n${bugSteps}\n${bugActual}\n${bugExpected}\n${featureProblem}\n${featureProposal}\n${freeBody}\n${rawBody}`
      ),
    [title, bugSteps, bugActual, bugExpected, featureProblem, featureProposal, freeBody, rawBody]
  );
  const loginHref = `/api/auth/login?returnTo=${encodeURIComponent(
    window.location.pathname + window.location.search
  )}`;

  function toggleLabel(name: string) {
    setSelectedLabels((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setError(null);

    if (!canDirectSubmit) {
      window.open(buildGitHubFallbackUrl(), '_blank', 'noopener,noreferrer');
      return;
    }

    if (needTurnstile && !turnstileToken) {
      setError('请先完成人机验证');
      return;
    }

    if (sensitiveCheck.secrets.length > 0) {
      setError(
        `检测到疑似敏感凭据（${sensitiveCheck.secrets.join('、')}），请先脱敏移除后再提交公开 Issue。`
      );
      return;
    }

    if (sensitiveCheck.securityKeywords.length > 0 && !confirmPublicSecurity) {
      setError('检测到疑似安全漏洞相关描述，请先确认不含可利用漏洞详情，或改走私密漏洞上报通道。');
      return;
    }

    setSubmitting(true);
    try {
      if (!auth?.user && guestName.trim()) {
        localStorage.setItem('fb_guest_name', guestName.trim());
      }
      const res = await createIssue(project.slug, {
        title: composeFinalTitle(),
        body: composeMarkdownBody(),
        labels: canPickLabels ? selectedLabels : undefined,
        guestName: auth?.user ? undefined : guestName.trim() || 'Anonymous',
        turnstileToken: needTurnstile ? turnstileToken : undefined,
      });
      onNavigate(`/${project.slug}/issues/${res.issue.number}`);
    } catch (err: unknown) {
      if (needTurnstile) {
        setTurnstileToken('');
        setTurnstileResetKey((k) => k + 1);
      }
      setError(err instanceof Error ? err.message : '提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }

  const fieldClass =
    'w-full px-3 py-2 text-[13px] border border-border-default bg-canvas-default focus:bg-canvas-elevated text-fg-default placeholder:text-fg-subtle focus:border-border-strong focus:outline-none rounded-[2px] transition-colors';

  return (
    <div className="max-w-[1080px] mx-auto px-4 sm:px-6 py-8">
      {/* Top Back Bar */}
      <div className="pb-4 border-b border-border-default flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate(`/${project.slug}/issues`)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-fg-muted hover:text-fg-default cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{project.name}</span>
          </button>
          <span className="text-border-default font-mono-code">/</span>
          <h1 className="text-[14px] font-semibold text-fg-default">新建反馈</h1>
        </div>

        <button
          type="button"
          onClick={switchEditorMode}
          className="text-[11px] font-mono-code text-fg-muted hover:text-fg-default border border-border-default px-2.5 py-1 bg-canvas-elevated hover:border-border-strong cursor-pointer rounded-[2px]"
        >
          {editorMode === 'guided' ? 'RAW MARKDOWN' : 'GUIDED FORM'}
        </button>
      </div>

      {/* Public disclosure & 0-day warning */}
      <div className="mt-4 px-4 py-3 border border-danger-fg/35 bg-danger-subtle/50 text-[12px] text-fg-default flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2.5 min-w-0">
          <ShieldAlert className="w-4 h-4 text-danger-fg shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <span className="font-semibold">提交内容将直接公开</span>：所有反馈都会同步为{' '}
            <span className="font-mono-code text-[11px]">{project.repo}</span> 的公开 Issue。
            请勿提交 <strong>0-day 安全漏洞、攻击 PoC、密码、API Key 或私人数据</strong>。
          </div>
        </div>
        <a
          href={securityReportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 shrink-0 text-[11px] font-medium text-danger-fg hover:underline"
        >
          <span>私密上报安全漏洞</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </a>
      </div>

      {/* Read-only notice when server has no GITHUB_TOKEN & no OAuth */}
      {auth && !canDirectSubmit && (
        <div className="mt-4 px-4 py-2.5 border border-attention-fg/40 bg-attention-subtle text-[12px] text-fg-default flex items-center justify-between gap-3 flex-wrap">
          <span>
            当前环境未配置服务端 <code className="font-mono-code text-[11px]">GITHUB_TOKEN</code> 或 GitHub OAuth，仍可正常填写草稿并一键带内容跳转至 GitHub 提交。
          </span>
        </div>
      )}

      {/* AI-assisted prompt & omt-feedback v1 parser */}
      <AiFeedbackAssistant
        project={project}
        prefilledVersion={prefilledVersion}
        prefilledBrowser={prefilledBrowser}
        prefilledEnv={prefilledEnv}
        open={aiOpen}
        activeTab={aiTab}
        status={aiStatus}
        onToggleOpen={() => setAiOpen((v) => !v)}
        onTabChange={setAiTab}
        onApplyParsed={applyParsedAiFeedback}
        onDismissStatus={() => setAiStatus(null)}
      />

      {/* Diagnostics Structured Key-Value Strip (OMT prefill) */}
      {hasDiagnostics && (
        <div className="mt-4 border border-border-default bg-canvas-elevated">
          <div className="px-4 py-2 bg-canvas-subtle border-b border-border-muted flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[11px] font-mono-code uppercase tracking-wider text-fg-default">
              Attached Diagnostics · 脱敏环境摘要
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-fg-muted cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeDiagnostics}
                onChange={(e) => setIncludeDiagnostics(e.target.checked)}
                className="accent-fg-default"
              />
              <span>提交时附带</span>
            </label>
          </div>
          {includeDiagnostics && (
            <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y divide-border-muted text-[11px] font-mono-code">
              {prefilledVersion && (
                <div className="px-3 py-2">
                  <div className="text-fg-subtle uppercase text-[10px]">version</div>
                  <div className="text-fg-default mt-0.5 truncate">{prefilledVersion}</div>
                </div>
              )}
              {prefilledBrowser && (
                <div className="px-3 py-2">
                  <div className="text-fg-subtle uppercase text-[10px]">browser</div>
                  <div className="text-fg-default mt-0.5 truncate">{prefilledBrowser}</div>
                </div>
              )}
              {envPairs.map((pair, idx) => (
                <div key={`${pair.key}-${idx}`} className="px-3 py-2">
                  <div className="text-fg-subtle uppercase text-[10px] truncate">{pair.key}</div>
                  <div className="text-fg-default mt-0.5 truncate" title={pair.value}>
                    {pair.value}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Split Form */}
      <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-6">
        {/* Left: Crisp bordered editor panel */}
        <div className="border border-border-default bg-canvas-elevated">
          {/* Sharp 3-way scenario segmented tabs */}
          <div className="grid grid-cols-3 border-b border-border-default bg-canvas-subtle divide-x divide-border-default">
            {[
              { id: 'bug' as const, code: 'BUG', label: '报告 Bug' },
              { id: 'feature' as const, code: 'FEAT', label: '功能建议' },
              { id: 'question' as const, code: 'DISC', label: '提问讨论' },
            ].map((item) => {
              const active = scenario === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectScenario(item.id)}
                  className={`px-3 py-2.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-canvas-elevated text-fg-default shadow-[inset_0_-2px_0_0_var(--project-accent)]'
                      : 'text-fg-muted hover:text-fg-default hover:bg-canvas-hover'
                  }`}
                >
                  <span className="text-[13px] font-medium">{item.label}</span>
                  <span className="text-[10px] font-mono-code text-fg-subtle hidden sm:inline">
                    {item.code}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="p-5 space-y-5">
            {/* Title */}
            <div>
              <label
                htmlFor="issue-title"
                className="block text-[11px] font-mono-code uppercase tracking-wider text-fg-muted mb-1.5"
              >
                Title <span className="text-danger-fg">*</span>
              </label>
              <input
                id="issue-title"
                type="text"
                required
                minLength={2}
                maxLength={256}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onPaste={handleTitlePaste}
                placeholder={
                  scenario === 'bug'
                    ? '简明描述问题现象，如：暗黑模式下切换壁纸后边框闪白'
                    : scenario === 'feature'
                      ? '简明描述你的建议，如：支持快捷键一键隐藏桌面小组件'
                      : '简明描述你的问题'
                }
                className={`${fieldClass} text-[14px] font-medium`}
              />

              {/* Duplicate detection rows */}
              {(searchingSimilar || similarIssues.length > 0) && (
                <div className="mt-2 border border-border-default bg-canvas-subtle">
                  <div className="px-3 py-1.5 border-b border-border-muted text-[11px] font-mono-code text-fg-subtle">
                    {searchingSimilar
                      ? 'CHECKING SIMILAR ISSUES...'
                      : 'SIMILAR EXISTING ISSUES · 可直接前往 +1 顶帖'}
                  </div>
                  {similarIssues.length > 0 && (
                    <div className="divide-y divide-border-muted">
                      {similarIssues.map((sim) => (
                        <button
                          key={sim.id}
                          type="button"
                          onClick={() => onNavigate(`/${project.slug}/issues/${sim.number}`)}
                          className="w-full px-3 py-2 text-left text-[12px] hover:bg-canvas-elevated flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="truncate text-fg-default">
                            <span className="font-mono-code text-fg-subtle mr-2">#{sim.number}</span>
                            {sim.title}
                          </span>
                          <span className="font-mono-code text-[11px] text-fg-subtle shrink-0">
                            +{sim.reactions['+1']}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Guided Fields or Markdown */}
            {editorMode === 'guided' ? (
              scenario === 'bug' ? (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="bug-steps"
                      className="block text-[11px] font-mono-code uppercase tracking-wider text-fg-muted mb-1.5"
                    >
                      Steps to Reproduce · 复现步骤
                    </label>
                    <textarea
                      id="bug-steps"
                      rows={3}
                      value={bugSteps}
                      onChange={(e) => setBugSteps(e.target.value)}
                      placeholder={'1. 打开新标签页\n2. 点击 ...\n3. 观察到 ...'}
                      className={`${fieldClass} resize-y`}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="bug-actual"
                        className="block text-[11px] font-mono-code uppercase tracking-wider text-fg-muted mb-1.5"
                      >
                        Actual · 实际表现
                      </label>
                      <textarea
                        id="bug-actual"
                        rows={4}
                        value={bugActual}
                        onChange={(e) => setBugActual(e.target.value)}
                        placeholder="实际发生了什么？（支持 Markdown）"
                        className={`${fieldClass} resize-y`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="bug-expected"
                        className="block text-[11px] font-mono-code uppercase tracking-wider text-fg-muted mb-1.5"
                      >
                        Expected · 预期行为
                      </label>
                      <textarea
                        id="bug-expected"
                        rows={4}
                        value={bugExpected}
                        onChange={(e) => setBugExpected(e.target.value)}
                        placeholder="原本应该如何表现？"
                        className={`${fieldClass} resize-y`}
                      />
                    </div>
                  </div>
                </div>
              ) : scenario === 'feature' ? (
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="feat-area"
                      className="block text-[11px] font-mono-code uppercase tracking-wider text-fg-muted mb-1.5"
                    >
                      Area · 所属模块
                    </label>
                    <select
                      id="feat-area"
                      value={featureArea}
                      onChange={(e) => setFeatureArea(e.target.value)}
                      className={fieldClass}
                    >
                      {FEATURE_AREAS.map((area) => (
                        <option key={area} value={area}>
                          {area}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="feat-problem"
                      className="block text-[11px] font-mono-code uppercase tracking-wider text-fg-muted mb-1.5"
                    >
                      Problem · 痛点与场景
                    </label>
                    <textarea
                      id="feat-problem"
                      rows={3}
                      value={featureProblem}
                      onChange={(e) => setFeatureProblem(e.target.value)}
                      placeholder="你在什么场景下遇到了不便？"
                      className={`${fieldClass} resize-y`}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="feat-proposal"
                      className="block text-[11px] font-mono-code uppercase tracking-wider text-fg-muted mb-1.5"
                    >
                      Proposal · 期望方案
                    </label>
                    <textarea
                      id="feat-proposal"
                      rows={4}
                      value={featureProposal}
                      onChange={(e) => setFeatureProposal(e.target.value)}
                      placeholder="描述你期望的交互或功能细节（支持 Markdown）"
                      className={`${fieldClass} resize-y`}
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="free-body"
                    className="block text-[11px] font-mono-code uppercase tracking-wider text-fg-muted mb-1.5"
                  >
                    Details · 详细说明
                  </label>
                  <textarea
                    id="free-body"
                    rows={8}
                    value={freeBody}
                    onChange={(e) => setFreeBody(e.target.value)}
                    placeholder="支持完整 Markdown 语法..."
                    className={`${fieldClass} resize-y`}
                  />
                </div>
              )
            ) : (
              <div>
                <div className="flex items-center justify-between border-b border-border-default mb-3">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => setMdTab('write')}
                      className={`py-1.5 text-[12px] font-medium border-b-2 -mb-px cursor-pointer ${
                        mdTab === 'write'
                          ? 'border-border-strong text-fg-default'
                          : 'border-transparent text-fg-muted'
                      }`}
                    >
                      Write
                    </button>
                    <button
                      type="button"
                      onClick={() => setMdTab('preview')}
                      className={`py-1.5 text-[12px] font-medium border-b-2 -mb-px cursor-pointer ${
                        mdTab === 'preview'
                          ? 'border-border-strong text-fg-default'
                          : 'border-transparent text-fg-muted'
                      }`}
                    >
                      Preview
                    </button>
                  </div>
                  <span className="text-[10px] font-mono-code text-fg-subtle">GFM MARKDOWN</span>
                </div>

                {pendingMdAiFeedback && (
                  <div className="mb-3 px-3 py-2 border border-border-default bg-canvas-subtle text-[12px] flex items-center justify-between gap-3 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-fg-default">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--project-accent)' }} />
                      <span>检测到 <code className="font-mono-code">omt-feedback v1</code> 结构化反馈，是否自动解析并回填表单？</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => applyParsedAiFeedback(pendingMdAiFeedback)}
                        className="px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer rounded-[2px]"
                        style={{ backgroundColor: 'var(--project-accent)' }}
                      >
                        解析并回填
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingMdAiFeedback(null)}
                        className="px-2 py-1 text-[11px] text-fg-muted hover:text-fg-default cursor-pointer"
                      >
                        保留原文
                      </button>
                    </div>
                  </div>
                )}

                {mdTab === 'write' ? (
                  <textarea
                    rows={12}
                    value={rawBody}
                    onChange={(e) => setRawBody(e.target.value)}
                    onPaste={handleMarkdownPaste}
                    placeholder="使用 Markdown 撰写反馈内容，或粘贴 ```omt-feedback 代码块..."
                    className={`${fieldClass} font-mono-code text-[12px] resize-y`}
                  />
                ) : (
                  <div className="min-h-[240px] p-4 border border-border-muted bg-canvas-default">
                    <MarkdownBody content={rawBody} emptyText="暂无预览内容。" />
                  </div>
                )}
              </div>
            )}

            {/* Guest Name */}
            {!auth?.user && canDirectSubmit && (
              <div className="pt-4 border-t border-border-muted flex flex-col sm:flex-row sm:items-center gap-2.5">
                <label
                  htmlFor="guest-name"
                  className="text-[11px] font-mono-code uppercase tracking-wider text-fg-muted shrink-0"
                >
                  Author (optional)
                </label>
                <input
                  id="guest-name"
                  type="text"
                  maxLength={60}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="称呼（留空显示为 Anonymous）"
                  className={`${fieldClass} flex-1 py-1.5 text-[12px]`}
                />
                {auth?.oauthEnabled && (
                  <a
                    href={loginHref}
                    className="inline-flex items-center gap-1 text-[12px] text-accent-fg hover:underline shrink-0"
                  >
                    <GitHubMarkIcon className="w-3.5 h-3.5" />
                    <span>GitHub 登录</span>
                  </a>
                )}
              </div>
            )}

            {sensitiveCheck.secrets.length > 0 && (
              <div className="px-3 py-2.5 border border-danger-fg/50 bg-danger-subtle text-danger-fg text-[12px] flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  检测到疑似敏感凭据（<strong>{sensitiveCheck.secrets.join('、')}</strong>
                  ），已阻止提交。请删除或打码后再试（已泄露的密钥请立即吊销轮换）。
                </span>
              </div>
            )}

            {sensitiveCheck.secrets.length === 0 && sensitiveCheck.securityKeywords.length > 0 && (
              <div className="px-3 py-2.5 border border-attention-fg/50 bg-attention-subtle text-fg-default text-[12px] space-y-2">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-attention-fg shrink-0 mt-0.5" />
                  <span>
                    内容包含安全相关关键词（
                    <span className="font-mono-code text-[11px]">
                      {sensitiveCheck.securityKeywords.join(', ')}
                    </span>
                    ）。若涉及未修复漏洞或可复现 PoC，请勿公开提交，改用{' '}
                    <a
                      href={securityReportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-danger-fg font-medium underline"
                    >
                      私密漏洞上报通道
                    </a>
                    。
                  </span>
                </div>
                <label className="flex items-center gap-2 cursor-pointer text-[12px]">
                  <input
                    type="checkbox"
                    checked={confirmPublicSecurity}
                    onChange={(e) => setConfirmPublicSecurity(e.target.checked)}
                    className="accent-fg-default"
                  />
                  <span>我确认此内容不包含可被利用的安全漏洞详情或敏感信息，可以公开</span>
                </label>
              </div>
            )}

            {needTurnstile && auth?.turnstileSiteKey && (
              <TurnstileWidget
                siteKey={auth.turnstileSiteKey}
                action="create_issue"
                isDark={isDark}
                resetKey={turnstileResetKey}
                onVerify={setTurnstileToken}
                onExpire={() => setTurnstileToken('')}
              />
            )}

            {error && (
              <div className="px-3 py-2 border border-danger-fg/40 bg-danger-subtle text-danger-fg text-[12px]">
                {error}
              </div>
            )}

            {/* Action Bar */}
            <div className="pt-4 border-t border-border-muted flex items-center justify-between gap-3 flex-wrap">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium border border-border-default bg-canvas-default hover:border-border-strong text-fg-muted hover:text-fg-default cursor-pointer rounded-[2px]"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-open-fg" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? '已复制 Markdown' : '复制 Markdown'}</span>
              </button>

              <div className="flex items-center gap-2">
                {canDirectSubmit ? (
                  <button
                    type="submit"
                    disabled={!title.trim() || submitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer rounded-[2px]"
                    style={{ backgroundColor: 'var(--project-accent)' }}
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>提交反馈</span>
                  </button>
                ) : (
                  <a
                    href={buildGitHubFallbackUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-[12px] font-medium text-white transition-opacity hover:opacity-90 rounded-[2px]"
                    style={{ backgroundColor: 'var(--project-accent)' }}
                  >
                    <GitHubMarkIcon className="w-3.5 h-3.5" />
                    <span>前往 GitHub 提交</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Sidebar: Labels */}
        <aside className="space-y-4">
          <div className="border border-border-default bg-canvas-elevated">
            <div className="px-3.5 py-2 border-b border-border-muted bg-canvas-subtle flex items-center gap-1.5 text-[11px] font-mono-code uppercase tracking-wider text-fg-muted">
              <Tag className="w-3 h-3" />
              <span>Labels</span>
            </div>

            <div className="p-3.5">
              {!canPickLabels ? (
                <p className="text-[12px] text-fg-muted leading-relaxed">
                  普通 GitHub 用户提交时，标签将由维护者后续归类。
                </p>
              ) : repoLabels.length === 0 ? (
                <p className="text-[12px] text-fg-subtle">暂无可选标签</p>
              ) : (
                <>
                  {selectedLabels.length > 0 && (
                    <div className="flex flex-wrap gap-1 mb-3">
                      {repoLabels
                        .filter((l) => selectedLabels.includes(l.name))
                        .map((l) => (
                          <LabelPill key={l.id} label={l} isDark={isDark} />
                        ))}
                    </div>
                  )}
                  <div className="divide-y divide-border-muted max-h-64 overflow-y-auto border border-border-muted">
                    {repoLabels.map((lbl) => {
                      const active = selectedLabels.includes(lbl.name);
                      return (
                        <button
                          key={lbl.id}
                          type="button"
                          onClick={() => toggleLabel(lbl.name)}
                          className={`w-full px-2.5 py-1.5 text-left text-[12px] font-mono-code flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            active
                              ? 'bg-canvas-subtle text-fg-default font-medium'
                              : 'text-fg-muted hover:bg-canvas-hover hover:text-fg-default'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 shrink-0"
                              style={{ backgroundColor: `#${lbl.color}` }}
                            />
                            <span className="truncate">{lbl.name}</span>
                          </span>
                          {active && <Check className="w-3 h-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="border border-border-default bg-canvas-elevated p-3.5 text-[12px] text-fg-muted space-y-1.5 leading-relaxed">
            <div className="text-[10px] font-mono-code uppercase tracking-widest text-fg-subtle">
              Target Repository
            </div>
            <div className="font-mono-code text-[12px] text-fg-default">{project.repo}</div>
            <p className="pt-1">
              提交的内容会同步为公开 GitHub Issue，切勿包含 0-day 漏洞细节、密码、密钥或私人信息。
            </p>
            <a
              href={securityReportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 pt-0.5 text-[11px] text-danger-fg hover:underline"
            >
              <span>私密上报安全漏洞</span>
              <ArrowUpRight className="w-3 h-3" />
            </a>
          </div>
        </aside>
      </form>
    </div>
  );
}
