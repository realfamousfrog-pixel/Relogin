# SUB2API Relogin Implementation Plan

**所属工作包：** SUB2API 错误账号重授权插件
**当前状态：** 稳定观察/待验收
**主文档：** PROJECT_CONTEXT.md

> 本文档为 Superpowers 过程文档，不是项目主真相源。项目当前真实状态以项目根目录主项目上下文文档为准。若本文与主文档冲突，不得直接覆盖任一方，必须先判定并修正文档漂移，再继续后续流程。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an independent Chrome MV3 sidepanel extension that re-authorizes existing error-state SUB2API OpenAI OAuth accounts and writes fresh OAuth credentials back to the same account.

**Architecture:** The extension uses a focused sidepanel UI, a background service worker queue runner, shared pure helpers, copied FlowPilot content automation for OpenAI auth and QQ Mail, and SUB2API admin REST calls. The critical writeback path uses `POST /api/v1/admin/accounts/:id/apply-oauth-credentials`, not account creation.

**Tech Stack:** Chrome MV3 extension, plain JavaScript modules/IIFEs, `chrome.storage.local`, `chrome.storage.session`, `chrome.tabs`, `chrome.webNavigation`, Node built-in test runner for pure helper/API tests.

---

## File Structure

- Create `package.json`: Node test scripts for pure modules.
- Create `manifest.json`: MV3 permissions, sidepanel, background service worker, content scripts.
- Create `background/service-worker.js`: imports background modules and routes sidepanel messages.
- Create `background/sub2api-api.js`: SUB2API login, request wrapper, error account pagination, OAuth URL generation, code exchange, credentials writeback.
- Create `background/relogin-runner.js`: selected-account queue, stop handling, per-account status, record creation.
- Create `background/oauth-flow.js`: OAuth tab handling, callback listener, auth URL lifecycle adapter around copied FlowPilot logic.
- Create `background/qq-verification-flow.js`: QQ Mail tab handling and login-code polling adapter.
- Create `shared/settings-schema.js`: persisted settings defaults and normalization.
- Create `shared/account-email.js`: account email inference.
- Create `shared/records.js`: run-record normalization, append, trim.
- Create `shared/errors.js`: error normalization and failure-node mapping.
- Create `shared/sub2api-models.js`: account and queue item normalization.
- Create `content/activation-utils.js`: copy from FlowPilot.
- Create `content/utils.js`: copy from FlowPilot.
- Create `content/operation-delay.js`: copy from FlowPilot.
- Create `content/auth-page-recovery.js`: copy from FlowPilot.
- Create `content/signup-page.js`: copy from FlowPilot, keep OpenAI auth/login/verification/OAuth consent handlers.
- Create `content/qq-mail.js`: copy from FlowPilot.
- Create `sidepanel/sidepanel.html`: FlowPilot-style sidepanel shell.
- Create `sidepanel/sidepanel.css`: FlowPilot-style visual language adapted to Relogin.
- Create `sidepanel/sidepanel.js`: settings, account query, queue selection, run controls, logs, records.
- Create `tests/shared/*.test.js`: pure helper tests.
- Create `tests/background/*.test.js`: SUB2API API and runner tests with fake dependencies.
- Modify `PROJECT_CONTEXT.md`: reflect created plan and later implementation status.

## Source References

- FlowPilot root: `D:\project\CodexWorkSpace\FlowPilot`
- SUB2API root: `D:\project\CodexWorkSpace\sub2api`
- SUB2 account API client reference: `D:\project\CodexWorkSpace\sub2api\frontend\src\api\admin\accounts.ts`
- SUB2 account route reference: `D:\project\CodexWorkSpace\sub2api\backend\internal\server\routes\admin.go`
- SUB2 safe OAuth writeback handler: `D:\project\CodexWorkSpace\sub2api\backend\internal\handler\admin\account_handler.go`
- FlowPilot SUB2 API reference: `D:\project\CodexWorkSpace\FlowPilot\background\sub2api-api.js`
- FlowPilot OAuth login reference: `D:\project\CodexWorkSpace\FlowPilot\background\steps\oauth-login.js`
- FlowPilot login-code reference: `D:\project\CodexWorkSpace\FlowPilot\background\steps\fetch-login-code.js`
- FlowPilot OAuth confirm reference: `D:\project\CodexWorkSpace\FlowPilot\background\steps\confirm-oauth.js`
- FlowPilot QQ Mail content reference: `D:\project\CodexWorkSpace\FlowPilot\content\qq-mail.js`
- FlowPilot auth content reference: `D:\project\CodexWorkSpace\FlowPilot\content\signup-page.js`

---

### Task 1: Project Scaffold And Test Harness

**Files:**
- Create: `package.json`
- Create: `manifest.json`
- Create: `background/service-worker.js`
- Create: `sidepanel/sidepanel.html`
- Create: `sidepanel/sidepanel.css`
- Create: `sidepanel/sidepanel.js`
- Create: `tests/smoke.test.js`

- [x] **Step 1: Write the failing smoke test**

Create `tests/smoke.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');

test('test harness runs', () => {
  assert.equal(1 + 1, 2);
});
```

- [x] **Step 2: Add package scripts**

Create `package.json`:

```json
{
  "name": "relogin",
  "version": "0.1.0",
  "private": true,
  "description": "Chrome MV3 extension for re-authorizing existing SUB2API OpenAI OAuth accounts.",
  "scripts": {
    "test": "node --test tests/**/*.test.js",
    "test:smoke": "node --test tests/smoke.test.js"
  },
  "devDependencies": {}
}
```

- [x] **Step 3: Run smoke test**

Run: `npm test`

Expected: `# pass 1` and exit code `0`.

- [x] **Step 4: Create MV3 manifest**

Create `manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "Relogin",
  "version": "0.1.0",
  "version_name": "Relogin 0.1.0",
  "description": "Re-authorize existing SUB2API OpenAI OAuth error accounts.",
  "permissions": [
    "sidePanel",
    "tabs",
    "webNavigation",
    "webRequest",
    "debugger",
    "storage",
    "scripting",
    "activeTab"
  ],
  "host_permissions": [
    "<all_urls>"
  ],
  "background": {
    "service_worker": "background/service-worker.js"
  },
  "side_panel": {
    "default_path": "sidepanel/sidepanel.html"
  },
  "content_scripts": [
    {
      "matches": [
        "https://auth0.openai.com/*",
        "https://auth.openai.com/*",
        "https://accounts.openai.com/*"
      ],
      "js": [
        "content/activation-utils.js",
        "content/utils.js",
        "content/operation-delay.js",
        "content/auth-page-recovery.js",
        "content/signup-page.js"
      ],
      "run_at": "document_idle"
    },
    {
      "matches": [
        "https://mail.qq.com/*",
        "https://wx.mail.qq.com/*"
      ],
      "js": [
        "content/activation-utils.js",
        "content/utils.js",
        "content/qq-mail.js"
      ],
      "all_frames": true,
      "run_at": "document_idle"
    }
  ],
  "action": {
    "default_title": "Relogin"
  }
}
```

- [x] **Step 5: Create background entry**

Create `background/service-worker.js`:

```js
importScripts(
  '../shared/settings-schema.js',
  '../shared/account-email.js',
  '../shared/records.js',
  '../shared/errors.js',
  '../shared/sub2api-models.js',
  './sub2api-api.js',
  './oauth-flow.js',
  './qq-verification-flow.js',
  './relogin-runner.js'
);

const root = self;
const settingsApi = root.ReloginSettingsSchema.createSettingsSchema();
const sub2api = root.ReloginSub2Api.createSub2ApiClient({ fetchImpl: fetch.bind(self) });
const runner = root.ReloginRunner.createReloginRunner({
  chrome,
  settingsApi,
  sub2api,
  oauthFlowFactory: root.ReloginOAuthFlow.createOAuthFlow,
  qqVerificationFactory: root.ReloginQQVerificationFlow.createQQVerificationFlow,
  recordsApi: root.ReloginRecords,
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  runner.handleMessage(message, sender)
    .then((result) => sendResponse({ ok: true, ...(result || {}) }))
    .catch((error) => sendResponse({
      ok: false,
      error: error && error.message ? error.message : String(error),
    }));
  return true;
});
```

- [x] **Step 6: Create sidepanel shell**

Create `sidepanel/sidepanel.html`:

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Relogin</title>
  <link rel="stylesheet" href="./sidepanel.css">
</head>
<body>
  <main class="app-shell">
    <header class="topbar">
      <div class="brand">Relogin</div>
      <div class="toolbar">
        <button id="btn-query" type="button">查询错误账号</button>
        <button id="btn-start" type="button" class="primary">自动</button>
        <button id="btn-stop" type="button" disabled>停止</button>
        <button id="btn-save" type="button">保存</button>
      </div>
    </header>
    <section id="settings-card" class="card"></section>
    <section id="queue-card" class="card"></section>
    <section id="flow-card" class="card"></section>
    <section id="log-card" class="card"></section>
  </main>
  <script src="../shared/settings-schema.js"></script>
  <script src="../shared/account-email.js"></script>
  <script src="../shared/records.js"></script>
  <script src="../shared/errors.js"></script>
  <script src="../shared/sub2api-models.js"></script>
  <script src="./sidepanel.js"></script>
</body>
</html>
```

- [x] **Step 7: Create initial CSS**

Create `sidepanel/sidepanel.css`:

```css
:root {
  --bg: #edf6f3;
  --panel: #f8fcfa;
  --line: #c9dad6;
  --text: #0f1f2a;
  --muted: #73868d;
  --accent: #2d7cff;
  --ok: #66ad2f;
  --danger: #d45b5b;
}

* { box-sizing: border-box; }

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font: 14px/1.5 "Microsoft YaHei", "Segoe UI", sans-serif;
}

button, input, select {
  font: inherit;
}

.app-shell {
  min-width: 360px;
  padding: 12px;
}

.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.brand {
  font-size: 22px;
  font-weight: 700;
}

.toolbar {
  display: flex;
  gap: 8px;
  align-items: center;
}

button {
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
  color: var(--text);
  padding: 8px 12px;
  cursor: pointer;
}

button.primary {
  background: var(--ok);
  color: #fff;
  border-color: var(--ok);
}

button:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.card {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(22, 55, 48, 0.08);
  margin-bottom: 12px;
  padding: 14px;
}
```

- [x] **Step 8: Create initial sidepanel script**

Create `sidepanel/sidepanel.js`:

```js
(function attachReloginSidepanel() {
  const state = {
    settings: null,
    accounts: [],
    logs: [],
    records: [],
  };

  function $(id) {
    return document.getElementById(id);
  }

  function send(type, payload = {}) {
    return chrome.runtime.sendMessage({ type, payload, source: 'sidepanel' });
  }

  function renderSettings() {
    $('settings-card').innerHTML = `
      <h2>SUB2API 设置</h2>
      <label>SUB2 地址 <input id="sub2api-url" value="${state.settings?.sub2apiUrl || ''}" placeholder="https://sub2.example.com"></label>
      <label>管理员邮箱 <input id="sub2api-email" value="${state.settings?.sub2apiEmail || ''}" placeholder="admin@example.com"></label>
      <label>管理员密码 <input id="sub2api-password" type="password" value="${state.settings?.sub2apiPassword || ''}"></label>
      <label>默认代理 <input id="sub2api-proxy" value="${state.settings?.sub2apiDefaultProxyName || ''}" placeholder="留空则不使用代理"></label>
      <h2>QQ 邮箱设置</h2>
      <button id="btn-open-qq" type="button">打开 / 登录 QQ 邮箱</button>
    `;
    $('btn-open-qq').addEventListener('click', () => send('OPEN_QQ_MAIL'));
  }

  function renderQueue() {
    $('queue-card').innerHTML = `<h2>账号队列</h2><div class="empty">尚未查询错误账号</div>`;
  }

  function renderFlow() {
    $('flow-card').innerHTML = `<h2>流程</h2><div>等待中 ...</div>`;
  }

  function renderLogs() {
    $('log-card').innerHTML = `<h2>日志</h2><pre>${state.logs.join('\n')}</pre>`;
  }

  function collectSettings() {
    return {
      sub2apiUrl: $('sub2api-url')?.value || '',
      sub2apiEmail: $('sub2api-email')?.value || '',
      sub2apiPassword: $('sub2api-password')?.value || '',
      sub2apiDefaultProxyName: $('sub2api-proxy')?.value || '',
    };
  }

  async function init() {
    const response = await send('GET_SETTINGS');
    state.settings = response.settings || {};
    renderSettings();
    renderQueue();
    renderFlow();
    renderLogs();
    $('btn-save').addEventListener('click', () => send('SAVE_SETTINGS', collectSettings()));
  }

  init().catch((error) => {
    document.body.textContent = error && error.message ? error.message : String(error);
  });
})();
```

- [x] **Step 9: Run tests**

Run: `npm test`

Expected: smoke test passes.

- [x] **Step 10: Commit scaffold**

```powershell
git add -- package.json manifest.json background sidepanel shared tests
git commit -m "chore: scaffold relogin extension"
```

---

### Task 2: Shared Pure Modules

**Files:**
- Create: `shared/settings-schema.js`
- Create: `shared/account-email.js`
- Create: `shared/records.js`
- Create: `shared/errors.js`
- Create: `shared/sub2api-models.js`
- Test: `tests/shared/settings-schema.test.js`
- Test: `tests/shared/account-email.test.js`
- Test: `tests/shared/records.test.js`
- Test: `tests/shared/errors.test.js`
- Test: `tests/shared/sub2api-models.test.js`

- [x] **Step 1: Write settings tests**

Create `tests/shared/settings-schema.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSettingsSchema } = require('../../shared/settings-schema.js');

test('normalizes settings with defaults', () => {
  const schema = createSettingsSchema();
  const settings = schema.normalizeSettings({
    sub2apiUrl: ' sub.example.com ',
    sub2apiEmail: ' admin@example.com ',
    accountPageSize: '80',
    accountIntervalSeconds: '2',
  });
  assert.equal(settings.sub2apiUrl, 'https://sub.example.com');
  assert.equal(settings.sub2apiEmail, 'admin@example.com');
  assert.equal(settings.accountPageSize, 80);
  assert.equal(settings.accountIntervalSeconds, 2);
  assert.equal(settings.oauthTimeoutMinutes, 30);
  assert.equal(settings.maxRecentRecords, 500);
});

test('validates required SUB2 fields', () => {
  const schema = createSettingsSchema();
  const errors = schema.validateSettings(schema.normalizeSettings({}));
  assert.deepEqual(errors.map((item) => item.code), [
    'sub2api_url_required',
    'sub2api_email_required',
    'sub2api_password_required',
  ]);
});
```

- [x] **Step 2: Implement settings module**

Create `shared/settings-schema.js`:

```js
(function attachReloginSettingsSchema(root, factory) {
  const api = factory();
  root.ReloginSettingsSchema = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule() {
  const DEFAULT_SETTINGS = Object.freeze({
    sub2apiUrl: '',
    sub2apiEmail: '',
    sub2apiPassword: '',
    sub2apiDefaultProxyName: '',
    accountPageSize: 100,
    accountIntervalSeconds: 0,
    oauthTimeoutMinutes: 30,
    maxRetriesPerAccount: 1,
    cleanupOAuthTabs: true,
    onlyOpenAiOAuthErrorAccounts: true,
    maxRecentRecords: 500,
  });

  function normalizeString(value = '') {
    return String(value || '').trim();
  }

  function normalizeUrl(value = '') {
    const raw = normalizeString(value);
    if (!raw) return '';
    return /^https?:\/\//i.test(raw) ? raw.replace(/\/+$/, '') : `https://${raw.replace(/\/+$/, '')}`;
  }

  function normalizeInteger(value, fallback, min, max) {
    const numeric = Math.floor(Number(value));
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(max, Math.max(min, numeric));
  }

  function createSettingsSchema() {
    function normalizeSettings(input = {}) {
      return {
        sub2apiUrl: normalizeUrl(input.sub2apiUrl ?? DEFAULT_SETTINGS.sub2apiUrl),
        sub2apiEmail: normalizeString(input.sub2apiEmail ?? DEFAULT_SETTINGS.sub2apiEmail),
        sub2apiPassword: String(input.sub2apiPassword ?? DEFAULT_SETTINGS.sub2apiPassword),
        sub2apiDefaultProxyName: normalizeString(input.sub2apiDefaultProxyName ?? DEFAULT_SETTINGS.sub2apiDefaultProxyName),
        accountPageSize: normalizeInteger(input.accountPageSize, DEFAULT_SETTINGS.accountPageSize, 20, 500),
        accountIntervalSeconds: normalizeInteger(input.accountIntervalSeconds, DEFAULT_SETTINGS.accountIntervalSeconds, 0, 300),
        oauthTimeoutMinutes: normalizeInteger(input.oauthTimeoutMinutes, DEFAULT_SETTINGS.oauthTimeoutMinutes, 5, 120),
        maxRetriesPerAccount: normalizeInteger(input.maxRetriesPerAccount, DEFAULT_SETTINGS.maxRetriesPerAccount, 1, 5),
        cleanupOAuthTabs: input.cleanupOAuthTabs !== false,
        onlyOpenAiOAuthErrorAccounts: input.onlyOpenAiOAuthErrorAccounts !== false,
        maxRecentRecords: normalizeInteger(input.maxRecentRecords, DEFAULT_SETTINGS.maxRecentRecords, 50, 2000),
      };
    }

    function validateSettings(settings = {}) {
      const normalized = normalizeSettings(settings);
      const errors = [];
      if (!normalized.sub2apiUrl) errors.push({ code: 'sub2api_url_required', message: '请填写 SUB2API 地址。' });
      if (!normalized.sub2apiEmail) errors.push({ code: 'sub2api_email_required', message: '请填写 SUB2API 管理员邮箱。' });
      if (!normalized.sub2apiPassword) errors.push({ code: 'sub2api_password_required', message: '请填写 SUB2API 管理员密码。' });
      return errors;
    }

    return {
      DEFAULT_SETTINGS,
      normalizeSettings,
      validateSettings,
    };
  }

  return {
    DEFAULT_SETTINGS,
    createSettingsSchema,
  };
});
```

- [x] **Step 3: Write account email tests**

Create `tests/shared/account-email.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { inferAccountEmail } = require('../../shared/account-email.js');

test('infers email from extra first', () => {
  const result = inferAccountEmail({
    name: 'wrong@example.com',
    credentials: { email: 'credential@example.com' },
    extra: { email: 'extra@example.com' },
  });
  assert.deepEqual(result, { email: 'extra@example.com', source: 'extra.email' });
});

test('falls back to credentials email', () => {
  const result = inferAccountEmail({
    name: 'not-an-email',
    credentials: { email: 'credential@example.com' },
    extra: {},
  });
  assert.deepEqual(result, { email: 'credential@example.com', source: 'credentials.email' });
});

test('extracts email from account name', () => {
  const result = inferAccountEmail({ name: 'Account user@example.com old' });
  assert.deepEqual(result, { email: 'user@example.com', source: 'name' });
});

test('returns empty result when no email exists', () => {
  const result = inferAccountEmail({ name: 'OpenAI account' });
  assert.deepEqual(result, { email: '', source: '' });
});
```

- [x] **Step 4: Implement account email module**

Create `shared/account-email.js`:

```js
(function attachReloginAccountEmail(root, factory) {
  const api = factory();
  root.ReloginAccountEmail = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule() {
  const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

  function normalizeEmail(value = '') {
    const match = String(value || '').trim().match(EMAIL_RE);
    return match ? match[0].toLowerCase() : '';
  }

  function inferAccountEmail(account = {}) {
    const candidates = [
      ['extra.email', account?.extra?.email],
      ['credentials.email', account?.credentials?.email],
      ['name', account?.name],
    ];
    for (const [source, value] of candidates) {
      const email = normalizeEmail(value);
      if (email) return { email, source };
    }
    return { email: '', source: '' };
  }

  return {
    inferAccountEmail,
    normalizeEmail,
  };
});
```

- [x] **Step 5: Write records tests**

Create `tests/shared/records.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { appendRecord, normalizeRecord } = require('../../shared/records.js');

test('normalizes record fields', () => {
  const record = normalizeRecord({
    accountId: 42,
    accountName: 'four@example.com',
    email: 'four@example.com',
    result: 'success',
    writebackOk: true,
  });
  assert.equal(record.accountId, 42);
  assert.equal(record.result, 'success');
  assert.equal(record.writebackOk, true);
  assert.ok(record.recordId);
});

test('append trims old records', () => {
  const records = appendRecord([{ recordId: 'old' }], { accountId: 1 }, 1);
  assert.equal(records.length, 1);
  assert.equal(records[0].accountId, 1);
});
```

- [x] **Step 6: Implement records module**

Create `shared/records.js`:

```js
(function attachReloginRecords(root, factory) {
  const api = factory();
  root.ReloginRecords = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule() {
  function normalizeString(value = '') {
    return String(value || '').trim();
  }

  function normalizeRecord(input = {}) {
    const startedAt = Number(input.startedAt) || Date.now();
    const endedAt = Number(input.endedAt) || 0;
    const accountId = Number(input.accountId) || 0;
    return {
      recordId: normalizeString(input.recordId) || `${startedAt}-${accountId}-${Math.random().toString(36).slice(2, 8)}`,
      accountId,
      accountName: normalizeString(input.accountName),
      email: normalizeString(input.email).toLowerCase(),
      originalError: normalizeString(input.originalError),
      startedAt,
      endedAt,
      result: ['success', 'failed', 'skipped', 'stopped'].includes(input.result) ? input.result : 'failed',
      failureNode: normalizeString(input.failureNode),
      failureReason: normalizeString(input.failureReason),
      writebackOk: Boolean(input.writebackOk),
    };
  }

  function appendRecord(records = [], record = {}, limit = 500) {
    const normalizedLimit = Math.max(1, Math.floor(Number(limit) || 500));
    return [normalizeRecord(record), ...(Array.isArray(records) ? records : [])].slice(0, normalizedLimit);
  }

  return {
    appendRecord,
    normalizeRecord,
  };
});
```

- [x] **Step 7: Write errors and model tests**

Create `tests/shared/errors.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeError, isGlobalConfigError } = require('../../shared/errors.js');

test('normalizes Error objects', () => {
  const normalized = normalizeError(new Error('SUB2API 登录失败'));
  assert.equal(normalized.message, 'SUB2API 登录失败');
  assert.equal(normalized.code, 'error');
});

test('detects global config errors', () => {
  assert.equal(isGlobalConfigError('请填写 SUB2API 地址。'), true);
  assert.equal(isGlobalConfigError('state 不一致'), false);
});
```

Create `tests/shared/sub2api-models.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAccount, normalizeQueueItem } = require('../../shared/sub2api-models.js');

test('normalizes account payload', () => {
  const account = normalizeAccount({
    id: 8,
    name: 'eight@example.com',
    status: 'error',
    error_message: '401',
    groups: [{ id: 1, name: '账号池' }],
    credentials: { email: 'eight@example.com' },
  });
  assert.equal(account.id, 8);
  assert.equal(account.status, 'error');
  assert.equal(account.errorMessage, '401');
  assert.equal(account.groups[0].name, '账号池');
});

test('queue item contains inferred email', () => {
  const item = normalizeQueueItem({ id: 9, name: 'nine@example.com', status: 'error' });
  assert.equal(item.email, 'nine@example.com');
  assert.equal(item.emailSource, 'name');
  assert.equal(item.selected, true);
});
```

- [x] **Step 8: Implement errors and models**

Create `shared/errors.js`:

```js
(function attachReloginErrors(root, factory) {
  const api = factory();
  root.ReloginErrors = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule() {
  function normalizeError(error) {
    if (!error) return { code: 'error', message: '未知错误' };
    if (typeof error === 'string') return { code: 'error', message: error };
    return {
      code: String(error.code || error.name || 'error').trim() || 'error',
      message: String(error.message || error).trim() || '未知错误',
    };
  }

  function isGlobalConfigError(error) {
    const message = typeof error === 'string' ? error : normalizeError(error).message;
    return /SUB2API 地址|管理员邮箱|管理员密码|QQ 邮箱未登录|缺少 SUB2API|请填写 SUB2API/i.test(message);
  }

  return {
    isGlobalConfigError,
    normalizeError,
  };
});
```

Create `shared/sub2api-models.js`:

```js
(function attachReloginSub2ApiModels(root, factory) {
  const accountEmailApi = root.ReloginAccountEmail || (typeof require === 'function' ? require('./account-email.js') : {});
  const api = factory(accountEmailApi);
  root.ReloginSub2ApiModels = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule(accountEmailApi) {
  function normalizeString(value = '') {
    return String(value || '').trim();
  }

  function normalizeAccount(input = {}) {
    return {
      id: Number(input.id) || 0,
      name: normalizeString(input.name),
      platform: normalizeString(input.platform || 'openai'),
      type: normalizeString(input.type || 'oauth'),
      status: normalizeString(input.status),
      errorMessage: normalizeString(input.error_message || input.errorMessage),
      credentials: input.credentials && typeof input.credentials === 'object' ? input.credentials : {},
      extra: input.extra && typeof input.extra === 'object' ? input.extra : {},
      groups: Array.isArray(input.groups) ? input.groups : [],
      proxyId: input.proxy_id ?? input.proxyId ?? null,
      raw: input,
    };
  }

  function normalizeQueueItem(input = {}) {
    const account = normalizeAccount(input);
    const inferred = accountEmailApi.inferAccountEmail(account);
    return {
      ...account,
      email: inferred.email,
      emailSource: inferred.source,
      selected: Boolean(inferred.email),
      skipReason: inferred.email ? '' : '无法从账号信息推断邮箱',
      runStatus: inferred.email ? 'pending' : 'skipped',
      lastError: '',
    };
  }

  return {
    normalizeAccount,
    normalizeQueueItem,
  };
});
```

- [x] **Step 9: Run shared tests**

Run: `npm test`

Expected: all shared tests pass.

- [x] **Step 10: Commit shared modules**

```powershell
git add -- shared tests/shared
git commit -m "feat: add shared relogin helpers"
```

---

### Task 3: SUB2API Client And Writeback Tests

**Files:**
- Create/Modify: `background/sub2api-api.js`
- Test: `tests/background/sub2api-api.test.js`

- [x] **Step 1: Write API tests**

Create `tests/background/sub2api-api.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSub2ApiClient } = require('../../background/sub2api-api.js');

function createJsonResponse(payload, ok = true, status = 200) {
  return {
    ok,
    status,
    text: async () => JSON.stringify(payload),
  };
}

test('login sends SUB2 auth request and extracts token', async () => {
  const calls = [];
  const client = createSub2ApiClient({
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return createJsonResponse({ code: 0, data: { access_token: 'token-1' } });
    },
  });
  const result = await client.login({ sub2apiUrl: 'https://sub.example.com', sub2apiEmail: 'a@b.com', sub2apiPassword: 'pw' });
  assert.equal(result.origin, 'https://sub.example.com');
  assert.equal(result.token, 'token-1');
  assert.equal(calls[0].url, 'https://sub.example.com/api/v1/auth/login');
});

test('listErrorAccounts normalizes paginated accounts', async () => {
  const client = createSub2ApiClient({
    fetchImpl: async (url) => {
      assert.match(url, /platform=openai/);
      assert.match(url, /type=oauth/);
      assert.match(url, /status=error/);
      return createJsonResponse({
        data: [{ id: 1, name: 'one@example.com', status: 'error' }],
        total: 1,
      });
    },
  });
  const result = await client.listErrorAccounts({ origin: 'https://sub.example.com', token: 't', pageSize: 100 });
  assert.equal(result.accounts[0].email, 'one@example.com');
  assert.equal(result.total, 1);
});

test('applyOAuthCredentials posts safe writeback payload', async () => {
  const calls = [];
  const client = createSub2ApiClient({
    fetchImpl: async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) });
      return createJsonResponse({ code: 0, data: { id: 7, status: 'active' } });
    },
  });
  const result = await client.applyOAuthCredentials({
    origin: 'https://sub.example.com',
    token: 't',
    accountId: 7,
    credentials: { access_token: 'at', refresh_token: 'rt' },
    extra: { email: 'seven@example.com' },
  });
  assert.equal(calls[0].url, 'https://sub.example.com/api/v1/admin/accounts/7/apply-oauth-credentials');
  assert.equal(calls[0].body.type, 'oauth');
  assert.equal(calls[0].body.credentials.access_token, 'at');
  assert.equal(calls[0].body.extra.email, 'seven@example.com');
  assert.equal(result.id, 7);
});
```

- [x] **Step 2: Implement SUB2API client**

Create `background/sub2api-api.js`:

```js
(function attachReloginSub2Api(root, factory) {
  const modelsApi = root.ReloginSub2ApiModels || (typeof require === 'function' ? require('../shared/sub2api-models.js') : {});
  const api = factory(modelsApi);
  root.ReloginSub2Api = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule(modelsApi) {
  function normalizeString(value = '') {
    return String(value || '').trim();
  }

  function normalizeSub2ApiUrl(value = '') {
    const raw = normalizeString(value);
    if (!raw) return '';
    const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(withProtocol);
    return parsed.origin;
  }

  function getErrorMessage(payload, responseStatus, path) {
    return normalizeString(payload?.message)
      || normalizeString(payload?.detail)
      || normalizeString(payload?.error)
      || `SUB2API 请求失败（HTTP ${responseStatus}）：${path}`;
  }

  function createSub2ApiClient(deps = {}) {
    const fetchImpl = deps.fetchImpl || ((...args) => fetch(...args));

    async function requestJson(origin, path, options = {}) {
      const response = await fetchImpl(`${origin}${path}`, {
        method: options.method || 'GET',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
      const text = await response.text();
      let payload = null;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        payload = null;
      }
      if (payload && typeof payload === 'object' && Object.prototype.hasOwnProperty.call(payload, 'code')) {
        if (Number(payload.code) === 0) return payload.data;
        throw new Error(getErrorMessage(payload, response.status, path));
      }
      if (!response.ok) {
        throw new Error(getErrorMessage(payload, response.status, path));
      }
      return payload;
    }

    async function login(settings = {}) {
      const origin = normalizeSub2ApiUrl(settings.sub2apiUrl);
      const email = normalizeString(settings.sub2apiEmail);
      const password = String(settings.sub2apiPassword || '');
      if (!origin) throw new Error('请填写 SUB2API 地址。');
      if (!email) throw new Error('请填写 SUB2API 管理员邮箱。');
      if (!password) throw new Error('请填写 SUB2API 管理员密码。');
      const data = await requestJson(origin, '/api/v1/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      const token = normalizeString(data?.access_token || data?.accessToken);
      if (!token) throw new Error('SUB2API 登录返回缺少 access_token。');
      return { origin, token, user: data?.user || null };
    }

    async function listErrorAccounts(session = {}) {
      const pageSize = Math.max(20, Math.min(500, Number(session.pageSize) || 100));
      const page = Math.max(1, Number(session.page) || 1);
      const params = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
        platform: 'openai',
        type: 'oauth',
        status: 'error',
      });
      const data = await requestJson(session.origin, `/api/v1/admin/accounts?${params.toString()}`, {
        token: session.token,
      });
      const rawAccounts = Array.isArray(data?.data) ? data.data : (Array.isArray(data?.items) ? data.items : []);
      return {
        accounts: rawAccounts.map(modelsApi.normalizeQueueItem),
        total: Number(data?.total) || rawAccounts.length,
        page,
        pageSize,
      };
    }

    async function getAccount(session = {}, accountId) {
      const id = Number(accountId);
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('账号 ID 无效。');
      const data = await requestJson(session.origin, `/api/v1/admin/accounts/${id}`, { token: session.token });
      return modelsApi.normalizeQueueItem(data);
    }

    async function generateOpenAiAuthUrl(session = {}, options = {}) {
      const body = { redirect_uri: options.redirectUri || 'http://localhost:1455/auth/callback' };
      if (options.proxyId) body.proxy_id = options.proxyId;
      const data = await requestJson(session.origin, '/api/v1/admin/openai/generate-auth-url', {
        method: 'POST',
        token: session.token,
        body,
      });
      const oauthUrl = normalizeString(data?.auth_url || data?.authUrl);
      const sessionId = normalizeString(data?.session_id || data?.sessionId);
      const state = normalizeString(data?.state || extractStateFromAuthUrl(oauthUrl));
      if (!oauthUrl || !sessionId) throw new Error('SUB2API 未返回完整的 auth_url / session_id。');
      return { oauthUrl, sub2apiSessionId: sessionId, sub2apiOAuthState: state };
    }

    async function exchangeCode(session = {}, input = {}) {
      const data = await requestJson(session.origin, '/api/v1/admin/openai/exchange-code', {
        method: 'POST',
        token: session.token,
        body: {
          session_id: input.sessionId,
          code: input.code,
          state: input.state,
          ...(input.proxyId ? { proxy_id: input.proxyId } : {}),
        },
      });
      return data || {};
    }

    async function applyOAuthCredentials(input = {}) {
      const accountId = Number(input.accountId);
      if (!Number.isSafeInteger(accountId) || accountId <= 0) throw new Error('账号 ID 无效，无法写回凭据。');
      return requestJson(input.origin, `/api/v1/admin/accounts/${accountId}/apply-oauth-credentials`, {
        method: 'POST',
        token: input.token,
        body: {
          type: 'oauth',
          credentials: input.credentials || {},
          ...(input.extra && Object.keys(input.extra).length ? { extra: input.extra } : {}),
        },
      });
    }

    return {
      applyOAuthCredentials,
      exchangeCode,
      generateOpenAiAuthUrl,
      getAccount,
      listErrorAccounts,
      login,
      normalizeSub2ApiUrl,
      requestJson,
    };
  }

  function extractStateFromAuthUrl(authUrl = '') {
    try {
      return new URL(authUrl).searchParams.get('state') || '';
    } catch {
      return '';
    }
  }

  return {
    createSub2ApiClient,
    extractStateFromAuthUrl,
  };
});
```

- [x] **Step 3: Run API tests**

Run: `npm test -- tests/background/sub2api-api.test.js`

Expected: three SUB2API tests pass.

- [x] **Step 4: Commit SUB2API client**

```powershell
git add -- background/sub2api-api.js tests/background/sub2api-api.test.js
git commit -m "feat: add sub2api relogin api client"
```

---

### Task 4: Copy FlowPilot Auth And QQ Content Scripts

**Files:**
- Create: `content/activation-utils.js`
- Create: `content/utils.js`
- Create: `content/operation-delay.js`
- Create: `content/auth-page-recovery.js`
- Create: `content/signup-page.js`
- Create: `content/qq-mail.js`
- Modify: `manifest.json`

- [x] **Step 1: Copy content scripts from FlowPilot**

Run:

```powershell
Copy-Item -LiteralPath "D:\project\CodexWorkSpace\FlowPilot\content\activation-utils.js" -Destination "D:\project\CodexWorkSpace\Relogin\content\activation-utils.js" -Force
Copy-Item -LiteralPath "D:\project\CodexWorkSpace\FlowPilot\content\utils.js" -Destination "D:\project\CodexWorkSpace\Relogin\content\utils.js" -Force
Copy-Item -LiteralPath "D:\project\CodexWorkSpace\FlowPilot\content\operation-delay.js" -Destination "D:\project\CodexWorkSpace\Relogin\content\operation-delay.js" -Force
Copy-Item -LiteralPath "D:\project\CodexWorkSpace\FlowPilot\content\auth-page-recovery.js" -Destination "D:\project\CodexWorkSpace\Relogin\content\auth-page-recovery.js" -Force
Copy-Item -LiteralPath "D:\project\CodexWorkSpace\FlowPilot\content\signup-page.js" -Destination "D:\project\CodexWorkSpace\Relogin\content\signup-page.js" -Force
Copy-Item -LiteralPath "D:\project\CodexWorkSpace\FlowPilot\content\qq-mail.js" -Destination "D:\project\CodexWorkSpace\Relogin\content\qq-mail.js" -Force
```

Expected: six files exist in `content/`.

- [x] **Step 2: Inspect copied script message commands**

Run:

```powershell
Select-String -Path "D:\project\CodexWorkSpace\Relogin\content\signup-page.js","D:\project\CodexWorkSpace\Relogin\content\qq-mail.js" -Pattern "EXECUTE_NODE|GET_LOGIN_AUTH_STATE|SUBMIT_VERIFICATION_CODE|POLL_EMAIL|confirm-oauth|oauth-login" | Select-Object Path,LineNumber,Line
```

Expected: copied files expose handlers used by FlowPilot for `oauth-login`, login-code submission, consent detection/clicking, and `POLL_EMAIL`.

- [x] **Step 3: Remove manifest references to unavailable content files**

Keep the `manifest.json` content script lists exactly as created in Task 1. Do not include FlowPilot-only phone or shared source files.

Run:

```powershell
Get-Content -LiteralPath "D:\project\CodexWorkSpace\Relogin\manifest.json" -Raw
```

Expected: OpenAI auth content scripts include only `activation-utils.js`, `utils.js`, `operation-delay.js`, `auth-page-recovery.js`, `signup-page.js`; QQ Mail scripts include only `activation-utils.js`, `utils.js`, `qq-mail.js`.

- [x] **Step 4: Run syntax check through Node parser**

Run:

```powershell
node -e "const fs=require('fs'); for (const f of ['content/activation-utils.js','content/utils.js','content/operation-delay.js','content/auth-page-recovery.js','content/signup-page.js','content/qq-mail.js']) new Function(fs.readFileSync(f,'utf8')); console.log('content syntax ok')"
```

Expected: prints `content syntax ok`.

- [x] **Step 5: Commit copied content scripts**

```powershell
git add -- content manifest.json
git commit -m "feat: reuse flowpilot auth and qq content scripts"
```

---

### Task 5: OAuth And QQ Background Adapters

**Files:**
- Create/Modify: `background/oauth-flow.js`
- Create/Modify: `background/qq-verification-flow.js`
- Test: `tests/background/oauth-flow.test.js`

- [x] **Step 1: Write OAuth parsing tests**

Create `tests/background/oauth-flow.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLocalhostCallback, validateCallbackState } = require('../../background/oauth-flow.js');

test('parses localhost callback', () => {
  const callback = parseLocalhostCallback('http://localhost:1455/auth/callback?code=abc&state=xyz');
  assert.equal(callback.code, 'abc');
  assert.equal(callback.state, 'xyz');
});

test('rejects wrong callback state', () => {
  assert.throws(
    () => validateCallbackState({ state: 'actual' }, 'expected'),
    /state 与当前授权会话不一致/
  );
});
```

- [x] **Step 2: Implement OAuth adapter skeleton**

Create `background/oauth-flow.js`:

```js
(function attachReloginOAuthFlow(root, factory) {
  const api = factory();
  root.ReloginOAuthFlow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule() {
  function parseLocalhostCallback(rawUrl = '') {
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new Error('捕获到的 localhost OAuth 回调地址格式无效。');
    }
    if (!['localhost', '127.0.0.1'].includes(parsed.hostname)) {
      throw new Error('只接受 localhost / 127.0.0.1 回调地址。');
    }
    if (parsed.pathname !== '/auth/callback') {
      throw new Error('回调 URL 路径必须是 /auth/callback。');
    }
    const code = String(parsed.searchParams.get('code') || '').trim();
    const state = String(parsed.searchParams.get('state') || '').trim();
    if (!code || !state) {
      throw new Error('回调 URL 中缺少 code 或 state。');
    }
    return { url: parsed.toString(), code, state };
  }

  function validateCallbackState(callback, expectedState = '') {
    const expected = String(expectedState || '').trim();
    if (expected && expected !== String(callback?.state || '').trim()) {
      throw new Error('localhost 回调 state 与当前授权会话不一致。');
    }
  }

  function createOAuthFlow(deps = {}) {
    const chrome = deps.chrome;
    const addLog = deps.addLog || (async () => {});

    async function openOAuthUrl(oauthUrl) {
      const tab = await chrome.tabs.create({ url: oauthUrl, active: true });
      return tab.id;
    }

    async function loginAndReachVerification(tabId, accountEmail, visibleStep = 3) {
      await addLog(`步骤 ${visibleStep}：正在登录 OpenAI 账号 ${accountEmail}。`, 'info');
      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'EXECUTE_NODE',
        nodeId: 'oauth-login',
        source: 'background',
        payload: {
          email: accountEmail,
          accountIdentifier: accountEmail,
          loginIdentifierType: 'email',
          visibleStep,
        },
      });
      if (response?.error) throw new Error(response.error);
      return response || {};
    }

    async function submitLoginCode(tabId, code, visibleStep = 4) {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'EXECUTE_NODE',
        nodeId: 'fetch-login-code',
        source: 'background',
        payload: { code, visibleStep },
      });
      if (response?.error) throw new Error(response.error);
      return response || {};
    }

    async function confirmOAuthAndWaitCallback(tabId, options = {}) {
      await addLog('正在确认 OAuth 并等待 localhost 回调。', 'info');
      return deps.confirmOAuthAndWaitCallback
        ? deps.confirmOAuthAndWaitCallback(tabId, options)
        : Promise.reject(new Error('OAuth 回调监听器尚未接入。'));
    }

    return {
      confirmOAuthAndWaitCallback,
      loginAndReachVerification,
      openOAuthUrl,
      submitLoginCode,
    };
  }

  return {
    createOAuthFlow,
    parseLocalhostCallback,
    validateCallbackState,
  };
});
```

- [x] **Step 3: Implement QQ verification adapter**

Create `background/qq-verification-flow.js`:

```js
(function attachReloginQQVerificationFlow(root, factory) {
  const api = factory();
  root.ReloginQQVerificationFlow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule() {
  function createQQVerificationFlow(deps = {}) {
    const chrome = deps.chrome;
    const addLog = deps.addLog || (async () => {});

    async function openQQMail() {
      const tab = await chrome.tabs.create({ url: 'https://mail.qq.com/', active: true });
      return tab.id;
    }

    async function pollLoginCode(tabId, options = {}) {
      if (!tabId) throw new Error('QQ 邮箱未打开，请先打开并登录 QQ 邮箱。');
      await addLog('正在通过 QQ 邮箱轮询 OpenAI 登录验证码。', 'info');
      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'POLL_EMAIL',
        step: options.visibleStep || 4,
        payload: {
          senderFilters: ['openai', 'noreply'],
          subjectFilters: ['verification', 'login code', '验证码'],
          codePatterns: [
            { source: '(?:verification\\s+code|login\\s+code|验证码)[^0-9]{0,24}(\\d{6})', flags: 'i' },
            { source: '\\b(\\d{6})\\b', flags: '' },
          ],
          maxAttempts: options.maxAttempts || 30,
          intervalMs: options.intervalMs || 3000,
          excludeCodes: options.excludeCodes || [],
        },
      });
      if (response?.error) throw new Error(response.error);
      if (!response?.code) throw new Error('QQ 邮箱未返回验证码。');
      return response.code;
    }

    return {
      openQQMail,
      pollLoginCode,
    };
  }

  return {
    createQQVerificationFlow,
  };
});
```

- [x] **Step 4: Run adapter tests**

Run: `npm test -- tests/background/oauth-flow.test.js`

Expected: OAuth parsing tests pass.

- [x] **Step 5: Commit adapters**

```powershell
git add -- background/oauth-flow.js background/qq-verification-flow.js tests/background/oauth-flow.test.js
git commit -m "feat: add oauth and qq verification adapters"
```

---

### Task 6: Queue Runner

**Files:**
- Create/Modify: `background/relogin-runner.js`
- Test: `tests/background/relogin-runner.test.js`
- Modify: `background/service-worker.js`

- [x] **Step 1: Write runner tests**

Create `tests/background/relogin-runner.test.js`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createReloginRunner } = require('../../background/relogin-runner.js');

test('runner skips account without inferred email and continues', async () => {
  const records = [];
  const runner = createReloginRunner({
    settingsApi: {
      normalizeSettings: (x) => x,
      validateSettings: () => [],
    },
    sub2api: {
      login: async () => ({ origin: 'https://sub.example.com', token: 't' }),
      generateOpenAiAuthUrl: async () => ({ oauthUrl: 'https://auth.example.com', sub2apiSessionId: 's', sub2apiOAuthState: 'st' }),
      exchangeCode: async () => ({ access_token: 'at', refresh_token: 'rt', email: 'ok@example.com' }),
      applyOAuthCredentials: async () => ({ id: 2, status: 'active' }),
    },
    oauthFlowFactory: () => ({
      openOAuthUrl: async () => 1,
      loginAndReachVerification: async () => ({}),
      submitLoginCode: async () => ({}),
      confirmOAuthAndWaitCallback: async () => ({ code: 'c', state: 'st', url: 'http://localhost:1455/auth/callback?code=c&state=st' }),
    }),
    qqVerificationFactory: () => ({ pollLoginCode: async () => '123456' }),
    recordsApi: {
      appendRecord: (existing, record) => {
        records.unshift(record);
        return records;
      },
    },
    storage: {
      getSettings: async () => ({ sub2apiUrl: 'https://sub.example.com', sub2apiEmail: 'a@b.com', sub2apiPassword: 'pw' }),
      saveRecords: async () => {},
      getRecords: async () => [],
    },
  });

  const result = await runner.runSelectedAccounts([
    { id: 1, name: 'missing', email: '', selected: true },
    { id: 2, name: 'ok@example.com', email: 'ok@example.com', selected: true },
  ]);

  assert.equal(result.success, 1);
  assert.equal(result.skipped, 1);
  assert.equal(result.failed, 0);
});
```

- [x] **Step 2: Implement runner**

Create `background/relogin-runner.js`:

```js
(function attachReloginRunner(root, factory) {
  const errorsApi = root.ReloginErrors || (typeof require === 'function' ? require('../shared/errors.js') : {});
  const recordsApiDefault = root.ReloginRecords || (typeof require === 'function' ? require('../shared/records.js') : {});
  const api = factory(errorsApi, recordsApiDefault);
  root.ReloginRunner = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis, function createModule(errorsApi, recordsApiDefault) {
  function createChromeStorage(chrome, settingsApi) {
    return {
      async getSettings() {
        const data = await chrome.storage.local.get(['settings']);
        return settingsApi.normalizeSettings(data.settings || {});
      },
      async saveSettings(settings) {
        const normalized = settingsApi.normalizeSettings(settings || {});
        await chrome.storage.local.set({ settings: normalized });
        return normalized;
      },
      async getRecords() {
        const data = await chrome.storage.local.get(['records']);
        return Array.isArray(data.records) ? data.records : [];
      },
      async saveRecords(records) {
        await chrome.storage.local.set({ records: Array.isArray(records) ? records : [] });
      },
    };
  }

  function createReloginRunner(deps = {}) {
    const settingsApi = deps.settingsApi;
    const sub2api = deps.sub2api;
    const recordsApi = deps.recordsApi || recordsApiDefault;
    const storage = deps.storage || createChromeStorage(deps.chrome, settingsApi);
    const oauthFlowFactory = deps.oauthFlowFactory;
    const qqVerificationFactory = deps.qqVerificationFactory;
    let stopped = false;
    const listeners = [];

    function broadcast(type, payload = {}) {
      for (const listener of listeners) listener({ type, payload });
      if (deps.chrome?.runtime?.sendMessage) {
        deps.chrome.runtime.sendMessage({ type, payload, source: 'background' }).catch(() => {});
      }
    }

    function throwIfStopped() {
      if (stopped) throw new Error('用户已停止运行。');
    }

    async function addLog(message, level = 'info', details = {}) {
      broadcast('RELOGIN_LOG', { message, level, details, at: Date.now() });
    }

    function buildCredentials(exchangeData = {}) {
      const credentials = {};
      for (const key of ['access_token', 'refresh_token', 'id_token', 'expires_at', 'email', 'chatgpt_account_id', 'chatgpt_user_id', 'organization_id', 'plan_type', 'client_id']) {
        if (exchangeData[key] !== undefined && exchangeData[key] !== null && exchangeData[key] !== '') credentials[key] = exchangeData[key];
      }
      if (!credentials.access_token) throw new Error('SUB2API 交换授权码后未返回 access_token。');
      return credentials;
    }

    function buildExtra(exchangeData = {}, fallbackEmail = '') {
      const email = String(exchangeData.email || fallbackEmail || '').trim();
      return email ? { email } : {};
    }

    async function saveRecord(record, settings) {
      const existing = await storage.getRecords();
      const records = recordsApi.appendRecord(existing, record, settings.maxRecentRecords || 500);
      await storage.saveRecords(records);
    }

    async function runOneAccount(account, session, settings) {
      const startedAt = Date.now();
      if (!account.email) {
        await saveRecord({
          accountId: account.id,
          accountName: account.name,
          email: '',
          originalError: account.errorMessage,
          startedAt,
          endedAt: Date.now(),
          result: 'skipped',
          failureNode: 'infer-email',
          failureReason: '无法从账号信息推断邮箱',
        }, settings);
        return { result: 'skipped' };
      }

      try {
        throwIfStopped();
        const oauth = oauthFlowFactory({ chrome: deps.chrome, addLog });
        const qq = qqVerificationFactory({ chrome: deps.chrome, addLog });
        const auth = await sub2api.generateOpenAiAuthUrl(session, { redirectUri: 'http://localhost:1455/auth/callback' });
        const tabId = await oauth.openOAuthUrl(auth.oauthUrl);
        await oauth.loginAndReachVerification(tabId, account.email, 3);
        const code = await qq.pollLoginCode(settings.qqMailTabId, { visibleStep: 4 });
        await oauth.submitLoginCode(tabId, code, 4);
        const callback = await oauth.confirmOAuthAndWaitCallback(tabId, { expectedState: auth.sub2apiOAuthState });
        if (String(callback.state || '') !== String(auth.sub2apiOAuthState || '')) {
          throw new Error('localhost 回调 state 与当前授权会话不一致。');
        }
        const exchangeData = await sub2api.exchangeCode(session, {
          sessionId: auth.sub2apiSessionId,
          code: callback.code,
          state: callback.state,
        });
        const credentials = buildCredentials(exchangeData);
        const extra = buildExtra(exchangeData, account.email);
        await sub2api.applyOAuthCredentials({
          origin: session.origin,
          token: session.token,
          accountId: account.id,
          credentials,
          extra,
        });
        await saveRecord({
          accountId: account.id,
          accountName: account.name,
          email: account.email,
          originalError: account.errorMessage,
          startedAt,
          endedAt: Date.now(),
          result: 'success',
          writebackOk: true,
        }, settings);
        return { result: 'success' };
      } catch (error) {
        const normalized = errorsApi.normalizeError(error);
        await saveRecord({
          accountId: account.id,
          accountName: account.name,
          email: account.email,
          originalError: account.errorMessage,
          startedAt,
          endedAt: Date.now(),
          result: stopped ? 'stopped' : 'failed',
          failureNode: 'relogin-account',
          failureReason: normalized.message,
          writebackOk: false,
        }, settings);
        return { result: stopped ? 'stopped' : 'failed', error: normalized.message };
      }
    }

    async function runSelectedAccounts(accounts = []) {
      stopped = false;
      const settings = await storage.getSettings();
      const errors = settingsApi.validateSettings ? settingsApi.validateSettings(settings) : [];
      if (errors.length) throw new Error(errors.map((item) => item.message).join('；'));
      const session = await sub2api.login(settings);
      const selected = accounts.filter((item) => item.selected);
      const summary = { total: selected.length, success: 0, failed: 0, skipped: 0, stopped: 0 };
      for (const account of selected) {
        const result = await runOneAccount(account, session, settings);
        summary[result.result] = (summary[result.result] || 0) + 1;
        broadcast('RELOGIN_ACCOUNT_DONE', { accountId: account.id, result: result.result, summary });
        if (stopped) break;
      }
      broadcast('RELOGIN_RUN_DONE', summary);
      return summary;
    }

    async function handleMessage(message = {}) {
      switch (message.type) {
        case 'GET_SETTINGS':
          return { settings: await storage.getSettings() };
        case 'SAVE_SETTINGS':
          return { settings: await storage.saveSettings(message.payload || {}) };
        case 'RUN_SELECTED_ACCOUNTS':
          return runSelectedAccounts(message.payload?.accounts || []);
        case 'STOP_RUN':
          stopped = true;
          return { stopped: true };
        default:
          return {};
      }
    }

    return {
      handleMessage,
      onBroadcast: (listener) => listeners.push(listener),
      runSelectedAccounts,
      stop: () => { stopped = true; },
    };
  }

  return {
    createReloginRunner,
  };
});
```

- [x] **Step 3: Run runner tests**

Run: `npm test -- tests/background/relogin-runner.test.js`

Expected: runner test passes and confirms skipped account does not block success account.

- [x] **Step 4: Commit runner**

```powershell
git add -- background/relogin-runner.js tests/background/relogin-runner.test.js background/service-worker.js
git commit -m "feat: add relogin queue runner"
```

---

### Task 7: Sidepanel UI, Settings Save, Account Query, Logs, Records

**Files:**
- Modify: `sidepanel/sidepanel.html`
- Modify: `sidepanel/sidepanel.css`
- Modify: `sidepanel/sidepanel.js`
- Modify: `background/relogin-runner.js`

- [x] **Step 1: Extend background messages for account query and records**

Modify `background/relogin-runner.js` inside `handleMessage` to support:

```js
case 'QUERY_ERROR_ACCOUNTS': {
  const settings = await storage.getSettings();
  const session = await sub2api.login(settings);
  const result = await sub2api.listErrorAccounts({
    ...session,
    page: message.payload?.page || 1,
    pageSize: settings.accountPageSize,
  });
  return result;
}
case 'GET_RECORDS':
  return { records: await storage.getRecords() };
case 'CLEAR_RECORDS':
  await storage.saveRecords([]);
  return { records: [] };
case 'OPEN_QQ_MAIL': {
  const tab = await deps.chrome.tabs.create({ url: 'https://mail.qq.com/', active: true });
  return { tabId: tab.id };
}
```

- [x] **Step 2: Replace sidepanel script with full UI logic**

Modify `sidepanel/sidepanel.js` so it renders:

```js
(function attachReloginSidepanel() {
  const settingsSchema = window.ReloginSettingsSchema.createSettingsSchema();
  const state = {
    settings: settingsSchema.normalizeSettings({}),
    accounts: [],
    logs: [],
    records: [],
    running: false,
  };

  function $(id) { return document.getElementById(id); }
  function escapeHtml(value = '') {
    return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  function send(type, payload = {}) {
    return chrome.runtime.sendMessage({ type, payload, source: 'sidepanel' });
  }
  function inputValue(id) { return $(id)?.value || ''; }

  function renderSettings() {
    $('settings-card').innerHTML = `
      <div class="section-title">SUB2API 设置</div>
      <div class="form-grid">
        <label>SUB2 地址<input id="sub2api-url" value="${escapeHtml(state.settings.sub2apiUrl)}" placeholder="https://sub2.example.com"></label>
        <label>管理员邮箱<input id="sub2api-email" value="${escapeHtml(state.settings.sub2apiEmail)}"></label>
        <label>管理员密码<input id="sub2api-password" type="password" value="${escapeHtml(state.settings.sub2apiPassword)}"></label>
        <label>默认代理<input id="sub2api-proxy" value="${escapeHtml(state.settings.sub2apiDefaultProxyName)}" placeholder="代理名称或 ID，留空不使用"></label>
        <label>每页数量<input id="account-page-size" type="number" min="20" max="500" value="${state.settings.accountPageSize}"></label>
        <label>账号间隔（秒）<input id="account-interval" type="number" min="0" max="300" value="${state.settings.accountIntervalSeconds}"></label>
        <label>OAuth 总超时（分钟）<input id="oauth-timeout" type="number" min="5" max="120" value="${state.settings.oauthTimeoutMinutes}"></label>
      </div>
      <div class="section-title">QQ 邮箱设置</div>
      <button id="btn-open-qq" type="button">打开 / 登录 QQ 邮箱</button>
    `;
    $('btn-open-qq').addEventListener('click', () => send('OPEN_QQ_MAIL'));
  }

  function collectSettings() {
    return settingsSchema.normalizeSettings({
      sub2apiUrl: inputValue('sub2api-url'),
      sub2apiEmail: inputValue('sub2api-email'),
      sub2apiPassword: inputValue('sub2api-password'),
      sub2apiDefaultProxyName: inputValue('sub2api-proxy'),
      accountPageSize: inputValue('account-page-size'),
      accountIntervalSeconds: inputValue('account-interval'),
      oauthTimeoutMinutes: inputValue('oauth-timeout'),
    });
  }

  function renderQueue() {
    const rows = state.accounts.map((account, index) => `
      <tr>
        <td><input type="checkbox" data-account-index="${index}" ${account.selected ? 'checked' : ''} ${account.email ? '' : 'disabled'}></td>
        <td>#${account.id}</td>
        <td>${escapeHtml(account.name)}</td>
        <td>${account.email ? escapeHtml(account.email) : `<span class="danger">${escapeHtml(account.skipReason)}</span>`}</td>
        <td>${escapeHtml(account.errorMessage)}</td>
        <td>${escapeHtml(account.runStatus || 'pending')}</td>
      </tr>
    `).join('');
    $('queue-card').innerHTML = `
      <div class="section-title">账号队列 <span class="pill">${state.accounts.length}</span></div>
      <table class="queue-table">
        <thead><tr><th></th><th>ID</th><th>名称</th><th>推断邮箱</th><th>错误</th><th>状态</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="muted">尚未查询错误账号</td></tr>'}</tbody>
      </table>
    `;
    document.querySelectorAll('[data-account-index]').forEach((checkbox) => {
      checkbox.addEventListener('change', () => {
        const index = Number(checkbox.dataset.accountIndex);
        state.accounts[index].selected = checkbox.checked;
      });
    });
  }

  function renderFlow() {
    $('flow-card').innerHTML = `
      <div class="section-title">流程</div>
      <ol class="flow-list">
        <li>获取错误账号</li>
        <li>生成 OAuth</li>
        <li>登录 OpenAI</li>
        <li>获取 QQ 登录验证码</li>
        <li>确认 OAuth</li>
        <li>捕获回调</li>
        <li>写回原账号</li>
        <li>记录结果</li>
      </ol>
    `;
  }

  function renderLogs() {
    $('log-card').innerHTML = `
      <div class="section-title">日志 <button id="btn-records" type="button">记录</button> <button id="btn-clear-records" type="button">清空记录</button></div>
      <pre class="logs">${state.logs.map(escapeHtml).join('\n')}</pre>
    `;
    $('btn-records').addEventListener('click', loadRecords);
    $('btn-clear-records').addEventListener('click', async () => {
      await send('CLEAR_RECORDS');
      state.logs.unshift('记录已清空');
      renderLogs();
    });
  }

  async function saveSettings() {
    const response = await send('SAVE_SETTINGS', collectSettings());
    state.settings = response.settings || collectSettings();
    state.logs.unshift('配置已保存');
    renderLogs();
  }

  async function queryAccounts() {
    await saveSettings();
    const response = await send('QUERY_ERROR_ACCOUNTS');
    state.accounts = response.accounts || [];
    state.logs.unshift(`已查询到 ${state.accounts.length} 个错误账号`);
    renderQueue();
    renderLogs();
  }

  async function startRun() {
    state.running = true;
    $('btn-start').disabled = true;
    $('btn-stop').disabled = false;
    const response = await send('RUN_SELECTED_ACCOUNTS', { accounts: state.accounts });
    state.logs.unshift(`运行结束：成功 ${response.success || 0}，失败 ${response.failed || 0}，跳过 ${response.skipped || 0}`);
    state.running = false;
    $('btn-start').disabled = false;
    $('btn-stop').disabled = true;
    renderLogs();
  }

  async function stopRun() {
    await send('STOP_RUN');
    state.logs.unshift('已请求停止');
    renderLogs();
  }

  async function loadRecords() {
    const response = await send('GET_RECORDS');
    state.records = response.records || [];
    state.logs.unshift(`最近记录 ${state.records.length} 条`);
    renderLogs();
  }

  async function init() {
    const response = await send('GET_SETTINGS');
    state.settings = settingsSchema.normalizeSettings(response.settings || {});
    renderSettings();
    renderQueue();
    renderFlow();
    renderLogs();
    $('btn-save').addEventListener('click', saveSettings);
    $('btn-query').addEventListener('click', queryAccounts);
    $('btn-start').addEventListener('click', startRun);
    $('btn-stop').addEventListener('click', stopRun);
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === 'RELOGIN_LOG') {
      state.logs.unshift(`[${message.payload.level}] ${message.payload.message}`);
      renderLogs();
    }
    if (message.type === 'RELOGIN_ACCOUNT_DONE') {
      const account = state.accounts.find((item) => item.id === message.payload.accountId);
      if (account) account.runStatus = message.payload.result;
      renderQueue();
    }
  });

  init().catch((error) => {
    document.body.textContent = error && error.message ? error.message : String(error);
  });
})();
```

- [x] **Step 3: Add table and flow CSS**

Append to `sidepanel/sidepanel.css`:

```css
.section-title {
  font-weight: 700;
  color: var(--muted);
  margin-bottom: 10px;
}

.form-grid {
  display: grid;
  gap: 10px;
}

label {
  display: grid;
  grid-template-columns: 108px 1fr;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-weight: 700;
}

input {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: #fbfffd;
  color: var(--text);
  padding: 9px 10px;
}

.queue-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.queue-table th,
.queue-table td {
  border-bottom: 1px solid #dce9e6;
  padding: 8px 6px;
  text-align: left;
  vertical-align: top;
}

.flow-list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding-left: 24px;
}

.logs {
  min-height: 160px;
  margin: 0;
  white-space: pre-wrap;
  color: #41545c;
}

.pill {
  display: inline-flex;
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 1px 8px;
  color: var(--muted);
}

.muted { color: var(--muted); }
.danger { color: var(--danger); }
```

- [x] **Step 4: Run tests and syntax check**

Run:

```powershell
npm test
node -e "const fs=require('fs'); for (const f of ['sidepanel/sidepanel.js','background/relogin-runner.js']) new Function(fs.readFileSync(f,'utf8')); console.log('ui syntax ok')"
```

Expected: tests pass and syntax check prints `ui syntax ok`.

- [x] **Step 5: Commit UI**

```powershell
git add -- sidepanel background/relogin-runner.js
git commit -m "feat: add relogin sidepanel ui"
```

---

### Task 8: Extension Manual Verification And Documentation Sync

**Files:**
- Modify: `PROJECT_CONTEXT.md`
- Create: `README.md`
- Modify: `docs/superpowers/plans/2026-05-29-sub2api-relogin-implementation.md`

- [x] **Step 1: Create README**

Create `README.md`:

```md
# Relogin

`Relogin` 是一个 Chrome MV3 侧边栏扩展，用于对 SUB2API 中状态错误的 OpenAI OAuth 账号进行重新授权，并把新凭据写回原账号。

## 当前能力

- 登录 SUB2API 管理接口。
- 查询 `platform=openai&type=oauth&status=error` 的错误账号。
- 从账号信息自动推断 OpenAI 登录邮箱。
- 通过 QQ 邮箱获取 OpenAI 登录验证码。
- 执行 OpenAI OAuth 授权并捕获 localhost 回调。
- 调用 `POST /api/v1/admin/accounts/:id/apply-oauth-credentials` 写回原账号。
- 保存配置、日志和最近运行记录。

## 使用方式

1. 在 `chrome://extensions/` 打开开发者模式。
2. 点击“加载已解压的扩展程序”，选择本项目目录。
3. 打开 Relogin 侧边栏。
4. 填写 SUB2API 地址、管理员邮箱、管理员密码和必要运行设置。
5. 点击“打开 / 登录 QQ 邮箱”，确认 QQ 邮箱已登录。
6. 点击“查询错误账号”。
7. 勾选需要重授权的账号。
8. 点击“自动”开始队列。

## 限制

- 当前只支持 QQ 邮箱。
- 当前只处理 SUB2API 的 OpenAI OAuth 错误账号。
- 当前不会新建账号，只会写回原账号。
- 单账号失败会继续执行后续账号。
```

- [x] **Step 2: Update PROJECT_CONTEXT current status**

Modify `PROJECT_CONTEXT.md` after implementation completes so the status section says:

```md
## 当前状态

- Git 仓库已初始化。
- 已完成 Relogin Chrome MV3 扩展的首版实现。
- 插件支持查询 SUB2API OpenAI OAuth 错误账号、使用 QQ 邮箱验证码执行重新授权、并通过 `apply-oauth-credentials` 写回原账号。
```

Update the process document row:

```md
| SUB2API 错误账号重授权插件 | 稳定观察/待验收 | `docs/superpowers/specs/2026-05-29-sub2api-relogin-design.md`；`docs/superpowers/plans/2026-05-29-sub2api-relogin-implementation.md` | 是 |
```

- [x] **Step 3: Run automated verification**

Run:

```powershell
npm test
git status --short --branch
```

Expected: tests pass. `git status` shows only intended documentation changes before commit.

- [x] **Step 4: Manual browser extension verification**

Manual live verification was not run because no real test SUB2API instance and OAuth account were provided in this session. Automated tests and syntax checks passed.

Load the extension in Chrome:

1. Open `chrome://extensions/`.
2. Enable developer mode.
3. Load unpacked extension from `D:\project\CodexWorkSpace\Relogin`.
4. Open the sidepanel.
5. Save SUB2API settings.
6. Open QQ Mail and confirm login.
7. Query error accounts against a test SUB2API instance.
8. Run one selected test account.
9. Confirm SUB2 original account ID is unchanged and status is no longer error.

Record the manual result in the final response. If no test SUB2API instance is available, state that automated tests passed and manual live verification was not run.

- [x] **Step 5: Commit docs and final state**

```powershell
git add -- README.md PROJECT_CONTEXT.md docs/superpowers/plans/2026-05-29-sub2api-relogin-implementation.md
git commit -m "docs: document relogin usage and implementation plan"
```

---

## Self-Review Checklist

- Spec coverage: Tasks cover UI, settings save, SUB2 error account query, email inference, QQ-only verification, OAuth flow, `apply-oauth-credentials` writeback, logs, records, failure continuation, and docs.
- Placeholder scan: This plan contains concrete file paths, commands, payloads, module APIs, and expected results.
- Type consistency: Settings keys, account queue fields, record fields, and SUB2API method names are consistent across tasks.
- Scope control: The plan excludes registration, Plus, payment, phone verification, contribution mode, and non-QQ mailbox providers.
