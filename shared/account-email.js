(function attachReloginAccountEmail(root, factory) {
  const api = factory();

  root.ReloginAccountEmail = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginAccountEmailApi() {
  const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;

  function normalizeEmail(value) {
    if (value == null) {
      return '';
    }

    const match = String(value).match(EMAIL_PATTERN);
    return match ? match[0].toLowerCase() : '';
  }

  function inferAccountEmail(account) {
    if (!account || typeof account !== 'object') {
      return { email: '', source: '' };
    }

    const candidates = [
      { value: account.extra && account.extra.email, source: 'extra.email' },
      { value: account.credentials && account.credentials.email, source: 'credentials.email' },
      { value: account.name, source: 'name' },
      { value: account.email, source: 'email' },
    ];

    for (const candidate of candidates) {
      const email = normalizeEmail(candidate.value);

      if (email) {
        return { email, source: candidate.source };
      }
    }

    return { email: '', source: '' };
  }

  return {
    inferAccountEmail,
    normalizeEmail,
  };
});
