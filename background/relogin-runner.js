(function attachReloginRunner(root) {
  const SETTINGS_KEY = 'relogin.settings';

  function promisifyChromeCall(register) {
    return new Promise((resolve, reject) => {
      register((result) => {
        const lastError = root.chrome && root.chrome.runtime && root.chrome.runtime.lastError;
        if (lastError) {
          reject(new Error(lastError.message));
          return;
        }
        resolve(result);
      });
    });
  }

  function createReloginRunner({ chrome, settingsApi } = {}) {
    if (!chrome || !chrome.storage || !chrome.storage.local) {
      throw new Error('chrome.storage.local is required');
    }

    const schema = settingsApi || root.ReloginSettingsSchema.createSettingsSchema();

    async function getSettings() {
      const stored = await promisifyChromeCall((done) => chrome.storage.local.get(SETTINGS_KEY, done));
      return schema.normalizeSettings(stored && stored[SETTINGS_KEY]);
    }

    async function saveSettings(input) {
      const validation = schema.validateSettings(input);
      if (!validation.ok) {
        return {
          settings: validation.settings,
          validation,
        };
      }

      await promisifyChromeCall((done) => chrome.storage.local.set({ [SETTINGS_KEY]: validation.settings }, done));
      return {
        settings: validation.settings,
        validation,
      };
    }

    async function openQQMail() {
      if (chrome.tabs && chrome.tabs.create) {
        await promisifyChromeCall((done) => chrome.tabs.create({ url: 'https://mail.qq.com/' }, done));
      }
      return {};
    }

    async function handleMessage(message) {
      const type = message && message.type;
      const payload = (message && message.payload) || {};

      if (type === 'GET_SETTINGS') {
        return { settings: await getSettings() };
      }

      if (type === 'SAVE_SETTINGS') {
        return saveSettings(payload);
      }

      if (type === 'OPEN_QQ_MAIL') {
        return openQQMail();
      }

      return {};
    }

    return {
      handleMessage,
    };
  }

  root.ReloginRunner = {
    createReloginRunner,
  };
})(globalThis);
