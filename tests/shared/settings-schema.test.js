const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEFAULT_SETTINGS,
  createSettingsSchema,
  normalizeSettings,
  validateSettings,
} = require('../../shared/settings-schema.js');

test('settings schema exposes defaults and normalizes settings', () => {
  const schema = createSettingsSchema();

  assert.deepEqual(schema.defaults, DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({}), DEFAULT_SETTINGS);

  assert.deepEqual(
    normalizeSettings({
      sub2apiUrl: ' sub2.example.com/// ',
      sub2apiEmail: ' admin@example.com ',
      sub2apiPassword: 123456,
      sub2apiDefaultProxyName: ' proxy-a ',
      accountPageSize: 999,
      accountIntervalSeconds: -10,
      oauthTimeoutMinutes: 1,
      maxRetriesPerAccount: 99,
      cleanupOAuthTabs: false,
      onlyOpenAiOAuthErrorAccounts: 'false',
      maxRecentRecords: 10,
    }),
    {
      sub2apiUrl: 'https://sub2.example.com',
      sub2apiEmail: 'admin@example.com',
      sub2apiPassword: '123456',
      sub2apiDefaultProxyName: 'proxy-a',
      accountPageSize: 500,
      accountIntervalSeconds: 0,
      oauthTimeoutMinutes: 5,
      maxRetriesPerAccount: 5,
      cleanupOAuthTabs: false,
      onlyOpenAiOAuthErrorAccounts: true,
      maxRecentRecords: 50,
    }
  );
});

test('settings validation reports required SUB2API fields with codes', () => {
  const validation = validateSettings({});

  assert.equal(validation.ok, false);
  assert.deepEqual(
    validation.errors.map((error) => error.code),
    ['sub2api_url_required', 'sub2api_email_required', 'sub2api_password_required']
  );
  assert.ok(validation.errors.every((error) => /SUB2API/.test(error.message)));
});
