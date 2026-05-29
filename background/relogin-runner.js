(function attachReloginRunner(root, factory) {
  let errorsApi = root.ReloginErrors;
  let recordsApi = root.ReloginRecords;
  let settingsApi = root.ReloginSettingsSchema;
  let accountEmailApi = root.ReloginAccountEmail;

  if (typeof require === 'function') {
    errorsApi = errorsApi || require('../shared/errors.js');
    recordsApi = recordsApi || require('../shared/records.js');
    try {
      settingsApi = settingsApi || require('../shared/settings-schema.js');
    } catch (_error) {
      settingsApi = settingsApi || null;
    }
    try {
      accountEmailApi = accountEmailApi || require('../shared/account-email.js');
    } catch (_error) {
      accountEmailApi = accountEmailApi || null;
    }
  }

  const api = factory(root, {
    errorsApi,
    recordsApi,
    settingsApi,
    accountEmailApi,
  });

  root.ReloginRunner = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginRunnerApi(root, shared) {
  const SETTINGS_KEY = 'relogin.settings';
  const RECORDS_KEY = 'relogin.records';
  const REDIRECT_URI = 'http://localhost:1455/auth/callback';
  const CREDENTIAL_FIELDS = [
    'access_token',
    'refresh_token',
    'id_token',
    'expires_at',
    'email',
    'chatgpt_account_id',
    'chatgpt_user_id',
    'organization_id',
    'plan_type',
    'client_id',
  ];

  function hasValue(value) {
    return value !== undefined && value !== null && value !== '';
  }

  function getChrome(deps) {
    return deps.chrome || root.chrome;
  }

  function createErrorFromLastError(chromeApi) {
    const lastError = chromeApi && chromeApi.runtime && chromeApi.runtime.lastError;

    return lastError ? new Error(lastError.message || String(lastError)) : null;
  }

  function promisifyChromeCall(chromeApi, register) {
    return new Promise((resolve, reject) => {
      register((result) => {
        const lastError = createErrorFromLastError(chromeApi);

        if (lastError) {
          reject(lastError);
          return;
        }

        resolve(result);
      });
    });
  }

  function createChromeStorage(chromeApi) {
    if (!chromeApi || !chromeApi.storage || !chromeApi.storage.local) {
      throw new Error('chrome.storage.local is required');
    }

    return {
      get(key) {
        return promisifyChromeCall(chromeApi, (done) => chromeApi.storage.local.get(key, done));
      },
      set(value) {
        return promisifyChromeCall(chromeApi, (done) => chromeApi.storage.local.set(value, done));
      },
    };
  }

  async function storageGet(storage, key) {
    const result = await storage.get(key);

    if (result && typeof result === 'object' && !Array.isArray(result) && Object.prototype.hasOwnProperty.call(result, key)) {
      return result[key];
    }

    return result;
  }

  async function storageSet(storage, key, value) {
    if (typeof storage.setItem === 'function') {
      await storage.setItem(key, value);
      return;
    }

    await storage.set({ [key]: value });
  }

  function createDefaultSettingsApi() {
    const api = shared.settingsApi;

    if (api && typeof api.createSettingsSchema === 'function') {
      return api.createSettingsSchema();
    }

    if (api && typeof api.validateSettings === 'function') {
      return api;
    }

    throw new Error('ReloginSettingsSchema is required');
  }

  function inferEmail(account) {
    const api = shared.accountEmailApi || root.ReloginAccountEmail;

    if (api && typeof api.inferAccountEmail === 'function') {
      return api.inferAccountEmail(account).email;
    }

    return account && account.email ? String(account.email).trim().toLowerCase() : '';
  }

  function normalizeError(error) {
    const api = shared.errorsApi;

    if (api && typeof api.normalizeError === 'function') {
      return api.normalizeError(error);
    }

    return {
      code: error && error.name ? String(error.name) : '',
      message: error && error.message ? error.message : String(error || ''),
    };
  }

  function getSelectedAccounts(payload = {}) {
    const accounts = Array.isArray(payload.accounts)
      ? payload.accounts
      : Array.isArray(payload.selectedAccounts)
        ? payload.selectedAccounts
        : [];

    return accounts.filter((account) => account && account.selected === true);
  }

  function buildCredentials(exchangeData = {}) {
    const credentials = {};

    CREDENTIAL_FIELDS.forEach((field) => {
      if (hasValue(exchangeData[field])) {
        credentials[field] = exchangeData[field];
      }
    });

    if (!credentials.access_token) {
      throw new Error('SUB2API 交换授权码后未返回 access_token。');
    }

    return credentials;
  }

  function buildExtra(exchangeData = {}, fallbackEmail = '') {
    const email = hasValue(exchangeData.email) ? exchangeData.email : fallbackEmail;

    return hasValue(email) ? { email } : {};
  }

  function createReloginRunner(deps = {}) {
    const chromeApi = getChrome(deps);
    const storage = deps.storage || createChromeStorage(chromeApi);
    const schema = deps.settingsApi || createDefaultSettingsApi();
    const records = deps.recordsApi || shared.recordsApi;
    const sub2api = deps.sub2api;
    const listeners = new Set();
    let stopped = false;
    let running = false;

    if (!records || typeof records.appendRecord !== 'function') {
      throw new Error('ReloginRecords.appendRecord is required');
    }

    async function getSettings() {
      const rawSettings = await storageGet(storage, SETTINGS_KEY);
      const settings = schema.normalizeSettings(rawSettings);

      if (rawSettings && hasValue(rawSettings.qqMailTabId)) {
        settings.qqMailTabId = rawSettings.qqMailTabId;
      }

      return settings;
    }

    async function saveSettings(input) {
      const validation = schema.validateSettings(input);

      if (!validation.ok) {
        return {
          settings: validation.settings,
          validation,
        };
      }

      const settingsToSave = { ...validation.settings };

      if (input && hasValue(input.qqMailTabId)) {
        settingsToSave.qqMailTabId = input.qqMailTabId;
      }

      await storageSet(storage, SETTINGS_KEY, settingsToSave);
      return {
        settings: settingsToSave,
        validation,
      };
    }

    async function getRecords() {
      const stored = await storageGet(storage, RECORDS_KEY);

      return Array.isArray(stored) ? stored : [];
    }

    async function saveRecord(record, settings) {
      const current = await getRecords();
      const next = records.appendRecord(current, record, settings && settings.maxRecentRecords);

      await storageSet(storage, RECORDS_KEY, next);
      return next[0];
    }

    function broadcast(type, payload = {}) {
      listeners.forEach((listener) => {
        listener(type, payload);
      });

      if (chromeApi && chromeApi.runtime && typeof chromeApi.runtime.sendMessage === 'function') {
        try {
          const maybePromise = chromeApi.runtime.sendMessage({ type, payload, source: 'background' });

          if (maybePromise && typeof maybePromise.catch === 'function') {
            maybePromise.catch(() => {});
          }
        } catch (_error) {
          // UI may be closed; broadcasts are best-effort.
        }
      }
    }

    function addLog(message, extra = {}) {
      broadcast('RELOGIN_LOG', {
        message,
        time: new Date().toISOString(),
        ...extra,
      });
    }

    function onBroadcast(listener) {
      if (typeof listener !== 'function') {
        return function noop() {};
      }

      listeners.add(listener);
      return () => listeners.delete(listener);
    }

    function stop() {
      stopped = true;
    }

    function getRunState() {
      return {
        running,
        stopped,
      };
    }

    function throwIfStopped() {
      if (stopped) {
        throw new Error('用户已停止运行。');
      }
    }

    async function waitBetweenAccounts(settings, currentIndex, total) {
      const seconds = Math.max(0, Number(settings && settings.accountIntervalSeconds) || 0);

      if (stopped || currentIndex >= total - 1 || seconds <= 0) {
        return;
      }

      const sleep = typeof deps.sleep === 'function'
        ? deps.sleep
        : (ms) => new Promise((resolve) => setTimeout(resolve, ms));

      await sleep(seconds * 1000);
    }

    function createBaseRecord(account, email, startedAt) {
      return {
        accountId: account && account.id,
        accountName: account && account.name,
        email,
        originalError: account && account.errorMessage,
        startedAt,
        endedAt: new Date().toISOString(),
      };
    }

    async function runOneAccount({ account, settings, session, oauth, qq }) {
      const startedAt = new Date().toISOString();
      const email = inferEmail(account);

      if (!email) {
        const record = await saveRecord({
          ...createBaseRecord(account, '', startedAt),
          result: 'skipped',
          failureNode: 'infer-email',
          failureReason: '无法从账号信息推断邮箱',
          writebackOk: false,
        }, settings);

        return { status: 'skipped', account, record };
      }

      try {
        throwIfStopped();
        addLog(`开始重授权 ${email}`);
        const oauthFlowTimeoutMs = Math.max(1, Number(settings.oauthTimeoutMinutes) || 30) * 60 * 1000;
        const authOptions = { redirectUri: REDIRECT_URI };
        if (hasValue(settings.sub2apiDefaultProxyName)) {
          authOptions.proxyId = settings.sub2apiDefaultProxyName;
        }
        const auth = await sub2api.generateOpenAiAuthUrl(session, authOptions);

        throwIfStopped();
        const tabId = await oauth.openOAuthUrl(auth.oauthUrl);

        throwIfStopped();
        await oauth.loginAndReachVerification(tabId, email, 7, {
          timeoutMs: oauthFlowTimeoutMs,
          responseTimeoutMs: oauthFlowTimeoutMs,
        });

        throwIfStopped();
        const code = await qq.pollLoginCode(settings.qqMailTabId, { visibleStep: 8 });

        throwIfStopped();
        await oauth.submitLoginCode(tabId, code, 8, {
          timeoutMs: oauthFlowTimeoutMs,
          responseTimeoutMs: oauthFlowTimeoutMs,
        });

        throwIfStopped();
        const callback = await oauth.confirmOAuthAndWaitCallback(tabId, {
          expectedState: auth.sub2apiOAuthState,
          timeoutMs: oauthFlowTimeoutMs,
          visibleStep: 9,
        });

        if (!callback || callback.state !== auth.sub2apiOAuthState) {
          throw new Error('localhost 回调 state 与当前授权会话不一致。');
        }

        throwIfStopped();
        const exchangeData = await sub2api.exchangeCode(session, {
          sessionId: auth.sub2apiSessionId,
          code: callback.code,
          state: callback.state,
        });
        const credentials = buildCredentials(exchangeData);
        const extra = buildExtra(exchangeData, email);

        throwIfStopped();
        await sub2api.applyOAuthCredentials({
          origin: session.origin,
          token: session.token,
          accountId: account.id,
          credentials,
          extra,
        });

        const record = await saveRecord({
          ...createBaseRecord(account, email, startedAt),
          result: 'success',
          writebackOk: true,
        }, settings);

        addLog(`重授权完成 ${email}`);
        return { status: 'success', account, record };
      } catch (error) {
        const normalized = normalizeError(error);
        const isStopped = stopped || normalized.message === '用户已停止运行。';
        const record = await saveRecord({
          ...createBaseRecord(account, email, startedAt),
          result: isStopped ? 'stopped' : 'failed',
          failureNode: 'relogin-account',
          failureReason: normalized.message,
          writebackOk: false,
        }, settings);

        addLog(`${isStopped ? '已停止' : '重授权失败'} ${email}：${normalized.message}`);
        return { status: isStopped ? 'stopped' : 'failed', account, record, error: normalized };
      }
    }

    async function openQQMail() {
      const factory = deps.qqVerificationFactory || (root.ReloginQQVerificationFlow && root.ReloginQQVerificationFlow.createQQVerificationFlow);
      const qq = factory ? factory({ chrome: chromeApi, addLog }) : null;

      if (!qq || typeof qq.openQQMail !== 'function') {
        throw new Error('QQ 邮箱打开器尚未接入。');
      }

      const tabId = await qq.openQQMail();
      const settings = await getSettings();
      const result = await saveSettings({ ...settings, qqMailTabId: tabId });

      return { tabId, settings: result.settings };
    }

    async function runSelectedAccounts(payload = {}) {
      if (running) {
        throw new Error('已有重授权任务正在运行。');
      }

      running = true;
      stopped = false;

      try {
        const settings = await getSettings();
        const validation = schema.validateSettings(settings);

        if (!validation.ok) {
          throw new Error(validation.errors.map((error) => error.message).join('；'));
        }

        if (!sub2api) {
          throw new Error('sub2api client is required');
        }

        const selectedAccounts = getSelectedAccounts(payload);
        const summary = {
          total: selectedAccounts.length,
          success: 0,
          failed: 0,
          skipped: 0,
          stopped: 0,
        };
        const oauthFactory = deps.oauthFlowFactory || (root.ReloginOAuthFlow && root.ReloginOAuthFlow.createOAuthFlow);
        const qqFactory = deps.qqVerificationFactory || (root.ReloginQQVerificationFlow && root.ReloginQQVerificationFlow.createQQVerificationFlow);

        if (!oauthFactory || !qqFactory) {
          throw new Error('OAuth/QQ adapter factory is required');
        }

        const session = await sub2api.login(settings);
        const oauth = oauthFactory({ chrome: chromeApi, addLog });
        const qq = qqFactory({ chrome: chromeApi, addLog });

        broadcast('RELOGIN_RUN_STARTED', { summary: { ...summary } });

        for (let index = 0; index < selectedAccounts.length; index += 1) {
          const account = selectedAccounts[index];
          const result = await runOneAccount({
            account,
            settings,
            session,
            oauth,
            qq,
          });

          summary[result.status] += 1;
          broadcast('RELOGIN_ACCOUNT_DONE', {
            account,
            result,
            summary: { ...summary },
          });

          if (result.status === 'stopped') {
            break;
          }

          await waitBetweenAccounts(settings, index, selectedAccounts.length);
        }

        broadcast('RELOGIN_RUN_DONE', { summary: { ...summary } });
        return summary;
      } finally {
        running = false;
      }
    }

    async function handleMessage(message) {
      const type = message && message.type;
      const payload = (message && message.payload) || {};

      if (type === 'GET_SETTINGS') {
        return { settings: await getSettings() };
      }

      if (type === 'SAVE_SETTINGS') {
        return saveSettings(payload);
      }

      if (type === 'GET_RUN_STATE') {
        return getRunState();
      }

      if (type === 'QUERY_ERROR_ACCOUNTS') {
        if (!sub2api) {
          throw new Error('sub2api client is required');
        }

        const settings = await getSettings();
        const validation = schema.validateSettings(settings);

        if (!validation.ok) {
          throw new Error(validation.errors.map((error) => error.message).join('；'));
        }

        const session = await sub2api.login(settings);
        return sub2api.listErrorAccounts({
          ...session,
          page: payload.page || 1,
          pageSize: settings.accountPageSize,
        });
      }

      if (type === 'RUN_SELECTED_ACCOUNTS') {
        return { summary: await runSelectedAccounts(payload) };
      }

      if (type === 'STOP_RUN') {
        stop();
        return { stopped: true };
      }

      if (type === 'GET_RECORDS') {
        return { records: await getRecords() };
      }

      if (type === 'CLEAR_RECORDS') {
        await storageSet(storage, RECORDS_KEY, []);
        return { records: [] };
      }

      if (type === 'OPEN_QQ_MAIL') {
        if (chromeApi && chromeApi.tabs && typeof chromeApi.tabs.create === 'function') {
          const tab = await promisifyChromeCall(chromeApi, (done) => chromeApi.tabs.create({
            url: 'https://mail.qq.com/',
            active: true,
          }, done));
          const tabId = tab && tab.id;

          if (hasValue(tabId)) {
            const settings = await getSettings();
            await saveSettings({ ...settings, qqMailTabId: tabId });
          }

          return { tabId };
        }

        return openQQMail();
      }

      return {};
    }

    return {
      handleMessage,
      getRunState,
      onBroadcast,
      runSelectedAccounts,
      stop,
    };
  }

  return {
    SETTINGS_KEY,
    RECORDS_KEY,
    buildCredentials,
    buildExtra,
    createReloginRunner,
  };
});
