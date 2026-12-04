const path = require('path');
const process = require('process');
const ospath = require('ospath');

const AUTH_TOKEN = 'loadster.api.token';
const PROJECT_ID = 'loadster.project.id';
const LEGACY_TEAM_ID = 'loadster.team.id';

let storage = null;

function getStorage () {
  if (!storage) {
    const LocalStorage = require('node-localstorage').LocalStorage;

    storage = new LocalStorage(path.join(ospath.data(), 'Loadster', 'loadster-cli'));
  }

  return storage;
}

function fromEnvironment (name) {
  const value = process.env[name];

  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

module.exports = {
  /** The token to authenticate with: LOADSTER_TOKEN if it's set, otherwise the one saved by login. */
  getAuthToken () {
    return fromEnvironment('LOADSTER_TOKEN') || getStorage().getItem(AUTH_TOKEN);
  },
  isAuthTokenFromEnvironment () {
    return !!fromEnvironment('LOADSTER_TOKEN');
  },
  setAuthToken (token) {
    getStorage().setItem(AUTH_TOKEN, token);
    getStorage().removeItem(LEGACY_TEAM_ID);
  },
  removeAuthToken () {
    getStorage().removeItem(AUTH_TOKEN);
    getStorage().removeItem(LEGACY_TEAM_ID);
  },
  /** The project saved by 'projects use'. */
  getProjectId () {
    return getStorage().getItem(PROJECT_ID);
  },
  setProjectId (projectId) {
    getStorage().setItem(PROJECT_ID, projectId);
  },
  /** LOADSTER_PROJECT, an ID or name that overrides the saved project. */
  getProjectFromEnvironment () {
    return fromEnvironment('LOADSTER_PROJECT');
  },
  getApiBaseUrl () {
    return (fromEnvironment('LOADSTER_API_URL') || 'https://api.loadster.com').replace(/\/+$/, '');
  }
};
