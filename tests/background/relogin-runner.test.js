const test = require('node:test');
const assert = require('node:assert/strict');

const { createReloginRunner } = require('../../background/relogin-runner.js');
const settingsSchema = require('../../shared/settings-schema.js');
const recordsApi = require('../../shared/records.js');

function createMemoryStorage(initial = {}) {
  const data = { ...initial };

  return {
    async get(key) {
      return { [key]: data[key] };
    },
    async set(value) {
      Object.assign(data, value);
    },
    data,
  };
}

test('runSelectedAccounts skips accounts without email and completes selected account queue', async () => {
  const calls = [];
  const storage = createMemoryStorage({
    'relogin.settings': {
      sub2apiUrl: 'https://sub.example.com',
      sub2apiEmail: 'admin@example.com',
      sub2apiPassword: 'secret',
      qqMailTabId: 987,
    },
    'relogin.records': [],
  });
  const sub2api = {
    async login(settings) {
      calls.push(['login', settings.sub2apiUrl]);
      return {
        origin: 'https://sub.example.com',
        token: 'token-1',
      };
    },
    async generateOpenAiAuthUrl(session, options) {
      calls.push(['generate', session.token, options.redirectUri]);
      return {
        oauthUrl: 'https://auth.example.com/oauth?state=state-1',
        sub2apiSessionId: 'session-1',
        sub2apiOAuthState: 'state-1',
      };
    },
    async exchangeCode(session, input) {
      calls.push(['exchange', input.sessionId, input.code, input.state]);
      return {
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        email: 'new-user@example.com',
        empty_value: '',
      };
    },
    async applyOAuthCredentials(input) {
      calls.push(['apply', input.accountId, input.credentials, input.extra]);
      return { ok: true };
    },
  };
  const oauthFlowFactory = () => ({
    async openOAuthUrl(oauthUrl) {
      calls.push(['open', oauthUrl]);
      return 123;
    },
    async loginAndReachVerification(tabId, email, visibleStep) {
      calls.push(['login-oauth', tabId, email, visibleStep]);
    },
    async submitLoginCode(tabId, code, visibleStep) {
      calls.push(['submit', tabId, code, visibleStep]);
    },
    async confirmOAuthAndWaitCallback(tabId, options) {
      calls.push(['confirm', tabId, options.expectedState]);
      return {
        code: 'code-1',
        state: 'state-1',
      };
    },
  });
  const qqVerificationFactory = () => ({
    async pollLoginCode(tabId, options) {
      calls.push(['poll', tabId, options.visibleStep]);
      return '654321';
    },
  });
  const broadcasts = [];
  const runner = createReloginRunner({
    storage,
    settingsApi: settingsSchema.createSettingsSchema(),
    recordsApi,
    sub2api,
    oauthFlowFactory,
    qqVerificationFactory,
  });

  runner.onBroadcast((type, payload) => {
    broadcasts.push({ type, payload });
  });

  const summary = await runner.runSelectedAccounts({
    accounts: [
      {
        id: '1',
        name: 'No Email Account',
        errorMessage: 'OAuth error',
        selected: true,
      },
      {
        id: '2',
        name: 'OpenAI user@example.com',
        errorMessage: 'OAuth error',
        selected: true,
      },
    ],
  });

  assert.deepEqual(summary, {
    total: 2,
    success: 1,
    failed: 0,
    skipped: 1,
    stopped: 0,
  });
  assert.deepEqual(calls, [
    ['login', 'https://sub.example.com'],
    ['generate', 'token-1', 'http://localhost:1455/auth/callback'],
    ['open', 'https://auth.example.com/oauth?state=state-1'],
    ['login-oauth', 123, 'user@example.com', 7],
    ['poll', 987, 8],
    ['submit', 123, '654321', 8],
    ['confirm', 123, 'state-1'],
    ['exchange', 'session-1', 'code-1', 'state-1'],
    [
      'apply',
      '2',
      {
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        email: 'new-user@example.com',
      },
      { email: 'new-user@example.com' },
    ],
  ]);

  const storedRecords = storage.data['relogin.records'];
  assert.equal(storedRecords.length, 2);
  assert.equal(storedRecords[0].result, 'success');
  assert.equal(storedRecords[0].writebackOk, true);
  assert.equal(storedRecords[0].email, 'user@example.com');
  assert.equal(storedRecords[1].result, 'skipped');
  assert.equal(storedRecords[1].failureNode, 'infer-email');
  assert.equal(storedRecords[1].failureReason, '无法从账号信息推断邮箱');

  const doneEvents = broadcasts.filter((event) => event.type === 'RELOGIN_ACCOUNT_DONE');
  assert.equal(doneEvents.length, 2);
  assert.equal(broadcasts.at(-1).type, 'RELOGIN_RUN_DONE');
  assert.deepEqual(broadcasts.at(-1).payload.summary, summary);
});

test('runSelectedAccounts only processes explicitly selected accounts', async () => {
  const calls = [];
  const storage = createMemoryStorage({
    'relogin.settings': {
      sub2apiUrl: 'https://sub.example.com',
      sub2apiEmail: 'admin@example.com',
      sub2apiPassword: 'secret',
      qqMailTabId: 987,
    },
    'relogin.records': [],
  });
  const sub2api = {
    async login(settings) {
      calls.push(['login', settings.sub2apiUrl]);
      return {
        origin: 'https://sub.example.com',
        token: 'token-1',
      };
    },
    async generateOpenAiAuthUrl(_session, _options) {
      calls.push(['generate']);
      throw new Error('unselected accounts should not start OAuth');
    },
    async exchangeCode() {
      calls.push(['exchange']);
      throw new Error('unselected accounts should not exchange code');
    },
    async applyOAuthCredentials(input) {
      calls.push(['apply', input.accountId]);
      throw new Error('unselected accounts should not be written back');
    },
  };
  const oauthFlowFactory = () => ({
    async openOAuthUrl() {
      calls.push(['open']);
      throw new Error('unselected accounts should not open OAuth');
    },
    async loginAndReachVerification() {
      calls.push(['login-oauth']);
    },
    async submitLoginCode() {
      calls.push(['submit']);
    },
    async confirmOAuthAndWaitCallback() {
      calls.push(['confirm']);
    },
  });
  const qqVerificationFactory = () => ({
    async pollLoginCode() {
      calls.push(['poll']);
    },
  });
  const broadcasts = [];
  const runner = createReloginRunner({
    storage,
    settingsApi: settingsSchema.createSettingsSchema(),
    recordsApi,
    sub2api,
    oauthFlowFactory,
    qqVerificationFactory,
  });

  runner.onBroadcast((type, payload) => {
    broadcasts.push({ type, payload });
  });

  const summary = await runner.runSelectedAccounts({
    accounts: [
      {
        id: '1',
        name: 'OpenAI false@example.com',
        selected: false,
      },
      {
        id: '2',
        name: 'OpenAI missing@example.com',
      },
    ],
  });

  assert.deepEqual(summary, {
    total: 0,
    success: 0,
    failed: 0,
    skipped: 0,
    stopped: 0,
  });
  assert.deepEqual(calls, [
    ['login', 'https://sub.example.com'],
  ]);
  assert.deepEqual(storage.data['relogin.records'], []);
  assert.equal(broadcasts.some((event) => event.type === 'RELOGIN_ACCOUNT_DONE'), false);
  assert.equal(broadcasts.at(0).type, 'RELOGIN_RUN_STARTED');
  assert.deepEqual(broadcasts.at(0).payload.summary, summary);
  assert.equal(broadcasts.at(-1).type, 'RELOGIN_RUN_DONE');
  assert.deepEqual(broadcasts.at(-1).payload.summary, summary);
});
