import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type {
  AuthStatusResponse,
  FeedbackIssue,
  FeedbackLabel,
  ProjectConfig,
} from '../../shared/types';
import { addReaction, fetchIssues, fetchProjectLabels } from '../lib/api';
import { formatExactDate, formatRelativeTime } from '../lib/format';
import { LabelPill } from './LabelPill';
import { classifyIssueStage, RoadmapBoardView, STAGE_META } from './RoadmapBoardView';

type SortOption = 'reactions' | 'newest' | 'comments' | 'updated' | 'oldest';

const SORT_LABELS: Record<SortOption, string> = {
  newest: '最新',
  reactions: '高票',
  comments: '热议',
  updated: '活跃',
  oldest: '最早',
};

interface IssueListViewProps {
  project: ProjectConfig;
  auth: AuthStatusResponse | null;
  isDark: boolean;
  onNavigate: (path: string) => void;
}

export function IssueListView({ project, auth, isDark, onNavigate }: IssueListViewProps) {
  const [viewMode, setViewMode] = useState<'list' | 'roadmap'>('list');
  const [stateFilter, setStateFilter] = useState<'open' | 'closed'>('open');
  const [labelFilter, setLabelFilter] = useState<string>('');
  const [sort, setSort] = useState<SortOption>('newest');
  const [searchInput, setSearchInput] = useState('');
  const [committedSearch, setCommittedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [issues, setIssues] = useState<FeedbackIssue[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [closedCount, setClosedCount] = useState(0);
  const [hasNextPage, setHasNextPage] = useState(false);
  const [cacheStatus, setCacheStatus] = useState<string | undefined>(undefined);
  const [labels, setLabels] = useState<FeedbackLabel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [upvotedIds, setUpvotedIds] = useState<Set<number>>(() => {
    try {
      const raw = localStorage.getItem('fb_upvoted_issues');
      return new Set(raw ? (JSON.parse(raw) as number[]) : []);
    } catch {
      return new Set();
    }
  });
  const [voteNotice, setVoteNotice] = useState<string | null>(null);

  const [labelMenuOpen, setLabelMenuOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const labelMenuRef = useRef<HTMLDivElement>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setStateFilter('open');
    setLabelFilter('');
    setSort('newest');
    setSearchInput('');
    setCommittedSearch('');
    setPage(1);
    setViewMode('list');
  }, [project.slug]);

  // Debounce search so typing filters smoothly without forcing Enter
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === committedSearch) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      setCommittedSearch(trimmed);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput, committedSearch]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (labelMenuRef.current && !labelMenuRef.current.contains(e.target as Node)) {
        setLabelMenuOpen(false);
      }
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setSortMenuOpen(false);
      }
    }
    function handleShortcut(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (isEditing) return;
      if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleShortcut);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleShortcut);
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchProjectLabels(project.slug)
      .then((res) => {
        if (active) setLabels(res.labels);
      })
      .catch(() => {
        if (active) setLabels([]);
      });
    return () => {
      active = false;
    };
  }, [project.slug]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchIssues({
      slug: project.slug,
      state: stateFilter,
      label: labelFilter || undefined,
      q: committedSearch || undefined,
      sort,
      page,
      perPage: 20,
      refresh: refreshTick > 0,
    })
      .then((res) => {
        if (!active) return;
        setIssues(res.items);
        setOpenCount(res.openCount);
        setClosedCount(res.closedCount);
        setHasNextPage(res.hasNextPage);
        setCacheStatus(res.cacheStatus);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : '加载反馈列表失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [project.slug, stateFilter, labelFilter, committedSearch, sort, page, refreshTick]);

  async function handleUpvote(e: React.MouseEvent, issue: FeedbackIssue) {
    e.stopPropagation();
    setVoteNotice(null);
    if (upvotedIds.has(issue.id)) return;

    if (auth?.user || auth?.demoMode) {
      try {
        const res = await addReaction(project.slug, issue.number, '+1');
        setIssues((prev) =>
          prev.map((item) =>
            item.id === issue.id
              ? {
                  ...item,
                  reactions: res.reactions ?? {
                    ...item.reactions,
                    '+1': item.reactions['+1'] + 1,
                    totalCount: item.reactions.totalCount + 1,
                  },
                }
              : item
          )
        );
        const next = new Set(upvotedIds).add(issue.id);
        setUpvotedIds(next);
        localStorage.setItem('fb_upvoted_issues', JSON.stringify(Array.from(next)));
      } catch (err: unknown) {
        setVoteNotice(err instanceof Error ? err.message : '投票失败');
      }
      return;
    }

    setVoteNotice(
      auth?.oauthEnabled
        ? '使用右上角 GitHub 登录后，点击票数即可直接同步真实 +1 Reaction。'
        : '进入详情页留言 "+1" 即可表达支持（配置 GitHub OAuth 后支持一键投票）。'
    );
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setCommittedSearch(searchInput.trim());
  }

  function clearFilters() {
    setStateFilter('open');
    setLabelFilter('');
    setSort('newest');
    setSearchInput('');
    setCommittedSearch('');
    setPage(1);
  }

  const hasActiveFilters = Boolean(labelFilter || committedSearch || sort !== 'newest');

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-8">
      {/* Crisp Architectural Header Row */}
      <div className="pb-5 border-b border-border-default flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-2xl font-semibold tracking-tight text-fg-default">
              {project.name}
            </h1>
            <span className="text-[11px] font-mono-code text-fg-subtle">
              {openCount} open / {closedCount} closed
            </span>
            {cacheStatus && (
              <span
                className="hidden sm:inline-block text-[10px] font-mono-code uppercase px-1.5 py-0.5 border border-border-default text-fg-subtle bg-canvas-elevated"
                title="GitHub API 缓存状态"
              >
                {cacheStatus}
              </span>
            )}
          </div>
          <p className="text-[13px] text-fg-muted mt-1 max-w-2xl">{project.description}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => onNavigate(`/${project.slug}/issues/new?ai=1`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium border border-border-default bg-canvas-elevated hover:border-border-strong text-fg-default transition-colors cursor-pointer rounded-[2px]"
            title="使用 AI 对话梳理问题并自动导入 omt-feedback 表单"
          >
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--project-accent)' }} />
            <span>AI 辅助反馈</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate(`/${project.slug}/issues/new?template=bug_report.yml`)}
            className="px-3 py-1.5 text-[12px] font-medium border border-border-default bg-canvas-elevated hover:border-border-strong text-fg-default transition-colors cursor-pointer rounded-[2px]"
          >
            报告 Bug
          </button>
          <button
            type="button"
            onClick={() => onNavigate(`/${project.slug}/issues/new?template=feature_request.yml`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium text-white transition-opacity hover:opacity-90 cursor-pointer rounded-[2px]"
            style={{ backgroundColor: 'var(--project-accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>提交反馈</span>
          </button>
        </div>
      </div>

      {/* Primary View Tabs (Underline style — crisp, zero pill slop) */}
      <div className="flex items-center justify-between gap-4 border-b border-border-default">
        <nav className="flex items-center gap-5">
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`py-2.5 text-[13px] font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
              viewMode === 'list'
                ? 'border-border-strong text-fg-default'
                : 'border-transparent text-fg-muted hover:text-fg-default'
            }`}
          >
            列表
          </button>
          <button
            type="button"
            onClick={() => setViewMode('roadmap')}
            className={`py-2.5 text-[13px] font-medium border-b-2 -mb-px transition-colors cursor-pointer ${
              viewMode === 'roadmap'
                ? 'border-border-strong text-fg-default'
                : 'border-transparent text-fg-muted hover:text-fg-default'
            }`}
          >
            进度看板
          </button>
        </nav>

        <button
          type="button"
          onClick={() => setRefreshTick((t) => t + 1)}
          className="inline-flex items-center gap-1.5 py-1.5 text-[11px] font-mono-code text-fg-subtle hover:text-fg-default transition-colors cursor-pointer"
          title="强制跳过缓存并从 GitHub 刷新"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
          <span>REFRESH</span>
        </button>
      </div>

      {/* List Toolbar */}
      {viewMode === 'list' && (
        <div className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          {/* State toggle */}
          <div className="flex items-center gap-1 text-[12px]">
            <button
              type="button"
              onClick={() => {
                setStateFilter('open');
                setPage(1);
              }}
              className={`px-2.5 py-1 font-medium border transition-colors cursor-pointer rounded-[2px] ${
                stateFilter === 'open'
                  ? 'border-border-strong bg-fg-default text-canvas-default'
                  : 'border-border-default bg-canvas-elevated text-fg-muted hover:text-fg-default'
              }`}
            >
              Open <span className="font-mono-code ml-1 opacity-80">{openCount}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStateFilter('closed');
                setPage(1);
              }}
              className={`px-2.5 py-1 font-medium border transition-colors cursor-pointer rounded-[2px] ${
                stateFilter === 'closed'
                  ? 'border-border-strong bg-fg-default text-canvas-default'
                  : 'border-border-default bg-canvas-elevated text-fg-muted hover:text-fg-default'
              }`}
            >
              Closed <span className="font-mono-code ml-1 opacity-80">{closedCount}</span>
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="ml-2 inline-flex items-center gap-1 text-[11px] font-mono-code text-fg-subtle hover:text-fg-default cursor-pointer"
              >
                <X className="w-3 h-3" />
                <span>CLEAR</span>
              </button>
            )}
          </div>

          {/* Search + Label + Sort */}
          <div className="flex items-center gap-2">
            <form onSubmit={handleSearchSubmit} className="relative flex-1 md:w-64">
              <Search className="w-3.5 h-3.5 text-fg-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="搜索标题或内容  /"
                className="w-full pl-8 pr-7 py-1.5 text-[12px] border border-border-default bg-canvas-elevated text-fg-default placeholder:text-fg-subtle focus:border-border-strong focus:outline-none rounded-[2px]"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput('');
                    setCommittedSearch('');
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-subtle hover:text-fg-default cursor-pointer"
                  aria-label="清除搜索"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            {/* Label dropdown */}
            <div className="relative" ref={labelMenuRef}>
              <button
                type="button"
                onClick={() => setLabelMenuOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] border bg-canvas-elevated hover:border-border-strong cursor-pointer rounded-[2px] ${
                  labelFilter
                    ? 'border-border-strong text-fg-default font-medium'
                    : 'border-border-default text-fg-muted'
                }`}
              >
                <Tag className="w-3 h-3" />
                <span className="max-w-[90px] truncate">{labelFilter || '标签'}</span>
                <ChevronDown className="w-3 h-3" />
              </button>
              {labelMenuOpen && (
                <div className="absolute right-0 mt-1 w-56 border border-border-default bg-canvas-elevated z-40">
                  <div className="px-3 py-1.5 text-[10px] font-mono-code uppercase tracking-wider text-fg-subtle border-b border-border-muted bg-canvas-subtle flex items-center justify-between">
                    <span>Labels</span>
                    {labelFilter && (
                      <button
                        type="button"
                        onClick={() => {
                          setLabelFilter('');
                          setPage(1);
                          setLabelMenuOpen(false);
                        }}
                        className="text-fg-default underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-border-muted">
                    {labels.length === 0 ? (
                      <div className="px-3 py-3 text-xs text-fg-subtle text-center">暂无标签</div>
                    ) : (
                      labels.map((lbl) => (
                        <button
                          key={lbl.id}
                          type="button"
                          onClick={() => {
                            setLabelFilter(labelFilter === lbl.name ? '' : lbl.name);
                            setPage(1);
                            setLabelMenuOpen(false);
                          }}
                          className="w-full px-3 py-2 text-left text-[12px] font-mono-code hover:bg-canvas-hover flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 shrink-0"
                              style={{ backgroundColor: `#${lbl.color}` }}
                            />
                            <span className="text-fg-default truncate">{lbl.name}</span>
                          </span>
                          {labelFilter === lbl.name && <Check className="w-3 h-3 shrink-0" />}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Sort dropdown */}
            <div className="relative" ref={sortMenuRef}>
              <button
                type="button"
                onClick={() => setSortMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[12px] border border-border-default bg-canvas-elevated hover:border-border-strong text-fg-muted hover:text-fg-default cursor-pointer rounded-[2px] whitespace-nowrap"
              >
                <span>{SORT_LABELS[sort]}</span>
                <ChevronDown className="w-3 h-3" />
              </button>
              {sortMenuOpen && (
                <div className="absolute right-0 mt-1 w-32 border border-border-default bg-canvas-elevated z-40 divide-y divide-border-muted">
                  {(Object.keys(SORT_LABELS) as SortOption[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setSort(key);
                        setPage(1);
                        setSortMenuOpen(false);
                      }}
                      className="w-full px-3 py-1.5 text-left text-[12px] hover:bg-canvas-hover flex items-center justify-between cursor-pointer text-fg-default"
                    >
                      <span>{SORT_LABELS[key]}</span>
                      {sort === key && <Check className="w-3 h-3" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vote notice */}
      {voteNotice && (
        <div className="mb-3 px-3.5 py-2 border border-border-default bg-canvas-subtle text-xs text-fg-default flex items-center justify-between gap-2">
          <span>{voteNotice}</span>
          <button
            type="button"
            onClick={() => setVoteNotice(null)}
            className="text-fg-subtle hover:text-fg-default cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Content */}
      <div className={viewMode === 'roadmap' ? 'mt-4' : ''}>
        {viewMode === 'roadmap' ? (
          <RoadmapBoardView
            project={project}
            isDark={isDark}
            refreshKey={refreshTick}
            onNavigate={onNavigate}
          />
        ) : loading ? (
          <div className="border border-border-default bg-canvas-elevated divide-y divide-border-muted">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="px-4 py-4 animate-pulse flex items-center gap-4">
                <div className="w-10 h-9 bg-canvas-subtle" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 bg-canvas-subtle w-3/5" />
                  <div className="h-2.5 bg-canvas-subtle w-1/3" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="border border-border-default bg-canvas-elevated p-10 text-center">
            <p className="text-xs font-mono-code text-danger-fg">{error}</p>
            <button
              type="button"
              onClick={() => setRefreshTick((t) => t + 1)}
              className="mt-3 px-3 py-1.5 text-xs border border-border-default hover:border-border-strong bg-canvas-default cursor-pointer"
            >
              重试
            </button>
          </div>
        ) : issues.length === 0 ? (
          <div className="border border-border-default bg-canvas-elevated px-6 py-16 text-center">
            <div className="text-[11px] font-mono-code uppercase tracking-widest text-fg-subtle">
              No matching records
            </div>
            <p className="text-sm font-medium text-fg-default mt-2">
              {hasActiveFilters
                ? '当前筛选条件下没有找到反馈'
                : stateFilter === 'open'
                  ? '暂无进行中的反馈'
                  : '暂无已解决的反馈'}
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="px-3.5 py-1.5 text-xs font-medium border border-border-default hover:border-border-strong bg-canvas-default cursor-pointer rounded-[2px]"
                >
                  清除筛选
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate(`/${project.slug}/issues/new`)}
                className="px-3.5 py-1.5 text-xs font-medium text-white cursor-pointer rounded-[2px]"
                style={{ backgroundColor: 'var(--project-accent)' }}
              >
                提交新反馈
              </button>
            </div>
          </div>
        ) : (
          <div className="border border-border-default bg-canvas-elevated divide-y divide-border-default">
            {issues.map((issue) => {
              const stage = classifyIssueStage(issue, project);
              const stageMeta = STAGE_META[stage];
              const upvoted = upvotedIds.has(issue.id);

              return (
                <div
                  key={issue.id}
                  onClick={() => onNavigate(`/${project.slug}/issues/${issue.number}`)}
                  className="flex items-stretch hover:bg-canvas-hover transition-colors cursor-pointer"
                >
                  {/* Crisp Left Vote Column */}
                  <button
                    type="button"
                    onClick={(e) => handleUpvote(e, issue)}
                    title={upvoted ? '已支持' : '+1'}
                    className={`w-14 shrink-0 border-r border-border-muted flex flex-col items-center justify-center transition-colors cursor-pointer ${
                      upvoted
                        ? 'bg-accent-subtle text-accent-fg'
                        : 'text-fg-muted hover:text-fg-default hover:bg-canvas-subtle'
                    }`}
                  >
                    <ChevronUp className="w-3.5 h-3.5 -mb-0.5" />
                    <span className="text-[12px] font-mono-code font-medium">
                      {issue.reactions['+1']}
                    </span>
                  </button>

                  {/* Center Title & Metadata */}
                  <div className="flex-1 min-w-0 px-4 py-3.5">
                    <div className="flex items-baseline flex-wrap gap-x-2.5 gap-y-1">
                      <span className="text-[14px] font-medium text-fg-default leading-snug break-words">
                        {issue.title}
                      </span>
                      <div className="inline-flex items-center flex-wrap gap-1">
                        {issue.labels.map((lbl) => (
                          <LabelPill
                            key={lbl.id}
                            label={lbl}
                            isDark={isDark}
                            active={labelFilter === lbl.name}
                            onClick={(name) => {
                              setLabelFilter(labelFilter === name ? '' : name);
                              setPage(1);
                            }}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="mt-1.5 flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-fg-subtle">
                      <span className="inline-flex items-center gap-1 font-mono-code text-fg-muted">
                        <span
                          className="w-1.5 h-1.5 shrink-0"
                          style={{ backgroundColor: stageMeta.dotColor }}
                        />
                        {stageMeta.code}
                      </span>
                      <span className="font-mono-code">#{issue.number}</span>
                      <span>
                        {issue.author.displayName}
                        {issue.author.isMaintainer && (
                          <span className="ml-1 text-accent-fg font-mono-code">[maintainer]</span>
                        )}
                        {issue.author.isGuest && (
                          <span className="ml-1 font-mono-code">[guest]</span>
                        )}
                      </span>
                      <span title={formatExactDate(issue.createdAt)}>
                        {formatRelativeTime(issue.createdAt)}
                      </span>
                    </div>
                  </div>

                  {/* Right Comment Count Column */}
                  <div className="w-14 shrink-0 hidden sm:flex items-center justify-center gap-1 text-[11px] font-mono-code text-fg-subtle border-l border-border-muted">
                    <MessageSquare className="w-3 h-3" />
                    <span>{issue.commentsCount}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {viewMode === 'list' && (page > 1 || hasNextPage) && (
          <div className="mt-5 flex items-center justify-between text-xs">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-border-default bg-canvas-elevated hover:border-border-strong disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer rounded-[2px]"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>上一页</span>
            </button>
            <span className="font-mono-code text-fg-subtle">PAGE {page}</span>
            <button
              type="button"
              disabled={!hasNextPage}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 px-3 py-1.5 border border-border-default bg-canvas-elevated hover:border-border-strong disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer rounded-[2px]"
            >
              <span>下一页</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
