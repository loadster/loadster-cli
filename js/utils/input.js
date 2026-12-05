const readline = require('readline');
const { Writable } = require('stream');
const { CliError } = require('./control');

/**
 * Prompts on stderr and reads a line from the terminal without echoing it.
 */
function readHiddenInput (question, { input = process.stdin, output = process.stderr } = {}) {
  return new Promise((resolve, reject) => {
    let muted = false;

    const mutable = new Writable({
      write (chunk, encoding, callback) {
        if (!muted) {
          output.write(chunk, encoding);
        }

        callback();
      }
    });

    const rl = readline.createInterface({ input, output: mutable, terminal: true });

    rl.on('SIGINT', () => {
      rl.close();
      output.write('\n');
      reject(new CliError('Login canceled.'));
    });

    rl.question(question, answer => {
      rl.close();
      output.write('\n');
      resolve(answer);
    });

    muted = true;
  });
}

/**
 * Reads everything on stdin.
 */
async function readStdin (input = process.stdin) {
  const chunks = [];

  for await (const chunk of input) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }

  return Buffer.concat(chunks).toString('utf8');
}

module.exports = { readHiddenInput, readStdin };
