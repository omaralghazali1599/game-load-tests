import http from 'k6/http';
import { check } from 'k6';
import { Options } from 'k6/options';

type HealthResponse = {
  status: string;
  active_sessions: number;
  open_tickets: number;
  max_rss_mb: number;
}

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000';

export const options: Options = { 
    vus: 1,
    iterations: 1,
    // duration: '1s',
}

export default function () {
    const res = http.get(`${BASE_URL}/health`);

    check(res, {
    'health: status is 200': (r) => r.status === 200,
    'health: body status is ok': (r) =>
      r.status === 200 && (r.json() as unknown as HealthResponse).status === 'ok',
  });
}
