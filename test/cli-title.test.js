const test = require('node:test');
const assert = require('node:assert/strict');
const { cliTitle } = require('../js/utils/cli-title');

test('cliTitle falls back to loadster when process.title is node', () => {
  const previousTitle = process.title;

  try {
    process.title = 'node';
    assert.equal(cliTitle(), 'loadster');
    process.title = 'node.exe';
    assert.equal(cliTitle(), 'loadster');
    process.title = 'loadster';
    assert.equal(cliTitle(), 'loadster');
    process.title = '/usr/local/bin/loadster-dev';
    assert.equal(cliTitle(), 'loadster-dev');
  } finally {
    process.title = previousTitle;
  }
});
