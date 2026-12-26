import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, LogOut, Moon, Sun } from 'lucide-react';
import type { AuthStatusResponse, ProjectConfig } from '../../shared/types';
import { GitHubMarkIcon } from './GhIcons';

interface HeaderProps {
  auth: AuthStatusResponse | null;
  projects: ProjectConfig[];
  currentProject: ProjectConfig | null;
  isDark: boolean;
  onToggleTheme: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export function Header({
  auth,
  projects,
  currentProject,
  isDark,
  onToggleTheme,
  onNavigate,
  onLogout,
}: HeaderProps) {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (switcherRef.current && !switcherRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loginHref = `/api/auth/login?returnTo=${encodeURIComponent(
    window.location.pathname + window.location.search
  )}`;

  return (
    <header className="sticky top-0 z-40 bg-canvas-elevated border-b border-border-default">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-4">
        {/* Left: Crisp typographic wordmark + project breadcrumb switcher */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2 text-fg-default hover:opacity-75 transition-opacity cursor-pointer shrink-0"
            title="返回项目总览"
          >
            <span className="w-4 h-4 bg-fg-default text-canvas-default flex items-center justify-center font-mono-code text-[10px] font-bold leading-none">
              F
            </span>
            <span className="font-semibold text-[13px] tracking-tight hidden sm:inline">
              {auth?.siteTitle || 'Feedback'}
            </span>
          </button>

          <span className="text-border-default font-mono-code select-none">/</span>

          <div className="relative min-w-0" ref={switcherRef}>
            <button
              type="button"
              onClick={() => setSwitcherOpen((v) => !v)}
              className="flex items-center gap-2 px-2 py-1 text-[13px] font-medium text-fg-default hover:bg-canvas-subtle transition-colors cursor-pointer max-w-[200px] sm:max-w-[280px] rounded-[2px]"
              aria-expanded={switcherOpen}
            >
              {currentProject ? (
                <>
                  <span
                    className="w-2 h-2 shrink-0"
                    style={{ backgroundColor: currentProject.accentColor || '#1d4ed8' }}
                  />
                  <span className="truncate">{currentProject.name}</span>
                </>
              ) : (
                <span className="text-fg-muted truncate">All projects</span>
              )}
              <ChevronDown className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
            </button>

            {switcherOpen && (
              <div className="absolute left-0 mt-1.5 w-72 border border-border-default bg-canvas-elevated z-50">
                <div className="px-3 py-2 text-[10px] font-mono-code uppercase tracking-widest text-fg-subtle border-b border-border-muted bg-canvas-subtle">
                  Projects ({projects.length})
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-border-muted">
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onNavigate('/');
                    }}
                    className="w-full px-3 py-2.5 text-left text-[13px] flex items-center justify-between hover:bg-canvas-hover cursor-pointer"
                  >
                    <span className="font-medium text-fg-default">All projects</span>
                    {!currentProject && <Check className="w-3.5 h-3.5 text-fg-default" />}
                  </button>

                  {projects.map((p) => {
                    const active = currentProject?.slug === p.slug;
                    return (
                      <button
                        key={p.slug}
                        type="button"
                        onClick={() => {
                          setSwitcherOpen(false);
                          onNavigate(`/${p.slug}/issues`);
                        }}
                        className={`w-full px-3 py-2.5 text-left hover:bg-canvas-hover cursor-pointer flex items-center justify-between gap-2 ${
                          active ? 'bg-canvas-subtle' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2 h-2 shrink-0"
                              style={{ backgroundColor: p.accentColor || '#1d4ed8' }}
                            />
                            <span className="font-medium text-[13px] text-fg-default truncate">
                              {p.name}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-code text-fg-subtle truncate pl-4 mt-0.5">
                            {p.repo}
                          </div>
                        </div>
                        {active && <Check className="w-3.5 h-3.5 text-fg-default shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Repo link + Theme + Auth */}
        <div className="flex items-center gap-1.5 shrink-0">
          {currentProject && (
            <a
              href={`https://github.com/${currentProject.repo}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono-code text-fg-muted hover:text-fg-default transition-colors"
              title={`Open ${currentProject.repo} on GitHub`}
            >
              <GitHubMarkIcon className="w-3.5 h-3.5" />
              <span>{currentProject.repo}</span>
              <ArrowUpRight className="w-3 h-3 opacity-60" />
            </a>
          )}

          {auth?.demoMode && (
            <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono-code uppercase tracking-wider border border-attention-fg/40 text-attention-fg bg-attention-subtle">
              demo
            </span>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="w-8 h-8 flex items-center justify-center border border-transparent hover:border-border-default hover:bg-canvas-subtle text-fg-muted hover:text-fg-default transition-colors cursor-pointer rounded-[2px]"
            title={isDark ? '切换为浅色模式' : '切换为深色模式'}
            aria-label="切换深浅色主题"
          >
            {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          {auth?.user ? (
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                className="flex items-center gap-1.5 px-2 py-1 border border-border-default bg-canvas-default hover:bg-canvas-subtle transition-colors cursor-pointer rounded-[2px]"
              >
                <img
                  src={auth.user.avatarUrl}
                  alt={auth.user.login}
                  className="w-4 h-4 rounded-[1px]"
                />
                <span className="text-[12px] font-mono-code text-fg-default hidden sm:inline max-w-[100px] truncate">
                  {auth.user.login}
                </span>
                <ChevronDown className="w-3 h-3 text-fg-subtle" />
              </button>

              {userMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-48 border border-border-default bg-canvas-elevated z-50">
                  <div className="px-3 py-2 border-b border-border-muted bg-canvas-subtle">
                    <div className="text-[10px] font-mono-code uppercase tracking-wider text-fg-subtle">
                      Signed in
                    </div>
                    <div className="text-[12px] font-mono-code font-medium text-fg-default truncate mt-0.5">
                      @{auth.user.login}
                    </div>
                    {auth.isAdmin && (
                      <div className="mt-1 text-[10px] font-mono-code uppercase text-accent-fg">
                        maintainer
                      </div>
                    )}
                  </div>
                  <a
                    href={auth.user.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between px-3 py-2 text-xs text-fg-default hover:bg-canvas-hover"
                  >
                    <span>GitHub profile</span>
                    <ArrowUpRight className="w-3 h-3 text-fg-subtle" />
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-danger-fg hover:bg-canvas-hover cursor-pointer border-t border-border-muted"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>退出登录</span>
                  </button>
                </div>
              )}
            </div>
          ) : auth?.oauthEnabled ? (
            <a
              href={loginHref}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium border border-border-default bg-canvas-default hover:border-border-strong text-fg-default transition-colors rounded-[2px]"
            >
              <GitHubMarkIcon className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </a>
          ) : null}
        </div>
      </div>
    </header>
  );
}
