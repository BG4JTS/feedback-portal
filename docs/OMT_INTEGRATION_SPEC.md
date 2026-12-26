# Feedback Portal 需求说明与 OhMyTab (OMT) 集成适配规范

> **文档用途**：交付给 OhMyTab (OMT) 团队，用于完成扩展端「帮助 → 反馈」及官网反馈入口与 **Feedback Portal**（Cloudflare Pages 多项目反馈站）的对接适配。  
> **目标仓库**：`BG4JTS/ohmy-tab`  
> **反馈站仓库**：`f:\Feedback`（部署于 Cloudflare Pages）

---

## 1. 网站定位与核心需求

Feedback Portal 是一个轻量级、**零数据库**、可直接部署在 **Cloudflare Pages** 上的多项目用户反馈站点，界面复刻 **GitHub Issues** 风格，底层通过 Cloudflare Pages Functions 实时读写对应项目的真实 GitHub Issues。

### 核心能力
1. **多项目统一托管**：通过 `slug` 区分项目（OMT 的 `slug` 固定为 `ohmy-tab`，映射到仓库 `BG4JTS/ohmy-tab`）。
2. **降低反馈门槛（双模式提交）**：
   - **免登录访客模式**：无 GitHub 账号的普通用户可填可选昵称直接提交 Issue 与评论；服务端通过 `GITHUB_TOKEN` 写入 `BG4JTS/ohmy-tab` 仓库，并附带结构化访客元数据（站内显示访客昵称与「访客」徽章，GitHub 原帖中清晰可读）。
   - **GitHub OAuth 登录模式**：有 GitHub 账号的用户可点击右上角登录，直接以本人 GitHub 身份与头像发帖、评论和添加表情回应（Session 使用 `AES-256-GCM` 加密存于 `HttpOnly` Cookie）。
3. **原生 GitHub Issues 体验**：支持 `Open / Closed` 筛选、Label 标签过滤、关键词搜索、排序（最新 / 评论数 / 👍 点赞数）、Markdown `Write / Preview` 编辑器、深浅色主题切换。
4. **模板与预填兼容**：原生支持 OMT 的 `bug_report.yml` 与 `feature_request.yml` 模板，自动解析 URL 查询参数并预填脱敏诊断摘要。
5. **防刷与管理**：支持接入 Cloudflare Turnstile 人机验证（仅对匿名提交生效）；支持配置 `ADMIN_GITHUB_USERS=BG4JTS`，管理员可在站内直接关闭/重开 Issue 与编辑标签。

---

## 2. URL 路由契约

假设部署后的正式域名为 `{FEEDBACK_ORIGIN}`（例如 `https://feedback.ohmytab.app` 或 `https://xxx.pages.dev`）：

| 页面 | 路径格式 | 说明 |
| :--- | :--- | :--- |
| 项目总览页 | `{FEEDBACK_ORIGIN}/` | 展示所有接入反馈站的项目卡片 |
| OMT Issues 列表 | `{FEEDBACK_ORIGIN}/ohmy-tab/issues` | 查看、搜索、筛选 `BG4JTS/ohmy-tab` 的公开 Issues |
| OMT 新建反馈页 | `{FEEDBACK_ORIGIN}/ohmy-tab/issues/new` | **OMT 扩展与官网跳转的主入口**，支持模板与参数预填 |
| OMT Issue 详情页 | `{FEEDBACK_ORIGIN}/ohmy-tab/issues/{number}` | 查看单条 Issue、评论时间线、表情回应与管理员操作 |

---

## 3. OMT → Feedback Portal 交互与参数预填协议

Feedback Portal 的 `/ohmy-tab/issues/new` 页面 **100% 向下兼容** OMT 现有 `src/utils/feedback-builder.ts` 构造的 GitHub Issue URL 查询参数，无需改变 OMT 的脱敏诊断摘要格式。

### 3.1 支持的 Query Parameters

| 参数名 | 必填 | 允许值 / 格式 | Feedback Portal 处理行为 |
| :--- | :---: | :--- | :--- |
| `template` | 否 | `bug_report.yml` \| `feature_request.yml` | 自动选中对应模板卡片，自动填入标题前缀（`[Bug]: ` / `[Feature]: `）、Markdown 正文骨架与默认标签（`bug, triage` / `enhancement, triage`）。 |
| `version` | 否 | 字符串，如 `v1.0.0` | 填入 `bug_report.yml` 模板中的「OhMyTab Version / 版本号」区域。 |
| `browser` | 否 | 字符串，如 `Edge 131` / `Chrome 131` | 填入 `bug_report.yml` 模板中的「Browser & OS / 浏览器与操作系统」区域。 |
| `env` | 否 | 多行 Markdown 字符串（URL 编码） | 填入「Sanitized Environment Summary / 脱敏环境摘要」区域，并在表单顶部展示**隐私脱敏提示横幅**。 |
| `title` | 否 | 字符串（2–256 字符） | 覆盖模板默认标题前缀。 |
| `body` | 否 | Markdown 字符串（≤ 20,000 字符） | 覆盖模板默认正文。 |
| `labels` | 否 | 逗号分隔标签名，如 `bug,triage` | 无 `template` 时自动勾选对应标签（受仓库已有标签约束）。 |
| `theme` | 否 | `dark` \| `light` | **已支持**：自动同步 OMT 当前亮/暗模式，避免跳转时刺眼闪烁。 |

### 3.2 URL 长度与隐私约束
- **长度限制**：继续沿用 OMT 现有的 `MAX_ISSUE_URL_LENGTH = 1800` 渐进截断逻辑（超长时末尾追加 `...(truncated)`），确保所有浏览器与 Cloudflare 边缘节点均可无损接收。
- **隐私脱敏底线**：OMT 端继续严格只传白名单字段（版本号、浏览器、平台、视口、语言、主题范式、壁纸来源、桌面项计数、安全样式/开发者模式开关、可选权限状态），**严禁**在 URL 中包含书签、URL、搜索历史、待办/便签、自定义 CSS、API Key 或扩展 ID。

### 3.3 标准跳转示例

**Bug 反馈（带脱敏环境摘要）：**
```text
{FEEDBACK_ORIGIN}/ohmy-tab/issues/new?template=bug_report.yml&version=v1.0.0&browser=Edge+131&env=-+**Version**%3A+v1.0.0%0A-+**Theme**%3A+zen-bento+(dark)
```

**功能建议：**
```text
{FEEDBACK_ORIGIN}/ohmy-tab/issues/new?template=feature_request.yml
```

**浏览已有反馈：**
```text
{FEEDBACK_ORIGIN}/ohmy-tab/issues
```

---

## 4. OhMyTab (OMT) 团队适配改造清单

### 4.1 工程与合规评估（对 OMT 工程底线零侵入）
- **权限影响**：**无**。仍采用浏览器新标签页外链跳转（`target="_blank" rel="noopener noreferrer"`），不新增任何 `host_permissions` 或扩展权限。
- **零遥测底线**：**完全满足**。仅在用户主动点击「报告 Bug / 功能建议」时才打开外链，后台零网络请求、零静默上报。
- **包体积影响**：几乎为 `0 B`（仅替换常量 URL 及少量 i18n 文案）。

### 4.2 建议修改位置
1. **`src/utils/feedback-builder.ts`**
   - 新增常量（建议支持通过环境变量或常量集中管理，便于切换正式域名）：
     ```ts
     export const FEEDBACK_PORTAL_BASE_URL = 'https://<你的正式域名>/ohmy-tab';
     const ISSUES_NEW_URL = `${FEEDBACK_PORTAL_BASE_URL}/issues/new`;
     export const FEEDBACK_ISSUES_URL = `${FEEDBACK_PORTAL_BASE_URL}/issues`;
     ```
   - 保持 `REPO_URL`、`DISCUSSIONS_URL`、`RELEASES_URL`、`PRIVACY_URL` 仍指向 GitHub 原站不变。
   - `buildBugReportIssueUrl()` 与 `buildFeatureRequestIssueUrl()` 的参数构造与 `MAX_ISSUE_URL_LENGTH` 截断逻辑**无需改动**，直接复用即可。
2. **「帮助 → 反馈」UI 与 i18n 文案（中/英双语）**
   - 建议在「报告 Bug」与「功能建议」按钮附近补充轻量说明：
     - 中文：`支持免登录直接提交，也可使用 GitHub 账号登录同步`
     - 英文：`Submit without a GitHub account, or sign in with GitHub`
   - 可选：在反馈页增加一个「查看公开反馈列表」次级入口，指向 `FEEDBACK_ISSUES_URL`。
3. **官网（`site/`）与文档（`README.md` / `README.zh-CN.md`）**（可选）
   - 页脚或帮助区块的 Feedback 链接可指向 `{FEEDBACK_ORIGIN}/ohmy-tab/issues`。
4. **测试更新**
   - 检查 `tests/` 中针对 `feedback-builder.ts` 的单元测试，将预期 URL 前缀更新为新的 `FEEDBACK_PORTAL_BASE_URL`，并运行 `pnpm gate` 确保全部质量门禁通过。

---

## 5. 可选进阶扩展（Phase 2 预留，当前非必需）

如果 OMT 团队后续希望做更深度的体验联动，可在第二阶段约定以下参数（Feedback Portal 侧可随时补齐）：

| 预留能力 | 建议协议 | 说明 |
| :--- | :--- | :--- |
| 主题跟随 | `?theme=dark` \| `light` | 打开反馈页时自动与 OMT 当前亮/暗模式一致 |
| 语言跟随 | `?lang=zh-CN` \| `en` | 打开反馈页时自动切换中/英文界面 |
| 一键上传诊断 JSON | 表单内粘贴或文件导入 | 将 OMT 导出的 `ohmytab-diagnostics-*.json` 折叠为 `<details>` 代码块附在 Issue 末尾 |

---

## 6. 联调与验收清单

在反馈站部署到 Cloudflare Pages 并配置好 `GITHUB_TOKEN`（及可选 OAuth / Turnstile）后，建议双方按以下清单验收：

- [ ] **列表同步**：访问 `{FEEDBACK_ORIGIN}/ohmy-tab/issues`，能正常显示 `BG4JTS/ohmy-tab` 的真实 Open/Closed Issues 与仓库 Labels。
- [ ] **Bug 预填跳转**：在 OMT 扩展内勾选「附带脱敏环境摘要」点击「报告 Bug」，跳转后自动选中 `Bug Report` 模板、填入 `[Bug]: `、`version`、`browser`、`env` 及隐私提示横幅。
- [ ] **Feature 预填跳转**：在 OMT 扩展内点击「功能建议」，跳转后自动选中 `Feature Request` 模板与 `enhancement` + `triage` 标签。
- [ ] **超长摘要截断**：构造超长 `env` 时 URL 不超过 1800 字符且页面正常解析，不乱码不报错。
- [ ] **免登录提交**：未登录状态下填昵称提交 Issue，确认在 `BG4JTS/ohmy-tab` 仓库成功创建真实 Issue，且站内正确展示「访客」标识。
- [ ] **GitHub 登录提交**：点击右上角 GitHub 登录后发表评论/点赞，确认 GitHub 仓库显示本人账号头像。
- [ ] **管理员操作**：使用 `BG4JTS` 账号登录后，可在站内直接关闭/重开 Issue 和增删标签。
