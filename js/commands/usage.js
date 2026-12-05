const process = require('process');
const cliUsage = require('command-line-usage');
const { cliTitle } = require('../utils/cli-title');

const ENVIRONMENT = {
  header: 'Environment',
  content: [
    { name: 'LOADSTER_TOKEN', summary: 'A personal access token to use instead of the one saved by login.' },
    { name: 'LOADSTER_PROJECT', summary: `A project ID or name to use instead of the one saved by 'projects use'.` }
  ]
};

function sections (title, command) {
  if (command === 'login') {
    return [
      { header: 'Usage', content: `$ ${title} login [--token-stdin] [--json]` },
      {
        header: 'Examples',
        content: [
          `  Log in with a personal access token from https://loadster.com/dashboard/agents.`,
          `  The CLI prompts for it without echoing it:`,
          ``,
          `  $ ${title} login`,
          ``,
          `  To read the token from stdin instead, as in a CI pipeline:`,
          ``,
          `  $ echo "$LOADSTER_TOKEN" | ${title} login --token-stdin`,
          ``,
          `  Or skip login and set LOADSTER_TOKEN for each command.`
        ],
        raw: true
      }
    ];
  } else if (command === 'logout') {
    return [
      { header: 'Usage', content: `$ ${title} logout [--json]` },
      { content: 'Forgets the token saved by login. LOADSTER_TOKEN, if set, still applies.' }
    ];
  } else if (command === 'projects') {
    return [
      { header: 'Usage', content: `$ ${title} projects <subcommand> [--json]` },
      {
        header: 'Subcommand List',
        content: [
          { name: 'list', summary: 'List the projects your token can access' },
          { name: 'use <project-id|name>', summary: 'Use a project for later commands (playing scripts, running tests, etc)' }
        ]
      }
    ];
  } else if (command === 'play') {
    return [
      { header: 'Usage', content: `$ ${title} play [<script-id>] [--file filename.js] [--type protocol|browser|playwright] [--project id|name] [--json]` },
      {
        header: 'Examples',
        content: [
          `  To play a script in the Loadster repository under the current project:`,
          ``,
          `  $ ${title} play <script-id>`,
          ``,
          `  To play a script from a file on your local filesystem:`,
          ``,
          `  $ ${title} play --file ./script.js`,
          ``,
          `  A script from a file plays as a protocol script unless you add --type:`,
          ``,
          `  $ ${title} play --file ./browser-script.js --type browser`,
          `  $ ${title} play --file ./example.spec.ts --type playwright`,
          ``,
          `  The script's log prints when it finishes. The CLI exits 98 if the script had errors.`
        ],
        raw: true
      }
    ];
  } else if (command === 'run' || command === 'start') {
    const run = command === 'run';

    return [
      { header: 'Usage', content: `$ ${title} ${command} <trigger-code> [options]\n$ ${title} ${command} --script <file> --type <type> --bots <n> --location <name> [options]` },
      {
        header: 'Examples',
        content: run ? [
          `  To run a test with a scenario's trigger code and block until it finishes:`,
          ``,
          `  $ ${title} run <trigger-code> [--json] [--label (str)] [--assert (str)]*`,
          ``,
          `    --json             Print the result as JSON on stdout, and progress on stderr`,
          `    --label (str)      Label the test for easy identification later`,
          `    --assert (str)     Assert a value match at the conclusion of a test`,
          ``,
          `  Examples of assertions:`,
          ``,
          `    --assert 'totalErrors == 0'`,
          `    --assert 'totalPages >= 1500'`,
          `    --assert 'avgHitsPerSecond > 7.5'`,
          `    --assert 'avgBytesPerSecond <= 10000'`,
          ``,
          `  Exit codes: 0 if the test finished and every assertion passed, 2 if the test`,
          `  failed or was canceled, 3 if an assertion failed.`
        ] : [
          `  To start a test with a scenario's trigger code and then exit immediately:`,
          ``,
          `  $ ${title} start <trigger-code> [--json] [--label (str)]`,
          ``,
          `    --json          Print the result as JSON instead of human-friendly`,
          `    --label (str)   Label the test for easy identification later`
        ],
        raw: true
      },
      {
        header: 'Launching from a local script',
        content: [
          `  A trigger code needs no login. Launching from a local script file needs a`,
          `  personal access token with Launch access, and a project:`,
          ``,
          `  $ ${title} ${command} --script ./script.js --type protocol --bots 10 --location us-east-1 [--project id|name]`,
          ``,
          `    --type (str)               protocol, browser, or playwright`,
          `    --bots (int)               Number of bots, 1 to 10000`,
          `    --location (str)           Cloud region or private engine name`,
          `    --ramp-up-minutes (num)    Default 1`,
          `    --ramp-up-pattern (str)    linear, natural, or aggressive`,
          `    --peak-minutes (num)       Default 1`,
          `    --ramp-down-minutes (num)  Default 1`,
          `    --ramp-down-pattern (str)  linear, natural, or delayed`,
          `    --project (str)            Project ID or name (or LOADSTER_PROJECT)`
        ],
        raw: true
      }
    ];
  } else if (command === 'stop' || command === 'kill') {
    return [
      { header: 'Usage', content: `$ ${title} ${command} <test-id|test-report-url> [--json]` },
      {
        content: command === 'stop'
          ? 'Stops a running load test gracefully. Needs a personal access token with Launch access. Pass the test ID a launch printed, or its test report URL.'
          : 'Kills a running load test immediately. Needs a personal access token with Launch access. Pass the test ID a launch printed, or its test report URL.'
      }
    ];
  } else {
    return [
      {
        header: 'Loadster CLI',
        content: `This is the command line interface for Loadster's cloud-hybrid testing platform.`
      },
      { header: 'Synopsis', content: `  $ ${title} <options> <command>` },
      {
        header: 'Command List',
        content: [
          { name: 'login', summary: 'Log in with a personal access token.' },
          { name: 'play', summary: 'Play a script by ID or from a local file.' },
          { name: 'start', summary: 'Start a load test and exit.' },
          { name: 'run', summary: 'Run a load test, waiting for it to finish.' },
          { name: 'stop', summary: 'Stop a running load test gracefully.' },
          { name: 'kill', summary: 'Kill a running load test immediately.' },
          { name: 'projects', summary: 'List your projects or use one for future operations.' },
          { name: 'logout', summary: 'Forget the saved token.' },
          { name: 'help', summary: `Display usage instructions (you're reading them).` },
          { name: 'version', summary: 'Display the Loadster CLI version.' }
        ]
      },
      {
        header: 'Options',
        content: [
          { name: '--json', summary: 'Every command takes --json: the result goes to stdout as JSON and progress goes to stderr.' },
          { name: '--help', summary: 'Add after a command to see its options.' }
        ]
      },
      ENVIRONMENT
    ];
  }
}

module.exports = ({ stdout = process.stdout, stderr = process.stderr } = {}) => {
  return function (exitCode, command, hint = null) {
    const title = cliTitle();
    const stream = exitCode ? stderr : stdout;

    stream.write(cliUsage(sections(title, command)) + '\n\n');

    if (hint) {
      stream.write(hint + '\n');
    }

    return exitCode || 0;
  };
};
