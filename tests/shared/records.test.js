const test = require('node:test');
const assert = require('node:assert/strict');

const { appendRecord, normalizeRecord } = require('../../shared/records.js');

test('normalizes relogin record fields', () => {
  const record = normalizeRecord({
    account_id: ' 123 ',
    account_name: ' Main Account ',
    email: ' USER@EXAMPLE.COM ',
    original_error: ' token expired ',
    started_at: '2026-05-29T00:00:00.000Z',
    ended_at: '2026-05-29T00:01:00.000Z',
    result: 'unknown',
    failure_node: ' oauth ',
    failure_reason: ' denied ',
    writeback_ok: true,
  });

  assert.match(record.recordId, /^record_/);
  assert.equal(record.accountId, '123');
  assert.equal(record.accountName, 'Main Account');
  assert.equal(record.email, 'user@example.com');
  assert.equal(record.originalError, 'token expired');
  assert.equal(record.startedAt, '2026-05-29T00:00:00.000Z');
  assert.equal(record.endedAt, '2026-05-29T00:01:00.000Z');
  assert.equal(record.result, 'failed');
  assert.equal(record.failureNode, 'oauth');
  assert.equal(record.failureReason, 'denied');
  assert.equal(record.writebackOk, true);
});

test('appends records to the front and trims by limit', () => {
  const records = appendRecord(
    [{ recordId: 'old-1' }, { recordId: 'old-2' }],
    { recordId: 'new-1', result: 'success' },
    2
  );

  assert.deepEqual(
    records.map((record) => record.recordId),
    ['new-1', 'old-1']
  );
  assert.equal(records[0].result, 'success');
});

test('preserves zero account id aliases', () => {
  assert.equal(normalizeRecord({ account_id: 0 }).accountId, '0');
  assert.equal(normalizeRecord({ accountId: 0 }).accountId, '0');
});
