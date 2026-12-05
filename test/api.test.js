const test = require('node:test');
const assert = require('node:assert/strict');
const createApi = require('../js/utils/api');
const { fakeConfig } = require('./helpers');

function fakeFetch (responses) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    const r = responses.shift() || { status: 200, body: '' };

    return {
      ok: r.status >= 200 && r.status < 300,
      status: r.status,
      text: async () => r.body
    };
  };

  return { fetch, calls };
}

function decodeAuth (header) {
  return Buffer.from(header.replace(/^Basic /, ''), 'base64').toString();
}

test('sends the token to the API', async () => {
  const { fetch, calls } = fakeFetch([{ status: 200, body: '[]' }]);
  const api = createApi({ config: fakeConfig({ token: 'pat-123' }), fetch });

  assert.deepEqual(await api.listProjects(), []);
  assert.equal(calls[0].url, 'https://api.example.test/projects');
  assert.equal(decodeAuth(calls[0].options.headers.Authorization), 'token:pat-123');
});

test('login can check a token that is not saved yet', async () => {
  const { fetch, calls } = fakeFetch([{ status: 200, body: '[]' }]);
  const api = createApi({ config: fakeConfig({ token: null }), fetch });

  await api.listProjects({ token: 'candidate' });
  assert.equal(decodeAuth(calls[0].options.headers.Authorization), 'token:candidate');
});

test('a trigger and absolute status URLs carry no token', async () => {
  const { fetch, calls } = fakeFetch([{ status: 200, body: '{}' }, { status: 200, body: '{}' }]);
  const api = createApi({ config: fakeConfig({ token: 'pat-123' }), fetch });

  await api.invokeTrigger('abc def', 'my label');
  await api.getUrl('https://api.example.test/t/xyz/status');

  assert.equal(calls[0].url, 'https://api.example.test/s/abc%20def?label=my%20label');
  assert.equal(calls[0].options.method, 'POST');
  assert.equal(calls[0].options.headers.Authorization, undefined);
  assert.equal(calls[1].options.headers.Authorization, undefined);
});

test('an HTTP error carries its status and the API message', async () => {
  const { fetch } = fakeFetch([{ status: 403, body: '{"status":403,"message":"Access is denied"}' }]);
  const api = createApi({ config: fakeConfig(), fetch });

  await assert.rejects(api.listProjects(), err => {
    assert.equal(err.status, 403);
    assert.equal(err.response.status, 403);
    assert.equal(err.message, 'Access is denied');
    return true;
  });
});

test('an empty response body, like stop and kill return, is null', async () => {
  const { fetch, calls } = fakeFetch([{ status: 200, body: '' }, { status: 200, body: '' }]);
  const api = createApi({ config: fakeConfig(), fetch });

  assert.equal(await api.stopTest('t1'), null);
  assert.equal(await api.killTest('t1'), null);
  assert.equal(calls[0].url, 'https://api.example.test/cloud/tests/t1/actions/stop');
  assert.equal(calls[1].url, 'https://api.example.test/cloud/tests/t1/actions/kill');
  assert.equal(calls[1].options.method, 'POST');
});

test('playing a script by ID leaves the type out unless given', async () => {
  const { fetch, calls } = fakeFetch([{ status: 200, body: '{}' }, { status: 200, body: '{}' }]);
  const api = createApi({ config: fakeConfig(), fetch });

  await api.playScript('p1', 's1', null);
  await api.playScript('p1', null, 'playwright', [{ type: 'playwright', code: 'x' }]);

  assert.equal(JSON.parse(calls[0].options.body).type, undefined);
  assert.equal(JSON.parse(calls[1].options.body).type, 'PLAYWRIGHT');
});

test('polls the public script run endpoint', async () => {
  const { fetch, calls } = fakeFetch([{ status: 200, body: '{"id":"r1"}' }]);
  const api = createApi({ config: fakeConfig(), fetch });

  assert.deepEqual(await api.getScriptRun('p1', 'r1'), { id: 'r1' });
  assert.equal(calls[0].url, 'https://api.example.test/projects/p1/runs/r1');
});

test('a network failure names the host it could not reach', async () => {
  const api = createApi({ config: fakeConfig(), fetch: async () => { throw new TypeError('fetch failed'); } });

  await assert.rejects(api.listProjects(), /Couldn't reach https:\/\/api\.example\.test/);
});
