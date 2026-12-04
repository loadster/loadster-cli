const test = require('node:test');
const assert = require('node:assert/strict');
const { checkSession, resolveProject, findProject } = require('../js/utils/session');
const { fakeConfig, apiError } = require('./helpers');

const PROJECTS = [
  { id: 'p1', name: 'Shop' },
  { id: 'p2', name: 'Blog' },
  { id: 'p3', name: 'Blog' }
];

test('the session check uses GET /projects, not GET /team', async () => {
  const api = { listProjects: async () => PROJECTS, getTeam: async () => { throw new Error('should not be called'); } };

  assert.deepEqual(await checkSession({ api, config: fakeConfig() }), PROJECTS);
});

test('no token at all is a not-logged-in error', async () => {
  const api = { listProjects: async () => PROJECTS };

  await assert.rejects(checkSession({ api, config: fakeConfig({ token: null }) }), err => err.exitCode === 1 && /aren't logged in/.test(err.message));
});

test('a rejected token exits 1 and says which token', async () => {
  const api = { listProjects: async () => { throw apiError(401); } };

  await assert.rejects(checkSession({ api, config: fakeConfig({ envToken: 'env' }) }), err => err.exitCode === 1 && /LOADSTER_TOKEN/.test(err.message));
  await assert.rejects(checkSession({ api, config: fakeConfig() }), err => err.exitCode === 1 && /saved token/.test(err.message));
});

test('--project wins over LOADSTER_PROJECT, which wins over the saved project', () => {
  const config = fakeConfig({ projectId: 'p1', envProject: 'p2' });

  assert.equal(resolveProject({ option: 'Shop', config, projects: PROJECTS }), 'p1');
  assert.equal(resolveProject({ option: null, config, projects: PROJECTS }), 'p2');
  assert.equal(resolveProject({ option: null, config: fakeConfig({ projectId: 'p1' }), projects: PROJECTS }), 'p1');
});

test('an unknown or ambiguous project is an error', () => {
  const config = fakeConfig();

  assert.throws(() => resolveProject({ option: 'Nope', config, projects: PROJECTS }), /Project not found: Nope \(from --project\)/);
  assert.throws(() => resolveProject({ option: null, config: fakeConfig({ envProject: 'Nope' }), projects: PROJECTS }), /from LOADSTER_PROJECT/);
  assert.throws(() => resolveProject({ option: 'Blog', config, projects: PROJECTS }), /More than one project is named Blog/);
});

test('no project anywhere is an error that says how to choose one', () => {
  assert.throws(() => resolveProject({ option: null, config: fakeConfig(), projects: PROJECTS }), /--project/);
});

test('a saved project the token cannot see is an error', () => {
  assert.throws(() => resolveProject({ option: null, config: fakeConfig({ projectId: 'gone' }), projects: PROJECTS }), /isn't one your token can access/);
});

test('findProject prefers an ID match', () => {
  assert.equal(findProject([{ id: 'Blog', name: 'x' }, { id: 'p2', name: 'Blog' }], 'Blog').id, 'Blog');
});
