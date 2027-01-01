import { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { AuthStatusResponse, ProjectConfig } from '../shared/types';
import { fetchAuthStatus, fetchProjects, logout } from './lib/api';
import { Header } from './components/Header';
import { IssueDetailView } from './components/IssueDetailView';
import { IssueListView } from './components/IssueListView';
import { NewIssueView } from './components/NewIssueView';
import { ProjectOverview } from './components/ProjectOverview';

type ParsedRoute =
  | { type: 'home' }
  | { type: 'list'; slug: string }
  | { type: 'new'; slug: string }
  | { type: 'detail'; slug: string; issueNumber: number };

function parseRoute(pathname: string): ParsedRoute {
  const parts = pathname.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean);
  if (parts.length === 0) return { type: 'home' };

  const slug = decodeURIComponent(parts[0]);
  if (parts.length === 1) return { type: 'list', slug };
  if (parts[1] === 'issues') {
    if (parts.length === 2) return { type: 'list', slug };
    if (parts[2] === 'new') return { type: 'new', slug };
    const num = Number.parseInt(parts[2], 10);
    if (Number.isInteger(num) && num > 0) {
      return { type: 'detail', slug, issueNumber: num };
    }
  }
  return { type: 'list', slug };
}

export function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [auth, setAuth] = useState<AuthStatusResponse | null>(null);
  const [projects, setProjects] = useState<ProjectConfig[]>([]);
  const [booting, setBooting] = useState(true);

  const [isDark, setIsDark] = useState(() => {
    const queryTheme = new URLSearchParams(window.location.search).get('theme');
    if (queryTheme === 'dark') return true;
    if (queryTheme === 'light') return false;
    const saved = localStorage.getItem('fb_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('fb_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  useEffect(() => {
    function onPopState() {
      setPathname(window.location.pathname);
    }
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    Promise.all([fetchAuthStatus(), fetchProjects()])
      .then(([authRes, projRes]) => {
        setAuth(authRes);
        setProjects(projRes.projects);
        if (authRes.siteTitle) {
          document.title = authRes.siteTitle;
        }
      })
      .catch((err) => {
        console.error('Bootstrap error:', err);
      })
      .finally(() => setBooting(false));
  }, []);

  useEffect(() => {
    function onSessionExpired() {
      setAuth((prev) => (prev ? { ...prev, user: null, isAdmin: false } : prev));
    }
    window.addEventListener('fb:session-expired', onSessionExpired);
    return () => window.removeEventListener('fb:session-expired', onSessionExpired);
  }, []);

  const navigate = useCallback((path: string) => {
    const currentFull = window.location.pathname + window.location.search;
    if (path !== currentFull) {
      window.history.pushState({}, '', path);
      setPathname(new URL(path, window.location.origin).pathname);
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, []);

  const handleLogout = useCallback(async () => {
    await logout().catch(() => {});
    const updated = await fetchAuthStatus().catch(() => null);
    if (updated) setAuth(updated);
  }, []);

  const route = useMemo(() => parseRoute(pathname), [pathname]);

  const currentProject = useMemo(() => {
    if (route.type === 'home') return null;
    return projects.find((p) => p.slug.toLowerCase() === route.slug.toLowerCase()) ?? null;
  }, [route, projects]);

  // Dynamically apply per-project accent color
  useEffect(() => {
    const accent = currentProject?.accentColor || projects[0]?.accentColor || '#2563eb';
    document.documentElement.style.setProperty('--project-accent', accent);
  }, [currentProject, projects]);

  return (
    <div className="min-h-screen flex flex-col bg-canvas-default text-fg-default">
      <Header
        auth={auth}
        projects={projects}
        currentProject={currentProject}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onNavigate={navigate}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {booting ? (
          <div className="py-24 flex items-center justify-center text-fg-muted gap-2 text-sm">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>正在加载...</span>
          </div>
        ) : route.type === 'home' ? (
          <ProjectOverview projects={projects} onNavigate={navigate} />
        ) : !currentProject ? (
          <div className="max-w-[1040px] mx-auto px-4 py-20 text-center">
            <h2 className="text-lg font-bold text-fg-default">未找到该项目</h2>
            <p className="text-sm text-fg-muted mt-1">
              项目标识{' '}
              <code className="px-1.5 py-0.5 rounded bg-canvas-subtle font-mono-code">
                {route.slug}
              </code>{' '}
              不存在于当前配置中。
            </p>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold border border-border-default bg-canvas-elevated hover:bg-canvas-subtle text-fg-default cursor-pointer"
            >
              查看所有项目
            </button>
          </div>
        ) : route.type === 'new' ? (
          <NewIssueView
            project={currentProject}
            auth={auth}
            isDark={isDark}
            onNavigate={navigate}
          />
        ) : route.type === 'detail' ? (
          <IssueDetailView
            project={currentProject}
            issueNumber={route.issueNumber}
            auth={auth}
            isDark={isDark}
            onNavigate={navigate}
          />
        ) : (
          <IssueListView
            project={currentProject}
            auth={auth}
            isDark={isDark}
            onNavigate={navigate}
          />
        )}
      </main>

      <footer className="border-t border-border-default py-5 mt-16 bg-canvas-elevated">
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-mono-code text-fg-subtle">
          <span>
            {auth?.siteTitle || 'FEEDBACK'} · CLOUDFLARE PAGES × GITHUB ISSUES
          </span>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="hover:text-fg-default cursor-pointer uppercase"
          >
            Projects ({projects.length})
          </button>
        </div>
      </footer>
    </div>
  );
}
