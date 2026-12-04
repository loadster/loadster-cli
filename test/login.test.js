const test = require('node:test');
const assert = require('node:assert/strict');
const createLogin = require('../js/commands/login');
const createLogout = require('../js/commands/logout');
const { captureOutput, fakeConfig, apiError } = require('./helpers');

function setup ({ accept = true, envToken = null, tty = false, stdin = 'pat-from-stdin\n', hidden = 'pat-typed' } = {}) {
  const config = fakeConfig({ token: null, envToken });
  const output = captureOutput();
  const checked = [];
  const api = {
    listProjects: async ({ token } = {}) => {
      checked.push(token);
      if (!accept) throw apiError(401);
      return [{ id: 'p1' }, { id: 'p2' }];
    }
  };
  const login = createLogin({ api, config, out: output.out, readStdin: async () => stdin, readHiddenInput: async () => hidden, isTTY: () => tty });

  return { login, config, output, checked };
}

test('--token-stdin reads the token, checks it with GET /projects, and saves it', async () => {
  const { login, config, output, checked } = setup();

  await login({ 'token-stdin': true });

  assert.deepEqual(checked, ['pat-from-stdin']);
  assert.equal(config.state.token, 'pat-from-stdin');
  assert.match(output.stdout(), /Logged in\. Your token can access 2 projects\./);
});

test('on a terminal it prompts for the token', async () => {
  const { login, config } = setup({ tty: true });

  await login({});
  assert.equal(config.state.token, 'pat-typed');
});

test('a rejected token is not saved', async () => {
  const { login, config } = setup({ accept: false });

  await assert.rejects(login({ 'token-stdin': true }), err => err.exitCode === 1 && /wasn't accepted/.test(err.message));
  assert.equal(config.state.token, null);
});

test('without a terminal or --token-stdin it says how to log in', async () => {
  const { login } = setup({ tty: false });

  await assert.rejects(login({}), /--token-stdin/);
});

test('an empty token is an error', async () => {
  const { login } = setup({ stdin: '  \n' });

  await assert.rejects(login({ 'token-stdin': true }), /No token was given/);
});

test('warns when LOADSTER_TOKEN will override the saved token', async () => {
  const { login, output } = setup({ envToken: 'env' });

  await login({ 'token-stdin': true });
  assert.match(output.stderr(), /LOADSTER_TOKEN is set/);
});

test('--json prints the result as JSON', async () => {
  const config = fakeConfig({ token: null });
  const output = captureOutput(true);
  const login = createLogin({ api: { listProjects: async () => [] }, config, out: output.out, readStdin: async () => 'x' });

  await login({ 'token-stdin': true });
  assert.deepEqual(JSON.parse(output.stdout()), { loggedIn: true, projects: 0 });
});

test('logout forgets the saved token', async () => {
  const config = fakeConfig({ token: 'saved' });
  const output = captureOutput(true);

  await createLogout({ config, out: output.out })();

  assert.equal(config.state.token, null);
  assert.deepEqual(JSON.parse(output.stdout()), { loggedOut: true });
});
