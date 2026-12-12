import type { Scenario } from 'k6/options';

export type ProfileName = 'smoke' | 'load' | 'stress' | 'soak';

// Same defaults as the locustfile; override with -e EXPECTED_PEAK=50 or -e SOAK_DURATION=5m
const EXPECTED_PEAK = Number(__ENV.EXPECTED_PEAK) || 200;
const SOAK_DURATION = __ENV.SOAK_DURATION || '1h';

// Sessions take up to ~30 s; give them time to finish and log out when VUs are stopped
const GRACEFUL = '40s';

// VU counts must be whole numbers
const users = (factor: number): number => Math.max(1, Math.round(EXPECTED_PEAK * factor));

export const PROFILES: Record<ProfileName, Scenario> = {
  // Same as Locust smoke: a quick check that everything works
  smoke: {
    executor: 'constant-vus',
    vus: 20,
    duration: '1m',
    gracefulStop: GRACEFUL,
  },

  // A normal busy day (new: Locust has no plain load profile)
  load: {
    executor: 'ramping-vus',
    startVUs: 0,
    gracefulRampDown: GRACEFUL,
    gracefulStop: GRACEFUL,
    stages: [
      { duration: '2m', target: users(1) }, // ramp up
      { duration: '10m', target: users(1) }, // hold
      { duration: '1m', target: 0 }, // ramp down
    ],
  },

  // Same steps and spawn rates as the Locust stress profile (420 s in total)
  stress: {
    executor: 'ramping-vus',
    startVUs: 0,
    gracefulRampDown: GRACEFUL,
    gracefulStop: GRACEFUL,
    stages: [
      { duration: '10s', target: users(0.5) }, // 0 → 100 at 10/s
      { duration: '50s', target: users(0.5) },
      { duration: '10s', target: users(1) }, // 100 → 200 at 10/s
      { duration: '50s', target: users(1) },
      { duration: '5s', target: users(1.5) }, // 200 → 300 at 20/s
      { duration: '55s', target: users(1.5) },
      { duration: '5s', target: users(2) }, // 300 → 400 at 20/s
      { duration: '55s', target: users(2) },
      { duration: '7s', target: users(3) }, // 400 → 600 at 30/s: beyond normal limits
      { duration: '53s', target: users(3) },
      { duration: '10s', target: users(0.5) }, // 600 → 100 at 50/s: does it recover?
      { duration: '110s', target: users(0.5) },
    ],
  },

  // Slow leaks: steady normal load for a long time
  soak: {
    executor: 'constant-vus',
    vus: users(0.7), // 140 with the default peak
    duration: SOAK_DURATION,
    gracefulStop: GRACEFUL,
  },
};

// Reads -e PROFILE=... (default: smoke). Fails fast on a typo. */
export function getProfile(): { name: ProfileName; scenario: Scenario } {
  const name = __ENV.PROFILE || 'smoke';

  if (!(name in PROFILES)) {
    throw new Error(`Unknown PROFILE "${name}". Use one of: ${Object.keys(PROFILES).join(', ')}`);
  }

  const profileName = name as ProfileName;
  return { name: profileName, scenario: PROFILES[profileName] };
}
