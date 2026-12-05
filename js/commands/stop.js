const { CliError, EXIT } = require('../utils/control');

const REPORT_URL = /\/projects\/([^/?#]+)\/tests\/([^/?#]+)/;

/**
 * Finds the load test a reference points to: a load test ID (the id a launch from --script prints)
 * or a test report URL like https://loadster.com/dashboard/projects/{projectId}/tests/{testId},
 * which every launch prints, including one from a trigger code.
 */
async function resolveLoadTest (api, ref) {
  const match = String(ref).match(REPORT_URL);

  if (match) {
    const tests = await api.findCloudTests(decodeURIComponent(match[1]), decodeURIComponent(match[2]));

    if (!tests || !tests.length) {
      throw new CliError(`No load test was found for ${ref}. It may have already ended, or the URL may be wrong.`, EXIT.ERROR);
    }

    return tests[0];
  }

  try {
    return await api.getCloudTest(ref);
  } catch (err) {
    if (err.status === 404) {
      throw new CliError(`Load test not found: ${ref}`, EXIT.ERROR);
    }

    throw err;
  }
}

function hasEnded (test) {
  return !!(test && (test.dateFinished || test.dateCanceled));
}

/**
 * Stops a running load test gracefully (stop) or immediately (kill).
 */
module.exports = ({ api, out }) => {
  return async function stop (ref, { immediate = false } = {}) {
    const action = immediate ? 'kill' : 'stop';

    if (!ref) {
      throw new CliError(`Please specify the load test to ${action}, by its ID or its test report URL.`, EXIT.ERROR);
    }

    try {
      const test = await resolveLoadTest(api, ref);

      if (hasEnded(test)) {
        out.result({ id: test.id, action, alreadyEnded: true }, print => print(`Load test ${test.id} has already ended.`));

        return EXIT.OK;
      }

      if (immediate) {
        await api.killTest(test.id);
      } else {
        await api.stopTest(test.id);
      }

      out.result({ id: test.id, action, alreadyEnded: false }, print => {
        print(immediate ? `Killing load test ${test.id} immediately.` : `Stopping load test ${test.id}.`);
      });

      return EXIT.OK;
    } catch (err) {
      if (err instanceof CliError) {
        throw err;
      }

      if (err.status === 401 || err.status === 403) {
        throw new CliError(`Your token isn't allowed to ${action} tests (HTTP ${err.status}): ${err.message}\nStopping or killing a test needs a personal access token with Launch access.`, EXIT.ERROR);
      }

      throw err;
    }
  };
};

module.exports.resolveLoadTest = resolveLoadTest;
