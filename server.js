'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const DEFAULT_PORT = 3000;
const PAGE_PATHS = new Set(['/', '/index.html']);

// The page is read once and served from memory; request paths are never
// mapped to the filesystem.
const page = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

function resolvePort(env) {
  if (env.PORT !== undefined && env.PORT !== '') {
    return Number(env.PORT);
  }
  return DEFAULT_PORT;
}

function handleRequest(req, res) {
  const pathname = req.url.split('?')[0];

  if (!PAGE_PATHS.has(pathname)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, {
      'Content-Type': 'text/plain; charset=utf-8',
      Allow: 'GET, HEAD',
    });
    res.end('Method Not Allowed');
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': page.length,
  });
  res.end(req.method === 'HEAD' ? undefined : page);
}

function createServer() {
  return http.createServer(handleRequest);
}

if (require.main === module) {
  const port = resolvePort(process.env);
  createServer().listen(port, () => {
    console.log(`Listening on http://localhost:${port}`);
  });
}

module.exports = { createServer, resolvePort };
