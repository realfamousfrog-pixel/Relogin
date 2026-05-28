# Relogin 项目上下文

项目发生代码、配置、脚本、结构、流程或约束变更时，必须同步更新项目说明文档。

## 项目定位

`Relogin` 是一个 Chrome MV3 扩展项目，目标是复用 `D:\project\CodexWorkSpace\FlowPilot` 的 OAuth 自动化链路，为 `SUB2API` 中状态错误的 OpenAI OAuth 账号执行重新授权，并把新凭据写回原账号。

## 当前状态

- Git 仓库已初始化。
- 已完成 Relogin Chrome MV3 扩展的首版实现。
- 插件支持查询 SUB2API OpenAI OAuth 错误账号、使用 QQ 邮箱验证码执行重新授权、并通过 `apply-oauth-credentials` 写回原账号。
- 已实现侧边栏 UI、配置保存、账号队列、运行/停止、日志和运行记录。
- 已复用 FlowPilot 的 OpenAI auth 与 QQ 邮箱内容脚本；当前 background adapter 只走 QQ 邮箱验证码路径，不调用 phone 命令。
- 自动化测试已覆盖共享模块、SUB2API API client、OAuth/QQ adapter、队列 runner、runner message 与脚手架引用检查；尚未在真实 SUB2API 测试实例上完成 live 手工验证。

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
| SUB2API 错误账号重授权插件 | 稳定观察/待验收 | `docs/superpowers/specs/2026-05-29-sub2api-relogin-design.md`；`docs/superpowers/plans/2026-05-29-sub2api-relogin-implementation.md` | 是 |
