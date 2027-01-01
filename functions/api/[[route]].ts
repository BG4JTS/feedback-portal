import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { handle } from 'hono/cloudflare-pages';
import { findProjectBySlug, resolveProjects } from '../../shared/projects';
import { detectSecretCategories } from '../../shared/sensitiveCheck';
import type { AuthStatusResponse, AuthUser, ReactionContent } from '../../shared/types';
import {
  decryptSession,
  encryptSession,
  generateRandomToken,
  isSafeLocalPath,
} from '../lib/crypto';
import {
  demoAddReaction,
  demoCreateComment,
  demoCreateIssue,
  demoGetIssue,
  demoListIssues,
  demoListLabels,
  demoUpdateIssue,
} from '../lib/demoStore';
import { getAdminSet, isAdminUser, isDemoMode, isOAuthEnabled, type Env } from '../lib/env';
import {
  deleteEdgeCachedResponse,
  getEdgeCachedResponse,
  putEdgeCachedResponse,
} from '../lib/cache';
import {
  addIssueReaction,
  createRepoComment,
  createRepoIssue,
  getRepoIssueDetail,
  GitHubApiError,
  invalidateRepoCache,
  listRepoIssues,
  listRepoLabels,
  updateRepoIssue,
} from '../lib/github';

const SESSION_COOKIE = 'fb_session';
const OAUTH_STATE_COOKIE = 'fb_oauth_state';
const OAUTH_RETURN_COOKIE = 'fb_oauth_return';

const VALID_REACTIONS = new Set<ReactionContent>([
  '+1',
  '-1',
  'laugh',
  'hooray',
  'confused',
  'heart',
  'rocket',
  'eyes',
]);

export const app = new Hono<{
  Bindings: Env;
  Variables: { usedSessionToken?: boolean };
}>().basePath('/api');

// Security headers for all API responses (default no-store; read routes opt into edge caching)
app.use('*', async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
    const origin = c.req.header('Origin');
    const expectedOrigin = new URL(c.req.url).origin;
    const secFetchSite = c.req.header('Sec-Fetch-Site');
    if (origin && origin !== expectedOrigin) {
      return c.json({ error: 'Forbidden: cross-origin request rejected' }, 403);
    }
    if (!origin && secFetchSite === 'cross-site') {
      return c.json({ error: 'Forbidden: cross-site request rejected' }, 403);
    }
  }
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!c.res.headers.has('Cache-Control')) {
    c.header('Cache-Control', 'no-store');
  }
});

// Centralized error handler (never leaks stack traces)
app.onError((err, c) => {
  if (err instanceof GitHubApiError) {
    if (err.status === 401) {
      if (c.get('usedSessionToken')) {
        deleteCookie(c, SESSION_COOKIE, { path: '/' });
        c.header('X-Auth-Expired', '1');
        return c.json(
          { error: 'GitHub 登录凭据已失效，请重新登录', code: 'SESSION_EXPIRED' },
          401
        );
      }
      return c.json(
        { error: '服务端 GitHub Token 无效或已过期，请联系管理员更新 GITHUB_TOKEN' },
        502
      );
    }
    const status = err.status === 404 ? 404 : err.status === 403 ? 403 : err.status === 422 ? 422 : 502;
    return c.json({ error: err.message }, status);
  }
  console.error('Unhandled API error:', err);
  return c.json({ error: 'Internal server error' }, 500);
});

async function verifyTurnstile(options: {
  secretKey: string;
  token: string | undefined;
  expectedAction: string;
  expectedHostnames?: string;
  ip?: string;
}): Promise<boolean> {
  const { secretKey, token, expectedAction, expectedHostnames, ip } = options;
  if (typeof token !== 'string' || token.length === 0 || token.length > 2048) {
    return false;
  }

  const allowlist = new Set(
    (expectedHostnames ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean)
  );

  const form = new URLSearchParams();
  form.set('secret', secretKey);
  form.set('response', token);
  if (ip) form.set('remoteip', ip);

  let data: { success?: boolean; action?: string; hostname?: string };
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: form,
    });
    if (!res.ok) return false;
    data = (await res.json()) as { success?: boolean; action?: string; hostname?: string };
  } catch (err) {
    console.error(
      JSON.stringify({
        message: 'turnstile siteverify failed',
        error: err instanceof Error ? err.message : String(err),
      })
    );
    return false;
  }

  if (data.success !== true) return false;
  if (data.action !== expectedAction) return false;
  if (allowlist.size > 0) {
    const hostname = typeof data.hostname === 'string' ? data.hostname.toLowerCase() : '';
    if (!allowlist.has(hostname)) return false;
  }
  return true;
}

function isSecureRequest(url: string): boolean {
  return url.startsWith('https://');
}

// ============================================================================
// Auth Routes
// ============================================================================

app.get('/auth/me', async (c) => {
  const session = await decryptSession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET);
  const demo = isDemoMode(c.env);
  const response: AuthStatusResponse = {
    user: session?.user ?? null,
    isAdmin: demo ? true : isAdminUser(c.env, session?.user.login),
    oauthEnabled: isOAuthEnabled(c.env),
    anonymousEnabled: demo || Boolean(c.env.GITHUB_TOKEN),
    turnstileSiteKey: c.env.TURNSTILE_SITE_KEY || null,
    demoMode: demo,
    siteTitle: c.env.SITE_TITLE || 'Feedback Portal',
  };
  return c.json(response);
});

app.get('/auth/login', (c) => {
  if (!isOAuthEnabled(c.env)) {
    return c.json({ error: 'GitHub OAuth is not configured on this server.' }, 501);
  }
  const state = generateRandomToken(24);
  const returnTo = isSafeLocalPath(c.req.query('returnTo'));
  const secure = isSecureRequest(c.req.url);

  setCookie(c, OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/api/auth',
    maxAge: 600,
  });
  setCookie(c, OAUTH_RETURN_COOKIE, returnTo, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/api/auth',
    maxAge: 600,
  });

  const origin = new URL(c.req.url).origin;
  const redirectUri = `${origin}/api/auth/callback`;
  const authorizeUrl = new URL('https://github.com/login/oauth/authorize');
  authorizeUrl.searchParams.set('client_id', c.env.GITHUB_CLIENT_ID!);
  authorizeUrl.searchParams.set('redirect_uri', redirectUri);
  authorizeUrl.searchParams.set('scope', 'public_repo read:user');
  authorizeUrl.searchParams.set('state', state);

  return c.redirect(authorizeUrl.toString(), 302);
});

app.get('/auth/callback', async (c) => {
  if (!isOAuthEnabled(c.env)) {
    return c.redirect('/?auth_error=oauth_disabled', 302);
  }

  const code = c.req.query('code');
  const state = c.req.query('state');
  const savedState = getCookie(c, OAUTH_STATE_COOKIE);
  const returnTo = isSafeLocalPath(getCookie(c, OAUTH_RETURN_COOKIE));

  deleteCookie(c, OAUTH_STATE_COOKIE, { path: '/api/auth' });
  deleteCookie(c, OAUTH_RETURN_COOKIE, { path: '/api/auth' });

  if (!code || !state || !savedState || state !== savedState) {
    return c.redirect('/?auth_error=invalid_state', 302);
  }

  const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'User-Agent': 'gh-feedback-portal/1.0',
    },
    body: JSON.stringify({
      client_id: c.env.GITHUB_CLIENT_ID,
      client_secret: c.env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });

  if (!tokenRes.ok) {
    return c.redirect('/?auth_error=token_exchange_failed', 302);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string; error?: string };
  if (!tokenData.access_token) {
    return c.redirect('/?auth_error=no_access_token', 302);
  }

  const userRes = await fetch('https://api.github.com/user', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${tokenData.access_token}`,
      'User-Agent': 'gh-feedback-portal/1.0',
    },
  });

  if (!userRes.ok) {
    return c.redirect('/?auth_error=user_fetch_failed', 302);
  }

  const ghUser = (await userRes.json()) as {
    id: number;
    login: string;
    name: string | null;
    avatar_url: string;
    html_url: string;
  };

  const user: AuthUser = {
    id: ghUser.id,
    login: ghUser.login,
    name: ghUser.name,
    avatarUrl: ghUser.avatar_url,
    htmlUrl: ghUser.html_url,
  };

  const sealed = await encryptSession(user, tokenData.access_token, c.env.SESSION_SECRET!);
  const secure = isSecureRequest(c.req.url);

  setCookie(c, SESSION_COOKIE, sealed, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });

  return c.redirect(returnTo, 302);
});

app.post('/auth/logout', (c) => {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

// ============================================================================
// Projects Route
// ============================================================================

app.get('/projects', (c) => {
  const projects = resolveProjects(c.env.PROJECTS_JSON);
  return c.json({ projects, demoMode: isDemoMode(c.env) });
});

// ============================================================================
// Issues & Labels Routes
// ============================================================================

app.get('/projects/:slug/labels', async (c) => {
  const projects = resolveProjects(c.env.PROJECTS_JSON);
  const project = findProjectBySlug(projects, c.req.param('slug'));
  if (!project) return c.json({ error: 'Project not found' }, 404);

  if (isDemoMode(c.env)) {
    return c.json({ labels: demoListLabels() });
  }

  const bypass = c.req.query('refresh') === '1';
  const session = await decryptSession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET);
  const isPublicRead = !session;
  const edgeKey = `${new URL(c.req.url).origin}/__cache/projects/${project.slug}/labels`;

  if (isPublicRead && !bypass) {
    const edgeHit = await getEdgeCachedResponse(edgeKey);
    if (edgeHit) {
      c.header('X-Cache', 'EDGE-HIT');
      c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=1800');
      return new Response(edgeHit.body, { status: 200, headers: c.res.headers });
    }
  }

  let result;
  if (session) {
    c.set('usedSessionToken', true);
    try {
      result = await listRepoLabels(project.repo, session.accessToken, {
        bypassCache: bypass,
        scopeKey: `u:${session.user.login}`,
      });
    } catch (err) {
      if (err instanceof GitHubApiError && err.status === 401) {
        deleteCookie(c, SESSION_COOKIE, { path: '/' });
        c.header('X-Auth-Expired', '1');
        c.set('usedSessionToken', false);
        result = await listRepoLabels(project.repo, c.env.GITHUB_TOKEN, {
          bypassCache: bypass,
          scopeKey: 'pub',
        });
      } else {
        throw err;
      }
    }
  } else {
    result = await listRepoLabels(project.repo, c.env.GITHUB_TOKEN, {
      bypassCache: bypass,
      scopeKey: 'pub',
    });
  }

  const payload = { labels: result.data, cachedAt: result.cachedAt };
  c.header('X-Cache', result.cacheStatus);
  if (result.rateLimitRemaining) {
    c.header('X-GitHub-RateLimit-Remaining', result.rateLimitRemaining);
  }

  if (isPublicRead) {
    c.header('Cache-Control', 'public, max-age=300, stale-while-revalidate=1800');
    c.executionCtx.waitUntil(putEdgeCachedResponse(edgeKey, payload, 600, 3600));
  }
  return c.json(payload);
});

app.get('/projects/:slug/issues', async (c) => {
  const projects = resolveProjects(c.env.PROJECTS_JSON);
  const project = findProjectBySlug(projects, c.req.param('slug'));
  if (!project) return c.json({ error: 'Project not found' }, 404);

  const rawState = c.req.query('state') || 'open';
  const state: 'open' | 'closed' | 'all' =
    rawState === 'closed' ? 'closed' : rawState === 'all' ? 'all' : 'open';
  const label = c.req.query('label') || undefined;
  const search = c.req.query('q') || undefined;
  const rawSort = c.req.query('sort') || 'newest';
  const sort = (['newest', 'oldest', 'comments', 'reactions', 'updated'].includes(rawSort)
    ? rawSort
    : 'newest') as 'newest' | 'oldest' | 'comments' | 'reactions' | 'updated';
  const page = Math.max(1, Math.min(100, Number.parseInt(c.req.query('page') || '1', 10) || 1));
  const perPage = Math.max(1, Math.min(50, Number.parseInt(c.req.query('per_page') || '20', 10) || 20));
  const bypass = c.req.query('refresh') === '1';

  if (isDemoMode(c.env)) {
    return c.json(
      demoListIssues({
        slug: project.slug,
        repo: project.repo,
        state,
        label,
        search,
        sort,
        page,
        perPage,
      })
    );
  }

  const session = await decryptSession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET);
  const isPublicRead = !session;
  const canonicalQs = new URLSearchParams({
    state,
    sort,
    page: String(page),
    per_page: String(perPage),
    ...(label ? { label } : {}),
    ...(search ? { q: search } : {}),
  }).toString();
  const edgeKey = `${new URL(c.req.url).origin}/__cache/projects/${project.slug}/issues?${canonicalQs}`;

  if (isPublicRead && !bypass) {
    const edgeHit = await getEdgeCachedResponse(edgeKey);
    if (edgeHit) {
      c.header('X-Cache', 'EDGE-HIT');
      c.header('Cache-Control', 'public, max-age=45, stale-while-revalidate=300');
      return new Response(edgeHit.body, { status: 200, headers: c.res.headers });
    }
  }

  let result;
  if (session) {
    c.set('usedSessionToken', true);
    try {
      result = await listRepoIssues({
        repo: project.repo,
        state,
        label,
        search,
        sort,
        page,
        perPage,
        token: session.accessToken,
        maintainers: getAdminSet(c.env),
        bypassCache: bypass,
        scopeKey: `u:${session.user.login}`,
      });
    } catch (err) {
      if (err instanceof GitHubApiError && err.status === 401) {
        deleteCookie(c, SESSION_COOKIE, { path: '/' });
        c.header('X-Auth-Expired', '1');
        c.set('usedSessionToken', false);
        result = await listRepoIssues({
          repo: project.repo,
          state,
          label,
          search,
          sort,
          page,
          perPage,
          token: c.env.GITHUB_TOKEN,
          maintainers: getAdminSet(c.env),
          bypassCache: bypass,
          scopeKey: 'pub',
        });
      } else {
        throw err;
      }
    }
  } else {
    result = await listRepoIssues({
      repo: project.repo,
      state,
      label,
      search,
      sort,
      page,
      perPage,
      token: c.env.GITHUB_TOKEN,
      maintainers: getAdminSet(c.env),
      bypassCache: bypass,
      scopeKey: 'pub',
    });
  }

  c.header('X-Cache', result.cacheStatus);
  if (result.rateLimitRemaining) {
    c.header('X-GitHub-RateLimit-Remaining', result.rateLimitRemaining);
  }
  const payload = { ...result.data, cachedAt: result.cachedAt, cacheStatus: result.cacheStatus };

  if (isPublicRead) {
    c.header('Cache-Control', 'public, max-age=45, stale-while-revalidate=300');
    c.executionCtx.waitUntil(putEdgeCachedResponse(edgeKey, payload, 90, 600));
  }
  return c.json(payload);
});

app.get('/projects/:slug/issues/:number', async (c) => {
  const projects = resolveProjects(c.env.PROJECTS_JSON);
  const project = findProjectBySlug(projects, c.req.param('slug'));
  if (!project) return c.json({ error: 'Project not found' }, 404);

  const issueNumber = Number.parseInt(c.req.param('number'), 10);
  if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
    return c.json({ error: 'Invalid issue number' }, 400);
  }

  if (isDemoMode(c.env)) {
    const detail = demoGetIssue(project.slug, project.repo, issueNumber);
    if (!detail) return c.json({ error: 'Issue not found' }, 404);
    return c.json(detail);
  }

  const bypass = c.req.query('refresh') === '1';
  const session = await decryptSession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET);
  const isPublicRead = !session;
  const edgeKey = `${new URL(c.req.url).origin}/__cache/projects/${project.slug}/issues/${issueNumber}`;

  if (isPublicRead && !bypass) {
    const edgeHit = await getEdgeCachedResponse(edgeKey);
    if (edgeHit) {
      c.header('X-Cache', 'EDGE-HIT');
      c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=180');
      return new Response(edgeHit.body, { status: 200, headers: c.res.headers });
    }
  }

  let result;
  if (session) {
    c.set('usedSessionToken', true);
    try {
      result = await getRepoIssueDetail(project.repo, issueNumber, session.accessToken, getAdminSet(c.env), {
        bypassCache: bypass,
        scopeKey: `u:${session.user.login}`,
      });
    } catch (err) {
      if (err instanceof GitHubApiError && err.status === 401) {
        deleteCookie(c, SESSION_COOKIE, { path: '/' });
        c.header('X-Auth-Expired', '1');
        c.set('usedSessionToken', false);
        result = await getRepoIssueDetail(project.repo, issueNumber, c.env.GITHUB_TOKEN, getAdminSet(c.env), {
          bypassCache: bypass,
          scopeKey: 'pub',
        });
      } else {
        throw err;
      }
    }
  } else {
    result = await getRepoIssueDetail(project.repo, issueNumber, c.env.GITHUB_TOKEN, getAdminSet(c.env), {
      bypassCache: bypass,
      scopeKey: 'pub',
    });
  }

  c.header('X-Cache', result.cacheStatus);
  if (result.rateLimitRemaining) {
    c.header('X-GitHub-RateLimit-Remaining', result.rateLimitRemaining);
  }
  const payload = { ...result.data, cachedAt: result.cachedAt, cacheStatus: result.cacheStatus };

  if (isPublicRead) {
    c.header('Cache-Control', 'public, max-age=30, stale-while-revalidate=180');
    c.executionCtx.waitUntil(putEdgeCachedResponse(edgeKey, payload, 60, 600));
  }
  return c.json(payload);
});

app.post('/projects/:slug/issues', async (c) => {
  const projects = resolveProjects(c.env.PROJECTS_JSON);
  const project = findProjectBySlug(projects, c.req.param('slug'));
  if (!project) return c.json({ error: 'Project not found' }, 404);

  const bodyJson = (await c.req.json().catch(() => null)) as {
    title?: unknown;
    body?: unknown;
    labels?: unknown;
    guestName?: unknown;
    turnstileToken?: unknown;
  } | null;

  if (!bodyJson) return c.json({ error: 'Invalid JSON body' }, 400);

  const title = typeof bodyJson.title === 'string' ? bodyJson.title.trim() : '';
  const body = typeof bodyJson.body === 'string' ? bodyJson.body.trim() : '';
  const guestName = typeof bodyJson.guestName === 'string' ? bodyJson.guestName.trim() : '';
  const rawLabels = Array.isArray(bodyJson.labels)
    ? bodyJson.labels.filter((l): l is string => typeof l === 'string' && l.trim().length > 0).slice(0, 10)
    : [];
  const mergedLabels = Array.from(new Set([...(project.defaultLabels ?? []), ...rawLabels]));

  if (title.length < 2 || title.length > 256) {
    return c.json({ error: '标题长度需在 2 到 256 个字符之间' }, 400);
  }
  if (body.length > 20000) {
    return c.json({ error: '内容长度不能超过 20000 个字符' }, 400);
  }

  if (isDemoMode(c.env)) {
    const created = demoCreateIssue({
      slug: project.slug,
      repo: project.repo,
      title,
      body,
      labels: mergedLabels,
      guestName: guestName || 'Demo Guest',
    });
    return c.json({ issue: created }, 201);
  }

  const session = await decryptSession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET);

  const origin = new URL(c.req.url).origin;
  if (session) {
    c.set('usedSessionToken', true);
    const created = await createRepoIssue({
      repo: project.repo,
      title,
      body,
      labels: isAdminUser(c.env, session.user.login) ? mergedLabels : undefined,
      token: session.accessToken,
    });
    invalidateRepoCache(project.repo);
    c.executionCtx.waitUntil(
      deleteEdgeCachedResponse(`${origin}/__cache/projects/${project.slug}/issues?state=open&sort=newest&page=1&per_page=20`)
    );
    return c.json({ issue: created }, 201);
  }

  // Anonymous submission via server GITHUB_TOKEN
  if (!c.env.GITHUB_TOKEN) {
    return c.json({ error: '当前站点未开启匿名提交，请使用 GitHub 登录' }, 401);
  }

  const detectedSecrets = detectSecretCategories(`${title}\n${body}`);
  if (detectedSecrets.length > 0) {
    return c.json(
      { error: `检测到疑似敏感凭据（${detectedSecrets.join('、')}），请先脱敏后再提交` },
      400
    );
  }

  if (c.env.TURNSTILE_SECRET_KEY) {
    const cfIp = c.req.header('CF-Connecting-IP');
    const ok = await verifyTurnstile({
      secretKey: c.env.TURNSTILE_SECRET_KEY,
      token: typeof bodyJson.turnstileToken === 'string' ? bodyJson.turnstileToken : undefined,
      expectedAction: 'create_issue',
      expectedHostnames: c.env.TURNSTILE_HOSTNAMES,
      ip: cfIp,
    });
    if (!ok) {
      return c.json({ error: '人机验证失败，请重试' }, 400);
    }
  } else if (c.env.TURNSTILE_SITE_KEY) {
    return c.json({ error: '人机验证服务未正确配置' }, 503);
  }

  const created = await createRepoIssue({
    repo: project.repo,
    title,
    body,
    labels: mergedLabels,
    guestName: guestName || 'Anonymous',
    token: c.env.GITHUB_TOKEN,
  });
  return c.json({ issue: created }, 201);
});

app.post('/projects/:slug/issues/:number/comments', async (c) => {
  const projects = resolveProjects(c.env.PROJECTS_JSON);
  const project = findProjectBySlug(projects, c.req.param('slug'));
  if (!project) return c.json({ error: 'Project not found' }, 404);

  const issueNumber = Number.parseInt(c.req.param('number'), 10);
  if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
    return c.json({ error: 'Invalid issue number' }, 400);
  }

  const bodyJson = (await c.req.json().catch(() => null)) as {
    body?: unknown;
    guestName?: unknown;
    turnstileToken?: unknown;
  } | null;

  if (!bodyJson) return c.json({ error: 'Invalid JSON body' }, 400);

  const body = typeof bodyJson.body === 'string' ? bodyJson.body.trim() : '';
  const guestName = typeof bodyJson.guestName === 'string' ? bodyJson.guestName.trim() : '';

  if (body.length < 1 || body.length > 20000) {
    return c.json({ error: '评论内容不能为空且不能超过 20000 个字符' }, 400);
  }

  if (isDemoMode(c.env)) {
    const comment = demoCreateComment({
      slug: project.slug,
      repo: project.repo,
      issueNumber,
      body,
      guestName: guestName || 'Demo Guest',
    });
    if (!comment) return c.json({ error: 'Issue not found' }, 404);
    return c.json({ comment }, 201);
  }

  const session = await decryptSession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET);

  const origin = new URL(c.req.url).origin;
  const detailEdgeKey = `${origin}/__cache/projects/${project.slug}/issues/${issueNumber}`;
  if (session) {
    c.set('usedSessionToken', true);
    const comment = await createRepoComment({
      repo: project.repo,
      issueNumber,
      body,
      token: session.accessToken,
    });
    invalidateRepoCache(project.repo);
    c.executionCtx.waitUntil(deleteEdgeCachedResponse(detailEdgeKey));
    return c.json({ comment }, 201);
  }

  if (!c.env.GITHUB_TOKEN) {
    return c.json({ error: '当前站点未开启匿名评论，请使用 GitHub 登录' }, 401);
  }

  const detectedSecrets = detectSecretCategories(body);
  if (detectedSecrets.length > 0) {
    return c.json(
      { error: `检测到疑似敏感凭据（${detectedSecrets.join('、')}），请先脱敏后再提交` },
      400
    );
  }

  if (c.env.TURNSTILE_SECRET_KEY) {
    const cfIp = c.req.header('CF-Connecting-IP');
    const ok = await verifyTurnstile({
      secretKey: c.env.TURNSTILE_SECRET_KEY,
      token: typeof bodyJson.turnstileToken === 'string' ? bodyJson.turnstileToken : undefined,
      expectedAction: 'create_comment',
      expectedHostnames: c.env.TURNSTILE_HOSTNAMES,
      ip: cfIp,
    });
    if (!ok) {
      return c.json({ error: '人机验证失败，请重试' }, 400);
    }
  } else if (c.env.TURNSTILE_SITE_KEY) {
    return c.json({ error: '人机验证服务未正确配置' }, 503);
  }

  const comment = await createRepoComment({
    repo: project.repo,
    issueNumber,
    body,
    guestName: guestName || 'Anonymous',
    token: c.env.GITHUB_TOKEN,
  });
  c.executionCtx.waitUntil(deleteEdgeCachedResponse(detailEdgeKey));
  return c.json({ comment }, 201);
});

app.patch('/projects/:slug/issues/:number', async (c) => {
  const projects = resolveProjects(c.env.PROJECTS_JSON);
  const project = findProjectBySlug(projects, c.req.param('slug'));
  if (!project) return c.json({ error: 'Project not found' }, 404);

  const issueNumber = Number.parseInt(c.req.param('number'), 10);
  if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
    return c.json({ error: 'Invalid issue number' }, 400);
  }

  const bodyJson = (await c.req.json().catch(() => null)) as {
    state?: unknown;
    stateReason?: unknown;
    labels?: unknown;
  } | null;

  if (!bodyJson) return c.json({ error: 'Invalid JSON body' }, 400);

  const state =
    bodyJson.state === 'open' || bodyJson.state === 'closed' ? bodyJson.state : undefined;
  const stateReason =
    bodyJson.stateReason === 'completed' ||
    bodyJson.stateReason === 'not_planned' ||
    bodyJson.stateReason === 'reopened'
      ? bodyJson.stateReason
      : undefined;
  const labels = Array.isArray(bodyJson.labels)
    ? bodyJson.labels.filter((l): l is string => typeof l === 'string').slice(0, 20)
    : undefined;

  if (isDemoMode(c.env)) {
    const updated = demoUpdateIssue({
      slug: project.slug,
      repo: project.repo,
      issueNumber,
      state,
      stateReason,
      labels,
    });
    if (!updated) return c.json({ error: 'Issue not found' }, 404);
    return c.json({ issue: updated });
  }

  const session = await decryptSession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET);
  if (!session) {
    return c.json({ error: '请先登录 GitHub 账号' }, 401);
  }

  const admin = isAdminUser(c.env, session.user.login);
  const useServerToken = Boolean(admin && c.env.GITHUB_TOKEN);
  const token = useServerToken ? c.env.GITHUB_TOKEN! : session.accessToken;
  if (!useServerToken) {
    c.set('usedSessionToken', true);
  }

  const updated = await updateRepoIssue({
    repo: project.repo,
    issueNumber,
    state,
    stateReason,
    labels: admin ? labels : undefined,
    token,
  });
  const origin = new URL(c.req.url).origin;
  c.executionCtx.waitUntil(
    deleteEdgeCachedResponse(`${origin}/__cache/projects/${project.slug}/issues/${issueNumber}`)
  );
  return c.json({ issue: updated });
});

app.post('/projects/:slug/issues/:number/reactions', async (c) => {
  const projects = resolveProjects(c.env.PROJECTS_JSON);
  const project = findProjectBySlug(projects, c.req.param('slug'));
  if (!project) return c.json({ error: 'Project not found' }, 404);

  const issueNumber = Number.parseInt(c.req.param('number'), 10);
  if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
    return c.json({ error: 'Invalid issue number' }, 400);
  }

  const bodyJson = (await c.req.json().catch(() => null)) as { content?: unknown } | null;
  const content = bodyJson?.content as ReactionContent;
  if (!VALID_REACTIONS.has(content)) {
    return c.json({ error: 'Invalid reaction type' }, 400);
  }

  if (isDemoMode(c.env)) {
    const updated = demoAddReaction(project.slug, project.repo, issueNumber, content);
    if (!updated) return c.json({ error: 'Issue not found' }, 404);
    return c.json({ reactions: updated.reactions });
  }

  const session = await decryptSession(getCookie(c, SESSION_COOKIE), c.env.SESSION_SECRET);
  if (!session) {
    return c.json({ error: '使用 GitHub 登录后即可添加表情回应' }, 401);
  }

  c.set('usedSessionToken', true);
  await addIssueReaction({
    repo: project.repo,
    issueNumber,
    content,
    token: session.accessToken,
  });
  return c.json({ ok: true });
});

export const onRequest = handle(app);
