import http from 'k6/http';
import { check } from 'k6';
import { Trend } from 'k6/metrics';

const baseUrl = (__ENV.BASE_URL || 'https://flody.vercel.app').replace(/\/$/, '');
const inboxDuration = new Trend('inbox_api_duration');

export const options = {
  scenarios: {
    inbox_burst: {
      executor: 'per-vu-iterations',
      vus: Number(__ENV.VUS || 200),
      iterations: 1,
      maxDuration: '45s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    inbox_api_duration: ['p(95)<10000'],
  },
};

export function setup() {
  if (!__ENV.K6_LOGIN_IDENTIFIER || !__ENV.K6_LOGIN_PASSWORD) {
    throw new Error('Set K6_LOGIN_IDENTIFIER and K6_LOGIN_PASSWORD in the environment.');
  }

  const login = http.post(
    `${baseUrl}/api/auth/sign-in`,
    JSON.stringify({
      identifier: __ENV.K6_LOGIN_IDENTIFIER,
      password: __ENV.K6_LOGIN_PASSWORD,
    }),
    { headers: { 'Content-Type': 'application/json' }, timeout: '20s' },
  );

  const loginOk = check(login, {
    'test account login succeeds': (response) => response.status === 200,
  });
  if (!loginOk) throw new Error(`Test login failed (HTTP ${login.status}); inbox load was not started.`);

  const cookieHeader = Object.entries(login.cookies)
    .flatMap(([name, values]) => values.map((cookie) => `${name}=${cookie.value}`))
    .join('; ');
  if (!cookieHeader) throw new Error('Login succeeded but no session cookies were returned.');

  return { cookieHeader };
}

export default function (data) {
  const response = http.get(`${baseUrl}/api/cases?page=1`, {
    headers: { Cookie: data.cookieHeader },
    tags: { endpoint: 'inbox-list' },
    timeout: '30s',
  });
  inboxDuration.add(response.timings.duration);

  let hasCasesArray = false;
  if (response.status === 200) {
    try {
      hasCasesArray = Array.isArray(response.json('cases'));
    } catch (_) {
      hasCasesArray = false;
    }
  }

  check(response, {
    'inbox API returns HTTP 200': (res) => res.status === 200,
    'inbox API returns a cases array': () => hasCasesArray,
  });
}
