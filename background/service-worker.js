importScripts(
  '../shared/settings-schema.js',
  '../shared/account-email.js',
  '../shared/records.js',
  '../shared/errors.js',
  '../shared/sub2api-models.js',
  './sub2api-api.js',
  './oauth-flow.js',
  './qq-verification-flow.js',
  './relogin-runner.js'
);

const root = self;
const settingsApi = root.ReloginSettingsSchema.createSettingsSchema();
const sub2api = root.ReloginSub2Api.createSub2ApiClient({ fetchImpl: fetch.bind(self) });
const runner = root.ReloginRunner.createReloginRunner({
  chrome,
  settingsApi,
  sub2api,
  oauthFlowFactory: root.ReloginOAuthFlow.createOAuthFlow,
  qqVerificationFactory: root.ReloginQQVerificationFlow.createQQVerificationFlow,
  recordsApi: root.ReloginRecords,
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  runner.handleMessage(message, sender)
    .then((result) => sendResponse({ ok: true, ...(result || {}) }))
    .catch((error) => sendResponse({
      ok: false,
      error: error && error.message ? error.message : String(error),
    }));
  return true;
});
