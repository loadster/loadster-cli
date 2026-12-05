const { createOutput } = require('../js/utils/output');

/** An output that records what a command wrote to stdout and stderr. */
function captureOutput (json = false) {
  const stdout = [];
  const stderr = [];
  const out = createOutput({
    json,
    stdout: { write: s => stdout.push(s) },
    stderr: { write: s => stderr.push(s) }
  });

  return {
    out,
    stdout: () => stdout.join(''),
    stderr: () => stderr.join('')
  };
}

/** A config with no disk storage behind it. */
function fakeConfig ({ token = 'stored-token', envToken = null, projectId = null, envProject = null } = {}) {
  const state = { token, projectId };

  return {
    state,
    getAuthToken: () => envToken || state.token,
    isAuthTokenFromEnvironment: () => !!envToken,
    setAuthToken: t => { state.token = t; },
    removeAuthToken: () => { state.token = null; },
    getProjectId: () => state.projectId,
    setProjectId: id => { state.projectId = id; },
    getProjectFromEnvironment: () => envProject,
    getApiBaseUrl: () => 'https://api.example.test'
  };
}

function apiError (status, message = `HTTP ${status}`) {
  const { ApiError } = require('../js/utils/api');

  return new ApiError(status, message);
}

module.exports = { captureOutput, fakeConfig, apiError };
