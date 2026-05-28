(function attachReloginSettingsSchema(root) {
  const DEFAULT_SETTINGS = Object.freeze({
    sub2apiUrl: '',
    sub2apiEmail: '',
    sub2apiPassword: '',
    sub2apiDefaultProxyName: '',
  });

  function normalizeSettings(input) {
    const source = input && typeof input === 'object' ? input : {};

    return {
      sub2apiUrl: String(source.sub2apiUrl || '').trim(),
      sub2apiEmail: String(source.sub2apiEmail || '').trim(),
      sub2apiPassword: String(source.sub2apiPassword || ''),
      sub2apiDefaultProxyName: String(source.sub2apiDefaultProxyName || '').trim(),
    };
  }

  function validateSettings(input) {
    const settings = normalizeSettings(input);
    const errors = [];

    if (settings.sub2apiUrl) {
      try {
        const url = new URL(settings.sub2apiUrl);
        if (!['http:', 'https:'].includes(url.protocol)) {
          errors.push({ field: 'sub2apiUrl', message: 'SUB2API 地址必须使用 http 或 https' });
        }
      } catch (_error) {
        errors.push({ field: 'sub2apiUrl', message: 'SUB2API 地址格式无效' });
      }
    }

    return {
      ok: errors.length === 0,
      errors,
      settings,
    };
  }

  function createSettingsSchema() {
    return {
      defaults: { ...DEFAULT_SETTINGS },
      normalizeSettings,
      validateSettings,
    };
  }

  root.ReloginSettingsSchema = {
    DEFAULT_SETTINGS,
    createSettingsSchema,
    normalizeSettings,
    validateSettings,
  };
})(globalThis);
