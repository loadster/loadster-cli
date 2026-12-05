/**
 * Exit codes. CI scripts rely on these, so treat them as part of the CLI's interface.
 */
const EXIT = {
  OK: 0,
  ERROR: 1,
  TEST_NOT_FINISHED: 2,
  ASSERTION_FAILED: 3,
  SCRIPT_ERRORS: 98,
  UNEXPECTED: 99
};

/**
 * An error the CLI reports to the user and exits with, rather than a crash.
 */
class CliError extends Error {
  constructor (message, exitCode = EXIT.ERROR) {
    super(message);
    this.name = 'CliError';
    this.exitCode = exitCode;
  }
}

// command-line-args throws these for a bad invocation
const ARGUMENT_ERRORS = ['UNKNOWN_OPTION', 'UNKNOWN_VALUE', 'ALREADY_SET', 'INVALID_DEFINITIONS'];

/**
 * The exit code for an error thrown out of a command.
 */
function exitCodeFor (err) {
  if (err instanceof CliError) {
    return err.exitCode;
  } else if (err && ARGUMENT_ERRORS.includes(err.name)) {
    return EXIT.ERROR;
  } else if (err && Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    return EXIT.ERROR;
  } else {
    return EXIT.UNEXPECTED;
  }
}

/**
 * A readable message for an error thrown out of a command.
 */
function messageFor (err) {
  if (err && (err.status === 401 || err.status === 403)) {
    return `Not authorized (HTTP ${err.status}): ${err.message}\nCheck that you're logged in with 'loadster login' (or LOADSTER_TOKEN is set) and that your personal access token has enough access.`;
  } else if (err && ARGUMENT_ERRORS.includes(err.name)) {
    return `${err.message}. Add --help after the command to see its options.`;
  } else if (err && err.message) {
    return err.message;
  } else {
    return String(err);
  }
}

module.exports = {
  EXIT,
  CliError,
  exitCodeFor,
  messageFor
};
