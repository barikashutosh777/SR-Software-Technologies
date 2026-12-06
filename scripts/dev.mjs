// Starts the API (Next.js, port 8080) and the web app (Vite, port 5173) together.
// Runs both with Node directly, without cmd.exe or a shell, so it works the same in Git Bash,
// PowerShell, CMD, macOS and Linux.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { setup } from './setup.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); // handles spaces and ( ) in folder names
const require = createRequire(path.join(root, 'package.json'));

const nextBin = require.resolve('next/dist/bin/next');
const viteBin = path.join(root, 'web', 'node_modules', 'vite', 'bin', 'vite.js');
if (!fs.existsSync(viteBin)) {
  console.error('Web app packages are missing. Run:  npm --prefix web install');
  process.exit(1);
}
// First run: asks for the database password and Twilio values and writes .env.local.
// Every run: checks the database and offers to create the super admin if there is none.
await setup(root);

const colors = { api: '\x1b[34m', web: '\x1b[32m' };
const children = [];

function run(name, args, cwd) {
  const child = spawn(process.execPath, args, { cwd, env: process.env, stdio: ['inherit', 'pipe', 'pipe'] });
  const prefix = `${colors[name]}[${name}]\x1b[0m `;
  const pipe = (stream, out) => {
    let buf = '';
    stream.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) out.write(prefix + line + '\n');
    });
  };
  pipe(child.stdout, process.stdout);
  pipe(child.stderr, process.stderr);
  child.on('exit', (code) => {
    console.log(`${prefix}stopped (exit code ${code})`);
    stopAll(code ?? 0);
  });
  children.push(child);
}

let stopping = false;
function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const c of children) if (c.exitCode === null) c.kill();
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => stopAll(0));
process.on('SIGTERM', () => stopAll(0));

run('api', [nextBin, 'dev', '-p', '8080'], root);
run('web', [viteBin], path.join(root, 'web'));
console.log('\n  Open http://localhost:5173  (API on http://localhost:8080/api/health)\n');