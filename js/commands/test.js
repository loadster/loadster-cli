const fs = require('fs/promises');
const nodeSleep = require('sleep-promise');

const { createCommandsFromSource, apiBotTypes } = require('../utils/converter');
const { CliError, EXIT } = require('../utils/control');
const { cliTitle } = require('../utils/cli-title');
const { parseAssertion } = require('../utils/assertions');
const { parseBotType, TYPE_ERROR } = require('../utils/play');

const STATUS_POLL_MS = 5000;
const MAX_CONSECUTIVE_POLL_FAILURES = 5;

const TEST_STATUS_KEYS = [
  'runningUsers',
  'responseTimeAverage',
  'responseTimeP90',
  'uploadThroughputBytesPerSecond',
  'downloadThroughputBytesPerSecond',
  'pagesPerSecond',
  'hitsPerSecond',
  'totalPages',
  'totalHits',
  'totalErrors',
  'totalIterations'
];

const TEST_REPORT_KEYS = [
  'maxUsers',
  'avgBytesPerSecond',
  'maxBytesPerSecond',
  'avgPagesPerSecond',
  'maxPagesPerSecond',
  'avgHitsPerSecond',
  'maxHitsPerSecond',
  'totalBytesTransferred',
  'totalPages',
  'totalHits',
  'totalErrors',
  'totalIterations'
];

const STARTING = 'STARTING';
const STOPPING = 'STOPPING';
const FINISHED = 'FINISHED';
const FAILED = 'FAILED';
const CANCELED = 'CANCELED';
const ENDED = [FINISHED, FAILED, CANCELED];

function formatHHMMSS (ms) {
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);

  return `${h}:${m < 10 ? '0' + m : m}:${s < 10 ? '0' + s : s}`;
}

function formatNumber (value) {
  return typeof value === 'number' ? value.toFixed(2) : (0).toFixed(2);
}

function printLaunch (result, print, { stopHint }) {
  if (result.message) {
    print(`${result.message}\n`);
  }

  if (result.reportUrl) {
    print(`View the running test or test report in your browser:\n\n${result.reportUrl}\n`);
  }

  if (result.statusUrl) {
    print(`Fetch the current test status as JSON at any time:\n\n${result.statusUrl}\n`);
  }

  if (result.reportDataUrl) {
    print(`Fetch the test report data as JSON after finishing:\n\n${result.reportDataUrl}\n`);
  }

  if (stopHint) {
    const ref = result.id || result.reportUrl;

    if (ref) {
      print(`Stop the test early with:\n\n${cliTitle()} stop ${ref}\n`);
    }
  }
}

function evaluateAssertion (assertion, report) {
  const actual = report ? report[assertion.name] : undefined;
  let pass = false;

  if (assertion.operator === '==') {
    pass = actual === assertion.value;
  } else if (assertion.operator === '>=') {
    pass = actual >= assertion.value;
  } else if (assertion.operator === '<=') {
    pass = actual <= assertion.value;
  } else if (assertion.operator === '>') {
    pass = actual > assertion.value;
  } else if (assertion.operator === '<') {
    pass = actual < assertion.value;
  }

  return {
    assertion: `${assertion.name} ${assertion.operator} ${assertion.value}`,
    actual: actual === undefined ? null : actual,
    pass
  };
}

/**
 * The exit code for a test that ended in a stage, with these assertion results. A test that
 * failed or was canceled exits 2 whatever the assertions say; a failed assertion exits 3.
 */
function testExitCode (stage, assertionResults) {
  if (stage !== FINISHED) {
    return EXIT.TEST_NOT_FINISHED;
  } else if (assertionResults.some(r => !r.pass)) {
    return EXIT.ASSERTION_FAILED;
  } else {
    return EXIT.OK;
  }
}

module.exports = ({ api, out, sleep = nodeSleep, pollIntervalMs = STATUS_POLL_MS }) => {
  async function launchTest (options, projectId) {
    if (options.trigger) {
      const { trigger, label } = options;

      try {
        return await api.invokeTrigger(trigger, label);
      } catch (err) {
        const status = err && err.status ? ` (HTTP ${err.status})` : '';

        throw new CliError(`Unable to run test with trigger code ${trigger}${status}: ${err && err.message ? err.message : err}`, EXIT.ERROR);
      }
    }

    const { script, bots, location } = options;
    const parsedType = parseBotType(options.type);
    const type = parsedType.type;
    const rampUpPattern = options['ramp-up-pattern'] || 'linear';
    const rampUpMinutes = options['ramp-up-minutes'] || 1;
    const peakMinutes = options['peak-minutes'] || 1;
    const rampDownPattern = options['ramp-down-pattern'] || 'linear';
    const rampDownMinutes = options['ramp-down-minutes'] || 1;

    if (!location) {
      throw new CliError('Please specify a --location (the name of a cloud region or private engine).');
    } else if (!bots || bots <= 0 || bots > 10000) {
      throw new CliError('Please specify a --bots (an integer between 1 and 10000).');
    } else if (parsedType.error || !type || !apiBotTypes[type]) {
      throw new CliError(TYPE_ERROR);
    } else if (!['linear', 'natural', 'aggressive'].includes(rampUpPattern)) {
      throw new CliError('Please specify a --ramp-up-pattern of linear, natural, or aggressive.');
    } else if (!['linear', 'natural', 'delayed'].includes(rampDownPattern)) {
      throw new CliError('Please specify a --ramp-down-pattern of linear, natural, or delayed.');
    }

    let source;

    try {
      source = await fs.readFile(script, { encoding: 'utf8' });
    } catch (err) {
      throw new CliError(`Unable to load script from file ${script}`);
    }

    const engines = await api.listEngines();
    const engine = (engines || []).find(e => e.testRunningAllowed && e.name === location);

    if (!engine) {
      throw new CliError(`Invalid location: ${location}.`);
    }

    const population = {
      name: 'Group 1',
      count: Math.floor(bots),
      loadEngineId: engine.id,
      type: apiBotTypes[type],
      rampUp: {
        strategy: rampUpPattern,
        duration: rampUpMinutes * 60000
      },
      peakDuration: peakMinutes * 60000,
      rampDown: {
        strategy: rampDownPattern,
        duration: rampDownMinutes * 60000
      },
      commands: createCommandsFromSource(type, source)
    };

    try {
      return await api.launchTest(projectId, options.label, [population]);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        throw new CliError(`Your token isn't allowed to launch tests (HTTP ${err.status}): ${err.message}\nLaunching a test from --script needs a personal access token with Launch access.`, EXIT.ERROR);
      } else if (err.status) {
        throw new CliError(`Unable to launch test (HTTP ${err.status}): ${err.message}`, EXIT.ERROR);
      }

      throw err;
    }
  }

  async function poll (url, what) {
    let failures = 0;

    while (true) {
      try {
        return await api.getUrl(url);
      } catch (err) {
        if (err.status === 404 || ++failures >= MAX_CONSECUTIVE_POLL_FAILURES) {
          throw new CliError(`Unable to fetch the ${what}: ${err.message}`, EXIT.UNEXPECTED);
        }

        await sleep(pollIntervalMs);
      }
    }
  }

  async function watchTest (test, assertions) {
    let status;

    while (true) {
      status = await poll(test.statusUrl, 'test status');

      if (!status || ENDED.includes(status.stage)) {
        break;
      } else if (out.json) {
        out.progress(JSON.stringify(status));
      } else if (status.stage === STARTING) {
        out.progress('Test is starting...');
      } else if (status.stage === STOPPING) {
        out.progress('Test is stopping...');
      } else {
        status.runningUsers = (status.populations || []).map(p => p.runningUsers || 0).reduce((t, n) => t + n, 0);

        out.progress();
        out.progress(`[${formatHHMMSS(status.elapsedTime || 0)}]`);

        for (const statusKey of TEST_STATUS_KEYS) {
          out.progress(` - ${statusKey}: ${formatNumber(status[statusKey])}`);
        }
      }

      await sleep(pollIntervalMs);
    }

    const stage = status ? status.stage : null;
    let report = null;

    if (stage === FINISHED) {
      report = await poll(test.reportDataUrl, 'test report');

      if (report) {
        report.maxUsers = report.maxVirtualUsers;

        delete report['jsonDataByProvider'];
        delete report['urlsByTotalResponseTime'];
      }
    }

    const assertionResults = stage === FINISHED ? assertions.map(a => evaluateAssertion(a, report)) : [];
    const exitCode = testExitCode(stage, assertionResults);

    out.result({
      test,
      stage,
      finishReason: status ? status.finishReason || null : null,
      report,
      assertions: assertionResults,
      passed: exitCode === EXIT.OK
    }, print => {
      print();

      if (stage === FINISHED) {
        print('[Finished]');

        for (const reportKey of TEST_REPORT_KEYS) {
          print(` - ${reportKey}: ${formatNumber(report ? report[reportKey] : 0)}`);
        }
      } else if (stage === FAILED) {
        print('[Failed]');
      } else if (stage === CANCELED) {
        print('[Canceled]');
      } else {
        print('[Unknown] The test status could not be read.');
      }

      if (assertions.length) {
        print();
      }

      if (stage !== FINISHED && assertions.length) {
        print(`Assertions were not evaluated because the test didn't finish.`);
      }

      for (const result of assertionResults) {
        print(`${result.pass ? 'PASS' : 'FAIL'} [${result.assertion}] (actual: ${result.actual === null ? 'undefined' : result.actual})`);
      }
    });

    return exitCode;
  }

  return async function (options, evaluate, projectId = null) {
    let assertions = [];

    // Check the assertions before launching, so a typo doesn't leave a test running unwatched
    try {
      assertions = (options.assert || []).map(parseAssertion);
    } catch (err) {
      throw new CliError(err.message, EXIT.ERROR);
    }

    const test = await launchTest(options, projectId);

    if (evaluate) {
      if (out.json) {
        out.progress(JSON.stringify(test));
      } else {
        printLaunch(test, text => out.progress(text), { stopHint: true });
      }

      return await watchTest(test, assertions);
    } else {
      out.result(test, print => printLaunch(test, print, { stopHint: true }));

      return EXIT.OK;
    }
  };
};

module.exports.testExitCode = testExitCode;
module.exports.evaluateAssertion = evaluateAssertion;
