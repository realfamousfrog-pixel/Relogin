const test = require('node:test');
const assert = require('node:assert/strict');

const { parseLocalhostCallback, validateCallbackState, createOAuthFlow } = require('../../background/oauth-flow.js');
const { createQQVerificationFlow } = require('../../background/qq-verification-flow.js');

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

test('submitLoginCode sends FILL_CODE login payload instead of fetch-login-code node', async () => {
  let sentMessage;
  const chrome = {
    runtime: {},
    tabs: {
      sendMessage(tabId, message, callback) {
        assert.equal(tabId, 123);
        sentMessage = message;
        callback({ ok: true });
      },
    },
  };
  const flow = createOAuthFlow({ chrome });

  await flow.submitLoginCode(123, '123456');

  assert.deepEqual(sentMessage, {
    type: 'FILL_CODE',
    step: 8,
    source: 'background',
    payload: {
      code: '123456',
      purpose: 'login',
    },
  });
  assert.notEqual(sentMessage.nodeId, 'fetch-login-code');
});

test('loginAndReachVerification defaults visibleStep to 7', async () => {
  let sentMessage;
  const chrome = {
    runtime: {},
    tabs: {
      sendMessage(tabId, message, callback) {
        sentMessage = message;
        callback({ ok: true });
      },
    },
  };
  const flow = createOAuthFlow({ chrome });

  await flow.loginAndReachVerification(123, 'user@example.com');

  assert.equal(sentMessage.type, 'EXECUTE_NODE');
  assert.equal(sentMessage.nodeId, 'oauth-login');
  assert.equal(sentMessage.payload.visibleStep, 7);
});

test('QQ pollLoginCode sends POLL_EMAIL to top frame and returns code', async () => {
  let sentMessage;
  let sentOptions;
  const chrome = {
    runtime: {},
    tabs: {
      sendMessage(tabId, message, options, callback) {
        assert.equal(tabId, 456);
        sentMessage = message;
        sentOptions = options;
        callback({ ok: true, code: '654321' });
      },
    },
  };
  const flow = createQQVerificationFlow({ chrome });

  const code = await flow.pollLoginCode(456, { maxAttempts: 2, intervalMs: 5 });

  assert.equal(code, '654321');
  assert.equal(sentMessage.type, 'POLL_EMAIL');
  assert.deepEqual(sentOptions, { frameId: 0 });
});

test('sendMessage response timeout rejects when listener never responds', async () => {
  const chrome = {
    runtime: {},
    tabs: {
      sendMessage() {},
    },
  };
  const flow = createOAuthFlow({
    chrome,
    sendMessageRetry: {
      timeoutMs: 5,
      retryIntervalMs: 1,
      responseTimeoutMs: 1,
    },
  });

  await assert.rejects(
    () => flow.submitLoginCode(123, '123456'),
    /内容脚本未及时响应|内容脚本响应超时/,
  );
});

function createEvent() {
  const listeners = new Set();
  return {
    addListener(listener) {
      listeners.add(listener);
    },
    removeListener(listener) {
      listeners.delete(listener);
    },
    emit(...args) {
      for (const listener of Array.from(listeners)) {
        listener(...args);
      }
    },
    get size() {
      return listeners.size;
    },
  };
}

test('default confirmOAuthAndWaitCallback clicks consent and resolves localhost callback', async () => {
  const onBeforeNavigate = createEvent();
  const onCommitted = createEvent();
  const onUpdated = createEvent();
  const debuggerCalls = [];
  const sentMessages = [];
  const chrome = {
    runtime: {},
    webNavigation: {
      onBeforeNavigate,
      onCommitted,
    },
    tabs: {
      onUpdated,
      sendMessage(tabId, message, callback) {
        sentMessages.push(message.type);
        assert.equal(tabId, 321);
        callback({
          ok: true,
          rect: {
            left: 10,
            top: 20,
            width: 100,
            height: 40,
          },
        });
        onUpdated.emit(tabId, { url: 'https://auth.openai.com/oauth/authorize' }, {
          url: 'https://auth.openai.com/oauth/authorize',
        });
        setTimeout(() => {
          onBeforeNavigate.emit({
            tabId,
            url: 'http://localhost:1455/auth/callback?code=c&state=st',
          });
        }, 0);
      },
    },
    debugger: {
      attach(target, version, callback) {
        debuggerCalls.push(['attach', target, version]);
        callback();
      },
      sendCommand(target, command, params, callback) {
        debuggerCalls.push(['sendCommand', target, command, params.type]);
        callback();
      },
      detach(target, callback) {
        debuggerCalls.push(['detach', target]);
        callback();
      },
    },
  };
  const flow = createOAuthFlow({ chrome });

  const callback = await flow.confirmOAuthAndWaitCallback(321, {
    expectedState: 'st',
    timeoutMs: 50,
  });

  assert.equal(callback.code, 'c');
  assert.equal(callback.state, 'st');
  assert.deepEqual(sentMessages, ['STEP8_FIND_AND_CLICK']);
  assert.equal(debuggerCalls[0][0], 'attach');
  assert.equal(debuggerCalls.some((call) => call[2] === 'Input.dispatchMouseEvent'), true);
  assert.equal(onBeforeNavigate.size, 0);
  assert.equal(onCommitted.size, 0);
  assert.equal(onUpdated.size, 0);
});

test('default confirmOAuthAndWaitCallback rejects mismatched callback state', async () => {
  const onBeforeNavigate = createEvent();
  const chrome = {
    runtime: {},
    webNavigation: {
      onBeforeNavigate,
      onCommitted: createEvent(),
    },
    tabs: {
      onUpdated: createEvent(),
      sendMessage(tabId, _message, callback) {
        callback({ ok: true, rect: { left: 1, top: 1, width: 2, height: 2 } });
        setTimeout(() => {
          onBeforeNavigate.emit({
            tabId,
            url: 'http://localhost:1455/auth/callback?code=c&state=actual',
          });
        }, 0);
      },
    },
    debugger: {
      attach(_target, _version, callback) { callback(); },
      sendCommand(_target, _command, _params, callback) { callback(); },
      detach(_target, callback) { callback(); },
    },
  };
  const flow = createOAuthFlow({ chrome });

  await assert.rejects(
    () => flow.confirmOAuthAndWaitCallback(1, { expectedState: 'expected', timeoutMs: 50 }),
    /state 与当前授权会话不一致/,
  );
});
