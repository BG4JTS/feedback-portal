import type {
  FeedbackComment,
  FeedbackIssue,
  FeedbackLabel,
  IssuesListResponse,
  ReactionContent,
  ReactionSummary,
} from '../../shared/types';

function emptyReactions(overrides: Partial<ReactionSummary> = {}): ReactionSummary {
  const base: ReactionSummary = {
    totalCount: 0,
    '+1': 0,
    '-1': 0,
    laugh: 0,
    hooray: 0,
    confused: 0,
    heart: 0,
    rocket: 0,
    eyes: 0,
    ...overrides,
  };
  base.totalCount =
    base['+1'] +
    base['-1'] +
    base.laugh +
    base.hooray +
    base.confused +
    base.heart +
    base.rocket +
    base.eyes;
  return base;
}

const DEMO_LABELS: FeedbackLabel[] = [
  { id: 1, name: 'bug', color: 'd73a4a', description: 'Something is not working' },
  { id: 2, name: 'enhancement', color: 'a2eeef', description: 'New feature or request' },
  { id: 3, name: 'documentation', color: '0075ca', description: 'Improvements or additions to docs' },
  { id: 4, name: 'question', color: 'd876e3', description: 'Further information is requested' },
  { id: 5, name: 'good first issue', color: '7057ff', description: 'Good for newcomers' },
];

interface DemoRepoData {
  nextNumber: number;
  issues: FeedbackIssue[];
  comments: Record<number, FeedbackComment[]>;
}

const store = new Map<string, DemoRepoData>();

function seedRepo(slug: string, repo: string): DemoRepoData {
  const existing = store.get(slug);
  if (existing) return existing;

  const now = Date.now();
  const hour = 3600 * 1000;
  const day = 24 * hour;

  const data: DemoRepoData = {
    nextNumber: 5,
    issues: [
      {
        id: 101,
        number: 4,
        title: '支持暗黑模式自动跟随系统主题切换',
        body: `目前需要手动点击右上角切换深色/浅色主题。\n\n### 期望行为\n- 首次访问时自动检测 \`prefers-color-scheme\`\n- 用户手动切换后持久化到 \`localStorage\`\n\n这样晚上浏览反馈列表会舒服很多！`,
        state: 'open',
        stateReason: null,
        labels: [DEMO_LABELS[1]],
        author: {
          login: 'guest',
          avatarUrl: null,
          htmlUrl: null,
          isGuest: true,
          displayName: '林晓',
        },
        commentsCount: 2,
        reactions: emptyReactions({ '+1': 12, heart: 3, rocket: 2 }),
        createdAt: new Date(now - 5 * hour).toISOString(),
        updatedAt: new Date(now - 2 * hour).toISOString(),
        htmlUrl: `https://github.com/${repo}/issues/4`,
      },
      {
        id: 102,
        number: 3,
        title: '移动端在 Safari 下点击筛选下拉框偶发无法关闭',
        body: `### 复现步骤\n1. 在 iOS Safari 打开反馈页面\n2. 点击 **Label** 下拉菜单\n3. 点击页面空白处，菜单没有收起\n\n### 环境\n- iOS 18.2 / Safari`,
        state: 'open',
        stateReason: null,
        labels: [DEMO_LABELS[0]],
        author: {
          login: 'octocat',
          avatarUrl: 'https://avatars.githubusercontent.com/u/583231?v=4',
          htmlUrl: 'https://github.com/octocat',
          isGuest: false,
          displayName: 'octocat',
        },
        commentsCount: 1,
        reactions: emptyReactions({ '+1': 5, eyes: 2 }),
        createdAt: new Date(now - 2 * day).toISOString(),
        updatedAt: new Date(now - 1 * day).toISOString(),
        htmlUrl: `https://github.com/${repo}/issues/3`,
      },
      {
        id: 103,
        number: 2,
        title: '文档中补充 Cloudflare Pages 环境变量配置说明',
        body: `建议在 README 中增加 \`PROJECTS_JSON\` 的完整示例，方便一次性接入多个仓库。`,
        state: 'open',
        stateReason: null,
        labels: [DEMO_LABELS[2], DEMO_LABELS[4]],
        author: {
          login: 'guest',
          avatarUrl: null,
          htmlUrl: null,
          isGuest: true,
          displayName: 'Alex Chen',
        },
        commentsCount: 0,
        reactions: emptyReactions({ '+1': 4 }),
        createdAt: new Date(now - 4 * day).toISOString(),
        updatedAt: new Date(now - 4 * day).toISOString(),
        htmlUrl: `https://github.com/${repo}/issues/2`,
      },
      {
        id: 104,
        number: 1,
        title: '支持同时以匿名访客和 GitHub OAuth 账号提交反馈',
        body: `希望不需要强制注册 GitHub 账号也能反馈问题，但如果有 GitHub 账号的话可以直接登录显示头像并直接以本人名义发 Issue。`,
        state: 'closed',
        stateReason: 'completed',
        labels: [DEMO_LABELS[1]],
        author: {
          login: 'octocat',
          avatarUrl: 'https://avatars.githubusercontent.com/u/583231?v=4',
          htmlUrl: 'https://github.com/octocat',
          isGuest: false,
          displayName: 'octocat',
        },
        commentsCount: 1,
        reactions: emptyReactions({ '+1': 18, hooray: 6, rocket: 4 }),
        createdAt: new Date(now - 7 * day).toISOString(),
        updatedAt: new Date(now - 3 * day).toISOString(),
        htmlUrl: `https://github.com/${repo}/issues/1`,
      },
    ],
    comments: {
      4: [
        {
          id: 201,
          body: '非常赞同！另外如果代码块也能适配暗黑主题的配色就更好了。',
          author: {
            login: 'guest',
            avatarUrl: null,
            htmlUrl: null,
            isGuest: true,
            displayName: 'DevKai',
          },
          reactions: emptyReactions({ '+1': 3 }),
          createdAt: new Date(now - 3 * hour).toISOString(),
          updatedAt: new Date(now - 3 * hour).toISOString(),
          htmlUrl: `https://github.com/${repo}/issues/4#issuecomment-201`,
        },
        {
          id: 202,
          body: '已纳入下一个版本计划，感谢反馈！',
          author: {
            login: 'octocat',
            avatarUrl: 'https://avatars.githubusercontent.com/u/583231?v=4',
            htmlUrl: 'https://github.com/octocat',
            isGuest: false,
            displayName: 'octocat',
          },
          reactions: emptyReactions({ heart: 2 }),
          createdAt: new Date(now - 2 * hour).toISOString(),
          updatedAt: new Date(now - 2 * hour).toISOString(),
          htmlUrl: `https://github.com/${repo}/issues/4#issuecomment-202`,
        },
      ],
      3: [
        {
          id: 203,
          body: '收到，我们在 iOS Safari 上复现并修复 click-outside 事件监听。',
          author: {
            login: 'octocat',
            avatarUrl: 'https://avatars.githubusercontent.com/u/583231?v=4',
            htmlUrl: 'https://github.com/octocat',
            isGuest: false,
            displayName: 'octocat',
          },
          reactions: emptyReactions({ '+1': 1 }),
          createdAt: new Date(now - 1 * day).toISOString(),
          updatedAt: new Date(now - 1 * day).toISOString(),
          htmlUrl: `https://github.com/${repo}/issues/3#issuecomment-203`,
        },
      ],
      1: [
        {
          id: 204,
          body: '已经上线！现在支持直接匿名提交，也支持右上角一键 GitHub 登录。',
          author: {
            login: 'octocat',
            avatarUrl: 'https://avatars.githubusercontent.com/u/583231?v=4',
            htmlUrl: 'https://github.com/octocat',
            isGuest: false,
            displayName: 'octocat',
          },
          reactions: emptyReactions({ hooray: 4 }),
          createdAt: new Date(now - 3 * day).toISOString(),
          updatedAt: new Date(now - 3 * day).toISOString(),
          htmlUrl: `https://github.com/${repo}/issues/1#issuecomment-204`,
        },
      ],
    },
  };

  store.set(slug, data);
  return data;
}

export function demoListLabels(): FeedbackLabel[] {
  return DEMO_LABELS;
}

export function demoListIssues(params: {
  slug: string;
  repo: string;
  state: 'open' | 'closed' | 'all';
  label?: string;
  search?: string;
  sort?: 'newest' | 'oldest' | 'comments' | 'reactions' | 'updated';
  page: number;
  perPage: number;
}): IssuesListResponse {
  const data = seedRepo(params.slug, params.repo);
  let base = [...data.issues];

  if (params.label) {
    base = base.filter((i) => i.labels.some((l) => l.name === params.label));
  }
  if (params.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    base = base.filter(
      (i) => i.title.toLowerCase().includes(q) || i.body.toLowerCase().includes(q)
    );
  }

  const openCount = base.filter((i) => i.state === 'open').length;
  const closedCount = base.filter((i) => i.state === 'closed').length;

  let filtered = base;
  if (params.state === 'open') filtered = base.filter((i) => i.state === 'open');
  if (params.state === 'closed') filtered = base.filter((i) => i.state === 'closed');

  filtered.sort((a, b) => {
    if (params.sort === 'oldest') return a.createdAt.localeCompare(b.createdAt);
    if (params.sort === 'comments') return b.commentsCount - a.commentsCount;
    if (params.sort === 'reactions') return b.reactions['+1'] - a.reactions['+1'];
    if (params.sort === 'updated') return b.updatedAt.localeCompare(a.updatedAt);
    return b.createdAt.localeCompare(a.createdAt);
  });

  const start = (params.page - 1) * params.perPage;
  const pageItems = filtered.slice(start, start + params.perPage);

  return {
    items: pageItems,
    totalCount: filtered.length,
    openCount,
    closedCount,
    page: params.page,
    perPage: params.perPage,
    hasNextPage: start + params.perPage < filtered.length,
    demoMode: true,
  };
}

export function demoGetIssue(slug: string, repo: string, issueNumber: number) {
  const data = seedRepo(slug, repo);
  const issue = data.issues.find((i) => i.number === issueNumber);
  if (!issue) return null;
  return {
    issue,
    comments: data.comments[issueNumber] ?? [],
    demoMode: true,
  };
}

export function demoCreateIssue(params: {
  slug: string;
  repo: string;
  title: string;
  body: string;
  labels?: string[];
  guestName?: string;
}): FeedbackIssue {
  const data = seedRepo(params.slug, params.repo);
  const num = data.nextNumber++;
  const now = new Date().toISOString();
  const matchedLabels = DEMO_LABELS.filter((l) => params.labels?.includes(l.name));
  const issue: FeedbackIssue = {
    id: Date.now(),
    number: num,
    title: params.title,
    body: params.body,
    state: 'open',
    stateReason: null,
    labels: matchedLabels,
    author: {
      login: 'guest',
      avatarUrl: null,
      htmlUrl: null,
      isGuest: true,
      displayName: params.guestName || 'Anonymous',
    },
    commentsCount: 0,
    reactions: emptyReactions(),
    createdAt: now,
    updatedAt: now,
    htmlUrl: `https://github.com/${params.repo}/issues/${num}`,
  };
  data.issues.unshift(issue);
  data.comments[num] = [];
  return issue;
}

export function demoCreateComment(params: {
  slug: string;
  repo: string;
  issueNumber: number;
  body: string;
  guestName?: string;
}): FeedbackComment | null {
  const data = seedRepo(params.slug, params.repo);
  const issue = data.issues.find((i) => i.number === params.issueNumber);
  if (!issue) return null;
  const now = new Date().toISOString();
  const comment: FeedbackComment = {
    id: Date.now(),
    body: params.body,
    author: {
      login: 'guest',
      avatarUrl: null,
      htmlUrl: null,
      isGuest: true,
      displayName: params.guestName || 'Anonymous',
    },
    reactions: emptyReactions(),
    createdAt: now,
    updatedAt: now,
    htmlUrl: `${issue.htmlUrl}#issuecomment-${Date.now()}`,
  };
  if (!data.comments[params.issueNumber]) data.comments[params.issueNumber] = [];
  data.comments[params.issueNumber].push(comment);
  issue.commentsCount += 1;
  issue.updatedAt = now;
  return comment;
}

export function demoUpdateIssue(params: {
  slug: string;
  repo: string;
  issueNumber: number;
  state?: 'open' | 'closed';
  stateReason?: 'completed' | 'not_planned' | 'reopened';
  labels?: string[];
}): FeedbackIssue | null {
  const data = seedRepo(params.slug, params.repo);
  const issue = data.issues.find((i) => i.number === params.issueNumber);
  if (!issue) return null;
  if (params.state) issue.state = params.state;
  if (params.stateReason) issue.stateReason = params.stateReason;
  if (params.labels) {
    issue.labels = DEMO_LABELS.filter((l) => params.labels!.includes(l.name));
  }
  issue.updatedAt = new Date().toISOString();
  return issue;
}

export function demoAddReaction(
  slug: string,
  repo: string,
  issueNumber: number,
  content: ReactionContent
): FeedbackIssue | null {
  const data = seedRepo(slug, repo);
  const issue = data.issues.find((i) => i.number === issueNumber);
  if (!issue) return null;
  issue.reactions[content] += 1;
  issue.reactions.totalCount += 1;
  return issue;
}
