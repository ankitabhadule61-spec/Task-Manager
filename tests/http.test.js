require('./helpers');
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../app');

let server, base;
test.before(async () => {
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());

const post = (p, body) => fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('health endpoint works without a database', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).status, 'ok');
});

test('security headers are set', async () => {
  const r = await fetch(`${base}/api/health`);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-powered-by'), null);
});

test('protected routes require a token', async () => {
  for (const p of ['/api/tasks', '/api/projects', '/api/stats', '/api/notifications']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 401, p);
  }
});

test('garbage tokens are rejected', async () => {
  const r = await fetch(`${base}/api/tasks`, { headers: { Authorization: 'Bearer not.a.token' } });
  assert.equal(r.status, 401);
});

test('registration validates input', async () => {
  const r = await post('/api/auth/register', { username: 'a', email: 'nope', password: 'weak' });
  assert.equal(r.status, 400);
  const body = await r.json();
  assert.ok(body.errors.length >= 3);
});

test('login validates input', async () => {
  const r = await post('/api/auth/login', { email: 'bad' });
  assert.equal(r.status, 400);
});

test('malformed JSON gives a clean 400', async () => {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).message, 'Invalid JSON body');
});

test('unknown API route returns JSON 404', async () => {
  const r = await fetch(`${base}/api/nope`);
  assert.equal(r.status, 404);
  assert.ok((await r.json()).message);
});

test('frontend pages are served', async () => {
  for (const p of ['/', '/login.html', '/register.html', '/reset.html', '/js/app.js', '/css/app.css']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
  }
});

test('reset-password rejects a malformed token', async () => {
  const r = await post('/api/auth/reset-password', { token: 'abc', password: 'Valid@1234' });
  assert.equal(r.status, 400);
});
