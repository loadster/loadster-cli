#!/usr/bin/env node

const process = require('process');
const args = require('command-line-args');
const colors = require('colors/safe');
const config = require('./utils/config');
const { createOutput } = require('./utils/output');
const { EXIT, exitCodeFor, messageFor } = require('./utils/control');
const { checkSession, resolveProject } = require('./utils/session');
const api = require('./utils/api')({ config });
const usage = require('./commands/usage')();

const MAIN_OPTIONS = [
  { name: 'command', defaultOption: true },
  { name: 'version', alias: 'v', type: Boolean },
  { name: 'help', alias: 'h', type: Boolean }
];

const COMMON_OPTIONS = [
  { name: 'json', type: Boolean },
  { name: 'help', alias: 'h', type: Boolean }
];

const LOGIN_OPTIONS = [
  ...COMMON_OPTIONS,
  { name: 'token-stdin', type: Boolean }
];

const START_OPTIONS = [
  ...COMMON_OPTIONS,
  { name: 'trigger', type: String, defaultOption: true },
  { name: 'script', type: String },
  { name: 'type', type: String },
  { name: 'bots', type: Number },
  { name: 'location', type: String },
  { name: 'ramp-up-minutes', type: Number },
  { name: 'ramp-up-pattern', type: String },
  { name: 'peak-minutes', type: Number },
  { name: 'ramp-down-minutes', type: Number },
  { name: 'ramp-down-pattern', type: String },
  { name: 'label', type: String },
  { name: 'project', type: String }
];

const RUN_OPTIONS = [
  ...START_OPTIONS,
  { name: 'assert', type: String, multiple: true }
];

const PLAY_OPTIONS = [
  ...COMMON_OPTIONS,
  { name: 'id', type: String, defaultOption: true },
  { name: 'file', type: String, alias: 'f' },
  { name: 'type', type: String, alias: 't' },
  { name: 'project', type: String }
];

const STOP_OPTIONS = [
  ...COMMON_OPTIONS,
  { name: 'test', type: String, defaultOption: true }
];

const PROJECTS_OPTIONS = [
  ...COMMON_OPTIONS,
  { name: 'args', type: String, multiple: true, defaultOption: true }
];

async function main () {
  const options = args(MAIN_OPTIONS, { stopAtFirstUnknown: true });
  const command = options['command'];
  const argv = options._unknown || [];
  const parse = (definitions) => args(definitions, { argv });

  if (options['help'] && !command) {
    return usage(EXIT.OK, 'help');
  } else if (options['version'] || command === 'version') {
    const versionOptions = parse(COMMON_OPTIONS);

    return require('./commands/version')({ out: createOutput(versionOptions) })();
  } else if (command === 'login') {
    const loginOptions = parse(LOGIN_OPTIONS);

    if (loginOptions.help) {
      return usage(EXIT.OK, command);
    }

    return require('./commands/login')({ api, config, out: createOutput(loginOptions) })(loginOptions);
  } else if (command === 'logout') {
    const logoutOptions = parse(COMMON_OPTIONS);

    if (logoutOptions.help) {
      return usage(EXIT.OK, command);
    }

    return require('./commands/logout')({ config, out: createOutput(logoutOptions) })();
  } else if (command === 'play') {
    const playOptions = parse(PLAY_OPTIONS);

    if (playOptions.help) {
      return usage(EXIT.OK, command);
    } else if (!playOptions.id && !playOptions.file) {
      return usage(EXIT.ERROR, command, 'Please specify a script.');
    }

    const projects = await checkSession({ api, config });
    const projectId = resolveProject({ option: playOptions.project, config, projects });
    const out = createOutput(playOptions);

    return require('./commands/script')({ api, out })(playOptions, projectId);
  } else if (command === 'start' || command === 'run') {
    const testOptions = parse(command === 'run' ? RUN_OPTIONS : START_OPTIONS);

    if (testOptions.help) {
      return usage(EXIT.OK, command);
    } else if (!testOptions.trigger && !testOptions.script) {
      return usage(EXIT.ERROR, command);
    }

    let projectId = null;

    // A trigger code is all a trigger launch needs, so it skips the session check
    if (!testOptions.trigger) {
      const projects = await checkSession({ api, config });

      projectId = resolveProject({ option: testOptions.project, config, projects });
    }

    return require('./commands/test')({ api, out: createOutput(testOptions) })(testOptions, command === 'run', projectId);
  } else if (command === 'stop' || command === 'kill') {
    const stopOptions = parse(STOP_OPTIONS);

    if (stopOptions.help) {
      return usage(EXIT.OK, command);
    } else if (!stopOptions.test) {
      return usage(EXIT.ERROR, command, 'Please specify a load test ID or test report URL.');
    }

    await checkSession({ api, config });

    return require('./commands/stop')({ api, out: createOutput(stopOptions) })(stopOptions.test, { immediate: command === 'kill' });
  } else if (command === 'projects') {
    const projectsOptions = parse(PROJECTS_OPTIONS);
    const [subcommand, ...rest] = projectsOptions.args || [];

    if (projectsOptions.help || !['list', 'use'].includes(subcommand)) {
      return usage(projectsOptions.help ? EXIT.OK : EXIT.ERROR, command);
    }

    const projects = await checkSession({ api, config });
    const commands = require('./commands/projects')({ config, out: createOutput(projectsOptions) });

    return subcommand === 'list' ? commands.list(projects) : commands.use(projects, rest.join(' '));
  } else if (!command || command === 'help') {
    return usage(EXIT.OK, 'help');
  } else {
    return usage(EXIT.ERROR, 'help', `Unknown command: ${command}`);
  }
}

main().then(code => {
  if (Number.isInteger(code)) {
    process.exitCode = code;
  }
}).catch(err => {
  console.error(colors.red(messageFor(err)));

  process.exitCode = exitCodeFor(err);
});
