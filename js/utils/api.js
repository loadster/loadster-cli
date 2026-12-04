const { apiBotTypes } = require('./converter');

const DEFAULT_TIMEOUT_MS = 10000;

/**
 * An HTTP error from the Loadster API. err.status is the HTTP status; err.response.status is kept
 * for older callers.
 */
class ApiError extends Error {
  constructor (status, message, body) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
    this.response = { status };
  }
}

function errorMessage (status, text) {
  try {
    const body = JSON.parse(text);
    const message = body && (body.message || body.error);

    if (message) {
      return String(message);
    }
  } catch (err) {
    // not JSON
  }

  const trimmed = (text || '').trim();

  return trimmed && trimmed.length <= 300 && !trimmed.startsWith('<') ? trimmed : `HTTP ${status}`;
}

function parseBody (text) {
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch (err) {
    return text;
  }
}

module.exports = ({ config, fetch = globalThis.fetch, timeout = DEFAULT_TIMEOUT_MS } = {}) => {
  if (!config) {
    config = require('./config');
  }

  /**
   * Makes a request. Relative URLs go to the Loadster API with the current token. Absolute URLs
   * (like the status URLs a launch returns) and requests with auth: false carry no token, so a
   * trigger code works without one and a token never goes anywhere but the API.
   */
  async function request (url, { method = 'GET', body, auth = true, token } = {}) {
    const baseUrl = config.getApiBaseUrl();
    const absolute = /^https?:/i.test(url);
    const fullUrl = absolute ? url : baseUrl + url;
    const secret = auth && !absolute ? (token || config.getAuthToken()) : null;
    const headers = { Accept: 'application/json' };

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    if (secret) {
      headers.Authorization = `Basic ${Buffer.from(`token:${secret}`).toString('base64')}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      let response;

      try {
        response = await fetch(fullUrl, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal
        });
      } catch (err) {
        const reason = err && err.name === 'AbortError' ? `timed out after ${timeout / 1000} seconds` : (err && err.cause && err.cause.message) || (err && err.message) || String(err);

        throw new Error(`Couldn't reach ${new URL(fullUrl).origin}: ${reason}`);
      }

      const text = await response.text();

      if (!response.ok) {
        throw new ApiError(response.status, errorMessage(response.status, text), parseBody(text));
      }

      return parseBody(text);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    request,
    async listProjects ({ token } = {}) {
      return await request('/projects', { token });
    },
    async listEngines () {
      return await request('/engines?includeCloud=true');
    },
    async invokeTrigger (triggerCode, label) {
      return await request(`/s/${encodeURIComponent(triggerCode)}?label=${encodeURIComponent(label || '')}`, { method: 'POST', auth: false });
    },
    async playScript (projectId, scriptId, type, commands) {
      return await request('/player/script/actions/start', {
        method: 'POST',
        body: {
          projectId,
          scriptId: scriptId || null,
          commands: commands || undefined,
          source: 'CLI',
          // When playing by ID, the script's own type is used, so the type may be left out
          type: type ? apiBotTypes[type.toLowerCase()] : undefined
        }
      });
    },
    async getScriptRun (projectId, scriptRunId) {
      return await request(`/projects/${encodeURIComponent(projectId)}/runs/${encodeURIComponent(scriptRunId)}`);
    },
    async launchTest (projectId, label, populations) {
      return await request('/cloud/tests', {
        method: 'POST',
        body: {
          repositoryProjectId: projectId,
          label,
          populations,
          source: 'cli'
        }
      });
    },
    async getCloudTest (id) {
      return await request(`/cloud/tests/${encodeURIComponent(id)}`);
    },
    async findCloudTests (projectId, testRunId) {
      return await request(`/cloud/tests?project=${encodeURIComponent(projectId)}&test=${encodeURIComponent(testRunId)}`);
    },
    async stopTest (id) {
      return await request(`/cloud/tests/${encodeURIComponent(id)}/actions/stop`, { method: 'POST' });
    },
    async killTest (id) {
      return await request(`/cloud/tests/${encodeURIComponent(id)}/actions/kill`, { method: 'POST' });
    },
    async getUrl (url) {
      return await request(url);
    }
  };
};

module.exports.ApiError = ApiError;
