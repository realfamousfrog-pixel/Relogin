(function attachReloginRecords(root) {
  function createRecord(input = {}) {
    return {
      createdAt: new Date().toISOString(),
      ...input,
    };
  }

  root.ReloginRecords = {
    createRecord,
  };
})(globalThis);
