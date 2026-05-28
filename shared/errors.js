(function attachReloginErrors(root) {
  function toErrorMessage(error) {
    if (!error) {
      return '';
    }

    return error.message ? String(error.message) : String(error);
  }

  root.ReloginErrors = {
    toErrorMessage,
  };
})(globalThis);
