import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createApp, createStore, validateTitle } from '../src/app.js';

describe('validateTitle', () => {
  test('rejects missing, empty and blank titles', () => {
    assert.equal(validateTitle(undefined), 'title is required');
    assert.equal(validateTitle(''), 'title is required');
    assert.equal(validateTitle('   '), 'title is required');
  });
  test('rejects titles longer than 120 characters', () => {
    assert.match(validateTitle('x'.repeat(121)), /at most 120/);
  });
  test('accepts a normal title', () => {
    assert.equal(validateTitle('Write tests'), null);
  });
});

describe('createStore', () => {
  test('adds, updates and removes tasks with incremental ids', () => {
    const store = createStore();
    const a = store.add('first');
    const b = store.add('second');
    assert.deepEqual([a.id, b.id], [1, 2]);
    assert.equal(store.update(a.id, { done: true }).done, true);
    assert.equal(store.update(99, { done: true }), undefined);
    assert.equal(store.remove(b.id), true);
    assert.equal(store.list().length, 1);
  });
});

describe('HTTP API', () => {
  let server;
  let base;

  before(async () => {
    server = createServer(createApp({ username: 'u', password: 'p' }));
    await new Promise((resolve) => server.listen(0, resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());

  const call = (method, path, { body, token } = {}) =>
    fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });

  const login = async () => (await (await call('POST', '/api/login', { body: { username: 'u', password: 'p' } })).json()).token;

  test('GET /health is public', async () => {
    assert.equal((await call('GET', '/health')).status, 200);
  });

  test('every response carries the security headers', async () => {
    for (const path of ['/', '/health', '/api/tasks']) {
      const res = await call('GET', path);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path);
      assert.equal(res.headers.get('x-frame-options'), 'DENY', path);
      assert.match(res.headers.get('content-security-policy'), /default-src 'self'/, path);
    }
  });

  test('login fails with wrong credentials', async () => {
    assert.equal((await call('POST', '/api/login', { body: { username: 'u', password: 'x' } })).status, 401);
  });

  test('task endpoints require a token', async () => {
    assert.equal((await call('GET', '/api/tasks')).status, 401);
    assert.equal((await call('GET', '/api/tasks', { token: 'forged' })).status, 401);
  });

  test('full task lifecycle', async () => {
    const token = await login();
    const created = await call('POST', '/api/tasks', { token, body: { title: '  Buy milk ' } });
    assert.equal(created.status, 201);
    const task = await created.json();
    assert.equal(task.title, 'Buy milk');

    const patched = await call('PATCH', `/api/tasks/${task.id}`, { token, body: { done: true } });
    assert.equal((await patched.json()).done, true);

    assert.equal((await call('GET', `/api/tasks/${task.id}`, { token })).status, 200);
    assert.equal((await call('DELETE', `/api/tasks/${task.id}`, { token })).status, 204);
    assert.equal((await call('DELETE', `/api/tasks/${task.id}`, { token })).status, 404);
  });

  test('validation errors return 400', async () => {
    const token = await login();
    assert.equal((await call('POST', '/api/tasks', { token, body: { title: '' } })).status, 400);
    assert.equal((await call('POST', '/api/tasks', { token, body: '{not json' })).status, 400);
    assert.equal((await call('PATCH', '/api/tasks/1', { token, body: { done: 'yes' } })).status, 400);
  });

  test('serves the UI and 404s unknown files', async () => {
    const page = await call('GET', '/');
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Task Board/);
    assert.equal((await call('GET', '/missing.txt')).status, 404);
    assert.equal((await call('PUT', '/')).status, 405);
  });
});
