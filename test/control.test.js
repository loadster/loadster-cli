const test = require('node:test');
const assert = require('node:assert/strict');
const { exitCodeFor, CliError, EXIT } = require('../js/utils/control');
const { apiError } = require('./helpers');

test('a 403 from the API exits 1, not 99', () => {
  assert.equal(exitCodeFor(apiError(403)), 1);
  assert.equal(exitCodeFor(apiError(401)), 1);
  assert.equal(exitCodeFor(apiError(404)), 1);
});

test('a server error or crash exits 99', () => {
  assert.equal(exitCodeFor(apiError(500)), 99);
  assert.equal(exitCodeFor(new TypeError('boom')), 99);
});

test('a CliError exits with its own code', () => {
  assert.equal(exitCodeFor(new CliError('x', EXIT.TEST_NOT_FINISHED)), 2);
  assert.equal(exitCodeFor(new CliError('x')), 1);
});

test('a bad option exits 1', () => {
  const err = new Error('Unknown option: --nope');
  err.name = 'UNKNOWN_OPTION';

  assert.equal(exitCodeFor(err), 1);
});
