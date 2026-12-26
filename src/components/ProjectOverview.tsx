import { ArrowRight, ArrowUpRight, Sparkles } from 'lucide-react';
import type { ProjectConfig } from '../../shared/types';
import { GitHubMarkIcon } from './GhIcons';

interface ProjectOverviewProps {
  projects: ProjectConfig[];
  onNavigate: (path: string) => void;
}

export function ProjectOverview({ projects, onNavigate }: ProjectOverviewProps) {
  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-12">
      {/* Crisp Editorial Heading */}
      <div className="pb-8 border-b border-border-default flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="max-w-xl">
          <div className="text-[11px] font-mono-code uppercase tracking-widest text-fg-subtle mb-2">
            Issue Tracker &amp; Feedback
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-fg-default">
            项目反馈中心
          </h1>
          <p className="text-sm text-fg-muted mt-2 leading-relaxed">
            直接同步各项目的 GitHub Issues。选择项目浏览当前问题与规划，或直接提交 Bug 与建议。
          </p>
        </div>

        <div className="text-[11px] font-mono-code text-fg-subtle shrink-0">
          {String(projects.length).padStart(2, '0')} PROJECTS
        </div>
      </div>

      {/* Hairline-divided Architectural Project Matrix */}
      <div className="mt-8 border border-border-default bg-border-default grid grid-cols-1 md:grid-cols-2 gap-px">
        {projects.map((project, index) => {
          const accent = project.accentColor || '#1d4ed8';
          return (
            <div
              key={project.slug}
              className="bg-canvas-elevated p-6 sm:p-7 flex flex-col justify-between gap-6 hover:bg-canvas-hover transition-colors"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[11px] font-mono-code text-fg-subtle">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span className="w-2 h-2 shrink-0" style={{ backgroundColor: accent }} />
                    <button
                      type="button"
                      onClick={() => onNavigate(`/${project.slug}/issues`)}
                      className="text-lg font-semibold tracking-tight text-fg-default hover:text-accent-fg transition-colors cursor-pointer truncate"
                    >
                      {project.name}
                    </button>
                  </div>

                  <a
                    href={`https://github.com/${project.repo}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono-code text-fg-subtle hover:text-fg-default shrink-0"
                  >
                    <GitHubMarkIcon className="w-3 h-3" />
                    <span className="hidden sm:inline">{project.repo}</span>
                  </a>
                </div>

                {project.tagline && (
                  <p className="text-xs text-fg-subtle mt-1.5 font-medium">{project.tagline}</p>
                )}

                <p className="text-[13px] text-fg-muted mt-3 leading-relaxed">
                  {project.description}
                </p>
              </div>

              <div className="pt-4 border-t border-border-muted flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-4 text-[12px] font-medium">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(`/${project.slug}/issues/new?template=bug_report.yml`)
                    }
                    className="text-fg-muted hover:text-danger-fg transition-colors cursor-pointer"
                  >
                    报告 Bug
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(`/${project.slug}/issues/new?template=feature_request.yml`)
                    }
                    className="text-fg-muted hover:text-fg-default transition-colors cursor-pointer"
                  >
                    功能建议
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/${project.slug}/issues/new?ai=1`)}
                    className="inline-flex items-center gap-1 text-fg-muted hover:text-accent-fg transition-colors cursor-pointer"
                    title="复制 AI 整理提示词或导入 omt-feedback 反馈块"
                  >
                    <Sparkles className="w-3 h-3" style={{ color: accent }} />
                    <span>AI 整理</span>
                  </button>
                  {project.homepage && (
                    <a
                      href={project.homepage}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-fg-subtle hover:text-fg-default transition-colors"
                    >
                      <span>官网</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(`/${project.slug}/issues`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium text-white transition-opacity hover:opacity-90 cursor-pointer rounded-[2px]"
                  style={{ backgroundColor: accent }}
                >
                  <span>打开反馈板</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}

        {/* If odd number of projects, fill trailing cell with crisp architectural placeholder */}
        {projects.length % 2 === 1 && (
          <div className="bg-canvas-default p-6 sm:p-7 flex flex-col justify-between gap-4">
            <div>
              <div className="text-[11px] font-mono-code uppercase tracking-widest text-fg-subtle">
                Add Repository
              </div>
              <h2 className="text-base font-semibold text-fg-default mt-2">
                接入更多项目
              </h2>
              <p className="text-[13px] text-fg-muted mt-1.5 leading-relaxed">
                在 <code className="font-mono-code text-[12px] bg-canvas-subtle px-1 py-0.5 border border-border-default">shared/projects.ts</code> 或环境变量 <code className="font-mono-code text-[12px] bg-canvas-subtle px-1 py-0.5 border border-border-default">PROJECTS_JSON</code> 中追加仓库配置即可统一托管。
              </p>
            </div>
            <div className="text-[11px] font-mono-code text-fg-subtle">
              ZERO DATABASE · EDGE CACHED
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
