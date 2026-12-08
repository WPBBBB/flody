import http from 'k6/http';
import { check } from 'k6';
import { Trend } from 'k6/metrics';

const baseUrl = (__ENV.BASE_URL || 'https://flody.vercel.app').replace(/\/$/, '');
const inboxDuration = new Trend('inbox_api_duration');
const officeDuration = new Trend('office_api_duration');
const dashboardDuration = new Trend('dashboard_api_duration');
const archiveDuration = new Trend('archive_api_duration');

export const options = {
  scenarios: {
    inbox: { executor: 'per-vu-iterations', vus: 200, iterations: 1, maxDuration: '45s', exec: 'inbox' },
    office: { executor: 'per-vu-iterations', vus: 200, iterations: 1, maxDuration: '45s', exec: 'office' },
    dashboard: { executor: 'per-vu-iterations', vus: 100, iterations: 1, maxDuration: '45s', exec: 'dashboard' },
    archive: { executor: 'per-vu-iterations', vus: 100, iterations: 1, maxDuration: '45s', exec: 'archive' },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    inbox_api_duration: ['p(95)<10000'],
    office_api_duration: ['p(95)<10000'],
    dashboard_api_duration: ['p(95)<10000'],
    archive_api_duration: ['p(95)<10000'],
  },
};

export function setup() {
  if (!__ENV.K6_LOGIN_IDENTIFIER || !__ENV.K6_LOGIN_PASSWORD) {
    throw new Error('Set K6_LOGIN_IDENTIFIER and K6_LOGIN_PASSWORD in the environment.');
  }
  const response = http.post(`${baseUrl}/api/auth/sign-in`, JSON.stringify({
    identifier: __ENV.K6_LOGIN_IDENTIFIER,
    password: __ENV.K6_LOGIN_PASSWORD,
  }), { headers: { 'Content-Type': 'application/json' }, timeout: '20s' });
  const ok = check(response, { 'test account login succeeds': (res) => res.status === 200 });
  if (!ok) throw new Error(`Test login failed (HTTP ${response.status}); mixed load was not started.`);
  const cookieHeader = Object.entries(response.cookies)
    .flatMap(([name, values]) => values.map((cookie) => `${name}=${cookie.value}`))
    .join('; ');
  if (!cookieHeader) throw new Error('Login succeeded but no session cookies were returned.');
  return { cookieHeader };
}

function load(url, cookieHeader, label, trend, payloadCheck) {
  const response = http.get(`${baseUrl}${url}`, {
    headers: { Cookie: cookieHeader },
    tags: { endpoint: label },
    timeout: '30s',
  });
  trend.add(response.timings.duration);
  let validPayload = false;
  if (response.status === 200) {
    try { validPayload = payloadCheck(response.json()); } catch (_) { validPayload = false; }
  }
  check(response, {
    [`${label} returns HTTP 200`]: (res) => res.status === 200,
    [`${label} payload is valid`]: () => validPayload,
  });
}

export function inbox(data) {
  load('/api/cases?page=1', data.cookieHeader, 'inbox', inboxDuration, (body) => Array.isArray(body.cases));
}

export function office(data) {
  load('/api/cases?queue=office&page=1&q=&status=all', data.cookieHeader, 'office', officeDuration, (body) => Array.isArray(body.cases));
}

export function dashboard(data) {
  load('/api/dashboard/summary', data.cookieHeader, 'dashboard', dashboardDuration, (body) => Boolean(body.profile && body.stats && Array.isArray(body.recent)));
}

export function archive(data) {
  load('/api/cases/archive?page=1&status=all', data.cookieHeader, 'archive', archiveDuration, (body) => Array.isArray(body.cases));
}
