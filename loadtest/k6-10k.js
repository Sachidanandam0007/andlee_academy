/*
 * Load test: 10,000 visitors at the same time, loading the page the way a browser does.
 *
 * Run ONLY against your own preview deployment (https://<branch>.<project>.pages.dev), never
 * someone else's site. Tell Cloudflare support before very large tests.
 *   1. Install k6: https://k6.io/docs/get-started/installation/
 *   2. k6 run -e BASE=https://preview.your-project.pages.dev loadtest/k6-10k.js
 * Pass = 95% of requests under 800 ms and fewer than 1% errors.
 */
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = (__ENV.BASE || '').replace(/\/$/, '');
if (!BASE) throw new Error('Set BASE, e.g. -e BASE=https://preview.your-project.pages.dev');

export const options = {
  scenarios: {
    visitors: {
      executor: 'ramping-vus',
      stages: [
        { duration: '1m', target: 1000 },
        { duration: '2m', target: 10000 },
        { duration: '3m', target: 10000 },
        { duration: '1m', target: 0 },
      ],
    },
  },
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<800'] },
};

export default function () {
  const page = http.get(`${BASE}/`, { headers: { 'Accept-Encoding': 'br, gzip' } });
  check(page, { 'home 200': (r) => r.status === 200 });
  const assets = (page.body || '').match(/\/assets\/(?:css|js)\/[\w.-]+/g) || [];
  http.batch([...new Set(assets)].map((a) => ['GET', BASE + a, null, { headers: { 'Accept-Encoding': 'br, gzip' } }]));
  sleep(Math.random() * 3 + 2);
}
