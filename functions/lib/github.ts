import { extractGuestMeta, formatGuestBody } from '../../shared/anonymousMeta';
import type {
  FeedbackAuthor,
  FeedbackComment,
  FeedbackIssue,
  FeedbackLabel,
  IssuesListResponse,
  ReactionContent,
  ReactionSummary,
} from '../../shared/types';
import {
  getMemoryCache,
  invalidateMemoryCacheByPrefix,
  setMemoryCache,
} from './cache';

const GITHUB_API = 'https://api.github.com';

// Cache TTLs in milliseconds
const LABELS_FRESH_MS = 10 * 60 * 1000; // 10 min
const LABELS_STALE_MS = 60 * 60 * 1000; // 1 hr
const LIST_FRESH_MS = 90 * 1000; // 90 sec
const LIST_STALE_MS = 10 * 60 * 1000; // 10 min
const COUNT_FRESH_MS = 2 * 60 * 1000; // 2 min
const COUNT_STALE_MS = 15 * 60 * 1000; // 15 min
const DETAIL_FRESH_MS = 60 * 1000; // 60 sec
const DETAIL_STALE_MS = 10 * 60 * 1000; // 10 min

export type CacheStatus = 'HIT' | 'MISS' | 'STALE' | 'REVALIDATED' | 'BYPASS';

export interface CachedResult<T> {
  data: T;
  cacheStatus: CacheStatus;
  cachedAt: number;
  rateLimitRemaining?: string | null;
}

interface GhUser {
  login: string;
  avatar_url?: string;
  html_url?: string;
}

interface GhLabel {
  id?: number;
  name?: string;
  color?: string;
  description?: string | null;
}

interface GhReactions {
  total_count?: number;
  '+1'?: number;
  '-1'?: number;
  laugh?: number;
  hooray?: number;
  confused?: number;
  heart?: number;
  rocket?: number;
  eyes?: number;
}

interface GhIssue {
  id: number;
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  state_reason?: 'completed' | 'not_planned' | 'reopened' | null;
  labels?: Array<GhLabel | string>;
  user: GhUser | null;
  comments: number;
  reactions?: GhReactions;
  created_at: string;
  updated_at: string;
  html_url: string;
}

interface GhComment {
  id: number;
  body: string | null;
  user: GhUser | null;
  reactions?: GhReactions;
  created_at: string;
  updated_at: string;
  html_url: string;
}

export class GitHubApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function buildHeaders(token?: string, etag?: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'gh-feedback-portal/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (etag) {
    headers['If-None-Match'] = etag;
  }
  return headers;
}

/**
 * In-flight promise deduplication prevents thundering-herd duplicate calls
 * to the same GitHub endpoint within one Worker isolate.
 */
const inflightRequests = new Map<string, Promise<unknown>>();

async function ghFetch<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(`${GITHUB_API}${path}`, {
    ...init,
    headers: {
      ...buildHeaders(token),
      ...(init.headers || {}),
    },
  });

  if (!res.ok) {
    let msg = `GitHub API error (${res.status})`;
    try {
      const errBody = (await res.json()) as { message?: string };
      if (errBody?.message) msg = errBody.message;
    } catch {
      // ignore json parse error
    }
    throw new GitHubApiError(res.status, msg);
  }
  return (await res.json()) as T;
}

async function ghCachedGet<T>(
  path: string,
  options: {
    token?: string;
    freshMs: number;
    staleMs: number;
    bypass?: boolean;
    scopeKey?: string;
  }
): Promise<CachedResult<T>> {
  const cacheKey = `${options.scopeKey || 'pub'}:${path}`;
  const existing = options.bypass ? null : getMemoryCache<T>(cacheKey);
  const now = Date.now();

  if (existing && now < existing.freshUntil) {
    return {
      data: existing.data,
      cacheStatus: 'HIT',
      cachedAt: existing.fetchedAt,
    };
  }

  // Deduplicate concurrent fetches for the same URL
  const inflight = inflightRequests.get(cacheKey);
  if (inflight) {
    return (await inflight) as CachedResult<T>;
  }

  const work = (async (): Promise<CachedResult<T>> => {
    try {
      const res = await fetch(`${GITHUB_API}${path}`, {
        method: 'GET',
        headers: buildHeaders(options.token, existing?.etag),
      });

      const rateLimitRemaining = res.headers.get('X-RateLimit-Remaining');

      // Conditional request hit: 304 does NOT consume GitHub rate-limit quota
      if (res.status === 304 && existing) {
        setMemoryCache(cacheKey, existing.data, options.freshMs, options.staleMs, existing.etag);
        return {
          data: existing.data,
          cacheStatus: 'REVALIDATED',
          cachedAt: Date.now(),
          rateLimitRemaining,
        };
      }

      if (!res.ok) {
        // On rate-limit (403/429) or transient 5xx, serve stale cache if available
        if (existing && (res.status === 403 || res.status === 429 || res.status >= 500)) {
          return {
            data: existing.data,
            cacheStatus: 'STALE',
            cachedAt: existing.fetchedAt,
            rateLimitRemaining,
          };
        }
        let msg = `GitHub API error (${res.status})`;
        try {
          const errBody = (await res.json()) as { message?: string };
          if (errBody?.message) msg = errBody.message;
        } catch {
          // ignore
        }
        throw new GitHubApiError(res.status, msg);
      }

      const data = (await res.json()) as T;
      const etag = res.headers.get('ETag') ?? undefined;
      setMemoryCache(cacheKey, data, options.freshMs, options.staleMs, etag);
      return {
        data,
        cacheStatus: options.bypass ? 'BYPASS' : 'MISS',
        cachedAt: Date.now(),
        rateLimitRemaining,
      };
    } catch (err) {
      // Network error fallback to stale entry if present
      if (existing) {
        return {
          data: existing.data,
          cacheStatus: 'STALE',
          cachedAt: existing.fetchedAt,
        };
      }
      throw err;
    } finally {
      inflightRequests.delete(cacheKey);
    }
  })();

  inflightRequests.set(cacheKey, work);
  return work;
}

export function invalidateRepoCache(repo: string): void {
  invalidateMemoryCacheByPrefix(`repo:${repo}`);
  invalidateMemoryCacheByPrefix(`/repos/${repo}/`);
  invalidateMemoryCacheByPrefix(`repo%3A${encodeURIComponent(repo)}`);
}

function mapReactions(r?: GhReactions): ReactionSummary {
  return {
    totalCount: r?.total_count ?? 0,
    '+1': r?.['+1'] ?? 0,
    '-1': r?.['-1'] ?? 0,
    laugh: r?.laugh ?? 0,
    hooray: r?.hooray ?? 0,
    confused: r?.confused ?? 0,
    heart: r?.heart ?? 0,
    rocket: r?.rocket ?? 0,
    eyes: r?.eyes ?? 0,
  };
}

function mapLabels(labels?: Array<GhLabel | string>): FeedbackLabel[] {
  if (!labels) return [];
  return labels.map((l, idx) => {
    if (typeof l === 'string') {
      return { id: idx, name: l, color: 'd0d7de', description: null };
    }
    return {
      id: l.id ?? idx,
      name: l.name ?? '',
      color: l.color ?? 'd0d7de',
      description: l.description ?? null,
    };
  });
}

function resolveAuthor(
  user: GhUser | null,
  guestName?: string,
  maintainers?: Set<string>
): FeedbackAuthor {
  if (guestName) {
    return {
      login: 'guest',
      avatarUrl: null,
      htmlUrl: null,
      isGuest: true,
      isMaintainer: false,
      displayName: guestName,
    };
  }
  const login = user?.login ?? 'ghost';
  return {
    login,
    avatarUrl: user?.avatar_url ?? null,
    htmlUrl: user?.html_url ?? null,
    isGuest: false,
    isMaintainer: maintainers ? maintainers.has(login.toLowerCase()) : false,
    displayName: login,
  };
}

function mapIssue(gh: GhIssue, maintainers?: Set<string>): FeedbackIssue {
  const { guest, cleanBody } = extractGuestMeta(gh.body);
  return {
    id: gh.id,
    number: gh.number,
    title: gh.title,
    body: cleanBody,
    state: gh.state,
    stateReason: gh.state_reason ?? null,
    labels: mapLabels(gh.labels),
    author: resolveAuthor(gh.user, guest?.name, maintainers),
    commentsCount: gh.comments ?? 0,
    reactions: mapReactions(gh.reactions),
    createdAt: gh.created_at,
    updatedAt: gh.updated_at,
    htmlUrl: gh.html_url,
  };
}

function mapComment(gh: GhComment, maintainers?: Set<string>): FeedbackComment {
  const { guest, cleanBody } = extractGuestMeta(gh.body);
  return {
    id: gh.id,
    body: cleanBody,
    author: resolveAuthor(gh.user, guest?.name, maintainers),
    reactions: mapReactions(gh.reactions),
    createdAt: gh.created_at,
    updatedAt: gh.updated_at,
    htmlUrl: gh.html_url,
  };
}

function sanitizeSearchQualifier(value: string): string {
  return value.replace(/["\r\n]/g, ' ').trim();
}

export async function listRepoIssues(params: {
  repo: string;
  state: 'open' | 'closed' | 'all';
  label?: string;
  search?: string;
  sort?: 'newest' | 'oldest' | 'comments' | 'reactions' | 'updated';
  page: number;
  perPage: number;
  token?: string;
  maintainers?: Set<string>;
  bypassCache?: boolean;
  scopeKey?: string;
}): Promise<CachedResult<IssuesListResponse>> {
  const {
    repo,
    state,
    label,
    search,
    sort = 'newest',
    page,
    perPage,
    token,
    maintainers,
    bypassCache,
    scopeKey,
  } = params;

  const baseTerms: string[] = [`repo:${repo}`, 'is:issue'];
  if (label) {
    baseTerms.push(`label:"${sanitizeSearchQualifier(label)}"`);
  }
  if (search && search.trim()) {
    baseTerms.push(sanitizeSearchQualifier(search));
  }

  const mainTerms = [...baseTerms];
  if (state === 'open') mainTerms.push('is:open');
  if (state === 'closed') mainTerms.push('is:closed');

  let ghSort = 'created';
  let ghOrder: 'desc' | 'asc' = 'desc';
  if (sort === 'oldest') {
    ghSort = 'created';
    ghOrder = 'asc';
  } else if (sort === 'comments') {
    ghSort = 'comments';
    ghOrder = 'desc';
  } else if (sort === 'reactions') {
    ghSort = 'reactions-+1';
    ghOrder = 'desc';
  } else if (sort === 'updated') {
    ghSort = 'updated';
    ghOrder = 'desc';
  }

  const mainQuery = encodeURIComponent(mainTerms.join(' '));
  const mainRes = await ghCachedGet<{ total_count: number; items: GhIssue[] }>(
    `/search/issues?q=${mainQuery}&sort=${ghSort}&order=${ghOrder}&page=${page}&per_page=${perPage}`,
    {
      token,
      freshMs: LIST_FRESH_MS,
      staleMs: LIST_STALE_MS,
      bypass: bypassCache,
      scopeKey,
    }
  );

  // If searching for duplicate hints (small perPage or state=all), skip extra count queries to save rate limit!
  let openCount = 0;
  let closedCount = 0;

  if (perPage <= 5 && search) {
    openCount = state === 'open' ? mainRes.data.total_count : 0;
    closedCount = state === 'closed' ? mainRes.data.total_count : 0;
  } else if (state === 'all') {
    openCount = mainRes.data.items.filter((i) => i.state === 'open').length;
    closedCount = mainRes.data.items.filter((i) => i.state === 'closed').length;
  } else {
    const openQuery = encodeURIComponent([...baseTerms, 'is:open'].join(' '));
    const closedQuery = encodeURIComponent([...baseTerms, 'is:closed'].join(' '));

    const [openRes, closedRes] = await Promise.all([
      state === 'open'
        ? Promise.resolve(null)
        : ghCachedGet<{ total_count: number }>(`/search/issues?q=${openQuery}&per_page=1`, {
            token,
            freshMs: COUNT_FRESH_MS,
            staleMs: COUNT_STALE_MS,
            bypass: bypassCache,
            scopeKey,
          }).catch(() => null),
      state === 'closed'
        ? Promise.resolve(null)
        : ghCachedGet<{ total_count: number }>(`/search/issues?q=${closedQuery}&per_page=1`, {
            token,
            freshMs: COUNT_FRESH_MS,
            staleMs: COUNT_STALE_MS,
            bypass: bypassCache,
            scopeKey,
          }).catch(() => null),
    ]);

    openCount = state === 'open' ? mainRes.data.total_count : (openRes?.data.total_count ?? 0);
    closedCount =
      state === 'closed' ? mainRes.data.total_count : (closedRes?.data.total_count ?? 0);
  }

  return {
    data: {
      items: mainRes.data.items.map((item) => mapIssue(item, maintainers)),
      totalCount: mainRes.data.total_count,
      openCount,
      closedCount,
      page,
      perPage,
      hasNextPage: page * perPage < Math.min(mainRes.data.total_count, 1000),
    },
    cacheStatus: mainRes.cacheStatus,
    cachedAt: mainRes.cachedAt,
    rateLimitRemaining: mainRes.rateLimitRemaining,
  };
}

export async function listRepoLabels(
  repo: string,
  token?: string,
  options?: { bypassCache?: boolean; scopeKey?: string }
): Promise<CachedResult<FeedbackLabel[]>> {
  const res = await ghCachedGet<GhLabel[]>(`/repos/${repo}/labels?per_page=100`, {
    token,
    freshMs: LABELS_FRESH_MS,
    staleMs: LABELS_STALE_MS,
    bypass: options?.bypassCache,
    scopeKey: options?.scopeKey,
  });
  return {
    data: mapLabels(res.data),
    cacheStatus: res.cacheStatus,
    cachedAt: res.cachedAt,
    rateLimitRemaining: res.rateLimitRemaining,
  };
}

export async function getRepoIssueDetail(
  repo: string,
  issueNumber: number,
  token?: string,
  maintainers?: Set<string>,
  options?: { bypassCache?: boolean; scopeKey?: string }
): Promise<CachedResult<{ issue: FeedbackIssue; comments: FeedbackComment[] }>> {
  const [issueRes, commentsRes] = await Promise.all([
    ghCachedGet<GhIssue>(`/repos/${repo}/issues/${issueNumber}`, {
      token,
      freshMs: DETAIL_FRESH_MS,
      staleMs: DETAIL_STALE_MS,
      bypass: options?.bypassCache,
      scopeKey: options?.scopeKey,
    }),
    ghCachedGet<GhComment[]>(`/repos/${repo}/issues/${issueNumber}/comments?per_page=100`, {
      token,
      freshMs: DETAIL_FRESH_MS,
      staleMs: DETAIL_STALE_MS,
      bypass: options?.bypassCache,
      scopeKey: options?.scopeKey,
    }),
  ]);

  const cacheStatus: CacheStatus =
    issueRes.cacheStatus === 'STALE' || commentsRes.cacheStatus === 'STALE'
      ? 'STALE'
      : issueRes.cacheStatus === 'HIT' && commentsRes.cacheStatus === 'HIT'
        ? 'HIT'
        : issueRes.cacheStatus;

  return {
    data: {
      issue: mapIssue(issueRes.data, maintainers),
      comments: commentsRes.data.map((item) => mapComment(item, maintainers)),
    },
    cacheStatus,
    cachedAt: Math.min(issueRes.cachedAt, commentsRes.cachedAt),
    rateLimitRemaining: issueRes.rateLimitRemaining ?? commentsRes.rateLimitRemaining,
  };
}

export async function createRepoIssue(params: {
  repo: string;
  title: string;
  body: string;
  labels?: string[];
  guestName?: string;
  token: string;
}): Promise<FeedbackIssue> {
  const finalBody = params.guestName
    ? formatGuestBody(params.body, params.guestName)
    : params.body;
  const created = await ghFetch<GhIssue>(
    `/repos/${params.repo}/issues`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: params.title,
        body: finalBody,
        ...(params.labels && params.labels.length > 0 ? { labels: params.labels } : {}),
      }),
    },
    params.token
  );
  invalidateRepoCache(params.repo);
  return mapIssue(created);
}

export async function createRepoComment(params: {
  repo: string;
  issueNumber: number;
  body: string;
  guestName?: string;
  token: string;
}): Promise<FeedbackComment> {
  const finalBody = params.guestName
    ? formatGuestBody(params.body, params.guestName)
    : params.body;
  const created = await ghFetch<GhComment>(
    `/repos/${params.repo}/issues/${params.issueNumber}/comments`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body: finalBody }),
    },
    params.token
  );
  invalidateRepoCache(params.repo);
  return mapComment(created);
}

export async function updateRepoIssue(params: {
  repo: string;
  issueNumber: number;
  state?: 'open' | 'closed';
  stateReason?: 'completed' | 'not_planned' | 'reopened';
  labels?: string[];
  token: string;
}): Promise<FeedbackIssue> {
  const payload: Record<string, unknown> = {};
  if (params.state) payload.state = params.state;
  if (params.stateReason) payload.state_reason = params.stateReason;
  if (params.labels) payload.labels = params.labels;

  const updated = await ghFetch<GhIssue>(
    `/repos/${params.repo}/issues/${params.issueNumber}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    params.token
  );
  invalidateRepoCache(params.repo);
  return mapIssue(updated);
}

export async function addIssueReaction(params: {
  repo: string;
  issueNumber: number;
  content: ReactionContent;
  token: string;
}): Promise<void> {
  await ghFetch<unknown>(
    `/repos/${params.repo}/issues/${params.issueNumber}/reactions`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: params.content }),
    },
    params.token
  );
  invalidateRepoCache(params.repo);
}
