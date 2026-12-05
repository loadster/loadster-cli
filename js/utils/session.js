const { CliError, EXIT } = require('./control');

const TOKEN_HELP = `Create a personal access token at https://loadster.com/dashboard/agents and log in with 'loadster login', or set LOADSTER_TOKEN.`;

/**
 * Checks that there's a token and the API accepts it, using GET /projects (part of the public API,
 * so any personal access token can call it). Returns the projects, which callers use to resolve
 * --project without asking again.
 */
async function checkSession ({ api, config }) {
  if (!config.getAuthToken()) {
    throw new CliError(`You aren't logged in! ${TOKEN_HELP}`, EXIT.ERROR);
  }

  try {
    return await api.listProjects();
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      const which = config.isAuthTokenFromEnvironment() ? 'The token in LOADSTER_TOKEN' : 'Your saved token';

      throw new CliError(`${which} wasn't accepted (HTTP ${err.status}). It may have expired or been revoked. ${TOKEN_HELP}`, EXIT.ERROR);
    }

    throw err;
  }
}

/**
 * Finds a project by exact ID, or else by exact name. Throws if a name matches more than one.
 */
function findProject (projects, idOrName) {
  const byId = (projects || []).find(p => p.id === idOrName);

  if (byId) {
    return byId;
  }

  const byName = (projects || []).filter(p => p.name === idOrName);

  if (byName.length > 1) {
    throw new CliError(`More than one project is named ${idOrName}. Use its ID instead: ${byName.map(p => p.id).join(', ')}`, EXIT.ERROR);
  }

  return byName[0] || null;
}

/**
 * The project ID a command should use: --project, then LOADSTER_PROJECT, then the one saved
 * with 'projects use'.
 */
function resolveProject ({ option, config, projects }) {
  const requested = (typeof option === 'string' && option.trim()) || config.getProjectFromEnvironment();

  if (requested) {
    const project = findProject(projects, requested);

    if (!project) {
      const source = option ? '--project' : 'LOADSTER_PROJECT';

      throw new CliError(`Project not found: ${requested} (from ${source}). Run 'loadster projects list' to see the projects your token can access.`, EXIT.ERROR);
    }

    return project.id;
  }

  const saved = config.getProjectId();

  if (!saved) {
    throw new CliError(`No project selected! Pass --project <id|name>, set LOADSTER_PROJECT, or choose one with 'loadster projects use <id|name>'.`, EXIT.ERROR);
  }

  if (projects && !projects.some(p => p.id === saved)) {
    throw new CliError(`The project saved with 'projects use' (${saved}) isn't one your token can access. Choose another with 'loadster projects use <id|name>' or pass --project.`, EXIT.ERROR);
  }

  return saved;
}

module.exports = { checkSession, findProject, resolveProject, TOKEN_HELP };
