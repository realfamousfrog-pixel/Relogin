(function attachReloginRecords(root, factory) {
  const api = factory();

  root.ReloginRecords = api;

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function createReloginRecordsApi() {
  const VALID_RESULTS = new Set(['success', 'failed', 'skipped', 'stopped']);

  function stringValue(value) {
    return value == null ? '' : String(value).trim();
  }

  function normalizeEmail(value) {
    return stringValue(value).toLowerCase();
  }

  function normalizeResult(value) {
    const result = stringValue(value);
    return VALID_RESULTS.has(result) ? result : 'failed';
  }

  function normalizeDateTime(value, fallback) {
    const text = stringValue(value);
    if (text) {
      return text;
    }

    return fallback || '';
  }

  function createRecordId() {
    return `record_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function normalizeRecord(input = {}) {
    const source = input && typeof input === 'object' ? input : {};

    return {
      recordId: stringValue(source.recordId ?? source.id) || createRecordId(),
      accountId: stringValue(source.accountId ?? source.account_id),
      accountName: stringValue(source.accountName ?? source.account_name ?? source.name),
      email: normalizeEmail(source.email),
      originalError: stringValue(source.originalError ?? source.original_error ?? source.errorMessage),
      startedAt: normalizeDateTime(source.startedAt ?? source.started_at, new Date().toISOString()),
      endedAt: normalizeDateTime(source.endedAt ?? source.ended_at, ''),
      result: normalizeResult(source.result),
      failureNode: stringValue(source.failureNode ?? source.failure_node),
      failureReason: stringValue(source.failureReason ?? source.failure_reason),
      writebackOk: source.writebackOk === true || source.writeback_ok === true,
    };
  }

  function appendRecord(records, record, limit = 500) {
    const sourceRecords = Array.isArray(records) ? records : [];
    const maxRecords = Math.max(0, Number.parseInt(limit, 10) || 0);

    return [normalizeRecord(record), ...sourceRecords].slice(0, maxRecords);
  }

  return {
    appendRecord,
    normalizeRecord,
  };
});
