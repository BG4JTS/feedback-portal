export interface IssueTemplateConfig {
  id: string; // e.g. "bug_report.yml"
  name: string;
  description: string;
  titlePrefix?: string;
  labels?: string[];
  bodyTemplate: string;
}

export interface RoadmapLabelMapping {
  planned?: string[];
  inProgress?: string[];
}

export interface ProjectConfig {
  slug: string;
  name: string;
  tagline?: string;
  repo: string; // "owner/repo"
  description: string;
  accentColor?: string;
  homepage?: string;
  defaultLabels?: string[];
  roadmapLabels?: RoadmapLabelMapping;
  templates?: IssueTemplateConfig[];
}

export interface FeedbackLabel {
  id: number;
  name: string;
  color: string; // 6-char hex without #
  description: string | null;
}

export interface FeedbackAuthor {
  login: string;
  avatarUrl: string | null;
  htmlUrl: string | null;
  isGuest: boolean;
  isMaintainer?: boolean;
  displayName: string;
}

export type ReactionContent = '+1' | '-1' | 'laugh' | 'hooray' | 'confused' | 'heart' | 'rocket' | 'eyes';

export interface ReactionSummary {
  totalCount: number;
  '+1': number;
  '-1': number;
  laugh: number;
  hooray: number;
  confused: number;
  heart: number;
  rocket: number;
  eyes: number;
}

export interface FeedbackIssue {
  id: number;
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  stateReason: 'completed' | 'not_planned' | 'reopened' | null;
  labels: FeedbackLabel[];
  author: FeedbackAuthor;
  commentsCount: number;
  reactions: ReactionSummary;
  createdAt: string;
  updatedAt: string;
  htmlUrl: string;
}

export interface FeedbackComment {
  id: number;
  body: string;
  author: FeedbackAuthor;
  reactions: ReactionSummary;
  createdAt: string;
  updatedAt: string;
  htmlUrl: string;
}

export interface IssuesListResponse {
  items: FeedbackIssue[];
  totalCount: number;
  openCount: number;
  closedCount: number;
  page: number;
  perPage: number;
  hasNextPage: boolean;
  demoMode?: boolean;
  cachedAt?: number;
  cacheStatus?: string;
}

export interface IssueDetailResponse {
  issue: FeedbackIssue;
  comments: FeedbackComment[];
  demoMode?: boolean;
  cachedAt?: number;
  cacheStatus?: string;
}

export interface AuthUser {
  id: number;
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

export interface AuthStatusResponse {
  user: AuthUser | null;
  isAdmin: boolean;
  oauthEnabled: boolean;
  anonymousEnabled: boolean;
  turnstileSiteKey: string | null;
  demoMode: boolean;
  siteTitle: string;
}
