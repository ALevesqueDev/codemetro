import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../src/server.js';
import { buildMetro, mapRepository } from '../src/metro.js';
import { demoSources } from '../src/demo.js';

let app;
let port;

/** Raw HTTP request, so the test controls the Host and Origin headers. */
const call = (path, { method = 'GET', headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = request({ host: '127.0.0.1', port, path, method, headers: { Host: `localhost:${port}`, ...headers } }, (res) => {
    let body = '';
    res.on('data', (chunk) => { body += chunk; });
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
  });
  req.on('error', reject);
  req.end();
});

before(async () => {
  app = await createApp(async () => buildMetro('demo-shop', demoSources()));
  port = await app.listen(48480);
});
after(() => app.server.close());

test('serves the map as JSON and as SVG, in both themes', async () => {
  const json = JSON.parse((await call('/api/map')).body);
  assert.equal(json.name, 'demo-shop');
  const svg = await call('/api/map.svg?theme=dark');
  assert.match(svg.headers['content-type'], /image\/svg\+xml/);
  assert.ok(svg.body.includes('#0f1218'));
});

test('serves the page with a strict Content Security Policy', async () => {
  const page = await call('/');
  assert.equal(page.status, 200);
  assert.match(page.headers['content-security-policy'], /default-src 'self'/);
});

test('refuses other host names (DNS rebinding) and cross-site rebuilds (CSRF)', async () => {
  assert.equal((await call('/api/map', { headers: { Host: 'evil.example' } })).status, 421);
  assert.equal((await call('/api/rebuild', { method: 'POST', headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await call('/api/rebuild', { method: 'POST', headers: { Origin: `http://localhost:${port}` } })).status, 200);
});

test('never serves files outside the public folder', async () => {
  assert.equal((await call('/..%2Fpackage.json')).status, 403);
  assert.equal((await call('/missing.js')).status, 404);
});

test('maps a real git repository, skipping untracked and generated files', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'codemetro-'));
  try {
    const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'pipe' });
    git('init', '-q');
    mkdirSync(join(dir, 'src'));
    mkdirSync(join(dir, 'dist'));
    writeFileSync(join(dir, 'src', 'app.js'), "import { sum } from './math.js';\n");
    writeFileSync(join(dir, 'src', 'math.js'), 'export const sum = (a, b) => a + b;\n');
    writeFileSync(join(dir, 'dist', 'bundle.js'), "import '../src/app.js';\n");
    writeFileSync(join(dir, 'src', 'draft.js'), "import './app.js';\n"); // never added to git
    git('add', 'src/app.js', 'src/math.js', 'dist/bundle.js');
    const map = await mapRepository(join(dir, 'src'));
    assert.deepEqual([...map.stations.keys()].sort(), ['src/app.js', 'src/math.js']);
    assert.deepEqual(map.edges, [['src/app.js', 'src/math.js']]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command writes an SVG poster', () => {
  const dir = mkdtempSync(join(tmpdir(), 'codemetro-cli-'));
  try {
    const bin = fileURLToPath(new URL('../bin/codemetro.js', import.meta.url));
    const out = join(dir, 'map.svg');
    execFileSync(process.execPath, [bin, '--demo', '--svg', out, '--theme', 'dark'], { stdio: 'pipe' });
    const svg = readFileSync(out, 'utf8');
    assert.ok(svg.startsWith('<svg') && svg.includes('demo-shop') && svg.includes('#0f1218'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
