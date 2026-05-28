(function attachReloginOAuthFlow(root) {
  function createOAuthFlow(options = {}) {
    return {
      options,
    };
  }

  root.ReloginOAuthFlow = {
    createOAuthFlow,
  };
})(globalThis);
