(function attachReloginErrors(root, factory) {
  const api = factory();

  root.ReloginErrors = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginErrorsApi() {
  const GLOBAL_CONFIG_CODES = new Set([
    'sub2api_url_required',
    'sub2api_email_required',
    'sub2api_password_required',
    'qq_mail_not_logged_in',
    'qq_email_not_logged_in',
    'missing_sub2api_config',
  ]);

  function stringifyObject(value) {
    try {
      return JSON.stringify(value);
    } catch (_error) {
      return String(value);
    }
  }

  function normalizeError(error) {
    if (error == null) {
      return { code: '', message: '' };
    }

    if (typeof error === 'string') {
      return { code: '', message: error };
    }

    if (typeof error === 'object') {
      const code = error.code || error.name || '';
      const message = error.message || error.error || stringifyObject(error);

      return {
        code: code == null ? '' : String(code),
        message: message == null ? '' : String(message),
      };
    }

    return { code: '', message: String(error) };
  }

  function isGlobalConfigError(error) {
    const normalized = normalizeError(error);
    const code = normalized.code.toLowerCase();
    const message = normalized.message.toLowerCase();
    const text = `${code} ${message}`;

    if (GLOBAL_CONFIG_CODES.has(code)) {
      return true;
    }

    if (text.includes('qq') && (text.includes('邮箱') || text.includes('mail')) && text.includes('未登录')) {
      return true;
    }

    if (text.includes('qq') && (text.includes('mail') || text.includes('email')) && text.includes('not logged')) {
      return true;
    }

    if (text.includes('请填写 sub2api') || text.includes('缺少 sub2api')) {
      return true;
    }

    if (text.includes('sub2api')) {
      const hasConfigTarget = [
        '地址',
        'url',
        '管理员邮箱',
        'email',
        '邮箱',
        '管理员密码',
        'password',
        '密码',
      ].some((keyword) => text.includes(keyword));

      const hasConfigState = [
        'required',
        'missing',
        '缺少',
        '请填写',
        '未配置',
        '不能为空',
      ].some((keyword) => text.includes(keyword));

      return hasConfigTarget && hasConfigState;
    }

    return false;
  }

  function toErrorMessage(error) {
    return normalizeError(error).message;
  }

  return {
    isGlobalConfigError,
    normalizeError,
    toErrorMessage,
  };
});
