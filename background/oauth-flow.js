(function attachReloginOAuthFlow(root, factory) {
  const api = factory(root);

  root.ReloginOAuthFlow = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginOAuthFlowApi(root) {
  const CALLBACK_PATH = '/auth/callback';
  const DEFAULT_SEND_TIMEOUT_MS = 8000;
  const DEFAULT_RETRY_INTERVAL_MS = 150;

  function parseLocalhostCallback(rawUrl) {
    let url;

    try {
      url = new URL(rawUrl);
    } catch (error) {
      throw new Error('OAuth 回调 URL 无效。');
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('OAuth 回调 URL 必须是 http/https。');
    }

    if (url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      throw new Error('OAuth 回调 URL 必须来自 localhost 或 127.0.0.1。');
    }

    if (url.pathname !== CALLBACK_PATH) {
      throw new Error('OAuth 回调路径必须是 /auth/callback。');
    }

    const code = url.searchParams.get('code') || '';
    const state = url.searchParams.get('state') || '';

    if (!code) {
      throw new Error('OAuth 回调缺少 code。');
    }

    if (!state) {
      throw new Error('OAuth 回调缺少 state。');
    }

    return { url, code, state };
  }

  function validateCallbackState(callback, expectedState) {
    if (expectedState && (!callback || callback.state !== expectedState)) {
      throw new Error('OAuth 回调 state 与当前授权会话不一致。');
    }

    return callback;
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function getLastError(chromeApi) {
    return chromeApi && chromeApi.runtime && chromeApi.runtime.lastError;
  }

  function createErrorFromLastError(lastError) {
    if (!lastError) {
      return null;
    }

    return new Error(lastError.message || String(lastError));
  }

  function isMissingListenerError(error) {
    const message = error && error.message ? error.message : String(error || '');

    return /Receiving end does not exist|Could not establish connection|No listener|message channel closed/i.test(message);
  }

  function isRetryableMessageError(error) {
    return isMissingListenerError(error) || Boolean(error && error.code === 'RESPONSE_TIMEOUT');
  }

  function createResponseTimeoutError(responseTimeoutMs) {
    const error = new Error(`内容脚本响应超时：${responseTimeoutMs}ms`);

    error.code = 'RESPONSE_TIMEOUT';
    return error;
  }

  function sendMessageOnce(chromeApi, tabId, message, options = {}) {
    const responseTimeoutMs = options.responseTimeoutMs || DEFAULT_SEND_TIMEOUT_MS;

    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) {
          return;
        }

        settled = true;
        reject(createResponseTimeoutError(responseTimeoutMs));
      }, responseTimeoutMs);

      const finish = (callback) => (value) => {
        if (settled) {
          return;
        }

        settled = true;
        clearTimeout(timer);
        callback(value);
      };
      const resolveOnce = finish(resolve);
      const rejectOnce = finish(reject);

      try {
        chromeApi.tabs.sendMessage(tabId, message, (response) => {
          const lastError = createErrorFromLastError(getLastError(chromeApi));

          if (lastError) {
            rejectOnce(lastError);
            return;
          }

          if (response && response.error) {
            rejectOnce(new Error(response.error));
            return;
          }

          resolveOnce(response);
        });
      } catch (error) {
        rejectOnce(error);
      }
    });
  }

  async function sendMessageWithRetry(chromeApi, tabId, message, options = {}) {
    const timeoutMs = options.timeoutMs || DEFAULT_SEND_TIMEOUT_MS;
    const retryIntervalMs = options.retryIntervalMs || DEFAULT_RETRY_INTERVAL_MS;
    const startedAt = Date.now();
    let lastError;

    while (Date.now() - startedAt <= timeoutMs) {
      try {
        return await sendMessageOnce(chromeApi, tabId, message, options);
      } catch (error) {
        if (!isRetryableMessageError(error)) {
          throw error;
        }

        lastError = error;
        await sleep(retryIntervalMs);
      }
    }

    throw new Error(`内容脚本未及时响应：${lastError ? lastError.message : '发送消息超时'}`);
  }

  function createChromePromise(chromeApi, register) {
    return new Promise((resolve, reject) => {
      register((result) => {
        const lastError = createErrorFromLastError(getLastError(chromeApi));

        if (lastError) {
          reject(lastError);
          return;
        }

        resolve(result);
      });
    });
  }

  function getChrome(deps) {
    const chromeApi = deps.chrome || root.chrome;

    if (!chromeApi || !chromeApi.tabs) {
      throw new Error('chrome.tabs is required');
    }

    return chromeApi;
  }

  function createOAuthFlow(deps = {}) {
    const addLog = typeof deps.addLog === 'function' ? deps.addLog : function noop() {};

    async function openOAuthUrl(oauthUrl) {
      const chromeApi = getChrome(deps);
      const tab = await createChromePromise(chromeApi, (done) => chromeApi.tabs.create({ url: oauthUrl, active: true }, done));

      return tab && tab.id;
    }

    async function loginAndReachVerification(tabId, accountEmail, visibleStep = 7) {
      const chromeApi = getChrome(deps);

      addLog('正在提交 OpenAI 登录邮箱。');

      await sendMessageWithRetry(
        chromeApi,
        tabId,
        {
          type: 'EXECUTE_NODE',
          nodeId: 'oauth-login',
          source: 'background',
          payload: {
            email: accountEmail,
            accountIdentifier: accountEmail,
            loginIdentifierType: 'email',
            visibleStep,
          },
        },
        deps.sendMessageRetry,
      );
    }

    async function submitLoginCode(tabId, code, visibleStep = 8) {
      const chromeApi = getChrome(deps);

      await sendMessageWithRetry(
        chromeApi,
        tabId,
        {
          type: 'FILL_CODE',
          step: visibleStep,
          source: 'background',
          payload: {
            code,
            purpose: 'login',
          },
        },
        deps.sendMessageRetry,
      );
    }

    async function confirmOAuthAndWaitCallback(tabId, options) {
      addLog('正在确认 OAuth 授权并等待回调。');

      if (typeof deps.confirmOAuthAndWaitCallback === 'function') {
        return deps.confirmOAuthAndWaitCallback(tabId, options);
      }

      throw new Error('OAuth 回调监听器尚未接入。');
    }

    return {
      openOAuthUrl,
      loginAndReachVerification,
      submitLoginCode,
      confirmOAuthAndWaitCallback,
    };
  }

  return {
    parseLocalhostCallback,
    validateCallbackState,
    createOAuthFlow,
  };
});
