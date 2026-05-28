const test = require('node:test');
const assert = require('node:assert/strict');

const { parseLocalhostCallback, validateCallbackState } = require('../../background/oauth-flow.js');

test('parseLocalhostCallback accepts localhost callback and extracts code/state', () => {
  const callback = parseLocalhostCallback('http://localhost:1455/auth/callback?code=abc&state=xyz');

  assert.equal(callback.code, 'abc');
  assert.equal(callback.state, 'xyz');
  assert.equal(callback.url.hostname, 'localhost');
  assert.equal(callback.url.pathname, '/auth/callback');
});

test('validateCallbackState rejects mismatched state', () => {
  assert.throws(
    () => validateCallbackState({ state: 'actual' }, 'expected'),
    /state 与当前授权会话不一致/,
  );
});
