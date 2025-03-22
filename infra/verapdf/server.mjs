#!/usr/bin/env node
/**
 * veraPDF sidecar: HTTP wrapper around the official veraPDF CLI, used by tests and the
 * worker to check PDF/A conformance. No dependencies besides Node and a Java runtime.
 *
 *   POST /validate?flavour=3b   application/pdf  -> JSON { compliant, flavour, failedRules: [{ clause, test, description, count }] }
 *   GET  /health
 *
 * Environment: PORT (8083), VERAPDF (path to the verapdf launcher script).
 */
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = Number(process.env.PORT ?? 8083);
const VERAPDF = process.env.VERAPDF ?? '/opt/verapdf/verapdf';
const FLAVOURS = new Set(['1a', '1b', '2a', '2b', '2u', '3a', '3b', '3u', '4']);
const MAX_BODY = 30 * 1024 * 1024;

function run(file, flavour) {
  return new Promise((resolve, reject) => {
    const isBatch = VERAPDF.toLowerCase().endsWith('.bat');
    const command = isBatch ? 'cmd.exe' : VERAPDF;
    const args = ['--flavour', flavour, '--format', 'json', file];
    const child = spawn(command, isBatch ? ['/c', VERAPDF, ...args] : args);
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', () => undefined);
    child.on('error', reject);
    child.on('close', () => resolve(output));
  });
}

/** Reduces the veraPDF JSON report to what callers need. */
function summarize(json, flavour) {
  const report = JSON.parse(json);
  const job = report?.report?.jobs?.[0];
  const result = job?.validationResult?.[0] ?? job?.validationResult;
  if (!result) {
    return {
      compliant: false,
      flavour,
      failedRules: [],
      error: job?.taskException?.[0]?.exceptionMessage ?? 'not parsable',
    };
  }
  const rules = result.details?.ruleSummaries ?? [];
  return {
    compliant: result.compliant === true,
    flavour,
    failedRules: rules
      .filter((rule) => rule.ruleStatus === 'FAILED')
      .map((rule) => ({
        clause: rule.clause,
        test: rule.testNumber,
        description: rule.description,
        count: rule.failedChecks,
      })),
  };
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (request.method === 'GET' && url.pathname === '/health') {
      response.writeHead(200, { 'Content-Type': 'application/json' }).end('{"status":"UP"}');
      return;
    }
    if (request.method === 'POST' && url.pathname === '/validate') {
      const flavour = url.searchParams.get('flavour') ?? '3b';
      if (!FLAVOURS.has(flavour)) {
        response.writeHead(400).end('{"error":"unknown flavour"}');
        return;
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const directory = await mkdtemp(join(tmpdir(), 'verapdf-'));
      try {
        const file = join(directory, 'document.pdf');
        await writeFile(file, Buffer.concat(chunks));
        const summary = summarize(await run(file, flavour), flavour);
        response
          .writeHead(200, { 'Content-Type': 'application/json' })
          .end(JSON.stringify(summary));
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
      return;
    }
    response.writeHead(404).end();
  } catch (error) {
    response
      .writeHead(500, { 'Content-Type': 'application/json' })
      .end(JSON.stringify({ error: error.message }));
  }
}).listen(PORT, () => console.log(`veraPDF sidecar listening on :${PORT}`));
