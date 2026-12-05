const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const createTest = require('../js/commands/test');
const { captureOutput, apiError } = require('./helpers');

const LAUNCH = {
  id: 'ct1',
  message: 'Test launched!',
  reportUrl: 'https://loadster.test/dashboard/projects/p1/tests/tr1',
  statusUrl: 'https://api.loadster.test/t/abc/status',
  reportDataUrl: 'https://api.loadster.test/t/abc/report'
};

function fakeApi ({ statuses = [], report = {}, trigger, launch, engines } = {}) {
  const calls = { trigger: [], launch: [], urls: [] };
  let polls = 0;

  return {
    calls,
    async invokeTrigger (code, label) {
      calls.trigger.push({ code, label });
      if (trigger instanceof Error) throw trigger;
      return trigger || LAUNCH;
    },
    async listEngines () {
      return engines || [{ id: 'e1', name: 'us-east-1', testRunningAllowed: true }];
    },
    async launchTest (projectId, label, populations) {
      calls.launch.push({ projectId, label, populations });
      if (launch instanceof Error) throw launch;
      return launch || LAUNCH;
    },
    async getUrl (url) {
      calls.urls.push(url);
      if (url === LAUNCH.statusUrl) {
        return statuses[Math.min(polls++, statuses.length - 1)];
      } else {
        return { ...report };
      }
    }
  };
}

function runner (api, json = false) {
  const output = captureOutput(json);
  const run = createTest({ api, out: output.out, sleep: async () => {}, pollIntervalMs: 1 });

  return { run, output };
}

test('a failed trigger without an HTTP response does not crash', async () => {
  const api = fakeApi({ trigger: new TypeError('fetch failed') });
  const { run } = runner(api);

  await assert.rejects(run({ trigger: 'abc' }, false), err => err.exitCode === 1 && /Unable to run test with trigger code abc: fetch failed/.test(err.message));
});

test('a failed trigger reports its HTTP status', async () => {
  const api = fakeApi({ trigger: apiError(404, 'The trigger URL is invalid.') });
  const { run } = runner(api);

  await assert.rejects(run({ trigger: 'abc' }, false), /\(HTTP 404\): The trigger URL is invalid\./);
});

test('start prints the launch and how to stop it', async () => {
  const api = fakeApi();
  const { run, output } = runner(api);
  const previousTitle = process.title;

  process.title = 'node';

  try {
    assert.equal(await run({ trigger: 'abc' }, false), 0);
    assert.match(output.stdout(), /loadster stop ct1/);
    assert.doesNotMatch(output.stdout(), /\bnode stop /);
  } finally {
    process.title = previousTitle;
  }
});

test('start --json prints only the launch result on stdout', async () => {
  const api = fakeApi();
  const { run, output } = runner(api, true);

  assert.equal(await run({ trigger: 'abc', json: true }, false), 0);
  assert.deepEqual(JSON.parse(output.stdout()), LAUNCH);
});

test('a finished test with passing assertions exits 0', async () => {
  const api = fakeApi({ statuses: [{ stage: 'RUNNING', populations: [], elapsedTime: 1000 }, { stage: 'FINISHED' }], report: { totalErrors: 0, maxVirtualUsers: 5 } });
  const { run, output } = runner(api);

  assert.equal(await run({ trigger: 'abc', assert: ['totalErrors == 0'] }, true), 0);
  assert.match(output.stdout(), /\[Finished\]/);
  assert.match(output.stdout(), /PASS \[totalErrors == 0\]/);
});

test('a failed assertion exits 3', async () => {
  const api = fakeApi({ statuses: [{ stage: 'FINISHED' }], report: { totalErrors: 4 } });
  const { run } = runner(api);

  assert.equal(await run({ trigger: 'abc', assert: ['totalErrors == 0'] }, true), 3);
});

test('a test that failed or was canceled exits non-zero', async () => {
  for (const stage of ['FAILED', 'CANCELED']) {
    const api = fakeApi({ statuses: [{ stage }] });
    const { run, output } = runner(api);

    assert.equal(await run({ trigger: 'abc', assert: ['totalErrors == 0'] }, true), 2);
    assert.match(output.stdout(), stage === 'FAILED' ? /\[Failed\]/ : /\[Canceled\]/);
    assert.match(output.stdout(), /Assertions were not evaluated/);
    assert.ok(!api.calls.urls.includes(LAUNCH.reportDataUrl));
  }
});

test('run --json prints one result object on stdout and progress on stderr', async () => {
  const api = fakeApi({ statuses: [{ stage: 'RUNNING', populations: [] }, { stage: 'FINISHED' }], report: { totalErrors: 0, maxVirtualUsers: 3, jsonDataByProvider: {} } });
  const { run, output } = runner(api, true);

  assert.equal(await run({ trigger: 'abc', json: true, assert: ['totalErrors == 0'] }, true), 0);

  const result = JSON.parse(output.stdout());

  assert.equal(result.stage, 'FINISHED');
  assert.equal(result.passed, true);
  assert.equal(result.report.maxUsers, 3);
  assert.equal(result.report.jsonDataByProvider, undefined);
  assert.deepEqual(result.assertions, [{ assertion: 'totalErrors == 0', actual: 0, pass: true }]);
  assert.equal(result.test.id, 'ct1');
  assert.match(output.stderr(), /"stage":"RUNNING"/);
});

test('a bad assertion is rejected before anything launches', async () => {
  const api = fakeApi();
  const { run } = runner(api);

  await assert.rejects(run({ trigger: 'abc', assert: ['totalErrors = 0'] }, true), /Invalid assertion/);
  assert.equal(api.calls.trigger.length, 0);
});

function scriptFile (name, content) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'loadster-cli-')), name);

  fs.writeFileSync(file, content);

  return file;
}

const SCRIPT_OPTIONS = { bots: 2, location: 'us-east-1' };

test('launching from a script keeps protocol and browser as javascript code steps', async () => {
  for (const [type, botType] of [['protocol', 'HTTP'], ['browser', 'BROWSER']]) {
    const api = fakeApi();
    const { run } = runner(api);
    const script = scriptFile('script.js', 'console.log(1);');

    assert.equal(await run({ ...SCRIPT_OPTIONS, script, type }, false, 'p1'), 0);

    const population = api.calls.launch[0].populations[0];

    assert.equal(api.calls.launch[0].projectId, 'p1');
    assert.equal(population.type, botType);
    assert.deepEqual(population.commands, [{ type: 'code', code: 'console.log(1);', language: 'javascript', enabled: true }]);
  }
});

test('launching from a playwright script sends a playwright population', async () => {
  const api = fakeApi();
  const { run } = runner(api);
  const script = scriptFile('example.spec.ts', 'test()');

  await run({ ...SCRIPT_OPTIONS, script, type: 'playwright' }, false, 'p1');

  const population = api.calls.launch[0].populations[0];

  assert.equal(population.type, 'PLAYWRIGHT');
  assert.deepEqual(population.commands, [{ type: 'playwright', code: 'test()', enabled: true }]);
});

test('launching from a script still requires --type', async () => {
  const api = fakeApi();
  const { run } = runner(api);

  await assert.rejects(run({ ...SCRIPT_OPTIONS, script: scriptFile('a.js', 'x') }, false, 'p1'), /--type of protocol, browser, or playwright/);
});

test('a token without Launch access gets a clear error', async () => {
  const api = fakeApi({ launch: apiError(403, 'Access is denied') });
  const { run } = runner(api);

  await assert.rejects(run({ ...SCRIPT_OPTIONS, script: scriptFile('a.js', 'x'), type: 'protocol' }, false, 'p1'), err => err.exitCode === 1 && /Launch access/.test(err.message));
});
