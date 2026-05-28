(function attachReloginSidepanel() {
  const schema = window.ReloginSettingsSchema.createSettingsSchema();
  const accountEmail = window.ReloginAccountEmail;
  const recordApi = window.ReloginRecords;
  const state = {
    settings: schema.normalizeSettings({}),
    accounts: [],
    logs: [],
    records: [],
    running: false,
    page: 1,
    total: 0,
  };
  const FLOW_STEPS = [
    '获取错误账号',
    '生成 OAuth',
    '登录 OpenAI',
    '获取 QQ 登录验证码',
    '确认 OAuth',
    '捕获回调',
    '写回原账号',
    '记录结果',
  ];

  function $(id) {
    return document.getElementById(id);
  }

  function clear(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function el(tag, options = {}, children = []) {
    const node = document.createElement(tag);

    if (options.className) {
      node.className = options.className;
    }

    if (options.id) {
      node.id = options.id;
    }

    if (options.type) {
      node.type = options.type;
    }

    if (options.text !== undefined) {
      node.textContent = options.text;
    }

    if (options.placeholder !== undefined) {
      node.placeholder = options.placeholder;
    }

    if (options.value !== undefined) {
      node.value = options.value;
    }

    if (options.min !== undefined) {
      node.min = options.min;
    }

    if (options.max !== undefined) {
      node.max = options.max;
    }

    if (options.step !== undefined) {
      node.step = options.step;
    }

    if (options.disabled !== undefined) {
      node.disabled = options.disabled;
    }

    if (options.checked !== undefined) {
      node.checked = options.checked;
    }

    children.forEach((child) => {
      node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
    });

    return node;
  }

  function append(parent, children) {
    children.forEach((child) => parent.appendChild(child));
    return parent;
  }

  function send(type, payload = {}) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ type, payload, source: 'sidepanel' }, (response) => {
        const lastError = chrome.runtime.lastError;

        if (lastError) {
          reject(new Error(lastError.message || String(lastError)));
          return;
        }

        if (response && response.ok === false) {
          reject(new Error(response.error || '后台执行失败'));
          return;
        }

        resolve(response || {});
      });
    });
  }

  function addLog(message, level = 'info') {
    state.logs.unshift({
      message: String(message || ''),
      level,
      time: new Date().toLocaleTimeString(),
    });
    state.logs = state.logs.slice(0, 200);
    renderLogs();
  }

  function getInputValue(id) {
    const input = $(id);
    return input ? input.value : '';
  }

  function collectSettings() {
    return schema.normalizeSettings({
      ...state.settings,
      sub2apiUrl: getInputValue('sub2api-url'),
      sub2apiEmail: getInputValue('sub2api-email'),
      sub2apiPassword: getInputValue('sub2api-password'),
      sub2apiDefaultProxyName: getInputValue('sub2api-proxy'),
      accountPageSize: getInputValue('account-page-size'),
      accountIntervalSeconds: getInputValue('account-interval-seconds'),
      oauthTimeoutMinutes: getInputValue('oauth-timeout-minutes'),
    });
  }

  function makeField(labelText, input) {
    return append(el('label'), [
      el('span', { text: labelText }),
      input,
    ]);
  }

  function renderSettings() {
    const card = $('settings-card');
    clear(card);

    const form = el('div', { className: 'form-grid' });
    append(form, [
      makeField('SUB2 地址', el('input', {
        id: 'sub2api-url',
        value: state.settings.sub2apiUrl,
        placeholder: 'https://sub2.example.com',
      })),
      makeField('管理员邮箱', el('input', {
        id: 'sub2api-email',
        value: state.settings.sub2apiEmail,
        placeholder: 'admin@example.com',
      })),
      makeField('管理员密码', el('input', {
        id: 'sub2api-password',
        type: 'password',
        value: state.settings.sub2apiPassword,
      })),
      makeField('默认代理', el('input', {
        id: 'sub2api-proxy',
        value: state.settings.sub2apiDefaultProxyName,
        placeholder: '留空则不使用代理',
      })),
      makeField('每页账号数', el('input', {
        id: 'account-page-size',
        type: 'number',
        min: 20,
        max: 500,
        value: state.settings.accountPageSize,
      })),
      makeField('账号间隔秒', el('input', {
        id: 'account-interval-seconds',
        type: 'number',
        min: 0,
        max: 300,
        value: state.settings.accountIntervalSeconds,
      })),
      makeField('OAuth 超时分钟', el('input', {
        id: 'oauth-timeout-minutes',
        type: 'number',
        min: 5,
        max: 120,
        value: state.settings.oauthTimeoutMinutes,
      })),
    ]);

    const qqRow = el('div', { className: 'qq-row' });
    const qqButton = el('button', { id: 'btn-open-qq', type: 'button', text: '打开 / 登录 QQ 邮箱' });
    qqButton.addEventListener('click', openQQMail);
    append(qqRow, [
      el('div', {}, [
        el('strong', { text: 'QQ 邮箱设置' }),
        el('div', { className: 'muted', text: '请先登录 QQ 邮箱，runner 会从邮箱中读取 OpenAI 登录验证码。' }),
      ]),
      qqButton,
    ]);

    append(card, [
      el('h2', { text: 'SUB2API 设置' }),
      form,
      qqRow,
    ]);
  }

  function getEmailText(account) {
    if (account.email) {
      return account.email;
    }

    if (accountEmail && typeof accountEmail.inferAccountEmail === 'function') {
      const result = accountEmail.inferAccountEmail(account);
      return result.email || account.skipReason || '无法推断邮箱';
    }

    return account.skipReason || '无法推断邮箱';
  }

  function renderQueue() {
    const card = $('queue-card');
    clear(card);

    const heading = el('div', { className: 'section-heading' });
    append(heading, [
      el('h2', { text: '账号队列' }),
      el('span', {
        className: 'muted',
        text: state.total ? `第 ${state.page} 页 / 共 ${state.total} 个错误账号` : `${state.accounts.length} 个账号`,
      }),
    ]);
    card.appendChild(heading);

    if (!state.accounts.length) {
      card.appendChild(el('div', { className: 'empty', text: '尚未查询错误账号' }));
      return;
    }

    const table = el('table', { className: 'queue-table' });
    const thead = el('thead');
    const headRow = el('tr');
    ['选择', 'ID', '名称', '推断邮箱 / 跳过原因', '错误', '状态'].forEach((text) => headRow.appendChild(el('th', { text })));
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = el('tbody');
    state.accounts.forEach((account, index) => {
      const checkbox = el('input', {
        type: 'checkbox',
        checked: account.selected === true,
        disabled: state.running || Boolean(account.skipReason),
      });
      checkbox.addEventListener('change', () => {
        state.accounts[index].selected = checkbox.checked;
      });

      const status = account.runStatus || (account.selected ? 'pending' : 'skipped');
      const row = el('tr');
      append(row, [
        el('td', {}, [checkbox]),
        el('td', { text: account.id || '' }),
        el('td', { text: account.name || '' }),
        el('td', { text: getEmailText(account) }),
        el('td', { text: account.lastError || account.errorMessage || '' }),
        el('td', {}, [el('span', { className: `pill ${status}`, text: status })]),
      ]);
      tbody.appendChild(row);
    });
    table.appendChild(tbody);
    card.appendChild(table);
  }

  function renderFlow() {
    const card = $('flow-card');
    clear(card);

    const list = el('ol', { className: 'flow-list' });
    FLOW_STEPS.forEach((step, index) => {
      list.appendChild(el('li', {}, [
        el('span', { className: 'step-index', text: String(index + 1) }),
        el('span', { text: step }),
      ]));
    });

    append(card, [
      el('h2', { text: '流程' }),
      list,
    ]);
  }

  function renderRecord(record) {
    const result = record.result || 'failed';
    const title = [
      record.endedAt || record.startedAt || '',
      record.accountName || record.accountId || '未知账号',
      record.email || '',
      result,
    ].filter(Boolean).join(' · ');
    const detail = [
      record.originalError ? `原错误：${record.originalError}` : '',
      record.failureNode ? `失败节点：${record.failureNode}` : '',
      record.failureReason ? `原因：${record.failureReason}` : '',
      `写回：${record.writebackOk ? '成功' : '未完成'}`,
    ].filter(Boolean).join('；');

    return el('li', { className: `record-item ${result}` }, [
      el('div', { className: 'record-title', text: title }),
      el('div', { className: 'muted', text: detail || '无更多细节' }),
    ]);
  }

  function renderLogs() {
    const card = $('log-card');
    clear(card);

    const recordActions = el('div', { className: 'record-actions' });
    const reloadButton = el('button', { type: 'button', text: '加载记录' });
    const clearButton = el('button', { type: 'button', className: 'danger', text: '清空记录' });
    reloadButton.addEventListener('click', loadRecords);
    clearButton.addEventListener('click', clearRecords);
    append(recordActions, [reloadButton, clearButton]);

    const logList = el('div', { className: 'logs' });
    if (state.logs.length) {
      state.logs.forEach((entry) => {
        logList.appendChild(el('div', { className: `log-line ${entry.level || 'info'}` }, [
          el('span', { className: 'muted', text: entry.time ? `[${entry.time}] ` : '' }),
          el('span', { text: entry.message || '' }),
        ]));
      });
    } else {
      logList.appendChild(el('div', { className: 'muted', text: '暂无日志' }));
    }

    const recordList = el('ul', { className: 'record-list' });
    if (state.records.length) {
      state.records.forEach((record) => recordList.appendChild(renderRecord(record)));
    } else {
      recordList.appendChild(el('li', { className: 'muted', text: '暂无记录' }));
    }

    append(card, [
      el('div', { className: 'section-heading' }, [
        el('h2', { text: '日志' }),
        recordActions,
      ]),
      logList,
      el('h2', { text: '记录' }),
      recordList,
    ]);
  }

  function updateRunning(running) {
    state.running = running;
    $('btn-start').disabled = running;
    $('btn-query').disabled = running;
    $('btn-stop').disabled = !running;
    renderQueue();
  }

  function getValidationMessage(validation) {
    const errors = validation && Array.isArray(validation.errors) ? validation.errors : [];

    return errors.map((error) => error.message || String(error)).filter(Boolean).join('；');
  }

  async function saveSettings() {
    const settings = collectSettings();

    try {
      const response = await send('SAVE_SETTINGS', settings);
      state.settings = response.settings || settings;

      if (response.validation && response.validation.ok === false) {
        addLog(`配置未保存：${getValidationMessage(response.validation) || '校验未通过'}`, 'error');
        renderSettings();
        return false;
      }

      addLog('配置已保存');
      renderSettings();
      return true;
    } catch (error) {
      state.settings = settings;
      addLog(`配置未保存：${error.message || String(error)}`, 'error');
      renderSettings();
      return false;
    }
  }

  async function queryAccounts() {
    try {
      updateRunning(true);
      const saved = await saveSettings();

      if (!saved) {
        return;
      }

      addLog('开始查询 SUB2API 错误账号');
      const result = await send('QUERY_ERROR_ACCOUNTS', { page: state.page });
      state.accounts = Array.isArray(result.accounts) ? result.accounts : [];
      state.total = result.total || state.accounts.length;
      state.page = result.page || state.page;
      addLog(`已获取错误账号 ${state.accounts.length} 个`);
      renderQueue();
    } catch (error) {
      addLog(error.message || String(error), 'error');
    } finally {
      updateRunning(false);
    }
  }

  async function startRun() {
    const selectedCount = state.accounts.filter((account) => account.selected === true).length;

    if (!selectedCount) {
      addLog('请先勾选至少一个账号', 'error');
      return;
    }

    try {
      updateRunning(true);
      const saved = await saveSettings();

      if (!saved) {
        return;
      }

      addLog(`开始执行 ${selectedCount} 个账号`);
      const response = await send('RUN_SELECTED_ACCOUNTS', { accounts: state.accounts });
      addLog(`运行完成：成功 ${response.summary?.success || 0}，失败 ${response.summary?.failed || 0}，跳过 ${response.summary?.skipped || 0}`);
      await loadRecords(false);
    } catch (error) {
      addLog(error.message || String(error), 'error');
    } finally {
      updateRunning(false);
    }
  }

  async function stopRun() {
    try {
      await send('STOP_RUN');
      addLog('已请求停止');
    } catch (error) {
      addLog(error.message || String(error), 'error');
    }
  }

  async function loadRecords(showLog = true) {
    try {
      const response = await send('GET_RECORDS');
      state.records = Array.isArray(response.records) ? response.records : [];
      if (showLog) {
        addLog(`已加载记录 ${state.records.length} 条`);
      } else {
        renderLogs();
      }
    } catch (error) {
      addLog(error.message || String(error), 'error');
    }
  }

  async function clearRecords() {
    if (typeof window.confirm === 'function' && !window.confirm('确认清空全部重授权记录？')) {
      return;
    }

    try {
      const response = await send('CLEAR_RECORDS');
      state.records = Array.isArray(response.records) ? response.records : [];
      addLog('记录已清空');
    } catch (error) {
      addLog(error.message || String(error), 'error');
    }
  }

  async function openQQMail() {
    try {
      const response = await send('OPEN_QQ_MAIL');
      addLog(response.tabId ? `已打开 QQ 邮箱标签页 ${response.tabId}` : '已打开 QQ 邮箱');
    } catch (error) {
      addLog(error.message || String(error), 'error');
    }
  }

  async function syncRunState() {
    try {
      const response = await send('GET_RUN_STATE');
      updateRunning(Boolean(response.running));
    } catch (error) {
      addLog(`无法同步运行状态：${error.message || String(error)}`, 'error');
    }
  }

  function updateAccountDone(payload = {}) {
    const doneAccount = payload.account || (payload.result && payload.result.account) || {};
    const accountId = doneAccount.id;
    const index = state.accounts.findIndex((account) => account.id === accountId);

    if (index >= 0) {
      state.accounts[index].runStatus = payload.result && payload.result.status
        ? payload.result.status
        : 'done';
      state.accounts[index].lastError = payload.result && payload.result.error
        ? payload.result.error.message || ''
        : state.accounts[index].lastError || '';
      renderQueue();
    }

    if (payload.result && payload.result.record) {
      const record = recordApi && typeof recordApi.normalizeRecord === 'function'
        ? recordApi.normalizeRecord(payload.result.record)
        : payload.result.record;
      state.records = [record, ...state.records].slice(0, state.settings.maxRecentRecords || 500);
      renderLogs();
    }
  }

  function attachRuntimeListener() {
    chrome.runtime.onMessage.addListener((message) => {
      if (!message || message.source !== 'background') {
        return;
      }

      if (message.type === 'RELOGIN_LOG') {
        const payload = message.payload || {};
        addLog(payload.message || '', payload.level || 'info');
      }

      if (message.type === 'RELOGIN_RUN_STARTED') {
        updateRunning(true);
      }

      if (message.type === 'RELOGIN_ACCOUNT_DONE') {
        updateAccountDone(message.payload || {});
      }

      if (message.type === 'RELOGIN_RUN_DONE') {
        updateRunning(false);
      }
    });
  }

  async function init() {
    const response = await send('GET_SETTINGS');
    state.settings = schema.normalizeSettings(response.settings || {});
    renderSettings();
    renderQueue();
    renderFlow();
    renderLogs();
    attachRuntimeListener();
    $('btn-save').addEventListener('click', saveSettings);
    $('btn-query').addEventListener('click', queryAccounts);
    $('btn-start').addEventListener('click', startRun);
    $('btn-stop').addEventListener('click', stopRun);
    await syncRunState();
    await loadRecords(false);
  }

  init().catch((error) => {
    document.body.textContent = error && error.message ? error.message : String(error);
  });
})();
