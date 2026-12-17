// k6 load test with SLO thresholds.
//   k6 run performance/load-test.js                      (smoke profile)
//   k6 run -e PROFILE=load performance/load-test.js      (ramping load)
//   k6 run -e BASE_URL=https://staging.example.com ...   (another target)
// Send metrics to Grafana with: --out influxdb=http://localhost:8086/k6
import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const USER = __ENV.APP_USER || 'qa';
const PASSWORD = __ENV.APP_PASSWORD || 'qa-password';
const REPORTS_DIR = __ENV.REPORTS_DIR || 'reports/performance';

// Custom metrics (also used by the Grafana dashboard in monitoring/).
const errors = new Rate('errors');
const healthLatency = new Trend('health_latency', true);
const tasksLatency = new Trend('tasks_latency', true);

const profiles = {
  smoke: { vus: 2, duration: '20s' },
  load: {
    stages: [
      { duration: '30s', target: 20 },
      { duration: '1m', target: 20 },
      { duration: '20s', target: 0 },
    ],
  },
};

export const options = {
  ...profiles[__ENV.PROFILE || 'smoke'],
  thresholds: {
    http_req_failed: ['rate<0.01'], // less than 1% failed requests
    http_req_duration: ['p(95)<500'], // 95% of requests under 500 ms
    errors: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
};

export function setup() {
  const res = http.post(`${BASE_URL}/api/login`, JSON.stringify({ username: USER, password: PASSWORD }), {
    headers: { 'Content-Type': 'application/json' },
  });
  if (res.status !== 200) throw new Error(`Login failed with status ${res.status}`);
  return { token: res.json('token') };
}

export default function ({ token }) {
  const auth = { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } };

  group('health', () => {
    const res = http.get(`${BASE_URL}/health`, { tags: { name: 'GET /health' } });
    healthLatency.add(res.timings.duration);
    errors.add(!check(res, { 'health is 200': (r) => r.status === 200 }));
  });

  group('task lifecycle', () => {
    const created = http.post(`${BASE_URL}/api/tasks`, JSON.stringify({ title: `load ${__VU}-${__ITER}` }), {
      ...auth,
      tags: { name: 'POST /api/tasks' },
    });
    tasksLatency.add(created.timings.duration);
    const ok = check(created, { 'task created (201)': (r) => r.status === 201 });
    errors.add(!ok);
    if (!ok) return;

    const id = created.json('id');
    const list = http.get(`${BASE_URL}/api/tasks`, { ...auth, tags: { name: 'GET /api/tasks' } });
    tasksLatency.add(list.timings.duration);
    errors.add(!check(list, { 'list is 200': (r) => r.status === 200 }));

    const removed = http.del(`${BASE_URL}/api/tasks/${id}`, null, { ...auth, tags: { name: 'DELETE /api/tasks/:id' } });
    errors.add(!check(removed, { 'task deleted (204)': (r) => r.status === 204 }));
  });

  sleep(1);
}

export function handleSummary(data) {
  return {
    [`${REPORTS_DIR}/summary.json`]: JSON.stringify(data, null, 2),
    stdout: textSummary(data),
  };
}

function textSummary(data) {
  const m = data.metrics;
  const failed = Object.entries(m)
    .filter(([, metric]) => metric.thresholds && Object.values(metric.thresholds).some((t) => !t.ok))
    .map(([name]) => name);
  return [
    '',
    `requests:        ${m.http_reqs.values.count}`,
    `p95 duration:    ${m.http_req_duration.values['p(95)'].toFixed(1)} ms`,
    `failed requests: ${(m.http_req_failed.values.rate * 100).toFixed(2)} %`,
    `checks passed:   ${(m.checks.values.rate * 100).toFixed(2)} %`,
    `thresholds:      ${failed.length ? 'FAILED -> ' + failed.join(', ') : 'all passed'}`,
    '',
  ].join('\n');
}
