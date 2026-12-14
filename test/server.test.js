'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const { createServer, resolvePort } = require('../server.js');

let server;
let baseUrl;
let port;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

// Sends a request with the path exactly as given (fetch would normalise "..").
function rawRequest(method, requestPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, method, path: requestPath },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function getPage() {
  const res = await fetch(`${baseUrl}/`);
  return { res, body: await res.text() };
}

test('GET / returns 200 HTML with utf-8', async () => {
  const { res } = await getPage();
  assert.equal(res.status, 200);
  const contentType = res.headers.get('content-type');
  assert.match(contentType, /^text\/html/);
  assert.match(contentType, /charset=utf-8/i);
});

test("visible text is exactly 'Hello world'", async () => {
  const { body } = await getPage();
  const visible = body
    .replace(/<head[\s\S]*?<\/head>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  assert.equal(visible, 'Hello world');
});

test('background is white', async () => {
  const { body } = await getPage();
  const style = body.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
  assert.ok(style, 'page has an inline <style> block');
  const rules = [...style[1].matchAll(/([^{}]+)\{([^}]*)\}/g)];
  const whiteBodyRule = rules.some(([, selector, declarations]) => {
    const selectors = selector.split(',').map((s) => s.trim().toLowerCase());
    const targetsPage = selectors.includes('body') || selectors.includes('html');
    return targetsPage && /background(-color)?\s*:\s*(#fff(fff)?|white)\b/i.test(declarations);
  });
  assert.ok(whiteBodyRule, 'a body/html rule sets a white background');
});

test('head has doctype, title, charset and no extra elements', async () => {
  const { body } = await getPage();
  assert.match(body, /^\s*<!DOCTYPE html>/i);
  assert.match(body, /<title>Hello world<\/title>/);
  assert.match(body, /<meta charset="utf-8">/i);
  for (const tag of ['img', 'nav', 'a', 'script']) {
    assert.doesNotMatch(body, new RegExp(`<${tag}[\\s>/]`, 'i'), `no <${tag}> element`);
  }
});

test('GET /index.html serves the same page', async () => {
  const { body: rootBody } = await getPage();
  const res = await fetch(`${baseUrl}/index.html`);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), rootBody);
});

test('query strings are ignored when routing', async () => {
  const res = await fetch(`${baseUrl}/?foo=bar`);
  assert.equal(res.status, 200);
  await res.text();
});

test('HEAD / returns headers without a body', async () => {
  const res = await rawRequest('HEAD', '/');
  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^text\/html/);
  assert.equal(res.body, '');
});

test('unknown and traversal paths return 404', async () => {
  const paths = [
    '/does-not-exist',
    '/../package.json',
    '/package.json',
    '/server.js',
    '/public/index.html',
    '/%2e%2e/package.json',
  ];
  for (const requestPath of paths) {
    const res = await rawRequest('GET', requestPath);
    assert.equal(res.status, 404, `${requestPath} should be 404`);
    assert.doesNotMatch(res.body, /"name"|require\(/, `${requestPath} leaks no file contents`);
  }
});

test('non-GET methods return 405 with Allow header', async () => {
  for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
    const res = await fetch(`${baseUrl}/`, { method });
    assert.equal(res.status, 405, `${method} should be 405`);
    assert.equal(res.headers.get('allow'), 'GET, HEAD');
    await res.text();
  }
});

test('resolvePort defaults to 3000 and honours PORT', () => {
  assert.equal(resolvePort({}), 3000);
  assert.equal(resolvePort({ PORT: '4321' }), 4321);
});

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port: freePort } = probe.address();
      probe.close(() => resolve(freePort));
    });
  });
}

test('npm start honours PORT', async () => {
  const freePort = await getFreePort();
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    env: { ...process.env, PORT: String(freePort) },
    stdio: 'ignore',
  });

  try {
    const deadline = Date.now() + 5000;
    let res;
    while (!res) {
      try {
        res = await fetch(`http://127.0.0.1:${freePort}/`);
      } catch (err) {
        if (Date.now() > deadline) throw err;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Hello world/);
  } finally {
    child.kill();
  }
});
