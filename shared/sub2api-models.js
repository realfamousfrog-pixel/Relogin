(function attachReloginSub2ApiModels(root, factory) {
  let accountEmail = root.ReloginAccountEmail;

  if (!accountEmail && typeof require === 'function') {
    accountEmail = require('./account-email.js');
  }

  const api = factory(accountEmail, root);

  root.ReloginSub2ApiModels = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginSub2ApiModelsApi(accountEmail, root) {
  const ACCOUNT_STATUS_ERROR = 'error';
  const ACCOUNT_TYPE_OAUTH = 'oauth';
  const PLATFORM_OPENAI = 'openai';

  function stringValue(value) {
    return value == null ? '' : String(value).trim();
  }

  function objectValue(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {};
  }

  function normalizeGroups(value) {
    return Array.isArray(value) ? [...value] : [];
  }

  function normalizeAccount(input = {}) {
    const source = input && typeof input === 'object' ? input : {};

    return {
      id: stringValue(source.id ?? source.accountId ?? source.account_id),
      name: stringValue(source.name),
      email: stringValue(source.email),
      platform: stringValue(source.platform),
      type: stringValue(source.type),
      status: stringValue(source.status),
      errorMessage: stringValue(source.errorMessage ?? source.error_message),
      credentials: objectValue(source.credentials),
      extra: objectValue(source.extra),
      groups: normalizeGroups(source.groups),
      proxyId: stringValue(source.proxyId ?? source.proxy_id),
      raw: source,
    };
  }

  function getAccountEmailApi() {
    const api = accountEmail || (root && root.ReloginAccountEmail);

    if (!api || typeof api.inferAccountEmail !== 'function') {
      throw new Error('ReloginAccountEmail.inferAccountEmail is required to normalize queue items');
    }

    return api;
  }

  function normalizeQueueItem(input = {}) {
    const account = normalizeAccount(input);
    const inference = getAccountEmailApi().inferAccountEmail(account);
    const hasEmail = Boolean(inference.email);

    return {
      ...account,
      email: inference.email,
      emailSource: inference.source,
      selected: hasEmail,
      skipReason: hasEmail ? '' : '无法从账号信息推断邮箱',
      runStatus: hasEmail ? 'pending' : 'skipped',
      lastError: '',
    };
  }

  return {
    ACCOUNT_STATUS_ERROR,
    ACCOUNT_TYPE_OAUTH,
    PLATFORM_OPENAI,
    normalizeAccount,
    normalizeQueueItem,
  };
});
