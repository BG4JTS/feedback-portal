# Feedback Portal (Cloudflare Pages + GitHub Issues)

一个轻量、零数据库、可直接部署到 **Cloudflare Pages** 的多项目用户反馈站，界面复刻 **GitHub Issues** 风格，直接同步读写对应项目的真实 GitHub Issues。

## 特性

- **多项目统一管理**：顶栏支持一键切换多个项目，也可通过 `/<slug>/issues` 直达某个项目的独立反馈板（如给不同项目的官网挂不同链接）。
- **原生 GitHub Issues 风格**：Open / Closed 状态筛选、Label 标签筛选、关键词搜索、排序（最新/评论数/👍点赞数）、Markdown Write/Preview 编辑器、时间线评论、表情回应、深色/浅色主题切换。
- **双模式提交（匿名 + GitHub OAuth）**：
  - **免登录访客**：可填写昵称直接提交 Issue 与评论（通过服务端 `GITHUB_TOKEN` 写入目标仓库，自动附带访客信息元数据，在站内和 GitHub 上均清晰展示）。
  - **GitHub 登录用户**：通过 GitHub OAuth 登录后直接以本人账号与头像发布 Issue、评论和表情回应；Session 使用 AES-256-GCM 加密存储在 `HttpOnly` Cookie 中。
- **零数据库**：所有数据直接存于各项目的 GitHub Issues，无需额外维护数据库或 VPS。
- **防刷保护**：可选开启 Cloudflare Turnstile 人机验证（仅对匿名提交生效）。
- **管理员操作**：配置 `ADMIN_GITHUB_USERS` 后，管理员可直接在网页端关闭/重开 Issue 和编辑标签。

---

## 快速配置你的项目

有两种方式配置多项目列表（推荐方式二用于线上随时增删）：

### 方式一：修改代码中的默认配置
编辑 `shared/projects.ts` 中的 `DEFAULT_PROJECTS` 数组：

```ts
export const DEFAULT_PROJECTS: ProjectConfig[] = [
  {
    slug: 'my-app',
    name: 'My App',
    repo: 'your-name/my-app',
    description: '我的第一个应用反馈与 Bug 追踪',
    accentColor: '#0969da',
    homepage: 'https://myapp.example.com',
    defaultLabels: ['feedback'], // 可选：自动附带标签
  },
  {
    slug: 'my-cli',
    name: 'My CLI',
    repo: 'your-name/my-cli',
    description: '命令行工具需求建议',
    accentColor: '#8250df',
  },
];
```

### 方式二：通过 Cloudflare Pages 环境变量覆盖
在 Cloudflare Pages Dashboard → **Settings → Environment Variables** 设置 `PROJECTS_JSON`（JSON 数组格式，无需重新改代码）：

```json
[{"slug":"my-app","name":"My App","repo":"your-name/my-app","description":"应用反馈"},{"slug":"my-cli","name":"My CLI","repo":"your-name/my-cli","description":"CLI 工具反馈"}]
```

---

## 环境变量说明

| 变量名 | 是否必填 | 说明 |
| :--- | :---: | :--- |
| `GITHUB_TOKEN` | 推荐必填 | GitHub Fine-grained PAT（勾选目标仓库的 **Issues: Read and write** 权限），用于提升读取限额及代匿名用户提交。 |
| `GITHUB_CLIENT_ID` | 可选 | GitHub OAuth App 的 Client ID（配置后开启「GitHub 登录」）。 |
| `GITHUB_CLIENT_SECRET` | 可选 | GitHub OAuth App 的 Client Secret。 |
| `SESSION_SECRET` | 开启 OAuth 时必填 | 32+ 位随机字符串，用于 AES-256-GCM 加密 Session Cookie。 |
| `ADMIN_GITHUB_USERS` | 可选 | 管理员 GitHub 用户名（逗号分隔，如 `alice,bob`），可在站内关闭/重开 Issue 及修改标签。 |
| `PROJECTS_JSON` | 可选 | 多项目 JSON 配置（不填时使用 `shared/projects.ts`）。 |
| `TURNSTILE_SITE_KEY` | 可选 | Cloudflare Turnstile Site Key（匿名防刷）。 |
| `TURNSTILE_SECRET_KEY` | 可选 | Cloudflare Turnstile Secret Key。 |
| `SITE_TITLE` | 可选 | 网站标题，默认 `Feedback Portal`。 |
| `DEMO_MODE` | 仅本地演示 | 设为 `true` 且未设置 `GITHUB_TOKEN` 时启用内存演示数据。 |

> **GitHub OAuth App 回调地址**：在 GitHub Settings → Developer settings → OAuth Apps 创建应用时，将 **Authorization callback URL** 设为：
> `https://你的域名/api/auth/callback`

---

## 部署到 Cloudflare Pages

### 方式 A：Git 仓库自动部署（推荐）
1. 将本仓库推送到 GitHub。
2. 登录 Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**。
3. 构建配置：
   - **Framework preset**: `None`（或 `Vite`）
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
4. 在 **Settings → Environment Variables** 中填入上述环境变量（至少填 `GITHUB_TOKEN`）后重新部署即可。

### 方式 B：命令行一键部署
```bash
npm install
npm run deploy
```

---

## 本地开发与预览

```bash
# 1. 复制本地环境变量模板（默认开启 DEMO_MODE=true，无需 Token 即可完整体验）
cp .dev.vars.example .dev.vars

# 2. 构建前端并启动 Cloudflare Pages 本地运行时（含 /api/* Functions）
npm run build
npm run dev:cf
```

访问 `http://localhost:8788` 即可预览完整功能。
