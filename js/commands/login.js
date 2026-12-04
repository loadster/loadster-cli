const { CliError, EXIT } = require('../utils/control');
const { TOKEN_HELP } = require('../utils/session');
const input = require('../utils/input');

/**
 * Logs in with a personal access token, from a hidden prompt or from stdin with --token-stdin.
 * The token is checked against the API before it's saved.
 */
module.exports = ({ api, config, out, readHiddenInput = input.readHiddenInput, readStdin = input.readStdin, isTTY = () => !!process.stdin.isTTY }) => {
  return async function login (options = {}) {
    let token;

    if (options['token-stdin']) {
      token = (await readStdin()).trim();
    } else if (isTTY()) {
      out.warn('Paste a personal access token from https://loadster.com/dashboard/agents');
      token = (await readHiddenInput('Personal access token: ')).trim();
    } else {
      throw new CliError(`There's no terminal to prompt for a token. Pipe one in with 'loadster login --token-stdin', or set LOADSTER_TOKEN instead of logging in.`, EXIT.ERROR);
    }

    if (!token) {
      throw new CliError(`No token was given. ${TOKEN_HELP}`, EXIT.ERROR);
    }

    let projects;

    try {
      projects = await api.listProjects({ token });
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        throw new CliError(`That token wasn't accepted (HTTP ${err.status}). Check that you copied the whole personal access token and that it hasn't expired or been revoked.`, EXIT.ERROR);
      }

      throw err;
    }

    config.setAuthToken(token);

    const count = (projects || []).length;

    if (config.isAuthTokenFromEnvironment()) {
      out.warn('Note: LOADSTER_TOKEN is set, so it is used instead of the token you just saved until you unset it.');
    }

    out.result({ loggedIn: true, projects: count }, print => {
      print(`Logged in. Your token can access ${count} project${count === 1 ? '' : 's'}.`);
    });
  };
};
