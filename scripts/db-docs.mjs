#!/usr/bin/env node
/** Development helper: prints the documents of all invoices with their status (owner connection). */
import pg from 'pg';

const client = new pg.Client({
  connectionString:
    process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/erechnung',
});
await client.connect();
const { rows } = await client.query(`
  SELECT i.number, d.format, d.status, d.failure_reason, d.file_name, v.valid,
         jsonb_array_length(v.errors) AS errors
  FROM documents d
  JOIN invoices i ON i.id = d.invoice_id
  LEFT JOIN validation_reports v ON v.document_id = d.id
  ORDER BY i.number, d.format`);
console.table(rows);
const archive = await client.query('SELECT count(*)::int AS n FROM archive_entries');
console.log('archive entries:', archive.rows[0].n);
await client.end();
