// Sample application under test: a small task board with token login.
// Zero dependencies (Node's http module) so the template stays easy to run.
// Replace it with your own application: the QA suite only needs BASE_URL.

import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };

export function createStore() {
  let nextId = 1;
  const tasks = new Map();
  return {
    list: () => [...tasks.values()],
    get: (id) => tasks.get(id),
    add(title) {
      const task = { id: nextId++, title, done: false, createdAt: new Date().toISOString() };
      tasks.set(task.id, task);
      return task;
    },
    update(id, changes) {
      const task = tasks.get(id);
      if (!task) return undefined;
      Object.assign(task, changes);
      return task;
    },
    remove: (id) => tasks.delete(id),
  };
}

export function validateTitle(title) {
  if (typeof title !== 'string' || title.trim() === '') return 'title is required';
  if (title.trim().length > 120) return 'title must be at most 120 characters';
  return null;
}

// Baseline security headers (checked by the OWASP ZAP scan in the QA suite).
export const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

function send(res, status, body) {
  if (body === undefined) {
    res.writeHead(status);
    return res.end();
  }
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new Error('payload too large');
  }
  if (!raw) return {};
  return JSON.parse(raw);
}

export function createApp({
  username = process.env.APP_USER || 'qa',
  password = process.env.APP_PASSWORD || 'qa-password',
} = {}) {
  const store = createStore();
  const sessions = new Set();

  const isAuthenticated = (req) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    return sessions.has(token);
  };

  return async function handler(req, res) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    const url = new URL(req.url, 'http://localhost');
    const path = url.pathname;

    try {
      if (path === '/health' && req.method === 'GET') {
        return send(res, 200, { status: 'ok' });
      }

      if (path === '/api/login' && req.method === 'POST') {
        const body = await readJson(req);
        if (body.username !== username || body.password !== password) {
          return send(res, 401, { error: 'invalid credentials' });
        }
        const token = randomBytes(24).toString('hex');
        sessions.add(token);
        return send(res, 200, { token });
      }

      if (path.startsWith('/api/')) {
        if (!isAuthenticated(req)) return send(res, 401, { error: 'authentication required' });

        if (path === '/api/tasks' && req.method === 'GET') {
          return send(res, 200, store.list());
        }
        if (path === '/api/tasks' && req.method === 'POST') {
          const body = await readJson(req);
          const error = validateTitle(body.title);
          if (error) return send(res, 400, { error });
          return send(res, 201, store.add(body.title.trim()));
        }

        const match = path.match(/^\/api\/tasks\/(\d+)$/);
        if (match) {
          const id = Number(match[1]);
          if (req.method === 'GET') {
            const task = store.get(id);
            return task ? send(res, 200, task) : send(res, 404, { error: 'task not found' });
          }
          if (req.method === 'PATCH') {
            const body = await readJson(req);
            if (typeof body.done !== 'boolean') return send(res, 400, { error: 'done must be a boolean' });
            const task = store.update(id, { done: body.done });
            return task ? send(res, 200, task) : send(res, 404, { error: 'task not found' });
          }
          if (req.method === 'DELETE') {
            return store.remove(id) ? send(res, 204) : send(res, 404, { error: 'task not found' });
          }
        }
        return send(res, 404, { error: 'not found' });
      }

      if (req.method === 'GET') {
        const file = path === '/' ? 'index.html' : path.slice(1);
        if (file.includes('..')) return send(res, 400, { error: 'bad path' });
        try {
          const content = await readFile(join(PUBLIC_DIR, file));
          res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' });
          return res.end(content);
        } catch {
          return send(res, 404, { error: 'not found' });
        }
      }

      return send(res, 405, { error: 'method not allowed' });
    } catch (err) {
      if (err instanceof SyntaxError) return send(res, 400, { error: 'invalid JSON' });
      return send(res, 500, { error: 'internal error' });
    }
  };
}
