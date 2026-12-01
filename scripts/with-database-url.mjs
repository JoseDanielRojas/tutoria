#!/usr/bin/env node
// Cross-platform runner for the root `db:*` scripts (works under cmd.exe, unlike `VAR=x cmd`
// or `${VAR:-default}`). Sets DATABASE_URL to the local Supabase default when unset, replaces
// the literal argument `{DATABASE_URL}` with it, and runs the command.
//
// Usage: node scripts/with-database-url.mjs <command> [args...]
import { spawn } from 'node:child_process';
import process from 'node:process';

const LOCAL_DATABASE_URL = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';

const databaseUrl = process.env.DATABASE_URL || LOCAL_DATABASE_URL;
const [command, ...rawArgs] = process.argv.slice(2);

if (!command) {
  process.stderr.write('usage: node scripts/with-database-url.mjs <command> [args...]\n');
  process.exit(2);
}

const args = rawArgs.map((arg) => (arg === '{DATABASE_URL}' ? databaseUrl : arg));

// Windows needs a shell to resolve `pnpm.cmd` and friends.
const child = spawn(command, args, {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: databaseUrl },
  shell: process.platform === 'win32',
});

child.on('error', (err) => {
  process.stderr.write(`failed to start ${command}: ${err.message}\n`);
  process.exit(1);
});

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
