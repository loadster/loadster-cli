const test = require('node:test');
const assert = require('node:assert/strict');
const { resolvePlayType } = require('../js/utils/play');
const { createCommandsFromSource } = require('../js/utils/converter');

test('a script played by ID needs no --type', () => {
  assert.deepEqual(resolvePlayType({ id: 'abc123' }), { type: null });
});

test('a script played by ID keeps an explicit --type', () => {
  assert.deepEqual(resolvePlayType({ id: 'abc123', type: 'browser' }), { type: 'browser' });
});

test('a local file defaults to protocol', () => {
  assert.deepEqual(resolvePlayType({ file: './script.js' }), { type: 'protocol' });
});

test('a local file honors --type, in any case', () => {
  assert.deepEqual(resolvePlayType({ file: './script.js', type: 'browser' }), { type: 'browser' });
  assert.deepEqual(resolvePlayType({ file: './script.js', type: 'Browser' }), { type: 'browser' });
  assert.deepEqual(resolvePlayType({ file: './example.spec.ts', type: 'playwright' }), { type: 'playwright' });
});

test('an unknown --type is an error', () => {
  assert.ok(resolvePlayType({ file: './script.js', type: 'chrome' }).error);
  assert.ok(resolvePlayType({ id: 'abc123', type: 'chrome' }).error);
});

test('protocol and browser files still become a javascript code step', () => {
  for (const type of ['protocol', 'browser']) {
    assert.deepEqual(createCommandsFromSource(type, 'http.get("x")'), [{ type: 'code', code: 'http.get("x")', language: 'javascript', enabled: true }]);
  }
});

test('a playwright file becomes a single playwright command', () => {
  const spec = "import { test } from '@playwright/test';\ntest('x', async ({ page }: any) => {});";

  assert.deepEqual(createCommandsFromSource('playwright', spec), [{ type: 'playwright', code: spec, enabled: true }]);
});
