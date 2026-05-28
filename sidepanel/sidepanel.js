(function attachReloginSidepanel() {
  const state = {
    settings: null,
    accounts: [],
    logs: [],
    records: [],
  };

  function $(id) {
    return document.getElementById(id);
  }

  function send(type, payload = {}) {
    return chrome.runtime.sendMessage({ type, payload, source: 'sidepanel' });
  }

  function renderSettings() {
    $('settings-card').innerHTML = `
      <h2>SUB2API 设置</h2>
      <label>SUB2 地址 <input id="sub2api-url" placeholder="https://sub2.example.com"></label>
      <label>管理员邮箱 <input id="sub2api-email" placeholder="admin@example.com"></label>
      <label>管理员密码 <input id="sub2api-password" type="password"></label>
      <label>默认代理 <input id="sub2api-proxy" placeholder="留空则不使用代理"></label>
      <h2>QQ 邮箱设置</h2>
      <button id="btn-open-qq" type="button">打开 / 登录 QQ 邮箱</button>
    `;
    $('sub2api-url').value = state.settings?.sub2apiUrl || '';
    $('sub2api-email').value = state.settings?.sub2apiEmail || '';
    $('sub2api-password').value = state.settings?.sub2apiPassword || '';
    $('sub2api-proxy').value = state.settings?.sub2apiDefaultProxyName || '';
    $('btn-open-qq').addEventListener('click', () => send('OPEN_QQ_MAIL'));
  }

  function renderQueue() {
    $('queue-card').innerHTML = '<h2>账号队列</h2><div class="empty">尚未查询错误账号</div>';
  }

  function renderFlow() {
    $('flow-card').innerHTML = '<h2>流程</h2><div>等待中 ...</div>';
  }

  function renderLogs() {
    $('log-card').innerHTML = `<h2>日志</h2><pre>${state.logs.join('\n')}</pre>`;
  }

  function collectSettings() {
    return {
      sub2apiUrl: $('sub2api-url')?.value || '',
      sub2apiEmail: $('sub2api-email')?.value || '',
      sub2apiPassword: $('sub2api-password')?.value || '',
      sub2apiDefaultProxyName: $('sub2api-proxy')?.value || '',
    };
  }

  async function saveSettings() {
    const response = await send('SAVE_SETTINGS', collectSettings());
    state.settings = response.settings || collectSettings();
    state.logs.unshift('配置已保存');
    renderSettings();
    renderLogs();
  }

  async function init() {
    const response = await send('GET_SETTINGS');
    state.settings = response.settings || {};
    renderSettings();
    renderQueue();
    renderFlow();
    renderLogs();
    $('btn-save').addEventListener('click', saveSettings);
  }

  init().catch((error) => {
    document.body.textContent = error && error.message ? error.message : String(error);
  });
})();
