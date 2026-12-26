import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronUp,
  Loader2,
  RefreshCw,
  ShieldAlert,
  SmilePlus,
  Tag,
} from 'lucide-react';
import { checkSensitiveContent } from '../../shared/sensitiveCheck';
import type {
  AuthStatusResponse,
  FeedbackComment,
  FeedbackIssue,
  FeedbackLabel,
  ProjectConfig,
  ReactionContent,
} from '../../shared/types';
import {
  addReaction,
  createComment,
  fetchIssueDetail,
  fetchProjectLabels,
  updateIssue,
} from '../lib/api';
import { formatExactDate, formatRelativeTime } from '../lib/format';
import { AuthorAvatar } from './AuthorAvatar';
import { GitHubMarkIcon } from './GhIcons';
import { LabelPill } from './LabelPill';
import { MarkdownBody } from './MarkdownBody';
import { classifyIssueStage, STAGE_META } from './RoadmapBoardView';
import { TurnstileWidget } from './TurnstileWidget';

const REACTION_ITEMS: Array<{ content: ReactionContent; label: string }> = [
  { content: '+1', label: '+1' },
  { content: 'heart', label: 'heart' },
  { content: 'hooray', label: 'hooray' },
  { content: 'rocket', label: 'rocket' },
  { content: 'eyes', label: 'eyes' },
  { content: 'laugh', label: 'laugh' },
];

interface IssueDetailViewProps {
  project: ProjectConfig;
  issueNumber: number;
  auth: AuthStatusResponse | null;
  isDark: boolean;
  onNavigate: (path: string) => void;
}

export function IssueDetailView({
  project,
  issueNumber,
  auth,
  isDark,
  onNavigate,
}: IssueDetailViewProps) {
  const [issue, setIssue] = useState<FeedbackIssue | null>(null);
  const [comments, setComments] = useState<FeedbackComment[]>([]);
  const [repoLabels, setRepoLabels] = useState<FeedbackLabel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [commentBody, setCommentBody] = useState('');
  const [guestName, setGuestName] = useState(() => localStorage.getItem('fb_guest_name') || '');
  const [activeTab, setActiveTab] = useState<'write' | 'preview'>('write');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [confirmPublicSecurity, setConfirmPublicSecurity] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);
  const [reactionMessage, setReactionMessage] = useState<string | null>(null);
  const [updatingState, setUpdatingState] = useState(false);
  const [editingLabels, setEditingLabels] = useState(false);

  const loadDetail = useCallback(
    (forceRefresh = false) => {
      setLoading(true);
      setError(null);
      fetchIssueDetail(project.slug, issueNumber, forceRefresh)
        .then((res) => {
          setIssue(res.issue);
          setComments(res.comments);
        })
        .catch((err: unknown) => {
          setError(err instanceof Error ? err.message : '加载详情失败');
        })
        .finally(() => setLoading(false));
    },
    [project.slug, issueNumber]
  );

  useEffect(() => {
    loadDetail(false);
  }, [loadDetail]);

  useEffect(() => {
    fetchProjectLabels(project.slug)
      .then((res) => setRepoLabels(res.labels))
      .catch(() => setRepoLabels([]));
  }, [project.slug]);

  const canManageState = Boolean(
    auth?.isAdmin ||
      (auth?.user && issue && !issue.author.isGuest && auth.user.login === issue.author.login)
  );
  const canDirectSubmit = Boolean(auth?.user || auth?.anonymousEnabled);
  const needTurnstile = Boolean(!auth?.user && auth?.turnstileSiteKey && !auth?.demoMode);
  const securityReportUrl = `https://github.com/${project.repo}/security/advisories/new`;
  const sensitiveCheck = useMemo(() => checkSensitiveContent(commentBody), [commentBody]);

  async function handleCommentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!commentBody.trim() || submitting) return;
    setSubmitError(null);

    if (!canDirectSubmit && issue) {
      window.open(issue.htmlUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (needTurnstile && !turnstileToken) {
      setSubmitError('请先完成人机验证');
      return;
    }

    if (sensitiveCheck.secrets.length > 0) {
      setSubmitError(
        `检测到疑似敏感凭据（${sensitiveCheck.secrets.join('、')}），请先脱敏移除后再提交公开评论。`
      );
      return;
    }

    if (sensitiveCheck.securityKeywords.length > 0 && !confirmPublicSecurity) {
      setSubmitError('检测到疑似安全漏洞相关描述，请先确认不含可利用漏洞详情，或改走私密漏洞上报通道。');
      return;
    }

    setSubmitting(true);
    try {
      if (!auth?.user && guestName.trim()) {
        localStorage.setItem('fb_guest_name', guestName.trim());
      }
      const res = await createComment(project.slug, issueNumber, {
        body: commentBody.trim(),
        guestName: auth?.user ? undefined : guestName.trim() || 'Anonymous',
        turnstileToken: needTurnstile ? turnstileToken : undefined,
      });
      setComments((prev) => [...prev, res.comment]);
      setIssue((prev) => (prev ? { ...prev, commentsCount: prev.commentsCount + 1 } : prev));
      setCommentBody('');
      setConfirmPublicSecurity(false);
      setActiveTab('write');
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : '提交评论失败');
    } finally {
      if (needTurnstile) {
        setTurnstileToken('');
        setTurnstileResetKey((k) => k + 1);
      }
      setSubmitting(false);
    }
  }

  async function handleToggleState() {
    if (!issue || updatingState) return;
    setUpdatingState(true);
    setSubmitError(null);
    try {
      const nextState = issue.state === 'open' ? 'closed' : 'open';
      const nextReason = nextState === 'closed' ? 'completed' : 'reopened';
      const res = await updateIssue(project.slug, issue.number, {
        state: nextState,
        stateReason: nextReason,
      });
      setIssue(res.issue);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : '更新状态失败');
    } finally {
      setUpdatingState(false);
    }
  }

  async function handleToggleLabel(labelName: string) {
    if (!issue || !auth?.isAdmin) return;
    const currentNames = issue.labels.map((l) => l.name);
    const nextNames = currentNames.includes(labelName)
      ? currentNames.filter((n) => n !== labelName)
      : [...currentNames, labelName];
    try {
      const res = await updateIssue(project.slug, issue.number, { labels: nextNames });
      setIssue(res.issue);
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : '更新标签失败');
    }
  }

  async function handleReaction(content: ReactionContent) {
    if (!issue) return;
    setReactionPickerOpen(false);
    setReactionMessage(null);
    try {
      const res = await addReaction(project.slug, issue.number, content);
      if (res.reactions) {
        setIssue((prev) => (prev ? { ...prev, reactions: res.reactions! } : prev));
      } else {
        setIssue((prev) =>
          prev
            ? {
                ...prev,
                reactions: {
                  ...prev.reactions,
                  [content]: prev.reactions[content] + 1,
                  totalCount: prev.reactions.totalCount + 1,
                },
              }
            : prev
        );
      }
    } catch (err: unknown) {
      setReactionMessage(err instanceof Error ? err.message : '添加回应失败');
    }
  }

  if (loading) {
    return (
      <div className="max-w-[1080px] mx-auto px-4 sm:px-6 py-16 flex items-center justify-center text-fg-muted gap-2 text-xs font-mono-code">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span>LOADING ISSUE #{issueNumber}...</span>
      </div>
    );
  }

  if (error || !issue) {
    return (
      <div className="max-w-[1080px] mx-auto px-4 sm:px-6 py-16 text-center">
        <p className="text-xs font-mono-code text-danger-fg">{error || 'NOT FOUND'}</p>
        <button
          type="button"
          onClick={() => onNavigate(`/${project.slug}/issues`)}
          className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-border-default bg-canvas-elevated hover:border-border-strong cursor-pointer rounded-[2px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>返回列表</span>
        </button>
      </div>
    );
  }

  const stage = classifyIssueStage(issue, project);
  const stageMeta = STAGE_META[stage];
  const loginHref = `/api/auth/login?returnTo=${encodeURIComponent(window.location.pathname)}`;

  return (
    <div className="max-w-[1080px] mx-auto px-4 sm:px-6 py-8">
      {/* Top breadcrumb */}
      <div className="pb-4 border-b border-border-default flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2.5 text-[12px]">
          <button
            type="button"
            onClick={() => onNavigate(`/${project.slug}/issues`)}
            className="inline-flex items-center gap-1.5 font-medium text-fg-muted hover:text-fg-default cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{project.name}</span>
          </button>
          <span className="text-border-default font-mono-code">/</span>
          <span className="font-mono-code text-fg-subtle">#{issue.number}</span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadDetail(true)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-mono-code text-fg-subtle hover:text-fg-default cursor-pointer"
            title="刷新"
          >
            <RefreshCw className="w-3 h-3" />
            <span>REFRESH</span>
          </button>
          <a
            href={issue.htmlUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono-code border border-border-default bg-canvas-elevated hover:border-border-strong text-fg-muted hover:text-fg-default rounded-[2px]"
          >
            <GitHubMarkIcon className="w-3 h-3" />
            <span>GitHub</span>
            <ArrowUpRight className="w-3 h-3" />
          </a>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-6">
        {/* Left column */}
        <div className="min-w-0 space-y-5">
          {/* Primary Issue Panel */}
          <article className="border border-border-default bg-canvas-elevated">
            <div className="p-5 flex items-start gap-4 border-b border-border-muted">
              <button
                type="button"
                onClick={() => handleReaction('+1')}
                title="+1"
                className="w-12 py-1.5 border border-border-default bg-canvas-default hover:border-border-strong text-fg-default flex flex-col items-center justify-center shrink-0 cursor-pointer rounded-[2px]"
              >
                <ChevronUp className="w-3.5 h-3.5 -mb-0.5" />
                <span className="text-[12px] font-mono-code font-medium">
                  {issue.reactions['+1']}
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px] font-mono-code mb-1.5">
                  <span className="inline-flex items-center gap-1.5 text-fg-default font-medium">
                    <span className="w-2 h-2" style={{ backgroundColor: stageMeta.dotColor }} />
                    {stageMeta.code}
                  </span>
                  <span className="text-fg-subtle">#{issue.number}</span>
                </div>

                <h1 className="text-xl font-semibold text-fg-default leading-snug tracking-tight break-words">
                  {issue.title}
                </h1>

                <div className="mt-2.5 flex items-center flex-wrap gap-2 text-[12px] text-fg-muted">
                  <AuthorAvatar author={issue.author} size="sm" />
                  <span className="font-medium text-fg-default">{issue.author.displayName}</span>
                  {issue.author.isMaintainer && (
                    <span className="text-[10px] font-mono-code uppercase text-accent-fg border border-accent-fg/40 px-1 py-0.2">
                      maintainer
                    </span>
                  )}
                  {issue.author.isGuest && (
                    <span className="text-[10px] font-mono-code text-fg-subtle">[guest]</span>
                  )}
                  <span className="text-fg-subtle" title={formatExactDate(issue.createdAt)}>
                    {formatRelativeTime(issue.createdAt)}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-5">
              <MarkdownBody content={issue.body} />
            </div>

            {/* Flat Reactions Footer */}
            <div className="px-5 py-3 border-t border-border-muted bg-canvas-subtle/50 flex items-center flex-wrap gap-1.5">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setReactionPickerOpen((v) => !v)}
                  className="inline-flex items-center justify-center w-7 h-7 border border-border-default bg-canvas-elevated hover:border-border-strong text-fg-muted hover:text-fg-default cursor-pointer rounded-[2px]"
                  title="Reaction"
                >
                  <SmilePlus className="w-3.5 h-3.5" />
                </button>
                {reactionPickerOpen && (
                  <div className="absolute left-0 bottom-9 flex items-center border border-border-default bg-canvas-elevated z-30 divide-x divide-border-muted">
                    {REACTION_ITEMS.map((item) => (
                      <button
                        key={item.content}
                        type="button"
                        onClick={() => handleReaction(item.content)}
                        className="px-2 py-1 text-[11px] font-mono-code hover:bg-canvas-subtle cursor-pointer text-fg-default whitespace-nowrap"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {REACTION_ITEMS.filter((item) => issue.reactions[item.content] > 0).map((item) => (
                <button
                  key={item.content}
                  type="button"
                  onClick={() => handleReaction(item.content)}
                  className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-mono-code border border-border-default bg-canvas-elevated hover:border-border-strong text-fg-default cursor-pointer rounded-[2px]"
                >
                  <span className="text-fg-muted">{item.label}</span>
                  <span className="font-medium">{issue.reactions[item.content]}</span>
                </button>
              ))}

              {reactionMessage && (
                <span className="text-[11px] text-attention-fg ml-1">{reactionMessage}</span>
              )}
            </div>
          </article>

          {/* Comments Stream */}
          <section className="space-y-3">
            <div className="text-[11px] font-mono-code uppercase tracking-wider text-fg-subtle">
              Comments ({comments.length})
            </div>

            {comments.length > 0 && (
              <div className="border border-border-default bg-canvas-elevated divide-y divide-border-default">
                {comments.map((comment) => {
                  const isOfficial = Boolean(comment.author.isMaintainer);
                  return (
                    <div
                      key={comment.id}
                      className={`p-5 ${
                        isOfficial ? 'shadow-[inset_3px_0_0_0_var(--project-accent)]' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 text-[12px] text-fg-muted mb-3">
                        <AuthorAvatar author={comment.author} size="sm" />
                        <span className="font-medium text-fg-default">
                          {comment.author.displayName}
                        </span>
                        {isOfficial && (
                          <span className="text-[10px] font-mono-code uppercase text-accent-fg border border-accent-fg/40 px-1 py-0.2">
                            maintainer
                          </span>
                        )}
                        {comment.author.isGuest && (
                          <span className="text-[10px] font-mono-code text-fg-subtle">[guest]</span>
                        )}
                        <span className="text-fg-subtle" title={formatExactDate(comment.createdAt)}>
                          {formatRelativeTime(comment.createdAt)}
                        </span>
                      </div>
                      <MarkdownBody content={comment.body} emptyText="" />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Comment Composer (NEVER disabled) */}
          <form
            onSubmit={handleCommentSubmit}
            className="border border-border-default bg-canvas-elevated"
          >
            <div className="px-4 border-b border-border-default bg-canvas-subtle flex items-center justify-between gap-2">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setActiveTab('write')}
                  className={`py-2 text-[12px] font-medium border-b-2 -mb-px cursor-pointer ${
                    activeTab === 'write'
                      ? 'border-border-strong text-fg-default'
                      : 'border-transparent text-fg-muted'
                  }`}
                >
                  回复
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  className={`py-2 text-[12px] font-medium border-b-2 -mb-px cursor-pointer ${
                    activeTab === 'preview'
                      ? 'border-border-strong text-fg-default'
                      : 'border-transparent text-fg-muted'
                  }`}
                >
                  预览
                </button>
              </div>

              {!auth?.user && auth?.oauthEnabled && (
                <a href={loginHref} className="text-[11px] font-mono-code text-accent-fg hover:underline">
                  SIGN IN WITH GITHUB
                </a>
              )}
            </div>

            <div className="p-4 space-y-3">
              {!auth?.user && canDirectSubmit && (
                <input
                  type="text"
                  maxLength={60}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="访客称呼（选填，留空显示为 Anonymous）"
                  className="w-full sm:w-72 px-3 py-1.5 text-[12px] border border-border-default bg-canvas-default text-fg-default focus:border-border-strong focus:outline-none rounded-[2px]"
                />
              )}

              {activeTab === 'write' ? (
                <textarea
                  rows={4}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="输入评论内容（支持 Markdown）..."
                  className="w-full p-3 text-[13px] border border-border-default bg-canvas-default focus:bg-canvas-elevated text-fg-default placeholder:text-fg-subtle focus:border-border-strong focus:outline-none resize-y rounded-[2px]"
                />
              ) : (
                <div className="min-h-[104px] p-3 border border-border-muted bg-canvas-default">
                  <MarkdownBody content={commentBody} emptyText="暂无预览内容。" />
                </div>
              )}

              {sensitiveCheck.secrets.length > 0 && (
                <div className="px-3 py-2 border border-danger-fg/50 bg-danger-subtle text-danger-fg text-[12px] flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    检测到疑似敏感凭据（<strong>{sensitiveCheck.secrets.join('、')}</strong>
                    ），已阻止提交。请移除或打码后再试。
                  </span>
                </div>
              )}

              {sensitiveCheck.secrets.length === 0 && sensitiveCheck.securityKeywords.length > 0 && (
                <div className="px-3 py-2 border border-attention-fg/50 bg-attention-subtle text-fg-default text-[12px] space-y-1.5">
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-attention-fg shrink-0 mt-0.5" />
                    <span>
                      评论包含安全相关关键词，如涉及未修复漏洞或 PoC 请改走{' '}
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
                    <span>我确认此评论不包含可利用漏洞详情或敏感信息</span>
                  </label>
                </div>
              )}

              {needTurnstile && auth?.turnstileSiteKey && (
                <TurnstileWidget
                  siteKey={auth.turnstileSiteKey}
                  action="create_comment"
                  isDark={isDark}
                  resetKey={turnstileResetKey}
                  onVerify={setTurnstileToken}
                  onExpire={() => setTurnstileToken('')}
                />
              )}

              {submitError && (
                <div className="px-3 py-2 border border-danger-fg/40 bg-danger-subtle text-danger-fg text-[12px]">
                  {submitError}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-fg-subtle">
                  {auth?.user ? (
                    <span className="font-mono-code">@{auth.user.login}</span>
                  ) : (
                    <span className="font-mono-code">MARKDOWN SUPPORTED</span>
                  )}
                  <span className="mx-1.5">·</span>
                  <span>
                    公开评论，切勿包含密钥或{' '}
                    <a
                      href={securityReportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-danger-fg hover:underline"
                    >
                      安全漏洞详情
                    </a>
                  </span>
                </span>

                <div className="flex items-center gap-2">
                  {canManageState && (
                    <button
                      type="button"
                      disabled={updatingState}
                      onClick={handleToggleState}
                      className="px-3 py-1.5 text-[12px] font-medium border border-border-default bg-canvas-default hover:border-border-strong text-fg-default disabled:opacity-50 cursor-pointer rounded-[2px]"
                    >
                      {issue.state === 'open' ? '标记关闭' : '重新打开'}
                    </button>
                  )}

                  {canDirectSubmit ? (
                    <button
                      type="submit"
                      disabled={!commentBody.trim() || submitting}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-medium text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer rounded-[2px]"
                      style={{ backgroundColor: 'var(--project-accent)' }}
                    >
                      {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>发送</span>
                    </button>
                  ) : (
                    <a
                      href={issue.htmlUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[12px] font-medium text-white rounded-[2px]"
                      style={{ backgroundColor: 'var(--project-accent)' }}
                    >
                      <GitHubMarkIcon className="w-3.5 h-3.5" />
                      <span>在 GitHub 回复</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          </form>
        </div>

        {/* Right Sidebar */}
        <aside className="space-y-4">
          <div className="border border-border-default bg-canvas-elevated">
            <div className="px-3.5 py-2 border-b border-border-muted bg-canvas-subtle flex items-center justify-between text-[11px] font-mono-code uppercase tracking-wider text-fg-muted">
              <span className="flex items-center gap-1.5">
                <Tag className="w-3 h-3" />
                Labels
              </span>
              {auth?.isAdmin && repoLabels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEditingLabels((v) => !v)}
                  className="text-fg-default underline cursor-pointer normal-case"
                >
                  {editingLabels ? '完成' : '编辑'}
                </button>
              )}
            </div>

            <div className="p-3.5">
              {issue.labels.length === 0 ? (
                <p className="text-[12px] text-fg-subtle">无标签</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {issue.labels.map((lbl) => (
                    <LabelPill key={lbl.id} label={lbl} isDark={isDark} />
                  ))}
                </div>
              )}

              {editingLabels && auth?.isAdmin && (
                <div className="mt-3 pt-3 border-t border-border-muted divide-y divide-border-muted border border-border-muted max-h-56 overflow-y-auto">
                  {repoLabels.map((lbl) => {
                    const selected = issue.labels.some((l) => l.name === lbl.name);
                    return (
                      <button
                        key={lbl.id}
                        type="button"
                        onClick={() => handleToggleLabel(lbl.name)}
                        className="w-full px-2.5 py-1.5 text-left text-[12px] font-mono-code hover:bg-canvas-hover flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2 h-2 shrink-0"
                            style={{ backgroundColor: `#${lbl.color}` }}
                          />
                          <span className="truncate text-fg-default">{lbl.name}</span>
                        </span>
                        {selected && <Check className="w-3 h-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="border border-border-default bg-canvas-elevated p-3.5 space-y-2 text-[12px]">
            <div className="text-[10px] font-mono-code uppercase tracking-widest text-fg-subtle">
              Metadata
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-fg-subtle">状态</span>
              <span className="font-mono-code text-fg-default">{stageMeta.title}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-fg-subtle">项目</span>
              <span className="text-fg-default font-medium">{project.name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-fg-subtle">仓库</span>
              <a
                href={`https://github.com/${project.repo}`}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono-code text-accent-fg hover:underline truncate"
              >
                {project.repo}
              </a>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
