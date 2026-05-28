(function attachReloginSub2Api(root) {
  function createSub2ApiClient(options = {}) {
    return {
      options,
    };
  }

  root.ReloginSub2Api = {
    createSub2ApiClient,
  };
})(globalThis);
