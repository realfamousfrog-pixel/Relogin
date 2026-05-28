const test = require('node:test');
const assert = require('node:assert/strict');

const { isGlobalConfigError, normalizeError } = require('../../shared/errors.js');

test('normalizes Error instances', () => {
  const normalized = normalizeError(new TypeError('Boom'));

  assert.equal(normalized.code, 'TypeError');
  assert.equal(normalized.message, 'Boom');
});

test('detects global configuration errors', () => {
  assert.equal(isGlobalConfigError({ code: 'sub2api_url_required', message: '请填写 SUB2API 地址' }), true);
  assert.equal(isGlobalConfigError('QQ 邮箱未登录，请先登录'), true);
  assert.equal(isGlobalConfigError('缺少 SUB2API 管理员邮箱'), true);
  assert.equal(isGlobalConfigError('请填写 SUB2API 管理员密码'), true);
  assert.equal(isGlobalConfigError('单账号 OAuth 授权失败'), false);
});
