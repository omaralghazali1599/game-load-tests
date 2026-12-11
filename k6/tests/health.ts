import { check } from 'k6';
import { Options } from 'k6/options';
import type { HealthResponse } from '../lib/types.ts';
import { getHealth } from '../lib/api.ts';
import { parseJson } from '../lib/http.ts';

export const options: Options = { 
    vus: 1,
    iterations: 1,
}

export default function () {
    const res = getHealth();

    check(res, {
    'health: status is 200': (r) => r.status === 200,
    'health: body status is ok': (r) =>
      parseJson<HealthResponse>(r)?.status === 'ok',
  });
}
