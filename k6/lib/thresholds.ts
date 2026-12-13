import type { Options } from 'k6/options';

// Must match the tag names in api.ts exactly, or the threshold silently checks nothing
const ENDPOINTS = ['login', 'inventory', 'add_item', 'join_match', 'match_status', 'logout'];

// p95 ≤ 500 ms for every endpoint
const perEndpoint = Object.fromEntries(
  ENDPOINTS.map((name) => [`http_req_duration{name:${name}}`, ['p(95)<500']]),
);

export const THRESHOLDS: Options['thresholds'] = {
  // ≤ 1% HTTP errors; stop early if > 10% fail
  http_req_failed: [
    'rate<0.01',
    { threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '30s' },
  ],

  ...perEndpoint,

  // Matchmaking within 5 s (Locust MAX_MATCH_MS)
  time_to_match: ['p(95)<5000'],

  // Correctness is part of the gate too
  checks: ['rate>0.99'],
  match_success: ['rate>0.99'],
};
