(function attachReloginSub2Api(root, factory) {
  let modelsApi = root.ReloginSub2ApiModels;

  if (!modelsApi && typeof require === 'function') {
    modelsApi = require('../shared/sub2api-models.js');
  }

  const api = factory(modelsApi);

  root.ReloginSub2Api = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginSub2ApiApi(modelsApi) {
  const DEFAULT_REDIRECT_URI = 'http://localhost:1455/auth/callback';

  function normalizeSub2ApiUrl(value) {
    const input = value == null ? '' : String(value).trim();

    if (!input) {
      return '';
    }

    const withProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(input) ? input : `https://${input}`;
    const parsed = new URL(withProtocol);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('SUB2API 地址必须是有效的 http/https URL');
    }

    return parsed.origin;
  }

  function getFetchImpl(fetchImpl) {
    const impl = fetchImpl || (typeof fetch === 'function' ? fetch : null);

    if (!impl) {
      throw new Error('fetchImpl is required');
    }

    return impl;
  }

  function normalizeHeaders(headers = {}) {
    const normalized = { Accept: 'application/json', ...headers };

    if (!Object.keys(normalized).some((key) => key.toLowerCase() === 'content-type')) {
      normalized['Content-Type'] = 'application/json';
    }

    return normalized;
  }

  function getMessage(payload, fallback) {
    if (payload && typeof payload === 'object') {
      return payload.message || payload.detail || payload.error || fallback;
    }

    return fallback;
  }

  function hasValue(value) {
    return value !== undefined && value !== null && value !== '';
  }

  async function parseJsonResponse(response, path) {
    if (typeof response.text === 'function') {
      const text = await response.text();

      if (!text || !text.trim()) {
        return null;
      }

      try {
        return JSON.parse(text);
      } catch (error) {
        throw new Error(`SUB2API ${path} 响应不是 JSON`);
      }
    }

    if (typeof response.json !== 'function') {
      return null;
    }

    try {
      return await response.json();
    } catch (error) {
      throw new Error(`SUB2API ${path} 响应不是 JSON`);
    }
  }

  function isWrappedResponse(payload) {
    return payload && typeof payload === 'object' && !Array.isArray(payload) && Object.prototype.hasOwnProperty.call(payload, 'code');
  }

  function getSessionOrigin(session) {
    const origin = normalizeSub2ApiUrl(session && (session.origin || session.sub2apiUrl));

    if (!origin) {
      throw new Error('SUB2API 地址不能为空');
    }

    return origin;
  }

  function positiveInteger(value, label) {
    const numberValue = typeof value === 'number' ? value : Number(String(value).trim());

    if (!Number.isInteger(numberValue) || numberValue <= 0) {
      throw new Error(`${label} 必须是正整数`);
    }

    return numberValue;
  }

  function clampPageSize(value) {
    const numberValue = Number(value);

    if (!Number.isFinite(numberValue)) {
      return 20;
    }

    return Math.min(500, Math.max(20, Math.trunc(numberValue)));
  }

  function buildQueryPath(path, params) {
    const query = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        query.set(key, String(value));
      }
    });

    const queryString = query.toString();
    return queryString ? `${path}?${queryString}` : path;
  }

  function extractStateFromAuthUrl(authUrl) {
    if (!authUrl) {
      return '';
    }

    try {
      return new URL(authUrl).searchParams.get('state') || '';
    } catch (error) {
      return '';
    }
  }

  function createSub2ApiClient(deps = {}) {
    const fetchImpl = deps.fetchImpl;

    async function requestJson(origin, path, options = {}) {
      const baseOrigin = normalizeSub2ApiUrl(origin);

      if (!baseOrigin) {
        throw new Error('SUB2API 地址不能为空');
      }

      const method = options.method || 'GET';
      const headers = normalizeHeaders(options.headers);

      if (options.token) {
        headers.Authorization = `Bearer ${options.token}`;
      }

      const requestOptions = {
        method,
        headers,
      };

      if (Object.prototype.hasOwnProperty.call(options, 'body')) {
        requestOptions.body = JSON.stringify(options.body);
      }

      const response = await getFetchImpl(fetchImpl)(`${baseOrigin}${path}`, requestOptions);
      const payload = await parseJsonResponse(response, path);

      if (!response.ok) {
        throw new Error(getMessage(payload, `SUB2API HTTP ${response.status || '请求失败'}`));
      }

      if (isWrappedResponse(payload)) {
        if (payload.code === 0) {
          return payload.data;
        }

        throw new Error(getMessage(payload, 'SUB2API 请求失败'));
      }

      return payload;
    }

    async function login(settings = {}) {
      const origin = normalizeSub2ApiUrl(settings.sub2apiUrl || settings.origin || settings.url);
      const email = settings.sub2apiEmail == null ? '' : String(settings.sub2apiEmail).trim();
      const password = settings.sub2apiPassword == null ? '' : String(settings.sub2apiPassword);

      if (!origin) {
        throw new Error('SUB2API 地址不能为空');
      }

      if (!email) {
        throw new Error('SUB2API 管理员邮箱不能为空');
      }

      if (!password) {
        throw new Error('SUB2API 管理员密码不能为空');
      }

      const data = await requestJson(origin, '/api/v1/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      const token = data && (data.access_token || data.accessToken);

      if (!token) {
        throw new Error('SUB2API 登录响应缺少访问令牌');
      }

      return {
        origin,
        token,
        user: data && (data.user || data.admin || null),
      };
    }

    async function listErrorAccounts(session = {}) {
      const origin = getSessionOrigin(session);
      const page = positiveInteger(session.page || 1, 'page');
      const pageSize = clampPageSize(session.pageSize || session.page_size || 20);
      const path = buildQueryPath('/api/v1/admin/accounts', {
        page,
        page_size: pageSize,
        platform: 'openai',
        type: 'oauth',
        status: 'error',
      });
      const data = await requestJson(origin, path, { token: session.token });
      const rawAccounts = Array.isArray(data && data.data)
        ? data.data
        : Array.isArray(data && data.items)
          ? data.items
          : Array.isArray(data)
            ? data
            : [];

      return {
        accounts: rawAccounts.map(modelsApi.normalizeQueueItem),
        total: (data && (data.total || data.count)) || rawAccounts.length,
        page: (data && data.page) || page,
        pageSize: (data && (data.pageSize || data.page_size)) || pageSize,
      };
    }

    async function getAccount(session = {}, accountId) {
      const origin = getSessionOrigin(session);
      const id = positiveInteger(accountId, 'accountId');
      const data = await requestJson(origin, `/api/v1/admin/accounts/${id}`, { token: session.token });

      return modelsApi.normalizeQueueItem(data);
    }

    async function generateOpenAiAuthUrl(session = {}, options = {}) {
      const origin = getSessionOrigin(session);
      const body = {
        redirect_uri: options.redirectUri || options.redirect_uri || DEFAULT_REDIRECT_URI,
      };

      if (hasValue(options.proxyId) || hasValue(options.proxy_id)) {
        body.proxy_id = hasValue(options.proxyId) ? options.proxyId : options.proxy_id;
      }

      const data = await requestJson(origin, '/api/v1/admin/openai/generate-auth-url', {
        method: 'POST',
        token: session.token,
        body,
      });
      const oauthUrl = data && (data.auth_url || data.authUrl);
      const sub2apiSessionId = data && (data.session_id || data.sessionId);
      const sub2apiOAuthState = (data && data.state) || extractStateFromAuthUrl(oauthUrl);

      if (!oauthUrl) {
        throw new Error('SUB2API OAuth 授权响应缺少 auth_url');
      }

      if (!sub2apiSessionId) {
        throw new Error('SUB2API OAuth 授权响应缺少 session_id');
      }

      if (!sub2apiOAuthState) {
        throw new Error('SUB2API OAuth 授权响应缺少 state');
      }

      return {
        oauthUrl,
        sub2apiSessionId,
        sub2apiOAuthState,
      };
    }

    async function exchangeCode(session = {}, input = {}) {
      const origin = getSessionOrigin(session);
      const body = {
        session_id: input.sessionId || input.session_id,
        code: input.code,
        state: input.state,
      };

      if (hasValue(input.proxyId) || hasValue(input.proxy_id)) {
        body.proxy_id = hasValue(input.proxyId) ? input.proxyId : input.proxy_id;
      }

      return (await requestJson(origin, '/api/v1/admin/openai/exchange-code', {
        method: 'POST',
        token: session.token,
        body,
      })) || {};
    }

    async function applyOAuthCredentials(input = {}) {
      const session = input.session || input;
      const origin = getSessionOrigin(session);
      const accountId = positiveInteger(input.accountId || input.account_id, 'accountId');
      const credentials = input.credentials;

      if (!credentials || typeof credentials !== 'object' || Array.isArray(credentials)) {
        throw new Error('OAuth credentials 必须是对象');
      }

      if (typeof credentials.access_token !== 'string' || !credentials.access_token.trim()) {
        throw new Error('OAuth credentials 缺少有效的 access_token');
      }

      const body = {
        type: 'oauth',
        credentials,
      };

      if (Object.prototype.hasOwnProperty.call(input, 'extra')) {
        body.extra = input.extra;
      }

      return requestJson(origin, `/api/v1/admin/accounts/${accountId}/apply-oauth-credentials`, {
        method: 'POST',
        token: session.token || input.token,
        body,
      });
    }

    return {
      login,
      listErrorAccounts,
      getAccount,
      generateOpenAiAuthUrl,
      exchangeCode,
      applyOAuthCredentials,
      normalizeSub2ApiUrl,
      requestJson,
    };
  }

  return {
    createSub2ApiClient,
    extractStateFromAuthUrl,
    normalizeSub2ApiUrl,
  };
});
