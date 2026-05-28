# Relogin 项目上下文

项目发生代码、配置、脚本、结构、流程或约束变更时，必须同步更新项目说明文档。

## 项目定位

`Relogin` 是一个规划中的 Chrome MV3 扩展项目，目标是复用 `D:\project\CodexWorkSpace\FlowPilot` 的 OAuth 自动化链路，为 `SUB2API` 中状态错误的 OpenAI OAuth 账号执行重新授权，并把新凭据写回原账号。

## 当前状态

- Git 仓库已初始化。
- 已完成 Chrome MV3 插件基础脚手架与 Node smoke 测试。
- 已创建 manifest、background service worker 入口、sidepanel 初始 UI 入口与 npm 测试命令。
- 已将 Task 1 的 shared 占位模块替换为完整共享纯模块，覆盖设置 schema、账号邮箱推断、记录规范化、错误归一化与 SUB2API 模型规范化。
- sidepanel 设置表单已改为通过 DOM API 写入输入值，避免把设置内容直接插入 HTML attribute。
- smoke 测试已覆盖 manifest JSON 解析，以及 manifest、service worker、sidepanel 引用的本地脚本存在性；shared 模块已补齐 Node 单元测试。
- 已实现 SUB2API 管理 API 客户端，覆盖登录、错误账号拉取、账号详情、OpenAI OAuth URL 生成、code 交换与原账号 OAuth 凭据写回；写回路径固定使用 `POST /api/v1/admin/accounts/:id/apply-oauth-credentials`。
- 已新增 `tests/background/sub2api-api.test.js`，覆盖登录 token 提取、错误账号筛选与队列项规范化、原账号 OAuth 凭据写回请求。
- 已将 OpenAI auth 与 QQ 邮箱内容脚本从占位实现替换为 FlowPilot 原实现，manifest 内容脚本列表保持 Relogin Task 1 规格，仅加载 OpenAI auth 所需 5 个脚本与 QQ 邮箱所需 3 个脚本。
- 已实现 OAuth 与 QQ 邮箱 background adapter：OAuth adapter 支持 localhost 回调解析、state 校验、打开授权页、下发邮箱登录与登录验证码节点；QQ adapter 支持打开 QQ 邮箱与轮询 OpenAI 登录验证码。两个 adapter 均通过 `chrome.tabs.sendMessage` 短重试规避 content script listener 注册竞态，不依赖 `CONTENT_SCRIPT_READY`。
- 已实现后台队列 runner：支持 `GET_SETTINGS`、`SAVE_SETTINGS`、`GET_RUN_STATE`、`QUERY_ERROR_ACCOUNTS`、`RUN_SELECTED_ACCOUNTS`、`STOP_RUN`、`GET_RECORDS`、`CLEAR_RECORDS`、`OPEN_QQ_MAIL` 消息；按选中账号逐个重授权，无法推断邮箱的账号跳过并记录，单账号失败不阻断后续账号，成功后只通过 `applyOAuthCredentials` 写回原账号；后台维护 `running/stopped` 运行状态并阻止并发重授权任务。
- sidepanel 已补齐 Task 7 UI：支持 SUB2API 必要设置保存、打开 QQ 邮箱、查询错误账号、勾选队列、运行/停止、流程展示、日志展示、记录加载与清空；查询与运行前会先保存当前表单配置，保存或校验失败会阻断后续动作；初始化时会同步后台运行状态，清空记录前会二次确认；来自设置、账号、日志、记录和 background 的文本均通过 DOM/textContent 渲染，避免回退到日志 `innerHTML` 风险。
- 当前 background adapter 只走 QQ 邮箱验证码路径，未调用 `SUBMIT_PHONE_NUMBER`、`SUBMIT_PHONE_VERIFICATION_CODE`、`RESEND_PHONE_VERIFICATION_CODE`、`RETURN_TO_ADD_PHONE` 等 phone 命令；Task 8 README/最终文档收口尚未执行。
- 已新增 `tests/background/oauth-flow.test.js`，覆盖 OAuth localhost callback 解析与 state 不一致错误。
- 已新增 `tests/background/relogin-runner.test.js`，覆盖无邮箱账号跳过、有邮箱账号完整执行 generate auth/open/login/poll/submit/confirm/exchange/apply 并生成成功 summary，并覆盖 runner message 的错误账号查询、记录读取/清空、打开 QQ 邮箱与并发运行 guard。
- 已通过 Superpowers brainstorming 确认设计方向：独立插件，UI 风格保持 FlowPilot，功能聚焦 SUB2API 错误账号重授权。

## 已确认设计事实

- 目标账号来源：通过 SUB2API 管理接口自动拉取 `platform=openai&type=oauth&status=error` 账号。
- 更新方式：更新原账号，不新建替换账号。
- 写回接口：`POST /api/v1/admin/accounts/:id/apply-oauth-credentials`。
- 登录邮箱来源：按 `extra.email`、`credentials.email`、`name`、`email` 顺序自动推断；无法推断则跳过并记录。
- 邮箱验证码：只支持 QQ 邮箱，复用 FlowPilot 的 QQ 邮箱轮询代码。
- 队列策略：单账号失败后继续处理后续账号。
- UI 要求：与 FlowPilot 侧边栏视觉和交互风格保持一致，包含必要参数、设置保存、日志和记录。

## 过程文档状态总览

| 工作包名称 | 当前状态 | 过程文档 | plan 任务是否已完成 |
| --- | --- | --- | --- |
| SUB2API 错误账号重授权插件 | 活动中，Task 1-7 已完成 | `docs/superpowers/specs/2026-05-29-sub2api-relogin-design.md`；`docs/superpowers/plans/2026-05-29-sub2api-relogin-implementation.md` | 否 |
