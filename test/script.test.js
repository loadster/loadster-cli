const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const createPlay = require('../js/commands/script');
const { captureOutput, apiError } = require('./helpers');

function fakeApi (runs, { playError } = {}) {
  const calls = { play: [], polls: 0 };

  return {
    calls,
    async playScript (projectId, scriptId, type, commands) {
      calls.play.push({ projectId, scriptId, type, commands });
      if (playError) throw playError;
      return { scriptRunId: 'run1', dashboardUrl: 'https://loadster.test/projects/p1/runs/run1' };
    },
    async getScriptRun (projectId, scriptRunId) {
      assert.equal(projectId, 'p1');
      assert.equal(scriptRunId, 'run1');
      const run = runs[Math.min(calls.polls, runs.length - 1)];
      calls.polls++;
      if (run instanceof Error) throw run;
      return run;
    }
  };
}

const QUEUED = { id: 'run1', log: [] };
const RUNNING = { id: 'run1', startDate: '2026-12-04T20:00:00Z', log: [] };
const DONE = {
  id: 'run1',
  startDate: '2026-12-04T20:00:00Z',
  endDate: '2026-12-04T20:00:05Z',
  errors: 0,
  log: [
    { type: 'step', text: 'GET https://example.com/' },
    { type: 'info', text: 'Response 200' }
  ]
};

function play (api, json = false) {
  const output = captureOutput(json);
  const run = createPlay({ api, out: output.out, sleep: async () => {}, pollIntervalMs: 1 });

  return { run, output };
}

test('polls the script run until it ends and prints its log', async () => {
  const api = fakeApi([QUEUED, RUNNING, DONE]);
  const { run, output } = play(api);

  assert.equal(await run({ id: 's1' }, 'p1'), 0);
  assert.equal(api.calls.polls, 3);
  assert.deepEqual(api.calls.play[0], { projectId: 'p1', scriptId: 's1', type: null, commands: null });
  assert.match(output.stdout(), /GET https:\/\/example\.com\//);
  assert.match(output.stdout(), /Response 200/);
  assert.match(output.stdout(), /View the full script run results at https:\/\/loadster\.test\/projects\/p1\/runs\/run1/);
  assert.match(output.stderr(), /Waiting for an engine/);
});

test('a script with errors exits 98', async () => {
  const api = fakeApi([{ ...DONE, errors: 2, log: [{ type: 'error', text: 'boom' }] }]);
  const { run, output } = play(api);

  assert.equal(await run({ id: 's1' }, 'p1'), 98);
  assert.match(output.stdout(), /boom/);
});

test('with --json the log goes to stderr and only the result goes to stdout', async () => {
  const api = fakeApi([DONE]);
  const { run, output } = play(api, true);

  assert.equal(await run({ id: 's1' }, 'p1'), 0);

  const result = JSON.parse(output.stdout());

  assert.equal(result.scriptRunId, 'run1');
  assert.equal(result.status, 'succeeded');
  assert.equal(result.errors, 0);
  assert.match(output.stderr(), /Response 200/);
});

test('a few failed polls are retried', async () => {
  const api = fakeApi([apiError(502), apiError(503), DONE]);
  const { run } = play(api);

  assert.equal(await run({ id: 's1' }, 'p1'), 0);
});

test('a refused play reports the API message', async () => {
  const api = fakeApi([DONE], { playError: apiError(409, 'Script not found') });
  const { run } = play(api);

  await assert.rejects(run({ id: 'nope' }, 'p1'), err => err.exitCode === 1 && /Script not found/.test(err.message));
});

test('a local playwright file plays as a playwright command', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'loadster-cli-')), 'example.spec.ts');
  const spec = "import { test } from '@playwright/test';\ntest('x', async ({ page }) => { await page.goto('https://example.com'); });\n";

  fs.writeFileSync(file, spec);

  const api = fakeApi([DONE]);
  const { run } = play(api);

  assert.equal(await run({ file, type: 'playwright' }, 'p1'), 0);
  assert.deepEqual(api.calls.play[0], { projectId: 'p1', scriptId: null, type: 'playwright', commands: [{ type: 'playwright', code: spec, enabled: true }] });
});

test('a missing local file is an error before anything plays', async () => {
  const api = fakeApi([DONE]);
  const { run } = play(api);

  await assert.rejects(run({ file: '/no/such/file.js' }, 'p1'), /wasn't found/);
  assert.equal(api.calls.play.length, 0);
});

test('gives up after the timeout', async () => {
  const api = fakeApi([RUNNING]);
  let clock = 0;
  const output = captureOutput();
  const run = createPlay({ api, out: output.out, sleep: async () => { clock += 1000; }, now: () => clock, pollIntervalMs: 1000, timeoutMs: 3000 });

  await assert.rejects(run({ id: 's1' }, 'p1'), err => err.exitCode === 99 && /Gave up waiting/.test(err.message));
});
