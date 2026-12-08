# Loadster Command Line Interface

This is a simple Loadster Command Line Interface, to work with Loadster's
cloud-hybrid load testing platform at [loadster.com](https://loadster.com).

## Installing the Loadster CLI

Install the CLI from [npm](https://www.npmjs.com/package/loadster). It needs Node.js 22 or later.

```
$ npm install -g loadster
```

You're also welcome to pull down the source and build your own if you prefer.

## Usage

You can print usage instructions and make sure the CLI is installed correctly
with:

```
$ loadster --help
```

Some of the top-level commands have additional flags. You can see them by appending
the command with `--help`. For example, you can see additional help for the `run`
command with:

```
$ loadster run --help
```

## Log In

The CLI signs in with a personal access token. Create one on the
[Agents page](https://loadster.com/dashboard/agents) of your Loadster dashboard,
then log in:

```
$ loadster login
```

The CLI asks for the token without echoing it, checks it with Loadster, and
saves it. To read the token from stdin instead, for example in a CI pipeline:

```
$ echo "$MY_LOADSTER_TOKEN" | loadster login --token-stdin
```

Or skip `login` and set `LOADSTER_TOKEN`. When it's set, it's used instead of
any saved token:

```
$ export LOADSTER_TOKEN=<personal-access-token>
```

The CLI no longer signs in with an email and password, so it works the same
for accounts that use social sign-in or two-factor authentication. If you
logged in with an earlier version, log in again with a personal access token.

What the CLI can do depends on the token's access level. Playing a script needs
Edit or Launch access. Starting, stopping, and killing load tests, including
launching a test from a local script file, need Launch access. Running a test
with a trigger code needs no token at all.

`loadster logout` forgets the saved token.

## Choose a Project

Playing a script and launching a test from a local script both need a project.
List the projects your token can access and pick one:

```
$ loadster projects list
$ loadster projects use <project-id|name>
```

To use a different project for a single command, pass `--project <id|name>`,
or set `LOADSTER_PROJECT`. `--project` wins over `LOADSTER_PROJECT`, which wins
over the project saved with `projects use`.

## Play a Script

The Loadster CLI can play scripts that exist in your Loadster repository
(the ones visible on your [Loadster Dashboard](https://loadster.com/dashboard/))
or from local files on your filesystem.

To play a script that exists in your Loadster dashboard:

```
$ loadster play <script-id>
```

To play a script on your local filesystem:

```
$ loadster play -f ./examples/protocol-script.js
$ loadster play -f ./examples/browser-script.js -t browser
$ loadster play -f ./example.spec.ts -t playwright
```

A script from your dashboard plays with its own type. A local file plays as a
protocol script unless you pass `-t browser` or `-t playwright` (or `--type`).
A Playwright file is a Playwright Test spec, in JavaScript or TypeScript.

The CLI waits for the script to finish, then prints its log and a URL to view
the full script results in your dashboard, which can be helpful if you need to
debug the script.

If a script plays without errors, the CLI will exit with a `0` (successful)
exit code. If there are script errors it will exit with `98`. You can use this
if you want to play a script from your CI tool or some other automation.

## Start a Load Test

You can use this utility to kick off load tests from your Loadster
scenarios. To run a load test, you must first create a scenario in
your [Loadster Dashboard](https://loadster.com/dashboard/), and obtain
the **trigger code** unique to that scenario. A trigger code is all you
need, so you don't have to log in for this.

To launch a load test and exit immediately:

```
$ loadster start <trigger-code> [--json]
```

Once the test is launched, the CLI will print out URLs for monitoring the
progress or viewing the live test on your Loadster dashboard. There are a few
other flags as well, which you can see with:

```
$ loadster run --help
```

You can also launch a test from a local script file, without a scenario. This
needs a personal access token with Launch access and a project:

```
$ loadster start --script ./script.js --type protocol --bots 10 --location <region-or-engine>
```

`--type` is `protocol`, `browser`, or `playwright`.

## Run a Load Test (Blocking)

You can also start a load test, and block until it finishes:

```
$ loadster run <trigger-code> [--json]
```

The `run` option will monitor the test as it runs, printing out high-level
metrics every few seconds. At the end of the test, final test metrics
are printed.

### Assertions

With the `run` option, you can easily evaluate certain high-level metrics
with pass/fail assertions. For example:

```
$ loadster run <trigger-code> --assert 'totalErrors == 0' --assert 'avgHitsPerSecond > 7.5' --assert 'avgBytesPerSecond <= 10000'
```

All assertions are evaluated immediately after the test finishes.

### Exit Codes

| Code | Meaning |
|------|---------|
| `0`  | Success. For `run`, the test finished and all assertions passed. |
| `1`  | An error, such as a bad option, a missing or rejected token, or a refused request. |
| `2`  | The test failed or was canceled. |
| `3`  | An assertion failed. |
| `98` | A played script had errors. |
| `99` | An unexpected error. |

## Stop a Load Test

To stop a running load test gracefully, or kill it immediately:

```
$ loadster stop <test-id|test-report-url>
$ loadster kill <test-id|test-report-url>
```

Pass the test ID a `--script` launch prints, or the test report URL any launch
prints (including one from a trigger code). Stopping or killing a test needs a
personal access token with Launch access.

## JSON Output

Every command accepts `--json`. With it, the command's result is printed to
stdout as JSON, and progress messages and logs go to stderr, so you can pipe
stdout straight into a JSON parser.

For `run --json`, stdout is a single object when the test ends, with the
launch details, the final `stage`, the `report`, the `assertions` and whether
they `passed`. The status updates while the test runs go to stderr.

## Releasing

Bump the `version` in `package.json`, then publish a GitHub release whose tag matches that version (`1.2.3` or `v1.2.3`). The publish workflow runs tests and publishes the package to npm.

Before the first release from this workflow, add a trusted publisher on the package's npmjs.com settings: organization or user `loadster`, repository `loadster-cli`, workflow filename `publish.yml`.

## Getting Help

This open source CLI is fully supported by [Loadster](https://loadster.com)
as a companion tool to our load testing platform. We would be happy to assist
you if you're having trouble, but also would enjoy hearing how you're using
the Loadster CLI in your Continuous Integration process or for whatever other
situation you find it useful for.

Email us at [help@loadster.com](mailto:help@loadster.com)!
