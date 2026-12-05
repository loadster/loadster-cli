/**
 * Where a command writes. With --json the result goes to stdout as JSON and everything else
 * (progress, logs, hints) goes to stderr, so stdout can be piped straight into a JSON parser.
 * Without --json, results and progress are both human-friendly text on stdout.
 */
function createOutput ({ json = false, stdout = process.stdout, stderr = process.stderr } = {}) {
  const writeLine = (stream, text = '') => stream.write(`${text}\n`);

  return {
    json,
    /** Progress or log output that isn't the command's result. */
    progress (text = '') {
      writeLine(json ? stderr : stdout, text);
    },
    /** A warning or hint, always on stderr. */
    warn (text = '') {
      writeLine(stderr, text);
    },
    /** The command's result: the object as JSON with --json, otherwise whatever human() prints. */
    result (value, human) {
      if (json) {
        writeLine(stdout, JSON.stringify(value, null, 2));
      } else if (human) {
        human((text = '') => writeLine(stdout, text));
      }
    }
  };
}

module.exports = { createOutput };
