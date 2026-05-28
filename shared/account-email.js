(function attachReloginAccountEmail(root) {
  function inferAccountEmail(account) {
    if (!account || typeof account !== 'object') {
      return '';
    }

    const candidates = [
      account.extra && account.extra.email,
      account.credentials && account.credentials.email,
      account.email,
      account.name,
    ];

    return String(candidates.find(Boolean) || '').trim();
  }

  root.ReloginAccountEmail = {
    inferAccountEmail,
  };
})(globalThis);
