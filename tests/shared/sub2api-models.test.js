const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { normalizeAccount, normalizeQueueItem } = require('../../shared/sub2api-models.js');

test('normalizes SUB2API account fields and aliases', () => {
  const raw = {
    id: 42,
    name: ' Account Name ',
    platform: ' openai ',
    type: ' oauth ',
    status: ' error ',
    error_message: ' invalid refresh token ',
    credentials: { email: 'user@example.com' },
    extra: { key: 'value' },
    groups: ['g1'],
    proxy_id: 7,
  };
  const account = normalizeAccount(raw);

  assert.equal(account.id, '42');
  assert.equal(account.name, 'Account Name');
  assert.equal(account.email, '');
  assert.equal(account.platform, 'openai');
  assert.equal(account.type, 'oauth');
  assert.equal(account.status, 'error');
  assert.equal(account.errorMessage, 'invalid refresh token');
  assert.deepEqual(account.credentials, { email: 'user@example.com' });
  assert.deepEqual(account.extra, { key: 'value' });
  assert.deepEqual(account.groups, ['g1']);
  assert.equal(account.proxyId, '7');
  assert.equal(account.raw, raw);
});

test('preserves zero proxy id aliases', () => {
  assert.equal(normalizeAccount({ proxy_id: 0 }).proxyId, '0');
});

test('normalizes queue item with inferred email', () => {
  assert.deepEqual(
    normalizeQueueItem({
      id: 1,
      name: 'fallback@example.com',
      credentials: { email: 'credentials@example.com' },
      extra: { email: 'extra@example.com' },
    }),
    {
      id: '1',
      name: 'fallback@example.com',
      email: 'extra@example.com',
      platform: '',
      type: '',
      status: '',
      errorMessage: '',
      credentials: { email: 'credentials@example.com' },
      extra: { email: 'extra@example.com' },
      groups: [],
      proxyId: '',
      raw: {
        id: 1,
        name: 'fallback@example.com',
        credentials: { email: 'credentials@example.com' },
        extra: { email: 'extra@example.com' },
      },
      email: 'extra@example.com',
      emailSource: 'extra.email',
      selected: true,
      skipReason: '',
      runStatus: 'pending',
      lastError: '',
    }
  );
});

test('normalizes queue item with top-level email fallback', () => {
  const queueItem = normalizeQueueItem({ id: 3, email: 'top@example.com' });

  assert.equal(queueItem.email, 'top@example.com');
  assert.equal(queueItem.emailSource, 'email');
  assert.equal(queueItem.selected, true);
});

test('normalizes queue item without email as skipped', () => {
  const queueItem = normalizeQueueItem({ id: 2, name: 'OpenAI OAuth' });

  assert.equal(queueItem.email, '');
  assert.equal(queueItem.emailSource, '');
  assert.equal(queueItem.selected, false);
  assert.equal(queueItem.runStatus, 'skipped');
  assert.equal(queueItem.skipReason, '无法从账号信息推断邮箱');
});

test('throws clear error when account email dependency is missing', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '../../shared/sub2api-models.js'),
    'utf8'
  );
  const sandbox = {};

  vm.runInNewContext(source, sandbox);

  assert.throws(
    () => sandbox.ReloginSub2ApiModels.normalizeQueueItem({ id: 1 }),
    /ReloginAccountEmail\.inferAccountEmail is required/
  );
});
