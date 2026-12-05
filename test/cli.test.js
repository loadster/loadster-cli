const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const MAIN = path.join(__dirname, '..', 'js', 'main.js');

/**
 * Runs the CLI against a fake API, with its own empty config directory.
 */
async function withServer (handler, fn) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';

    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const auth = req.headers.authorization ? Buffer.from(req.headers.authorization.replace(/^Basic /, ''), 'base64').toString() : null;
      const request = { method: req.method, url: req.url, auth, body };

      requests.push(request);

      const [status, payload] = handler(request) || [404, { message: 'not found' }];

      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(payload === undefined ? '' : JSON.stringify(payload));
    });
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'loadster-cli-home-'));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  const cli = (argv, { env = {}, input } = {}) => new Promise(resolve => {
    const child = execFile(process.execPath, [MAIN, ...argv], {
      env: { PATH: process.env.PATH, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), XDG_DATA_HOME: path.join(home, '.local', 'share'), APPDATA: home, LOADSTER_API_URL: baseUrl, ...env }
    }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout, stderr });
    });

    child.stdin.end(input || '');
  });

  try {
    await fn({ cli, requests, baseUrl });
  } finally {
    server.close();
  }
}

const PROJECTS = [{ id: 'p1', name: 'Shop', scripts: [], scenarios: [] }];

test('start with a trigger code needs no login and sends no token', async () => {
  await withServer(req => req.url.startsWith('/s/abc') ? [200, { message: 'Test launched!', reportUrl: 'https://loadster.test/projects/p1/tests/tr1' }] : null, async ({ cli, requests }) => {
    const result = await cli(['start', 'abc', '--json']);

    assert.equal(result.code, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout).message, 'Test launched!');
    assert.deepEqual(requests.map(r => `${r.method} ${r.url.split('?')[0]}`), ['POST /s/abc']);
    assert.equal(requests[0].auth, null);
  });
});

test('login --token-stdin saves a token that later commands use, and LOADSTER_TOKEN overrides it', async () => {
  await withServer(req => req.url === '/projects' ? [200, PROJECTS] : null, async ({ cli, requests }) => {
    const login = await cli(['login', '--token-stdin'], { input: 'saved-pat\n' });

    assert.equal(login.code, 0, login.stderr);
    assert.equal(requests[0].auth, 'token:saved-pat');

    const list = await cli(['projects', 'list', '--json']);

    assert.equal(list.code, 0, list.stderr);
    assert.deepEqual(JSON.parse(list.stdout), PROJECTS);
    assert.equal(requests[1].auth, 'token:saved-pat');

    await cli(['projects', 'list'], { env: { LOADSTER_TOKEN: 'env-pat' } });
    assert.equal(requests[2].auth, 'token:env-pat');
    assert.ok(!requests.some(r => r.url === '/team'));
  });
});

test('a 403 exits 1, not 99', async () => {
  await withServer(() => [403, { status: 403, message: 'Access is denied' }], async ({ cli }) => {
    const result = await cli(['projects', 'list'], { env: { LOADSTER_TOKEN: 'read-only' } });

    assert.equal(result.code, 1);
    assert.match(result.stderr, /wasn't accepted \(HTTP 403\)/);
  });
});

test('play uses LOADSTER_PROJECT by name and polls the script run instead of Pusher', async () => {
  let polls = 0;

  await withServer(req => {
    if (req.url === '/projects') {
      return [200, PROJECTS];
    } else if (req.url === '/player/script/actions/start') {
      return [200, { scriptRunId: 'r1', dashboardUrl: 'https://loadster.test/projects/p1/runs/r1' }];
    } else if (req.url === '/projects/p1/runs/r1') {
      return [200, ++polls < 2 ? { id: 'r1', log: [] } : { id: 'r1', startDate: 'x', endDate: 'y', errors: 1, log: [{ type: 'error', text: 'boom' }] }];
    }
  }, async ({ cli, requests }) => {
    const result = await cli(['play', 's1', '--json'], { env: { LOADSTER_TOKEN: 'pat', LOADSTER_PROJECT: 'Shop' } });

    assert.equal(result.code, 98, result.stderr);
    assert.equal(JSON.parse(result.stdout).errors, 1);
    assert.match(result.stderr, /boom/);
    assert.deepEqual(JSON.parse(requests.find(r => r.url === '/player/script/actions/start').body).projectId, 'p1');
  });
});

test('play with no project anywhere exits 1', async () => {
  await withServer(req => req.url === '/projects' ? [200, PROJECTS] : null, async ({ cli }) => {
    const result = await cli(['play', 's1'], { env: { LOADSTER_TOKEN: 'pat' } });

    assert.equal(result.code, 1);
    assert.match(result.stderr, /No project selected/);
  });
});

test('stop and kill call the public test actions', async () => {
  await withServer(req => {
    if (req.url === '/projects') {
      return [200, PROJECTS];
    } else if (req.url === '/cloud/tests/ct1') {
      return [200, { id: 'ct1', dateStarted: 'x' }];
    } else if (req.method === 'POST' && /^\/cloud\/tests\/ct1\/actions\/(stop|kill)$/.test(req.url)) {
      return [200, undefined];
    }
  }, async ({ cli, requests }) => {
    const stop = await cli(['stop', 'ct1', '--json'], { env: { LOADSTER_TOKEN: 'pat' } });
    const kill = await cli(['kill', 'ct1'], { env: { LOADSTER_TOKEN: 'pat' } });

    assert.equal(stop.code, 0, stop.stderr);
    assert.equal(kill.code, 0, kill.stderr);
    assert.deepEqual(JSON.parse(stop.stdout), { id: 'ct1', action: 'stop', alreadyEnded: false });
    assert.ok(requests.some(r => r.method === 'POST' && r.url === '/cloud/tests/ct1/actions/stop'));
    assert.ok(requests.some(r => r.method === 'POST' && r.url === '/cloud/tests/ct1/actions/kill'));
  });
});

test('version --json', async () => {
  await withServer(() => null, async ({ cli }) => {
    const result = await cli(['version', '--json']);

    assert.equal(result.code, 0);
    assert.equal(JSON.parse(result.stdout).version, require('../package.json').version);
  });
});
