(function attachReloginOAuthFlow(root, factory) {
  const api = factory(root);

  root.ReloginOAuthFlow = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginOAuthFlowApi(root) {
  const CALLBACK_PATH = '/auth/callback';
  const OAUTH_CONTENT_SCRIPT_FILES = [
    'content/activation-utils.js',
    'content/utils.js',
    'content/operation-delay.js',
    'content/auth-page-recovery.js',
    'content/signup-page.js',
  ];
  const DEFAULT_SEND_TIMEOUT_MS = 8000;
  const DEFAULT_RETRY_INTERVAL_MS = 150;
  const DEFAULT_CALLBACK_TIMEOUT_MS = 240000;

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

    return /Receiving end does not exist|Could not establish connection|No listener|message channel(?:\s+is)?\s+closed|back\/forward cache/i.test(message);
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

  function addEventListener(event, listener) {
    if (event && typeof event.addListener === 'function') {
      event.addListener(listener);
    }
  }

  function removeEventListener(event, listener) {
    if (event && typeof event.removeListener === 'function') {
      event.removeListener(listener);
    }
  }

  function createCallbackWaiter(chromeApi, tabId, options = {}) {
    const timeoutMs = Math.max(1, Number(options.timeoutMs) || DEFAULT_CALLBACK_TIMEOUT_MS);
    const expectedState = options.expectedState || '';
    let settled = false;
    let timer = null;

    let cleanup = function noop() {};

    const promise = new Promise((resolve, reject) => {
      function finish(callback, value) {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        callback(value);
      }

      function inspectUrl(rawUrl) {
        if (!rawUrl) {
          return;
        }

        let parsed;
        try {
          parsed = new URL(rawUrl);
        } catch (_error) {
          return;
        }

        if (!['localhost', '127.0.0.1'].includes(parsed.hostname) || parsed.pathname !== CALLBACK_PATH) {
          return;
        }

        try {
          const callback = validateCallbackState(parseLocalhostCallback(rawUrl), expectedState);
          finish(resolve, callback);
        } catch (error) {
          finish(reject, error);
        }
      }

      const onBeforeNavigate = (details = {}) => {
        if (details.tabId === tabId) {
          inspectUrl(details.url);
        }
      };
      const onCommitted = (details = {}) => {
        if (details.tabId === tabId) {
          inspectUrl(details.url);
        }
      };
      const onUpdated = (updatedTabId, changeInfo = {}, tab = {}) => {
        if (updatedTabId === tabId) {
          inspectUrl(changeInfo.url || tab.url);
        }
      };

      cleanup = () => {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        removeEventListener(chromeApi.webNavigation && chromeApi.webNavigation.onBeforeNavigate, onBeforeNavigate);
        removeEventListener(chromeApi.webNavigation && chromeApi.webNavigation.onCommitted, onCommitted);
        removeEventListener(chromeApi.tabs && chromeApi.tabs.onUpdated, onUpdated);
      };

      addEventListener(chromeApi.webNavigation && chromeApi.webNavigation.onBeforeNavigate, onBeforeNavigate);
      addEventListener(chromeApi.webNavigation && chromeApi.webNavigation.onCommitted, onCommitted);
      addEventListener(chromeApi.tabs && chromeApi.tabs.onUpdated, onUpdated);

      timer = setTimeout(() => {
        finish(reject, new Error(`${Math.round(timeoutMs / 1000)} 秒内未捕获到 localhost OAuth 回调。`));
      }, timeoutMs);
    });

    return { promise, cleanup: () => cleanup() };
  }

  function normalizeRect(rect = {}) {
    const left = Number(rect.left ?? rect.x);
    const top = Number(rect.top ?? rect.y);
    const width = Number(rect.width);
    const height = Number(rect.height);

    if (![left, top, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
      return null;
    }

    return {
      x: left + width / 2,
      y: top + height / 2,
    };
  }

  async function debuggerCall(chromeApi, method, ...args) {
    return new Promise((resolve, reject) => {
      try {
        chromeApi.debugger[method](...args, (result) => {
          const lastError = createErrorFromLastError(getLastError(chromeApi));

          if (lastError) {
            reject(lastError);
            return;
          }

          resolve(result);
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  async function clickWithDebugger(chromeApi, tabId, rect) {
    if (!chromeApi.debugger || typeof chromeApi.debugger.attach !== 'function' || typeof chromeApi.debugger.sendCommand !== 'function') {
      throw new Error('chrome.debugger 不可用。');
    }

    const point = normalizeRect(rect);
    if (!point) {
      throw new Error('OAuth 同意按钮坐标无效。');
    }

    const target = { tabId };
    let attached = false;

    try {
      await debuggerCall(chromeApi, 'attach', target, '1.3');
      attached = true;
      await debuggerCall(chromeApi, 'sendCommand', target, 'Input.dispatchMouseEvent', {
        type: 'mousePressed',
        x: point.x,
        y: point.y,
        button: 'left',
        clickCount: 1,
      });
      await debuggerCall(chromeApi, 'sendCommand', target, 'Input.dispatchMouseEvent', {
        type: 'mouseReleased',
        x: point.x,
        y: point.y,
        button: 'left',
        clickCount: 1,
      });
    } finally {
      if (attached && typeof chromeApi.debugger.detach === 'function') {
        await debuggerCall(chromeApi, 'detach', target).catch(() => {});
      }
    }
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

  async function injectOAuthContentScripts(chromeApi, tabId) {
    if (!chromeApi.scripting || typeof chromeApi.scripting.executeScript !== 'function') {
      return false;
    }

    await createChromePromise(chromeApi, (done) => chromeApi.scripting.executeScript({
      target: { tabId },
      files: OAUTH_CONTENT_SCRIPT_FILES,
    }, done));

    return true;
  }

  function createOAuthFlow(deps = {}) {
    const addLog = typeof deps.addLog === 'function' ? deps.addLog : function noop() {};
    const getSendMessageRetryOptions = (options = {}) => ({
      ...(deps.sendMessageRetry || {}),
      ...options,
    });
    const sendMessageWithBootstrap = async (chromeApi, tabId, message, options = {}, bootstrapLog) => {
      try {
        return await sendMessageWithRetry(chromeApi, tabId, message, options);
      } catch (error) {
        if (!isMissingListenerError(error)) {
          throw error;
        }

        if (bootstrapLog) {
          addLog(bootstrapLog);
        }

        const injected = await injectOAuthContentScripts(chromeApi, tabId);
        if (!injected) {
          throw error;
        }

        await sleep(300);
        return sendMessageWithRetry(chromeApi, tabId, message, options);
      }
    };

    async function openOAuthUrl(oauthUrl) {
      const chromeApi = getChrome(deps);
      const tab = await createChromePromise(chromeApi, (done) => chromeApi.tabs.create({ url: oauthUrl, active: true }, done));

      return tab && tab.id;
    }

    async function loginAndReachVerification(tabId, accountEmail, visibleStep = 7, options = {}) {
      const chromeApi = getChrome(deps);

      addLog('正在提交 OpenAI 登录邮箱。');

      await sendMessageWithBootstrap(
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
        getSendMessageRetryOptions(options),
        'OpenAI 页面消息通道已失效，正在补注入扩展脚本后重试登录步骤。',
      );
    }

    async function submitLoginCode(tabId, code, visibleStep = 8, options = {}) {
      const chromeApi = getChrome(deps);

      await sendMessageWithBootstrap(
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
        getSendMessageRetryOptions(options),
        'OpenAI 页面消息通道已失效，正在补注入扩展脚本后重试验证码填写步骤。',
      );
    }

    async function triggerOAuthContinue(tabId, options = {}) {
      const chromeApi = getChrome(deps);
      const visibleStep = options.visibleStep || 9;
      const retryOptions = {
        ...getSendMessageRetryOptions(),
        timeoutMs: options.contentTimeoutMs || deps.sendMessageRetry?.timeoutMs || DEFAULT_SEND_TIMEOUT_MS,
        responseTimeoutMs: options.contentResponseTimeoutMs || deps.sendMessageRetry?.responseTimeoutMs || DEFAULT_SEND_TIMEOUT_MS,
      };
      const locate = await sendMessageWithBootstrap(
        chromeApi,
        tabId,
        {
          type: 'STEP8_FIND_AND_CLICK',
          source: 'background',
          payload: { visibleStep },
        },
        retryOptions,
        'OpenAI 授权页消息通道已失效，正在补注入扩展脚本后重试授权确认步骤。',
      );

      try {
        await clickWithDebugger(chromeApi, tabId, locate && locate.rect);
        return { strategy: 'debugger', locate };
      } catch (error) {
        addLog(`调试器点击 OAuth 同意按钮失败，改用页面提交：${error.message || error}`);
        const fallback = await sendMessageWithBootstrap(
          chromeApi,
          tabId,
          {
            type: 'STEP8_TRIGGER_CONTINUE',
            source: 'background',
            payload: {
              visibleStep,
              strategy: 'requestSubmit',
            },
          },
          retryOptions,
          'OpenAI 授权页消息通道已失效，正在补注入扩展脚本后重试页面提交。',
        );

        return { strategy: 'requestSubmit', locate, fallback };
      }
    }

    async function confirmOAuthAndWaitCallback(tabId, options = {}) {
      addLog('正在确认 OAuth 授权并等待回调。');

      if (typeof deps.confirmOAuthAndWaitCallback === 'function') {
        return deps.confirmOAuthAndWaitCallback(tabId, options);
      }

      const chromeApi = getChrome(deps);
      const waiter = createCallbackWaiter(chromeApi, tabId, {
        expectedState: options.expectedState,
        timeoutMs: options.timeoutMs || deps.callbackTimeoutMs || DEFAULT_CALLBACK_TIMEOUT_MS,
      });

      try {
        await triggerOAuthContinue(tabId, options);
        return await waiter.promise;
      } catch (error) {
        waiter.cleanup();
        throw error;
      }
    }

    return {
      openOAuthUrl,
      loginAndReachVerification,
      submitLoginCode,
      confirmOAuthAndWaitCallback,
      triggerOAuthContinue,
    };
  }

  return {
    parseLocalhostCallback,
    validateCallbackState,
    createOAuthFlow,
  };
});
