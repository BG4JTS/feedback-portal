import type {
  AuthStatusResponse,
  FeedbackComment,
  FeedbackIssue,
  FeedbackLabel,
  IssueDetailResponse,
  IssuesListResponse,
  ProjectConfig,
  ReactionContent,
  ReactionSummary,
} from '../../shared/types';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers || {}),
    },
  });

  const data = await res.json().catch(() => null);
  const authExpired =
    res.headers.get('X-Auth-Expired') === '1' ||
    (res.status === 401 &&
      data &&
      typeof data === 'object' &&
      'code' in data &&
      data.code === 'SESSION_EXPIRED');
  if (authExpired) {
    window.dispatchEvent(new CustomEvent('fb:session-expired'));
  }

  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : `请求失败 (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiFetch<AuthStatusResponse>('/api/auth/me');
}

export function logout(): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export function fetchProjects(): Promise<{ projects: ProjectConfig[]; demoMode: boolean }> {
  return apiFetch<{ projects: ProjectConfig[]; demoMode: boolean }>('/api/projects');
}

export function fetchProjectLabels(slug: string): Promise<{ labels: FeedbackLabel[] }> {
  return apiFetch<{ labels: FeedbackLabel[] }>(`/api/projects/${encodeURIComponent(slug)}/labels`);
}

export function fetchIssues(params: {
  slug: string;
  state: 'open' | 'closed' | 'all';
  label?: string;
  q?: string;
  sort?: 'newest' | 'oldest' | 'comments' | 'reactions' | 'updated';
  page?: number;
  perPage?: number;
  refresh?: boolean;
}): Promise<IssuesListResponse> {
  const qs = new URLSearchParams();
  qs.set('state', params.state);
  if (params.label) qs.set('label', params.label);
  if (params.q) qs.set('q', params.q);
  if (params.sort) qs.set('sort', params.sort);
  if (params.page) qs.set('page', String(params.page));
  if (params.perPage) qs.set('per_page', String(params.perPage));
  if (params.refresh) qs.set('refresh', '1');
  return apiFetch<IssuesListResponse>(
    `/api/projects/${encodeURIComponent(params.slug)}/issues?${qs.toString()}`
  );
}

export function fetchIssueDetail(
  slug: string,
  issueNumber: number,
  refresh?: boolean
): Promise<IssueDetailResponse> {
  const qs = refresh ? '?refresh=1' : '';
  return apiFetch<IssueDetailResponse>(
    `/api/projects/${encodeURIComponent(slug)}/issues/${issueNumber}${qs}`
  );
}

export function createIssue(
  slug: string,
  payload: {
    title: string;
    body: string;
    labels?: string[];
    guestName?: string;
    turnstileToken?: string;
  }
): Promise<{ issue: FeedbackIssue }> {
  return apiFetch<{ issue: FeedbackIssue }>(
    `/api/projects/${encodeURIComponent(slug)}/issues`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function createComment(
  slug: string,
  issueNumber: number,
  payload: {
    body: string;
    guestName?: string;
    turnstileToken?: string;
  }
): Promise<{ comment: FeedbackComment }> {
  return apiFetch<{ comment: FeedbackComment }>(
    `/api/projects/${encodeURIComponent(slug)}/issues/${issueNumber}/comments`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export function updateIssue(
  slug: string,
  issueNumber: number,
  payload: {
    state?: 'open' | 'closed';
    stateReason?: 'completed' | 'not_planned' | 'reopened';
    labels?: string[];
  }
): Promise<{ issue: FeedbackIssue }> {
  return apiFetch<{ issue: FeedbackIssue }>(
    `/api/projects/${encodeURIComponent(slug)}/issues/${issueNumber}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
}

export function addReaction(
  slug: string,
  issueNumber: number,
  content: ReactionContent
): Promise<{ ok?: boolean; reactions?: ReactionSummary }> {
  return apiFetch<{ ok?: boolean; reactions?: ReactionSummary }>(
    `/api/projects/${encodeURIComponent(slug)}/issues/${issueNumber}/reactions`,
    {
      method: 'POST',
      body: JSON.stringify({ content }),
    }
  );
}
