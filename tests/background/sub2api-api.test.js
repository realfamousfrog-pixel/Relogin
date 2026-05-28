const test = require('node:test');
const assert = require('node:assert/strict');

const { createSub2ApiClient } = require('../../background/sub2api-api.js');

function createJsonResponse(payload, overrides = {}) {
  return {
    ok: true,
    status: 200,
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
