# Relogin

`Relogin` 是一个 Chrome MV3 侧边栏扩展，用于对 SUB2API 中状态错误的 OpenAI OAuth 账号进行重新授权，并把新凭据写回原账号。

## 当前能力

- 登录 SUB2API 管理接口。
- 查询 `platform=openai&type=oauth&status=error` 的错误账号。
- 从账号信息自动推断 OpenAI 登录邮箱。
- 通过 QQ 邮箱获取 OpenAI 登录验证码。
- 可自动识别已打开的 `mail.qq.com` / `wx.mail.qq.com` QQ 邮箱标签页。
- 执行 OpenAI OAuth 授权并捕获 localhost 回调。
- 调用 `POST /api/v1/admin/accounts/:id/apply-oauth-credentials` 写回原账号。
- 保存配置、日志和最近运行记录。

## 使用方式

1. 在 `chrome://extensions/` 打开开发者模式。
2. 点击“加载已解压的扩展程序”，选择本项目目录。
3. 打开 Relogin 侧边栏。
4. 填写 SUB2API 地址、管理员邮箱、管理员密码和必要运行设置。
5. 点击“打开 / 登录 QQ 邮箱”，或手动打开已登录的 `mail.qq.com` / `wx.mail.qq.com` 页面。
6. 点击“查询错误账号”。
7. 勾选需要重授权的账号。
8. 点击“自动”开始队列。

## 限制

- 当前只支持 QQ 邮箱。
- 当前只处理 SUB2API 的 OpenAI OAuth 错误账号。
- 当前不会新建账号，只会写回原账号。
- 单账号失败会继续执行后续账号。
- 当前已通过自动化测试；尚未在真实 SUB2API 测试实例上完成 live 手工验证。
