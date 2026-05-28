(function attachReloginQQVerificationFlow(root, factory) {
  const api = factory(root);

  root.ReloginQQVerificationFlow = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginQQVerificationFlowApi(root) {
  const QQ_MAIL_URL = 'https://mail.qq.com/';
  const DEFAULT_SEND_TIMEOUT_MS = 8000;
  const DEFAULT_RETRY_INTERVAL_MS = 150;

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

  function sendMessageOnce(chromeApi, tabId, message) {
    return new Promise((resolve, reject) => {
      try {
        chromeApi.tabs.sendMessage(tabId, message, (response) => {
          const lastError = createErrorFromLastError(getLastError(chromeApi));

          if (lastError) {
            reject(lastError);
            return;
          }

          if (response && response.error) {
            reject(new Error(response.error));
            return;
          }

          resolve(response);
        });
      } catch (error) {
        reject(error);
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
        return await sendMessageOnce(chromeApi, tabId, message);
      } catch (error) {
        if (!isMissingListenerError(error)) {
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

  function hasValue(value) {
    return value !== undefined && value !== null && value !== '';
  }

  function createQQVerificationFlow(deps = {}) {
    const addLog = typeof deps.addLog === 'function' ? deps.addLog : function noop() {};

    async function openQQMail() {
      const chromeApi = getChrome(deps);
      const tab = await createChromePromise(chromeApi, (done) => chromeApi.tabs.create({ url: QQ_MAIL_URL, active: true }, done));

      return tab && tab.id;
    }

    async function pollLoginCode(tabId, options = {}) {
      if (!hasValue(tabId)) {
        throw new Error('QQ 邮箱未打开，请先打开并登录 QQ 邮箱。');
      }

      const chromeApi = getChrome(deps);
      const visibleStep = options.visibleStep || options.step || 4;
      const maxAttempts = options.maxAttempts || 20;
      const intervalMs = options.intervalMs || 3000;
      const excludeCodes = Array.isArray(options.excludeCodes) ? options.excludeCodes : [];

      addLog('正在从 QQ 邮箱轮询 OpenAI 登录验证码。');

      const response = await sendMessageWithRetry(
        chromeApi,
        tabId,
        {
          type: 'POLL_EMAIL',
          step: visibleStep,
          payload: {
            senderFilters: ['openai', 'noreply'],
            subjectFilters: ['verification', 'login code', '验证码'],
            codePatterns: [
              { source: '\\b\\d{6}\\b' },
              { source: '验证码[^\\d]*(\\d{6})', flags: 'i' },
              { source: 'verification code[^\\d]*(\\d{6})', flags: 'i' },
              { source: 'login code[^\\d]*(\\d{6})', flags: 'i' },
            ],
            maxAttempts,
            intervalMs,
            excludeCodes,
          },
        },
        deps.sendMessageRetry,
      );

      if (!response || !response.code) {
        throw new Error('QQ 邮箱未返回验证码。');
      }

      return response.code;
    }

    return {
      openQQMail,
      pollLoginCode,
    };
  }

  return {
    createQQVerificationFlow,
  };
});
