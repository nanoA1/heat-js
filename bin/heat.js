#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const args = process.argv.slice(2);
const cargoBin = path.join(os.homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'heat.exe' : 'heat');
const cmd = fs.existsSync(cargoBin) ? cargoBin : 'heat';

try {
  execFileSync(cmd, args, { stdio: 'inherit' });
} catch (err) {
  if (err.code === 'ENOENT') {
    console.error('Heat native binary not found. Download v3.5.0 from: https://github.com');
    process.exit(1);
  }
  process.exit(err.status || 1);
}