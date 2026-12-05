const test = require('node:test');
const assert = require('node:assert/strict');
const createStop = require('../js/commands/stop');
const { captureOutput, apiError } = require('./helpers');

function fakeApi (tests) {
  const calls = { stop: [], kill: [], find: [] };

  return {
    calls,
    async getCloudTest (id) {
      if (!tests[id]) throw apiError(404, 'Not found');
      return tests[id];
    },
    async findCloudTests (projectId, testRunId) {
      calls.find.push({ projectId, testRunId });
      return Object.values(tests).filter(t => t.repositoryProjectId === projectId && t.repositoryTestRunId === testRunId);
    },
    async stopTest (id) { calls.stop.push(id); return null; },
    async killTest (id) { calls.kill.push(id); return null; }
  };
}

const RUNNING = { id: 'ct1', repositoryProjectId: 'p1', repositoryTestRunId: 'tr1', dateStarted: '2026-12-04T20:00:00Z' };
const ENDED = { id: 'ct2', repositoryProjectId: 'p1', repositoryTestRunId: 'tr2', dateFinished: '2026-12-04T20:10:00Z' };

test('stop asks a running test to stop gracefully', async () => {
  const api = fakeApi({ ct1: RUNNING });
  const output = captureOutput();

  assert.equal(await createStop({ api, out: output.out })('ct1'), 0);
  assert.deepEqual(api.calls.stop, ['ct1']);
  assert.deepEqual(api.calls.kill, []);
  assert.match(output.stdout(), /Stopping load test ct1/);
});

test('kill stops a running test immediately', async () => {
  const api = fakeApi({ ct1: RUNNING });
  const output = captureOutput(true);

  assert.equal(await createStop({ api, out: output.out })('ct1', { immediate: true }), 0);
  assert.deepEqual(api.calls.kill, ['ct1']);
  assert.deepEqual(JSON.parse(output.stdout()), { id: 'ct1', action: 'kill', alreadyEnded: false });
});

test('a test report URL resolves to its load test', async () => {
  const api = fakeApi({ ct1: RUNNING });
  const output = captureOutput();

  await createStop({ api, out: output.out })('https://loadster.com/dashboard/projects/p1/tests/tr1');
  assert.deepEqual(api.calls.find, [{ projectId: 'p1', testRunId: 'tr1' }]);
  assert.deepEqual(api.calls.stop, ['ct1']);
});

test('an unknown test is an error, not a silent success', async () => {
  const api = fakeApi({});
  const output = captureOutput();
  const stop = createStop({ api, out: output.out });

  await assert.rejects(stop('nope'), err => err.exitCode === 1 && /Load test not found: nope/.test(err.message));
  await assert.rejects(stop('https://loadster.com/dashboard/projects/p1/tests/zzz'), /No load test was found for .* It may have already ended, or the URL may be wrong/);
  assert.deepEqual(api.calls.stop, []);
});

test('a test that already ended is left alone', async () => {
  const api = fakeApi({ ct2: ENDED });
  const output = captureOutput(true);

  assert.equal(await createStop({ api, out: output.out })('ct2', { immediate: true }), 0);
  assert.deepEqual(api.calls.kill, []);
  assert.equal(JSON.parse(output.stdout()).alreadyEnded, true);
});

test('a token without Launch access gets a clear error', async () => {
  const api = fakeApi({});
  api.getCloudTest = async () => { throw apiError(403, 'Access is denied'); };
  const output = captureOutput();
  const stop = createStop({ api, out: output.out });

  await assert.rejects(stop('ct1'), err => err.exitCode === 1 && /Launch access/.test(err.message) && /isn't allowed to stop tests/.test(err.message));
  await assert.rejects(createStop({ api, out: output.out })('ct1', { immediate: true }), err => /isn't allowed to kill tests/.test(err.message) && /Launch access/.test(err.message));
});
