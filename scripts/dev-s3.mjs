#!/usr/bin/env node
/**
 * Runs S3-compatible storage without Docker for local development: SeaweedFS
 * (https://github.com/seaweedfs/seaweedfs) with its S3 gateway on port 9000.
 * Downloads the release into .tools/seaweedfs on first use; data in .tools/s3-data.
 * Docker Compose runs the same server from the official image.
 *
 *   node scripts/dev-s3.mjs
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = '4.48';
const ASSETS = {
  win32: 'windows_amd64.zip',
  linux: 'linux_amd64.tar.gz',
  darwin: 'darwin_arm64.tar.gz',
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const directory = join(root, '.tools', 'seaweedfs');
const executable = join(directory, process.platform === 'win32' ? 'weed.exe' : 'weed');
const dataDir = join(root, '.tools', 's3-data');

if (!existsSync(executable)) {
  const asset = ASSETS[process.platform];
  mkdirSync(directory, { recursive: true });
  console.log(`downloading SeaweedFS ${VERSION} …`);
  const response = await fetch(
    `https://github.com/seaweedfs/seaweedfs/releases/download/${VERSION}/${asset}`,
  );
  if (!response.ok) throw new Error(`download failed: HTTP ${response.status}`);
  const archive = join(directory, asset);
  writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  const tar =
    process.platform === 'win32'
      ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
      : 'tar';
  execFileSync(tar, ['-xf', archive, '-C', directory]);
}
mkdirSync(dataDir, { recursive: true });

const child = spawn(
  executable,
  [
    'server',
    `-dir=${dataDir}`,
    '-ip=127.0.0.1',
    '-ip.bind=127.0.0.1',
    '-master.port=9333',
    '-volume.port=8085',
    '-filer',
    '-filer.port=8888',
    '-s3',
    '-s3.port=9000',
    `-s3.config=${join(root, 'infra', 'seaweedfs', 's3.json')}`,
    '-volume.max=5',
  ],
  { stdio: 'inherit' },
);
child.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill());
}
