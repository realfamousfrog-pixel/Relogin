const test = require('node:test');
const assert = require('node:assert/strict');

const { inferAccountEmail, normalizeEmail } = require('../../shared/account-email.js');

test('normalizes email from arbitrary strings', () => {
  assert.equal(normalizeEmail('User.Name+tag@Example.COM'), 'user.name+tag@example.com');
  assert.equal(normalizeEmail('login: <admin@example.com>'), 'admin@example.com');
  assert.equal(normalizeEmail('no email here'), '');
});

test('infers account email by priority extra > credentials > name', () => {
  assert.deepEqual(
    inferAccountEmail({
      name: 'name@example.com',
      credentials: { email: 'credentials@example.com' },
      extra: { email: 'extra@example.com' },
    }),
    { email: 'extra@example.com', source: 'extra.email' }
  );

  assert.deepEqual(
    inferAccountEmail({
      name: 'name@example.com',
      credentials: { email: 'credentials@example.com' },
    }),
    { email: 'credentials@example.com', source: 'credentials.email' }
  );

  assert.deepEqual(
    inferAccountEmail({ name: 'Account name@example.com' }),
    { email: 'name@example.com', source: 'name' }
  );

  assert.deepEqual(
    inferAccountEmail({ email: 'top@example.com' }),
    { email: 'top@example.com', source: 'email' }
  );

  assert.deepEqual(inferAccountEmail({ name: 'OpenAI account' }), { email: '', source: '' });
});
