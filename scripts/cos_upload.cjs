#!/usr/bin/env node
'use strict';

// COS helper for the investment-quotes container, where Python is unavailable.
// Credentials are read only from a server-local env file (default: /app/cos-credentials.env).
// Usage: cos_upload.cjs [--private] <key> | --delete <key> | --get <key>

const fs = require('fs');
const path = require('path');
const COS = require('cos-nodejs-sdk-v5');

const ENV_FILE = process.env.COS_ENV_FILE || path.resolve(process.cwd(), 'cos-credentials.env');
const KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,255}$/;
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
};

function loadEnv() {
  const cfg = {};
  if (!fs.existsSync(ENV_FILE)) return cfg;
  for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) continue;
    const at = trimmed.indexOf('=');
    cfg[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return cfg;
}

function settings() {
  const cfg = loadEnv();
  return {
    bucket: process.env.COS_BUCKET || cfg.COS_BUCKET || 'lyman-1258661753',
    region: process.env.COS_REGION || cfg.COS_REGION || 'ap-guangzhou',
    secretId: process.env.COS_SECRET_ID || cfg.COS_SECRET_ID || '',
    secretKey: process.env.COS_SECRET_KEY || cfg.COS_SECRET_KEY || '',
  };
}

function validateKey(key) {
  if (!KEY_RE.test(key) || key.includes('..') || key.startsWith('/')) throw new Error('invalid COS key');
  return key;
}

function contentType(key) {
  const ext = path.extname(key).toLowerCase();
  return CONTENT_TYPES[ext] || 'application/octet-stream';
}

function call(client, method, params) {
  return new Promise((resolve, reject) => {
    client[method](params, (err, data) => (err ? reject(err) : resolve(data)));
  });
}

async function main() {
  const cfg = settings();
  if (!cfg.secretId || !cfg.secretKey) throw new Error('COS credentials missing');
  const client = new COS({ SecretId: cfg.secretId, SecretKey: cfg.secretKey });
  const args = process.argv.slice(2);

  if (args.length === 2 && args[0] === '--delete') {
    const key = validateKey(args[1]);
    await call(client, 'deleteObject', { Bucket: cfg.bucket, Region: cfg.region, Key: key });
    console.log(JSON.stringify({ ok: true, deleted: key }));
    return;
  }
  if (args.length === 2 && args[0] === '--get') {
    const key = validateKey(args[1]);
    const result = await call(client, 'getObject', { Bucket: cfg.bucket, Region: cfg.region, Key: key });
    const data = result && result.Body ? result.Body : result;
    process.stdout.write(Buffer.isBuffer(data) ? data : Buffer.from(data));
    return;
  }

  let key;
  let acl;
  if (args.length === 2 && args[0] === '--private') {
    key = validateKey(args[1]);
    acl = 'private';
  } else if (args.length === 1) {
    key = validateKey(args[0]);
    acl = 'public-read';
  } else {
    throw new Error('usage: cos_upload.cjs [--private] <key> | --delete <key> | --get <key>');
  }

  const body = fs.readFileSync(0);
  if (!body.length) throw new Error('empty upload body');
  await call(client, 'putObject', {
    Bucket: cfg.bucket,
    Region: cfg.region,
    Key: key,
    Body: body,
    ContentType: contentType(key),
    ACL: acl,
  });
  console.log(JSON.stringify({
    ok: true,
    url: `https://${cfg.bucket}.cos.${cfg.region}.myqcloud.com/${key}`,
    key,
    size: body.length,
  }));
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  process.exit(1);
});
