const test = require('node:test');
const assert = require('node:assert/strict');

const { createSub2ApiClient } = require('../../background/sub2api-api.js');

function createJsonResponse(payload, overrides = {}) {
  return {
    ok: true,
    status: 200,
    async text() {
      return JSON.stringify(payload);
    },
    async json() {
      return payload;
    },
    ...overrides,
  };
}

test('login posts credentials and extracts token from wrapped response', async () => {
  const calls = [];
  const client = createSub2ApiClient({
    async fetchImpl(url, options) {
      calls.push({ url, options });
      return createJsonResponse({
        code: 0,
        data: {
          access_token: 'token-1',
          user: { email: 'admin@example.com' },
        },
      });
    },
  });

  const session = await client.login({
    sub2apiUrl: 'sub.example.com',
    sub2apiEmail: 'admin@example.com',
    sub2apiPassword: 'secret',
  });

  assert.deepEqual(session, {
    origin: 'https://sub.example.com',
    token: 'token-1',
    user: { email: 'admin@example.com' },
  });
  assert.equal(calls[0].url, 'https://sub.example.com/api/v1/auth/login');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.body, JSON.stringify({ email: 'admin@example.com', password: 'secret' }));
});

test('listErrorAccounts filters OpenAI OAuth errors and normalizes queue items', async () => {
  const calls = [];
  const client = createSub2ApiClient({
    async fetchImpl(url, options) {
      calls.push({ url, options });
      return createJsonResponse({
        code: 0,
        data: {
          data: [
            {
              id: 7,
              name: 'OAuth broken user@example.com',
              platform: 'openai',
              type: 'oauth',
              status: 'error',
            },
          ],
          total: 1,
          page: 1,
          page_size: 20,
        },
      });
    },
  });

  const result = await client.listErrorAccounts({
    origin: 'https://sub.example.com',
    token: 'token-1',
    pageSize: 5,
  });
  const requestUrl = new URL(calls[0].url);

  assert.equal(requestUrl.origin, 'https://sub.example.com');
  assert.equal(requestUrl.pathname, '/api/v1/admin/accounts');
  assert.equal(requestUrl.searchParams.get('platform'), 'openai');
  assert.equal(requestUrl.searchParams.get('type'), 'oauth');
  assert.equal(requestUrl.searchParams.get('status'), 'error');
  assert.equal(requestUrl.searchParams.get('page_size'), '20');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer token-1');
  assert.equal(result.total, 1);
  assert.equal(result.accounts[0].id, '7');
  assert.equal(result.accounts[0].email, 'user@example.com');
  assert.equal(result.accounts[0].emailSource, 'name');
  assert.equal(result.accounts[0].runStatus, 'pending');
});

test('requestJson rejects non-ok HTTP responses before wrapped success payloads', async () => {
  const client = createSub2ApiClient({
    async fetchImpl() {
      return createJsonResponse(
        {
          code: 0,
          data: { ok: true },
          message: 'http failed',
        },
        { ok: false, status: 500 },
      );
    },
  });

  await assert.rejects(
    () => client.requestJson('https://sub.example.com', '/api/v1/admin/accounts'),
    /http failed/,
  );
});

test('requestJson rejects HTTP 200 responses with non-JSON body', async () => {
  const client = createSub2ApiClient({
    async fetchImpl() {
      return {
        ok: true,
        status: 200,
        async text() {
          return '<html>not json</html>';
        },
      };
    },
  });

  await assert.rejects(
    () => client.requestJson('https://sub.example.com', '/api/v1/admin/accounts'),
    /响应不是 JSON.*api\/v1\/admin\/accounts|api\/v1\/admin\/accounts.*响应不是 JSON/,
  );
});

test('generateOpenAiAuthUrl rejects responses missing OAuth state', async () => {
  const client = createSub2ApiClient({
    async fetchImpl() {
      return createJsonResponse({
        code: 0,
        data: {
          auth_url: 'https://auth.example.com/oauth/authorize?client_id=abc',
          session_id: 'session-1',
        },
      });
    },
  });

  await assert.rejects(
    () => client.generateOpenAiAuthUrl({
      origin: 'https://sub.example.com',
      token: 'token-1',
    }),
    /缺少 state/,
  );
});

test('generateOpenAiAuthUrl accepts proxy_id option and posts proxy_id body field', async () => {
  const calls = [];
  const client = createSub2ApiClient({
    async fetchImpl(url, options) {
      calls.push({ url, options });
      return createJsonResponse({
        code: 0,
        data: {
          auth_url: 'https://auth.example.com/oauth/authorize?state=state-1',
          session_id: 'session-1',
        },
      });
    },
  });

  const result = await client.generateOpenAiAuthUrl(
    {
      origin: 'https://sub.example.com',
      token: 'token-1',
    },
    { proxy_id: 0 },
  );

  assert.equal(result.sub2apiOAuthState, 'state-1');
  assert.equal(calls[0].url, 'https://sub.example.com/api/v1/admin/openai/generate-auth-url');
  assert.equal(calls[0].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    redirect_uri: 'http://localhost:1455/auth/callback',
    proxy_id: 0,
  });
});

test('applyOAuthCredentials posts to existing account writeback endpoint', async () => {
  const credentials = { access_token: 'new-token' };
  const extra = { refreshedAt: '2026-05-29T00:00:00.000Z' };
  const calls = [];
  const client = createSub2ApiClient({
    async fetchImpl(url, options) {
      calls.push({ url, options });
      return createJsonResponse({
        code: 0,
        data: { ok: true },
      });
    },
  });

  const result = await client.applyOAuthCredentials({
    origin: 'https://sub.example.com',
    token: 'token-1',
    accountId: 7,
    credentials,
    extra,
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(calls[0].url, 'https://sub.example.com/api/v1/admin/accounts/7/apply-oauth-credentials');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer token-1');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    type: 'oauth',
    credentials,
    extra,
  });
});

test('applyOAuthCredentials rejects missing access_token before fetch', async () => {
  const calls = [];
  const client = createSub2ApiClient({
    async fetchImpl(url, options) {
      calls.push({ url, options });
      return createJsonResponse({
        code: 0,
        data: { ok: true },
      });
    },
  });

  await assert.rejects(
    () => client.applyOAuthCredentials({
      origin: 'https://sub.example.com',
      token: 'token-1',
      accountId: 7,
      credentials: { refresh_token: 'refresh-token' },
    }),
    /缺少有效的 access_token/,
  );
  assert.equal(calls.length, 0);
});
