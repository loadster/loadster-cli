const POLL_INTERVAL_MS = 2000;
const PLAY_TIMEOUT_MS = 60 * 60 * 1000;
const MAX_CONSECUTIVE_POLL_FAILURES = 5;

const fs = require('fs/promises');
const colors = require('colors/safe');
const nodeSleep = require('sleep-promise');
const { CliError, EXIT } = require('../utils/control');
const { createCommandsFromSource } = require('../utils/converter');
const { resolvePlayType } = require('../utils/play');

function formatLogEntry (entry, json) {
  const text = entry && entry.text !== undefined ? String(entry.text) : '';
  const type = entry && entry.type;

  if (json) {
    return type === 'info' || type === 'warning' || type === 'error' ? `   ${text}` : text;
  } else if (type === 'info') {
    return colors.dim(`   ${text}`);
  } else if (type === 'warning') {
    return colors.red(colors.dim(`   ${text}`));
  } else if (type === 'error') {
    return colors.red(`   ${text}`);
  } else {
    return colors.bold(text);
  }
}

/**
 * The number of errors in a finished script run.
 */
function countErrors (run) {
  if (run && Number.isInteger(run.errors)) {
    return run.errors;
  }

  return (run?.log || []).filter(entry => entry && entry.type === 'error').length;
}

/**
 * Plays a script by ID or from a local file, then polls the script run (GET /projects/{projectId}/runs/{id})
 * until it ends and prints its log. Returns the exit code: 0, or 98 if the script had errors.
 */
module.exports = ({ api, out, sleep = nodeSleep, now = Date.now, pollIntervalMs = POLL_INTERVAL_MS, timeoutMs = PLAY_TIMEOUT_MS }) => {
  return async function play (options, projectId) {
    const { type, error } = resolvePlayType(options);

    if (error) {
      throw new CliError(error, EXIT.ERROR);
    }

    let commands = null;

    if (options.file) {
      let source;

      try {
        source = await fs.readFile(options.file, { encoding: 'utf8' });
      } catch (err) {
        throw new CliError(`The file ${options.file} wasn't found or could not be read!`, EXIT.ERROR);
      }

      commands = createCommandsFromSource(type, source);
    }

    let started;

    try {
      started = await api.playScript(projectId, options.file ? null : options.id, type, commands);
    } catch (err) {
      if (err.status && err.status !== 401 && err.status !== 403) {
        throw new CliError(`Unable to play the script: ${err.message}`, EXIT.ERROR);
      }

      throw err;
    }

    const scriptRunId = started && started.scriptRunId;
    const dashboardUrl = started && started.dashboardUrl;

    if (!scriptRunId) {
      throw new CliError('Unable to play the script: the API did not return a script run.', EXIT.UNEXPECTED);
    }

    const deadline = now() + timeoutMs;
    let run = null;
    let printed = 0;
    let failures = 0;
    let announced = null;

    while (true) {
      try {
        run = await api.getScriptRun(projectId, scriptRunId);
        failures = 0;
      } catch (err) {
        if (err.status === 401 || err.status === 403 || err.status === 404 || ++failures >= MAX_CONSECUTIVE_POLL_FAILURES) {
          throw new CliError(`Lost track of the script run: ${err.message}${dashboardUrl ? `\nSee it at ${dashboardUrl}` : ''}`, err.status === 401 || err.status === 403 ? EXIT.ERROR : EXIT.UNEXPECTED);
        }
      }

      if (run) {
        const state = run.endDate ? 'ended' : (run.startDate ? 'running' : 'queued');

        if (state !== announced && state !== 'ended') {
          out.warn(state === 'queued' ? 'Waiting for an engine to play the script...' : 'Playing the script...');
          announced = state;
        }

        const log = Array.isArray(run.log) ? run.log : [];

        if (log.length < printed) {
          printed = 0;
        }

        log.slice(printed).forEach(entry => out.progress(formatLogEntry(entry, out.json)));
        printed = log.length;

        if (run.endDate) {
          break;
        }
      }

      if (now() >= deadline) {
        throw new CliError(`Gave up waiting for the script to finish after ${Math.round(timeoutMs / 60000)} minutes.${dashboardUrl ? `\nSee it at ${dashboardUrl}` : ''}`, EXIT.UNEXPECTED);
      }

      await sleep(pollIntervalMs);
    }

    const errors = countErrors(run);

    out.result({
      scriptRunId,
      dashboardUrl,
      status: errors > 0 ? 'failed' : 'succeeded',
      errors,
      startDate: run.startDate || null,
      endDate: run.endDate || null
    }, print => {
      print();
      print(`View the full script run results at ${dashboardUrl}`);
      print();
    });

    return errors > 0 ? EXIT.SCRIPT_ERRORS : EXIT.OK;
  };
};

module.exports.countErrors = countErrors;
