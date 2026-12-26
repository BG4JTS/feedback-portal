import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Sparkles,
  X,
} from 'lucide-react';
import type { ProjectConfig } from '../../shared/types';
import { buildPortalAiPrompt } from '../lib/ai-feedback-prompt';
import {
  isLikelyAiFeedback,
  MAX_AI_FEEDBACK_CHARS,
  parseAiFeedback,
  type ParsedAiFeedback,
} from '../lib/parse-ai-feedback';

export type AiPanelTab = 'import' | 'prompt';

export interface AiImportStatus {
  scenario: ParsedAiFeedback['scenario'];
  filledCount: number;
  severity?: ParsedAiFeedback['severity'];
  severityHasMatchingLabel?: boolean;
  warnings: string[];
}

interface AiFeedbackAssistantProps {
  project: ProjectConfig;
  prefilledVersion: string;
  prefilledBrowser: string;
  prefilledEnv: string;
  open: boolean;
  activeTab: AiPanelTab;
  status: AiImportStatus | null;
  onToggleOpen: () => void;
  onTabChange: (tab: AiPanelTab) => void;
  onApplyParsed: (parsed: ParsedAiFeedback) => void;
  onDismissStatus: () => void;
}

const SCENARIO_DISPLAY: Record<ParsedAiFeedback['scenario'], string> = {
  bug: 'Bug 报告',
  feature: '功能建议',
  question: '提问讨论',
};

const SEVERITY_DISPLAY: Record<NonNullable<ParsedAiFeedback['severity']>, string> = {
  low: 'low (轻微)',
  normal: 'normal (一般)',
  high: 'high (严重)',
  critical: 'critical (紧急)',
};

export function AiFeedbackAssistant({
  project,
  prefilledVersion,
  prefilledBrowser,
  prefilledEnv,
  open,
  activeTab,
  status,
  onToggleOpen,
  onTabChange,
  onApplyParsed,
  onDismissStatus,
}: AiFeedbackAssistantProps) {
  const [pasteInput, setPasteInput] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);

  const aiPrompt = useMemo(
    () =>
      buildPortalAiPrompt({
        project,
        version: prefilledVersion,
        browser: prefilledBrowser,
        env: prefilledEnv,
      }),
    [project, prefilledVersion, prefilledBrowser, prefilledEnv],
  );

  function runParse(raw: string): boolean {
    setParseError(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      setParseError('请先粘贴 AI 生成的反馈文本。');
      return false;
    }
    if (trimmed.length > MAX_AI_FEEDBACK_CHARS) {
      setParseError(`粘贴内容超过 ${MAX_AI_FEEDBACK_CHARS.toLocaleString()} 字符上限，请仅复制 omt-feedback 代码块。`);
      return false;
    }
    const parsed = parseAiFeedback(trimmed);
    if (!parsed) {
      setParseError('未识别到有效的 omt-feedback v1 代码块，请确认已完整复制 AI 输出。');
      return false;
    }
    setPasteInput('');
    setParseError(null);
    onApplyParsed(parsed);
    return true;
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = e.clipboardData.getData('text');
    if (pasted && isLikelyAiFeedback(pasted)) {
      // Allow browser default to finish or parse directly without dumping noise.
      e.preventDefault();
      setPasteInput(pasted);
      runParse(pasted);
    }
  }

  async function handleCopyPrompt() {
    setCopyError(null);
    try {
      await navigator.clipboard.writeText(aiPrompt);
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2000);
    } catch {
      setCopyError('无法自动复制，请展开下方提示词手动全选复制。');
    }
  }

  return (
    <div className="mt-4 space-y-2.5">
      {/* Main Swiss-editorial AI bar */}
      <div className="border border-border-default bg-canvas-elevated">
        <div
          className="px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap"
          style={{ boxShadow: 'inset 3px 0 0 0 var(--project-accent)' }}
        >
          <button
            type="button"
            onClick={onToggleOpen}
            className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
          >
            <Sparkles
              className="w-4 h-4 shrink-0"
              style={{ color: 'var(--project-accent)' }}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[13px] font-medium text-fg-default group-hover:text-accent-fg transition-colors">
                  AI 辅助整理与导入
                </span>
                <span className="text-[10px] font-mono-code uppercase px-1.5 py-0.5 border border-border-default bg-canvas-subtle text-fg-subtle">
                  omt-feedback v1
                </span>
              </div>
              <p className="text-[11px] text-fg-muted mt-0.5 hidden sm:block">
                复制提示词发给任意 AI 帮你梳理想法或复现步骤，再粘贴返回的 <code className="font-mono-code">omt-feedback</code> 代码块自动回填表单。
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onTabChange('prompt');
                if (!open) onToggleOpen();
              }}
              className={`px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer rounded-[2px] ${
                open && activeTab === 'prompt'
                  ? 'border-border-strong bg-fg-default text-canvas-default'
                  : 'border-border-default bg-canvas-default hover:border-border-strong text-fg-default'
              }`}
            >
              获取 AI 提示词
            </button>
            <button
              type="button"
              onClick={() => {
                onTabChange('import');
                if (!open) onToggleOpen();
              }}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border transition-colors cursor-pointer rounded-[2px] ${
                open && activeTab === 'import'
                  ? 'border-border-strong bg-fg-default text-canvas-default'
                  : 'border-border-default bg-canvas-default hover:border-border-strong text-fg-default'
              }`}
            >
              <ClipboardPaste className="w-3 h-3" />
              <span>导入结果</span>
            </button>
            <button
              type="button"
              onClick={onToggleOpen}
              className="w-7 h-7 flex items-center justify-center text-fg-subtle hover:text-fg-default cursor-pointer"
              aria-label={open ? '收起 AI 辅助面板' : '展开 AI 辅助面板'}
            >
              {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Expanded body */}
        {open && (
          <div className="border-t border-border-default bg-canvas-subtle/50">
            {/* Compact Tabs */}
            <div className="flex items-center border-b border-border-muted bg-canvas-subtle px-4 gap-5">
              <button
                type="button"
                onClick={() => onTabChange('prompt')}
                className={`py-2 text-[12px] font-medium border-b-2 -mb-px cursor-pointer transition-colors ${
                  activeTab === 'prompt'
                    ? 'border-border-strong text-fg-default'
                    : 'border-transparent text-fg-muted hover:text-fg-default'
                }`}
              >
                1. 复制 AI 整理提示词
              </button>
              <button
                type="button"
                onClick={() => onTabChange('import')}
                className={`py-2 text-[12px] font-medium border-b-2 -mb-px cursor-pointer transition-colors ${
                  activeTab === 'import'
                    ? 'border-border-strong text-fg-default'
                    : 'border-transparent text-fg-muted hover:text-fg-default'
                }`}
              >
                2. 粘贴 AI 输出并自动回填
              </button>
            </div>

            {activeTab === 'prompt' ? (
              <div className="p-4 space-y-3.5">
                <ol className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[12px]">
                  {[
                    {
                      step: '01',
                      title: '复制提示词',
                      desc:
                        prefilledEnv || prefilledVersion || prefilledBrowser
                          ? '已自动附带当前页面的环境信息，无隐私字段。'
                          : '包含标准格式协议，可粘贴到任意 AI 对话中。',
                    },
                    {
                      step: '02',
                      title: '与 AI 简短对话',
                      desc: '告诉 AI 遇到的问题或建议，回答 1～2 轮追问补齐细节。',
                    },
                    {
                      step: '03',
                      title: '贴回自动填表',
                      desc: '复制 AI 返回的 omt-feedback 代码块，切到「导入结果」一键回填。',
                    },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="border border-border-default bg-canvas-elevated p-3 space-y-1"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="text-[10px] font-mono-code font-medium"
                          style={{ color: 'var(--project-accent)' }}
                        >
                          {item.step}
                        </span>
                        <span className="font-medium text-fg-default">{item.title}</span>
                      </div>
                      <p className="text-[11px] text-fg-muted leading-relaxed">{item.desc}</p>
                    </div>
                  ))}
                </ol>

                <details className="border border-border-default bg-canvas-elevated">
                  <summary className="px-3 py-2 text-[11px] font-mono-code text-fg-muted hover:text-fg-default cursor-pointer select-none">
                    预览将复制的完整提示词（{aiPrompt.length} 字符）
                  </summary>
                  <pre className="px-3 pb-3 pt-1 max-h-56 overflow-auto whitespace-pre-wrap font-mono-code text-[11px] leading-relaxed text-fg-muted border-t border-border-muted bg-canvas-default">
                    {aiPrompt}
                  </pre>
                </details>

                {copyError && (
                  <div className="px-3 py-2 border border-danger-fg/40 bg-danger-subtle text-danger-fg text-[12px]">
                    {copyError}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium text-white transition-opacity hover:opacity-90 cursor-pointer rounded-[2px]"
                      style={{ backgroundColor: 'var(--project-accent)' }}
                    >
                      {copiedPrompt ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedPrompt ? '已复制提示词' : '复制 AI 整理提示词'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onTabChange('import')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium border border-border-default bg-canvas-elevated hover:border-border-strong text-fg-default cursor-pointer rounded-[2px]"
                    >
                      <ClipboardPaste className="w-3.5 h-3.5" />
                      <span>已有 AI 输出？去粘贴</span>
                    </button>
                  </div>

                  <span className="text-[11px] font-mono-code text-fg-subtle">
                    兼容 ChatGPT / Claude / Gemini / DeepSeek / Kimi
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-4 space-y-3">
                <textarea
                  rows={5}
                  value={pasteInput}
                  onChange={(e) => {
                    setPasteInput(e.target.value);
                    if (parseError) setParseError(null);
                  }}
                  onPaste={handlePaste}
                  placeholder={
                    '粘贴任意 AI 的完整回复（可包含前后聊天文字），检测到 ```omt-feedback 代码块后将自动解析并回填下方表单...'
                  }
                  className="w-full px-3 py-2 text-[12px] font-mono-code border border-border-default bg-canvas-elevated text-fg-default placeholder:text-fg-subtle focus:border-border-strong focus:outline-none rounded-[2px] resize-y"
                />

                {parseError && (
                  <div className="px-3 py-2 border border-danger-fg/40 bg-danger-subtle text-danger-fg text-[12px] flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{parseError}</span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => runParse(pasteInput)}
                      disabled={!pasteInput.trim()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer rounded-[2px]"
                      style={{ backgroundColor: 'var(--project-accent)' }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>解析并回填表单</span>
                    </button>
                    {pasteInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setPasteInput('');
                          setParseError(null);
                        }}
                        className="px-2.5 py-1.5 text-[12px] text-fg-muted hover:text-fg-default cursor-pointer"
                      >
                        清空
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => onTabChange('prompt')}
                    className="text-[11px] text-accent-fg hover:underline cursor-pointer"
                  >
                    还没有整理？先复制 AI 提示词 →
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Parse result confirmation / warning strip */}
      {status && (
        <div className="px-4 py-2.5 border border-open-fg/40 bg-canvas-elevated text-[12px] flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap text-fg-default">
              <Check className="w-3.5 h-3.5 text-open-fg shrink-0" />
              <span>
                已自动识别为 <strong>{SCENARIO_DISPLAY[status.scenario]}</strong> 并回填{' '}
                <span className="font-mono-code font-medium">{status.filledCount}</span> 个字段，请核对后提交。
              </span>
              {status.severity && (
                <span className="text-[10px] font-mono-code px-1.5 py-0.5 border border-border-default bg-canvas-subtle text-fg-muted">
                  severity: {SEVERITY_DISPLAY[status.severity]}
                  {status.severityHasMatchingLabel === false ? '（仓库暂无对应标签）' : ''}
                </span>
              )}
            </div>
            {status.warnings.length > 0 && (
              <ul className="pl-5 list-disc text-[11px] text-attention-fg space-y-0.5">
                {status.warnings.map((w, idx) => (
                  <li key={`${w}-${idx}`}>{w}</li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={onDismissStatus}
            className="text-fg-subtle hover:text-fg-default cursor-pointer shrink-0 mt-0.5"
            aria-label="关闭提示"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
