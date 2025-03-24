#!/usr/bin/env node
/**
 * Downloads the pinned official artefacts into .tools/ (git-ignored):
 * KoSIT validator, XRechnung validator configuration, XRechnung test suite.
 *
 * With --jre it also downloads a portable Eclipse Temurin JRE, so the validator
 * can run on a machine without Docker or a system Java (development only).
 *
 * Versions live in infra/versions.json. Every download is recorded with its
 * SHA-256 in .tools/checksums.json; a later run fails if a file's hash changed.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tools = join(root, '.tools');
const versions = JSON.parse(readFileSync(join(root, 'infra', 'versions.json'), 'utf8'));
const checksumFile = join(tools, 'checksums.json');
mkdirSync(tools, { recursive: true });
const checksums = existsSync(checksumFile) ? JSON.parse(readFileSync(checksumFile, 'utf8')) : {};

const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');

async function download(name, url, expectedSha256) {
  const target = join(tools, name);
  if (!existsSync(target)) {
    process.stdout.write(`downloading ${name} … `);
    const response = await fetch(url, { redirect: 'follow' });
    if (!response.ok) {
      throw new Error(`${url} -> HTTP ${response.status}`);
    }
    writeFileSync(target, Buffer.from(await response.arrayBuffer()));
    console.log('done');
  }
  const hash = sha256(readFileSync(target));
  const pinned = expectedSha256 ?? checksums[name];
  if (pinned && pinned !== hash) {
    throw new Error(`${name}: SHA-256 mismatch (expected ${pinned}, got ${hash})`);
  }
  checksums[name] = hash;
  return target;
}

function extract(archive, directory) {
  if (existsSync(directory)) {
    return;
  }
  mkdirSync(directory, { recursive: true });
  if (process.platform === 'win32') {
    // bsdtar ships with Windows and reads zip archives.
    execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), [
      '-xf',
      archive,
      '-C',
      directory,
    ]);
  } else {
    execFileSync('unzip', ['-q', archive, '-d', directory]);
  }
}

const github = (repo, tag, asset) => `https://github.com/${repo}/releases/download/${tag}/${asset}`;

const { kosit, xrechnungConfig, xrechnungTestsuite, jre } = versions;

await download(kosit.asset, github('itplr-kosit/validator', kosit.tag, kosit.asset), kosit.sha256);
extract(
  await download(
    xrechnungConfig.asset,
    github(
      'itplr-kosit/validator-configuration-xrechnung',
      xrechnungConfig.tag,
      xrechnungConfig.asset,
    ),
    xrechnungConfig.sha256,
  ),
  join(tools, 'xrechnung-configuration'),
);
extract(
  await download(
    xrechnungTestsuite.asset,
    github('itplr-kosit/xrechnung-testsuite', xrechnungTestsuite.tag, xrechnungTestsuite.asset),
    xrechnungTestsuite.sha256,
  ),
  join(tools, 'xrechnung-testsuite'),
);

if (process.argv.includes('--jre')) {
  const os = { win32: 'windows', darwin: 'mac', linux: 'linux' }[process.platform];
  const arch = { x64: 'x64', arm64: 'aarch64' }[process.arch];
  const metaUrl = `https://api.adoptium.net/v3/assets/latest/${jre.featureVersion}/hotspot?os=${os}&architecture=${arch}&image_type=jre`;
  const jreDirectory = join(tools, 'jre');
  if (!existsSync(jreDirectory)) {
    const [asset] = await (await fetch(metaUrl)).json();
    const archive = await download(
      asset.binary.package.name,
      asset.binary.package.link,
      asset.binary.package.checksum,
    );
    if (archive.endsWith('.zip')) {
      extract(archive, jreDirectory);
    } else {
      mkdirSync(jreDirectory, { recursive: true });
      execFileSync('tar', ['-xzf', archive, '-C', jreDirectory]);
    }
  }
}

writeFileSync(checksumFile, `${JSON.stringify(checksums, null, 2)}\n`);
console.log('tools ready in .tools/');
