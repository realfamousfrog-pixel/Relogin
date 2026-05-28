(function attachReloginSettingsSchema(root, factory) {
  const api = factory();

  root.ReloginSettingsSchema = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginSettingsSchemaApi() {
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

  function toStringValue(value) {
    return value == null ? '' : String(value);
  }

  function normalizeUrl(value) {
    const trimmed = toStringValue(value).trim();

    if (!trimmed) {
      return '';
    }

    const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;

    return withProtocol.replace(/\/+$/, '');
  }

  function clampInteger(value, defaultValue, min, max) {
    const number = Number.parseInt(value, 10);
    const integer = Number.isFinite(number) ? number : defaultValue;

    return Math.min(max, Math.max(min, integer));
  }

  function normalizeSettings(input) {
    const source = input && typeof input === 'object' ? input : {};

    return {
      sub2apiUrl: normalizeUrl(source.sub2apiUrl),
      sub2apiEmail: toStringValue(source.sub2apiEmail).trim(),
      sub2apiPassword: toStringValue(source.sub2apiPassword),
      sub2apiDefaultProxyName: toStringValue(source.sub2apiDefaultProxyName).trim(),
      accountPageSize: clampInteger(
        source.accountPageSize,
        DEFAULT_SETTINGS.accountPageSize,
        20,
        500
      ),
      accountIntervalSeconds: clampInteger(
        source.accountIntervalSeconds,
        DEFAULT_SETTINGS.accountIntervalSeconds,
        0,
        300
      ),
      oauthTimeoutMinutes: clampInteger(
        source.oauthTimeoutMinutes,
        DEFAULT_SETTINGS.oauthTimeoutMinutes,
        5,
        120
      ),
      maxRetriesPerAccount: clampInteger(
        source.maxRetriesPerAccount,
        DEFAULT_SETTINGS.maxRetriesPerAccount,
        1,
        5
      ),
      cleanupOAuthTabs: source.cleanupOAuthTabs === false ? false : true,
      onlyOpenAiOAuthErrorAccounts: source.onlyOpenAiOAuthErrorAccounts === false ? false : true,
      maxRecentRecords: clampInteger(
        source.maxRecentRecords,
        DEFAULT_SETTINGS.maxRecentRecords,
        50,
        2000
      ),
    };
  }

  function requiredError(field, code, message) {
    return { field, code, message };
  }

  function isValidHttpUrl(value) {
    try {
      const parsed = new URL(value);

      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch (error) {
      return false;
    }
  }

  function validateSettings(input) {
    const settings = normalizeSettings(input);
    const errors = [];

    if (!settings.sub2apiUrl) {
      errors.push(requiredError('sub2apiUrl', 'sub2api_url_required', '请填写 SUB2API 地址'));
    } else if (!isValidHttpUrl(settings.sub2apiUrl)) {
      errors.push(requiredError('sub2apiUrl', 'sub2api_url_invalid', 'SUB2API 地址必须是有效的 http/https URL'));
    }

    if (!settings.sub2apiEmail) {
      errors.push(requiredError('sub2apiEmail', 'sub2api_email_required', '请填写 SUB2API 管理员邮箱'));
    }

    if (!settings.sub2apiPassword) {
      errors.push(requiredError('sub2apiPassword', 'sub2api_password_required', '请填写 SUB2API 管理员密码'));
    }

    return {
      ok: errors.length === 0,
      errors,
      settings,
    };
  }

  function createSettingsSchema() {
    return {
      DEFAULT_SETTINGS,
      defaults: { ...DEFAULT_SETTINGS },
      normalizeSettings,
      validateSettings,
    };
  }

  return {
    DEFAULT_SETTINGS,
    createSettingsSchema,
    normalizeSettings,
    validateSettings,
  };
});
