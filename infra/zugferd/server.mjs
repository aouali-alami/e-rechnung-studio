#!/usr/bin/env node
/**
 * ZUGFeRD sidecar: a small HTTP wrapper around the official Mustangproject CLI.
 * No dependencies besides Node and a Java runtime.
 *
 *   POST /combine   JSON { pdf: base64, xml: base64, profile?: "X" }  -> application/pdf (PDF/A-3 with embedded XML)
 *   POST /extract   application/pdf                                   -> application/xml, or 404 if no XML is embedded
 *   GET  /health
 *
 * Environment: PORT (8082), JAVA (java), MUSTANG_JAR (path to Mustang-CLI-x.y.z.jar), JAVA_OPTS.
 */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = Number(process.env.PORT ?? 8082);
const JAVA = process.env.JAVA ?? 'java';
const MUSTANG_JAR = process.env.MUSTANG_JAR ?? '/opt/mustang/Mustang-CLI.jar';
const JAVA_OPTS = (process.env.JAVA_OPTS ?? '-Xmx512m').split(/\s+/).filter(Boolean);
const MAX_BODY = 20 * 1024 * 1024;
const PROFILES = new Set(['M', 'W', 'B', 'C', 'E', 'X', 'T']);

/** One conversion at a time keeps memory predictable; jobs are queued by the worker anyway. */
let queue = Promise.resolve();
const serialized = (task) => {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
};

function mustang(args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      JAVA,
      [...JAVA_OPTS, '-jar', MUSTANG_JAR, ...args, '--disable-file-logging'],
      { cwd },
    );
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0
        ? resolve(output)
        : reject(new Error(`Mustang exited with ${code}: ${output.slice(-2000)}`)),
    );
  });
}

async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw Object.assign(new Error('Request too large'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function withTempDir(task) {
  const directory = await mkdtemp(join(tmpdir(), 'zugferd-'));
  try {
    return await task(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function combine(body) {
  const { pdf, xml, profile = 'X' } = JSON.parse(body.toString('utf8'));
  if (!pdf || !xml || !PROFILES.has(profile)) {
    throw Object.assign(
      new Error('pdf and xml (base64) are required; profile must be one of M W B C E X T'),
      { status: 400 },
    );
  }
  return serialized(() =>
    withTempDir(async (directory) => {
      await writeFile(join(directory, 'in.pdf'), Buffer.from(pdf, 'base64'));
      await writeFile(join(directory, 'in.xml'), Buffer.from(xml, 'base64'));
      await mustang(
        [
          '--action',
          'combine',
          '--source',
          'in.pdf',
          '--source-xml',
          'in.xml',
          '--out',
          'out.pdf',
          '--format',
          'zf',
          '--version',
          '2',
          '--profile',
          profile,
          '--no-additional-attachments',
        ],
        directory,
      );
      return readFile(join(directory, 'out.pdf'));
    }),
  );
}

async function extract(body) {
  return serialized(() =>
    withTempDir(async (directory) => {
      await writeFile(join(directory, 'in.pdf'), body);
      try {
        await mustang(['--action', 'extract', '--source', 'in.pdf', '--out', 'out.xml'], directory);
        const xml = await readFile(join(directory, 'out.xml'));
        return xml.length > 0 ? xml : null;
      } catch {
        return null;
      }
    }),
  );
}

createServer(async (request, response) => {
  try {
    if (request.method === 'GET' && request.url === '/health') {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"status":"UP"}');
      return;
    }
    if (request.method === 'POST' && request.url === '/combine') {
      const pdf = await combine(await readBody(request));
      response.writeHead(200, { 'Content-Type': 'application/pdf' }).end(pdf);
      return;
    }
    if (request.method === 'POST' && request.url === '/extract') {
      const xml = await extract(await readBody(request));
      if (!xml) {
        response
          .writeHead(404, { 'Content-Type': 'application/json' })
          .end('{"error":"no embedded invoice XML"}');
        return;
      }
      response.writeHead(200, { 'Content-Type': 'application/xml' }).end(xml);
      return;
    }
    response.writeHead(404).end();
  } catch (error) {
    response
      .writeHead(error.status ?? 500, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ error: error.message }));
  }
}).listen(PORT, () => console.log(`zugferd sidecar listening on :${PORT}`));
