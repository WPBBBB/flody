import http from 'k6/http';
import { check, sleep } from 'k6';

const baseUrl = (__ENV.BASE_URL || 'https://flody.vercel.app').replace(/\/$/, '');

export const options = {
  vus: 1,
  duration: '15s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<5000'],
  },
};

export default function () {
  const response = http.get(`${baseUrl}/`, {
    tags: { page: 'welcome' },
    timeout: '15s',
  });

  check(response, {
    'welcome page returns HTTP 200': (res) => res.status === 200,
    'welcome page returns HTML': (res) => (res.headers['Content-Type'] || '').includes('text/html'),
  });

  sleep(1);
}
