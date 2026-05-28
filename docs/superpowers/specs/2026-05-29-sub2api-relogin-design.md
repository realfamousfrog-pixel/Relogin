**所属工作包：** SUB2API 错误账号重授权插件
**当前状态：** 稳定观察/待验收
**主文档：** PROJECT_CONTEXT.md

> 本文档为 Superpowers 过程文档，不是项目主真相源。项目当前真实状态以项目根目录主项目上下文文档为准。若本文与主文档冲突，不得直接覆盖任一方，必须先判定并修正文档漂移，再继续后续流程。

# SUB2API 错误账号重授权插件设计

## 背景

本项目将基于 `D:\project\CodexWorkSpace\FlowPilot` 的源码构建独立 Chrome MV3 扩展。插件目标不是注册新账号，也不是替换账号，而是对 `SUB2API` 中状态错误的 OpenAI OAuth 账号执行完整重新授权，并把重新授权得到的新凭据写回原账号。

已确认 `D:\project\CodexWorkSpace\sub2api` 源码中存在专用写回接口：

```http
POST /api/v1/admin/accounts/:id/apply-oauth-credentials
```

该接口只接收 `type`、`credentials`、`extra`，会增量合并 `extra`，清除账号错误并失效 token 缓存，比通用 `PUT /admin/accounts/:id` 更适合重新授权写回。

## 已确认目标

- 插件独立于 FlowPilot，不直接改 FlowPilot 原仓库。
- UI 风格、布局和交互尽量保持 FlowPilot 侧边栏一致。
- 复用 FlowPilot 的 OAuth 登录、验证码、同意页点击、localhost 回调监听、日志和状态控制相关代码。
- 只支持 SUB2API 中 OpenAI OAuth 错误账号重授权。
- 只支持 QQ 邮箱验证码。
- 成功后更新原账号，不新建替换账号。
- 单账号失败后继续处理后续账号。
- 配置和记录需要保存。

## 不在本轮范围内

- 不实现注册新账号流程。
- 不实现 Plus、支付、手机号验证、贡献模式。
- 不迁移 Hotmail、2925、163、iCloud、Cloud Mail、YYDS 等邮箱 provider。
- 不通过 SUB2 页面 DOM 勾选账号作为主要输入。
- 不通过页面自动化编辑账号保存凭据。

## UI 设计

UI 沿用 FlowPilot 的视觉结构：顶部工具栏、配置卡片、状态卡片、流程列表、日志区和记录入口。

主要区域：

- `SUB2API 设置`：SUB2 地址、管理员邮箱、管理员密码、默认代理名称或 ID、每页拉取数量、只拉取 OpenAI OAuth 错误账号。
- `QQ 邮箱设置`：邮箱服务固定为 QQ 邮箱，提供打开或登录 QQ 邮箱按钮。
- `账号队列`：从 SUB2 API 拉取错误账号，显示账号 ID、名称、推断邮箱、错误信息、分组、代理和勾选状态。
- `运行设置`：账号间隔、OAuth 总超时、最多重试次数、是否自动清理旧 OAuth 标签页。
- `流程`：获取错误账号、生成 OAuth、登录 OpenAI、获取 QQ 登录验证码、确认 OAuth、捕获回调、写回原账号、记录结果。
- `日志 / 记录`：运行时日志实时展示；记录可跨会话查看和清空。

配置使用 `chrome.storage.local` 保存，运行态使用 `chrome.storage.session` 保存。

## 核心流程

每个账号按独立一轮执行：

1. 登录 SUB2API。
2. 拉取 `platform=openai&type=oauth&status=error` 账号。
3. 从 `extra.email`、`credentials.email`、`name` 推断 OpenAI 登录邮箱。
4. 调用 `POST /api/v1/admin/openai/generate-auth-url` 生成 OAuth 链接、`session_id` 和 `state`。
5. 打开 OpenAI OAuth 页面并使用推断邮箱登录。
6. 通过 QQ 邮箱轮询登录验证码。
7. 填写验证码，进入 OAuth 同意页。
8. 自动点击 OAuth 同意页。
9. 捕获 `localhost /auth/callback` 回调并校验 `state`。
10. 调用 `POST /api/v1/admin/openai/exchange-code` 交换 token。
11. 构造 `credentials` 和 `extra`。
12. 调用 `POST /api/v1/admin/accounts/:id/apply-oauth-credentials` 写回当前账号 ID。
13. 保存运行记录并进入下一个账号。

写回 payload：

```json
{
  "type": "oauth",
  "credentials": {
    "access_token": "...",
    "refresh_token": "...",
    "id_token": "...",
    "expires_at": 0,
    "email": "..."
  },
  "extra": {
    "email": "..."
  }
}
```

实际字段以 `exchange-code` 返回结果为准，沿用 FlowPilot 的 `buildOpenAiCredentials` 和 `buildOpenAiExtra` 逻辑过滤。

## 复用边界

原样或近似原样复用：

- FlowPilot 的 OAuth 页面登录逻辑。
- FlowPilot 的认证页状态检测和页面恢复逻辑。
- FlowPilot 的 QQ 邮箱轮询逻辑。
- FlowPilot 的验证码提交逻辑。
- FlowPilot 的 OAuth 同意页点击和 localhost 回调监听逻辑。
- FlowPilot 的 OAuth 总超时预算、停止控制、日志广播、标签页管理思路。
- FlowPilot 的 SUB2 API 登录、生成 OAuth、交换 code、代理选择、凭据构造逻辑。

必须改造：

- 侧边栏从注册表单改为 SUB2 错误账号重授权队列。
- 邮箱 provider 固定为 QQ 邮箱。
- SUB2 末端从创建账号改为 `apply-oauth-credentials` 写回当前账号。
- 移除注册、Plus、支付、手机号和贡献模式入口。

## 模块划分

- `manifest.json`：MV3 扩展配置、权限、sidepanel、content scripts。
- `background/sub2api-api.js`：SUB2 登录、账号列表、账号详情、OAuth 链接生成、code 交换、凭据写回。
- `background/relogin-runner.js`：队列执行、停止、账号间隔、失败继续、进度广播。
- `background/oauth-flow.js`：OAuth 超时、标签页、同意页、localhost 回调。
- `background/qq-verification-flow.js`：QQ 邮箱验证码轮询和验证码提交调度。
- `content/signup-page.js`：OpenAI 认证页自动化。
- `content/qq-mail.js`：QQ 邮箱轮询。
- `sidepanel/sidepanel.html`、`sidepanel/sidepanel.css`、`sidepanel/sidepanel.js`：UI、配置保存、账号队列、日志和记录。
- `shared/settings-schema.js`：配置默认值和归一化。
- `shared/account-email.js`：账号邮箱推断。
- `shared/errors.js`：错误分类和日志展示字段。

## 错误处理

- 单账号失败不停止队列，只记录失败节点和原因。
- SUB2 地址、管理员账号密码、QQ 邮箱未登录等全局配置错误会阻止启动。
- OAuth `state` 不一致、回调缺少 `code`、`exchange-code` 失败、`apply-oauth-credentials` 失败均视为当前账号失败。
- 无法推断邮箱的账号默认跳过并记录。
- 每个账号执行前清理旧回调标签和旧 OAuth 运行态，避免串号。
- 写回前校验当前账号 ID、OAuth `session_id`、`state`、推断邮箱都属于当前队列项。

## 记录设计

记录保存在 `chrome.storage.local`，默认最多保存 500 条。

单条记录字段：

- 账号 ID
- 账号名称
- 登录邮箱
- 原错误信息
- 开始时间
- 结束时间
- 结果状态
- 失败节点
- 失败原因
- 是否写回成功

UI 提供记录入口、查看最近记录和清空记录功能。

## 测试与验收标准

测试重点：

- 能登录 SUB2API 并分页拉取 `platform=openai&type=oauth&status=error` 账号。
- 能从 `extra.email`、`credentials.email`、`name` 推断邮箱。
- QQ 邮箱未登录时给出明确错误，已登录时能轮询新验证码。
- OAuth 链路能完成生成 auth URL、登录、验证码提交、同意页点击、localhost 回调捕获和 state 校验。
- 成功后调用 `apply-oauth-credentials` 写回原账号。
- 原账号 ID 不变，分组、优先级、并发、代理和用量窗口不被覆盖。
- 单账号失败后继续下一账号。
- 配置和记录在扩展重载后仍存在。

验收标准：

- 插件 UI 与 FlowPilot 侧边栏风格基本一致。
- 所有必要参数都可填写并保存。
- 点击查询能列出 SUB2 错误账号并显示邮箱推断状态。
- 勾选账号后点击自动，能逐个完成重授权。
- 成功账号写回原账号，不新建账号。
- 运行结束后展示成功、失败和跳过汇总，并保存记录。
