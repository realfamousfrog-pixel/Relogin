(function attachReloginQQVerificationFlow(root, factory) {
  const api = factory(root);

  root.ReloginQQVerificationFlow = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginQQVerificationFlowApi(root) {
  const QQ_MAIL_URL = 'https://mail.qq.com/';
  const QQ_MAIL_CONTENT_SCRIPT_FILES = [
    'content/activation-utils.js',
    'content/utils.js',
    'content/qq-mail.js',
  ];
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
    const sendOptions = options.sendOptions;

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
        const callback = (response) => {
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
        };

        if (sendOptions) {
          chromeApi.tabs.sendMessage(tabId, message, sendOptions, callback);
        } else {
          chromeApi.tabs.sendMessage(tabId, message, callback);
        }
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

  function hasValue(value) {
    return value !== undefined && value !== null && value !== '';
  }

  function parseUrlSafely(rawUrl) {
    if (!rawUrl) {
      return null;
    }

    try {
      return new URL(rawUrl);
    } catch (_error) {
      return null;
    }
  }

  function isQQMailUrl(rawUrl) {
    const parsed = parseUrlSafely(rawUrl);

    return Boolean(parsed && ['mail.qq.com', 'wx.mail.qq.com'].includes(parsed.hostname));
  }

  function sortCandidateTabs(tabs = []) {
    return [...tabs].sort((left, right) => {
      if (Boolean(left.active) !== Boolean(right.active)) {
        return left.active ? -1 : 1;
      }

      return Number(right.id || 0) - Number(left.id || 0);
    });
  }

  async function getTabById(chromeApi, tabId) {
    if (!hasValue(tabId) || !chromeApi.tabs || typeof chromeApi.tabs.get !== 'function') {
      return null;
    }

    try {
      return await createChromePromise(chromeApi, (done) => chromeApi.tabs.get(tabId, done));
    } catch (_error) {
      return null;
    }
  }

  async function queryQQMailTabs(chromeApi) {
    if (!chromeApi.tabs || typeof chromeApi.tabs.query !== 'function') {
      return [];
    }

    try {
      const tabs = await createChromePromise(chromeApi, (done) => chromeApi.tabs.query({
        url: ['https://mail.qq.com/*', 'https://wx.mail.qq.com/*'],
      }, done));

      return Array.isArray(tabs) ? tabs.filter((tab) => isQQMailUrl(tab && tab.url)) : [];
    } catch (_error) {
      try {
        const tabs = await createChromePromise(chromeApi, (done) => chromeApi.tabs.query({}, done));

        return Array.isArray(tabs) ? tabs.filter((tab) => isQQMailUrl(tab && tab.url)) : [];
      } catch (_queryError) {
        return [];
      }
    }
  }

  async function resolveQQMailTabId(chromeApi, preferredTabId, addLog) {
    const preferredTab = await getTabById(chromeApi, preferredTabId);
    if (preferredTab && isQQMailUrl(preferredTab.url)) {
      return preferredTab.id;
    }

    const candidates = sortCandidateTabs(await queryQQMailTabs(chromeApi));
    const matchedTab = candidates[0] || null;

    if (matchedTab && matchedTab.id !== preferredTabId) {
      addLog(`已自动定位 QQ 邮箱标签页：${matchedTab.url || `tab:${matchedTab.id}`}`);
    }

    return matchedTab ? matchedTab.id : null;
  }

  async function injectQQMailContentScripts(chromeApi, tabId) {
    if (!hasValue(tabId) || !chromeApi.scripting || typeof chromeApi.scripting.executeScript !== 'function') {
      return false;
    }

    await createChromePromise(chromeApi, (done) => chromeApi.scripting.executeScript({
      target: {
        tabId,
        allFrames: true,
      },
      files: QQ_MAIL_CONTENT_SCRIPT_FILES,
    }, done));

    return true;
  }

  function createQQVerificationFlow(deps = {}) {
    const addLog = typeof deps.addLog === 'function' ? deps.addLog : function noop() {};

    async function openQQMail() {
      const chromeApi = getChrome(deps);
      const tab = await createChromePromise(chromeApi, (done) => chromeApi.tabs.create({ url: QQ_MAIL_URL, active: true }, done));

      return tab && tab.id;
    }

    async function pollLoginCode(tabId, options = {}) {
      const chromeApi = getChrome(deps);
      const resolvedTabId = await resolveQQMailTabId(chromeApi, tabId, addLog);

      if (!hasValue(resolvedTabId)) {
        throw new Error('QQ 邮箱未打开，请先打开并登录 QQ 邮箱。');
      }

      const visibleStep = options.visibleStep || options.step || 4;
      const maxAttempts = options.maxAttempts || 20;
      const intervalMs = options.intervalMs || 3000;
      const responseTimeoutMs = options.responseTimeoutMs || maxAttempts * intervalMs + 10000;
      const excludeCodes = Array.isArray(options.excludeCodes) ? options.excludeCodes : [];
      const messageOptions = {
        ...(deps.sendMessageRetry || {}),
        responseTimeoutMs,
        sendOptions: { frameId: 0 },
      };

      addLog('正在从 QQ 邮箱轮询 OpenAI 登录验证码。');

      const mailMessage = {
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
      };
      let response;

      try {
        response = await sendMessageWithRetry(
          chromeApi,
          resolvedTabId,
          mailMessage,
          messageOptions,
        );
      } catch (error) {
        if (!isMissingListenerError(error)) {
          throw error;
        }

        addLog('已定位到 QQ 邮箱标签页，但页面尚未注入扩展脚本，正在补注入后重试。');
        const injected = await injectQQMailContentScripts(chromeApi, resolvedTabId);
        if (!injected) {
          throw error;
        }
        await sleep(300);
        response = await sendMessageWithRetry(
          chromeApi,
          resolvedTabId,
          mailMessage,
          messageOptions,
        );
      }

      if (response && response.ok === false && response.reason === 'wrong-frame') {
        throw new Error('QQ 邮箱验证码轮询发送到了错误 frame，应指定顶层 frameId: 0。');
      }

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
