const { apiBotTypes } = require('./converter');

const TYPE_ERROR = 'Please specify a --type of protocol, browser, or playwright.';

/**
 * Normalizes a --type option. Returns { type } (null when not given) or { error }.
 */
function parseBotType (type) {
  const requested = typeof type === 'string' ? type.trim().toLowerCase() : null;

  if (requested && !apiBotTypes[requested]) {
    return { error: TYPE_ERROR };
  } else {
    return { type: requested || null };
  }
}

/**
 * Works out the bot type to send when playing a script.
 *
 * A script played by ID always plays with its own type, so --type is optional there. A local file
 * has no type of its own, so it plays as a protocol script unless --type says otherwise.
 *
 * Returns { type } on success or { error } if --type isn't a known bot type.
 */
function resolvePlayType ({ file, type }) {
  const parsed = parseBotType(type);

  if (parsed.error) {
    return parsed;
  } else if (file) {
    return { type: parsed.type || 'protocol' };
  } else {
    return { type: parsed.type };
  }
}

module.exports = { resolvePlayType, parseBotType, TYPE_ERROR };
