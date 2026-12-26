import { useEffect, useState } from 'react';
import { ChevronUp, Loader2, MessageSquare } from 'lucide-react';
import type { FeedbackIssue, ProjectConfig } from '../../shared/types';
import { fetchIssues } from '../lib/api';
import { LabelPill } from './LabelPill';

export type RoadmapStage = 'triage' | 'planned' | 'in_progress' | 'shipped';

export function classifyIssueStage(issue: FeedbackIssue, project: ProjectConfig): RoadmapStage {
  if (issue.state === 'closed') {
    return 'shipped';
  }
  const labelNames = issue.labels.map((l) => l.name.toLowerCase());
  const inProgressSet = new Set(
    (project.roadmapLabels?.inProgress ?? ['in-progress', 'in progress', 'wip']).map((s) =>
      s.toLowerCase()
    )
  );
  const plannedSet = new Set(
    (project.roadmapLabels?.planned ?? ['planned', 'accepted', 'confirmed']).map((s) =>
      s.toLowerCase()
    )
  );

  if (labelNames.some((n) => inProgressSet.has(n))) return 'in_progress';
  if (labelNames.some((n) => plannedSet.has(n))) return 'planned';
  return 'triage';
}

export const STAGE_META: Record<
  RoadmapStage,
  { code: string; title: string; dotColor: string }
> = {
  triage: {
    code: 'TRIAGE',
    title: '待评估',
    dotColor: '#b45309',
  },
  planned: {
    code: 'PLANNED',
    title: '已规划',
    dotColor: '#1d4ed8',
  },
  in_progress: {
    code: 'WIP',
    title: '开发中',
    dotColor: '#6d28d9',
  },
  shipped: {
    code: 'DONE',
    title: '已完成',
    dotColor: '#15803d',
  },
};

interface RoadmapBoardViewProps {
  project: ProjectConfig;
  isDark: boolean;
  refreshKey?: number;
  onNavigate: (path: string) => void;
}

export function RoadmapBoardView({
  project,
  isDark,
  refreshKey = 0,
  onNavigate,
}: RoadmapBoardViewProps) {
  const [items, setItems] = useState<FeedbackIssue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchIssues({
      slug: project.slug,
      state: 'all',
      sort: 'reactions',
      page: 1,
      perPage: 50,
      refresh: refreshKey > 0,
    })
      .then((res) => {
        if (active) setItems(res.items);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : '加载路线图失败');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [project.slug, refreshKey]);

  if (loading) {
    return (
      <div className="border border-border-default bg-canvas-elevated py-16 flex items-center justify-center text-fg-muted gap-2 text-xs font-mono-code">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span>LOADING ROADMAP...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-border-default bg-canvas-elevated py-12 text-center text-xs text-danger-fg">
        {error}
      </div>
    );
  }

  const columns: Record<RoadmapStage, FeedbackIssue[]> = {
    triage: [],
    planned: [],
    in_progress: [],
    shipped: [],
  };

  for (const item of items) {
    if (item.state === 'closed' && item.stateReason === 'not_planned') continue;
    columns[classifyIssueStage(item, project)].push(item);
  }

  const orderedStages: RoadmapStage[] = ['triage', 'planned', 'in_progress', 'shipped'];

  return (
    <div className="border border-border-default bg-border-default grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-px">
      {orderedStages.map((stage) => {
        const meta = STAGE_META[stage];
        const stageItems = columns[stage];
        return (
          <div key={stage} className="bg-canvas-default flex flex-col min-h-[340px]">
            <div className="px-3.5 py-2.5 bg-canvas-elevated border-b border-border-default flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 shrink-0" style={{ backgroundColor: meta.dotColor }} />
                <span className="text-xs font-semibold text-fg-default">{meta.title}</span>
                <span className="text-[10px] font-mono-code text-fg-subtle">{meta.code}</span>
              </div>
              <span className="text-[11px] font-mono-code text-fg-muted">
                {String(stageItems.length).padStart(2, '0')}
              </span>
            </div>

            <div className="p-2 space-y-2 flex-1">
              {stageItems.length === 0 ? (
                <div className="h-24 flex items-center justify-center text-[11px] font-mono-code text-fg-subtle border border-dashed border-border-default">
                  EMPTY
                </div>
              ) : (
                stageItems.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    onClick={() => onNavigate(`/${project.slug}/issues/${issue.number}`)}
                    className="w-full text-left p-3 border border-border-default bg-canvas-elevated hover:border-border-strong transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-code text-fg-subtle">
                      <span>#{issue.number}</span>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-0.5">
                          <ChevronUp className="w-3 h-3" />
                          {issue.reactions['+1']}
                        </span>
                        {issue.commentsCount > 0 && (
                          <span className="inline-flex items-center gap-0.5">
                            <MessageSquare className="w-3 h-3" />
                            {issue.commentsCount}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-1.5 text-[13px] font-medium text-fg-default leading-snug line-clamp-2">
                      {issue.title}
                    </div>

                    {issue.labels.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {issue.labels.slice(0, 3).map((lbl) => (
                          <LabelPill key={lbl.id} label={lbl} isDark={isDark} />
                        ))}
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
