const path = require('path');

/**
 * The command name to show in usage and hints. When the CLI is run through the
 * npm bin shim, process.title is usually "node".
 */
function cliTitle () {
  const base = path.basename(process.title || '');

  return !base || /^node(\.exe)?$/i.test(base) ? 'loadster' : base;
}

module.exports = { cliTitle };
