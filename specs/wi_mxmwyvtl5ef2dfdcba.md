# Add a minimal white "Hello world" website

- Work item: wi_mxmwyvtl5ef2dfdcba · Type: feature · Priority: P2
- Source: GitHub issue in `jonescomas/demo-app` ("hello world app"; exact issue URL not provided to this stage)

## Problem
The repository has no application yet; it holds only `.factory.yaml`, which declares a Node 22
runner with `npm ci` as install and `npm test` as test commands. The requester wants a very
simple website: one page with a white background whose only content is the text "Hello world".
Because there is no `package.json` or lockfile, the declared `npm ci` / `npm test` commands
currently fail, so the change must also set up a minimal, dependency-free Node project so the
factory pipeline can install and test it.

## Acceptance criteria
1. Given the server is started (via the exported `createServer()` listening on an ephemeral port),
   when a client sends `GET /`, then the response status is `200` and the `Content-Type` header
   starts with `text/html` and declares `charset=utf-8`.
2. Given the response body of `GET /`, when all `<head>`, `<style>`, `<script>` content and all HTML
   tags are stripped from the document and whitespace is collapsed and trimmed, then the remaining
   visible text is exactly `Hello world`.
3. Given the response body of `GET /`, when the page's CSS is inspected, then the `body` (or `html`)
   rule sets `background` / `background-color` to white (`#fff`, `#ffffff` or `white`, case-insensitive).
4. Given the response body of `GET /`, when the document head is inspected, then it contains
   `<!DOCTYPE html>`, a `<title>` of `Hello world`, `<meta charset="utf-8">` and contains no
   `<img>`, `<nav>`, `<a>` or `<script>` elements.
5. Given the server is running, when a client sends `GET /index.html`, then the same page as `/` is
   returned with status `200`.
6. Given the server is running, when a client requests any other path (e.g. `GET /does-not-exist`
   or `GET /../package.json`), then the response status is `404` and no file contents other than
   the page are ever served.
7. Given the server is running, when a client sends a method other than `GET`/`HEAD` to `/`
   (e.g. `POST`), then the response status is `405` with an `Allow: GET, HEAD` header.
8. Given a clean checkout on the Node 22 runner, when `npm ci && npm test` are run, then both
   succeed with zero runtime or dev dependencies installed (`package.json` has no
   `dependencies`/`devDependencies`).
9. Given `server.js` is executed directly (`npm start`), when the `PORT` environment variable is
   unset, then it listens on port `3000`; when `PORT` is set, it listens on that port.

## Affected areas
All files are **new**; the repository currently contains only `.factory.yaml` (not modified).
- `package.json` (new) – project metadata, `"private": true`, `"engines": {"node": ">=22"}`,
  scripts `start: node server.js` and `test: node --test`; no dependencies.
- `package-lock.json` (new) – generated with `npm install --package-lock-only` so `npm ci` works.
- `.gitignore` (new) – ignore `node_modules/`.
- `public/index.html` (new) – the static page: inline `<style>` with white background, black
  text centered in the viewport, `<h1>Hello world</h1>` (or equivalent) as the sole body content.
- `server.js` (new) – zero-dependency `node:http` server. Exports `createServer()` and
  `resolvePort(env)` (returns `Number(env.PORT)` if set, else `3000`); only calls
  `listen(resolvePort(process.env))` when run as the main module (`require.main === module`).
  Reads `public/index.html` once and serves it for `/` and `/index.html`; 404 otherwise; 405 for
  non-GET/HEAD methods.
- `test/server.test.js` (new) – `node:test` + `node:assert/strict` tests using built-in `fetch`.
- `README.md` (new, short) – how to run (`npm start`) and test (`npm test`).

## Implementation plan
1. Add `package.json` (CommonJS, no deps, `start`/`test` scripts, `engines.node >=22`),
   generate `package-lock.json` with `npm install --package-lock-only`, and add `.gitignore`.
2. Add `public/index.html`: HTML5 doctype, `lang="en"`, `<meta charset="utf-8">`, viewport meta,
   `<title>Hello world</title>`, inline CSS (`html, body { margin: 0; height: 100%; background-color: #fff; color: #000; }`
   plus flex centering), body containing only `Hello world`.
3. Add `server.js`: `createServer()` returning an `http.Server`; serve the page from an
   in-memory buffer (read at startup with `fs.readFileSync(path.join(__dirname, 'public', 'index.html'))`),
   route only exact paths `/` and `/index.html` (ignore query string), never map request paths
   to the filesystem; respond 404 (plain text) for other paths and 405 with `Allow: GET, HEAD`
   for other methods; HEAD returns headers without body. Start listening only when run directly.
4. Add `test/server.test.js` covering criteria 1–7 and 9 (start server on port `0` in `before`,
   close in `after`; for 9, spawn `node server.js` with `PORT` set to a free port and poll until
   it responds, then kill it).
5. Add `README.md` with run/test instructions.

## Test plan
- `test/server.test.js`:
  - "GET / returns 200 HTML with utf-8" – criterion 1
  - "visible text is exactly 'Hello world'" – criterion 2
  - "background is white" – criterion 3 (regex on `background(-color)?:\s*(#fff(fff)?|white)\b` within a `body`/`html` rule)
  - "head has doctype, title, charset and no extra elements" – criterion 4
  - "GET /index.html serves the same page" – criterion 5
  - "unknown and traversal paths return 404" – criterion 6
  - "non-GET methods return 405 with Allow header" – criterion 7
  - "npm start honours PORT" – criterion 9 (spawned child process with `PORT` set; the
    default of 3000 is covered by unit-testing the exported `resolvePort(env)` helper —
    `resolvePort({}) === 3000`, `resolvePort({PORT: '4321'}) === 4321` — to avoid port clashes on CI)
- Criterion 8 is verified by the pipeline itself running `npm ci && npm test` on a clean checkout.
- Not a bug, so no regression test is required.

## Risks & rollback
- Risk: `npm ci` fails because the lockfile is missing or out of sync with `package.json` →
  detection: install step fails in the factory runner → rollback: regenerate the lockfile or revert the PR.
- Risk: the default `node --test` glob does not pick up the test file → detection: `npm test`
  reports 0 tests → mitigation: keep tests at `test/*.test.js` (matched by Node 22's default
  patterns); if needed set the script to `node --test test/`.
- Risk: the port-based test is flaky on a busy runner → detection: intermittent test failure →
  mitigation: use port `0` for in-process tests and a short poll with timeout for the spawned test.
- Risk: path traversal / unintended file disclosure → mitigated by design: the server serves one
  in-memory buffer and never maps URLs to the filesystem (criterion 6 tests it).
- Rollback: everything is additive; revert the PR.

## Open questions & assumptions
- Assumption: exact text is "Hello world" (capital H, lowercase w, no punctuation), black,
  centered; page title is also "Hello world".
- Assumption: a tiny Node `http` server is acceptable for local serving; no deployment/hosting
  configuration, CI changes or framework are in scope.
- Assumption: CommonJS module format and no third-party dependencies (dev or runtime).
- Assumption: no `CLAUDE.md` or existing conventions exist in the repo; standard Node style is used.
- Open question: none blocking.
