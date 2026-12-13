# Game Backend Load Tests (Locust + k6)

Load, stress and soak testing for a mock multiplayer game backend (login, matchmaking, inventory).
The same player journey is implemented twice, in **Python with Locust** and in **TypeScript with k6**,
and both run in GitHub Actions with pass/fail quality gates.

![Load tests](https://github.com/omaralghazali1599/game-load-tests/actions/workflows/load-test.yml/badge.svg)

## Highlights

- **Same scenarios in two tools:** Locust (Python) and a typed k6 framework (TypeScript)
- **Layered k6 framework:** API client, flows, custom metrics, load profiles and thresholds in separate modules
- **Four load profiles** (smoke, load, stress, soak), selected with one flag
- **CI quality gate:** thresholds fail the build; HTML reports are uploaded as artifacts
- **Result:** 600 concurrent players in CI, 118,680 requests, **0 errors**, p95 ≈ 2.3 ms per action

## What is being tested

A mock FastAPI backend (`api/main.py`) with these endpoints:

| Endpoint | Purpose |
|---|---|
| `POST /login` | Returns a session token (includes a simulated 10–30 ms auth delay) |
| `GET /inventory` | The player's items |
| `POST /inventory/items` | Pick up an item |
| `POST /matchmaking/join` | Join the queue, returns a ticket |
| `GET /matchmaking/status/{ticket_id}` | Poll the ticket until `matched` (after 1.5 s) |
| `POST /logout` | End the session |
| `GET /health` | Active sessions, open tickets, memory (`rss_mb`) |

**Player journey** (both tools): log in → 5–10 random actions with 1–3 s think time → log out.
Actions are weighted like real traffic: **view inventory 3 : find a match 2 : pick up an item 1**.
Matchmaking is asynchronous: the client joins, then polls its ticket every 0.5 s (10 s timeout).

Custom metrics: `time_to_match` (Trend), `match_success` (Rate), `match_timeouts` (Counter).

## Project structure

```
api/                         mock FastAPI game backend
locustfile.py                Locust tests (smoke / stress / soak) with custom thresholds
k6/
  lib/
    config.ts                BASE_URL and test settings from environment variables
    types.ts                 typed API responses
    http.ts                  authHeaders() and safe parseJson<T>()
    api.ts                   one function per endpoint, each with a fixed tag
    flows.ts                 findMatch(): join + polling + timeout
    metrics.ts               custom metrics
    utils.ts                 thinkTime() and pickWeighted()
    profiles.ts              smoke / load / stress / soak scenarios
    thresholds.ts            pass/fail rules (quality gate)
  tests/
    health.ts                single health check
    login-inventory.ts       one session: login, inventory, logout
    player-journey.ts        the full weighted player journey
.github/workflows/load-test.yml   CI for both tools
```

## How to run

Start the backend:

```bash
pip install -r requirements.txt
uvicorn api.main:app --port 8000
```

### k6 (TypeScript)

Requires [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) 1.0+ and Node.js (for type checking only).

```bash
cd k6
npm ci
npm run typecheck
npm run test:smoke      # 20 VUs, 1 min
npm run test:load       # 200 VUs, 10 min hold
npm run test:stress     # 100 → 600 → 100 VUs, 7 min
npm run test:soak       # 140 VUs, SOAK_DURATION (default 1h)

# options
npm run test:stress -- -e EXPECTED_PEAK=50        # smaller stress test (up to 150 VUs)
npm run test:soak -- -e SOAK_DURATION=10m

# HTML report with charts over time
K6_WEB_DASHBOARD=true K6_WEB_DASHBOARD_EXPORT=results/report.html npm run test:smoke
```

### Locust (Python)

```bash
# smoke
LOAD_PROFILE=smoke locust -f locustfile.py --host http://localhost:8000 --headless --csv results/smoke

# stress
LOAD_PROFILE=stress EXPECTED_PEAK=200 locust -f locustfile.py --host http://localhost:8000 --headless --csv results/stress

# web UI (live charts)
locust -f locustfile.py --host http://localhost:8000
```

## Load profiles

| Profile | Load | Purpose |
|---|---|---|
| `smoke` | 20 players, 1 min | Does everything work? Runs on every PR |
| `load` (k6) | Ramp to 200, hold 10 min | A normal busy day |
| `stress` | 100 → 200 → 300 → 400 → 600 → back to 100 | Find the limit and check recovery |
| `soak` | Steady 70% of peak (140) for hours | Slow degradation: leaks, growing latency |

The stress stages are identical in both tools (same steps, spawn rates and total of 420 s).
`EXPECTED_PEAK` (default 200) scales stress, load and soak.

## Quality gate

| Rule | Limit |
|---|---|
| HTTP error rate | < 1% |
| p95 response time, **per endpoint** | < 500 ms |
| `time_to_match` p95 | < 5 s |
| Checks passed (k6) | > 99% |
| Match success (k6) | > 99% |
| Early abort (k6) | stop the test if > 10% of requests fail (after 30 s) |

If any rule fails, the test exits with a non-zero code (Locust 1, k6 99) and the CI job fails.
The gate was verified in CI by temporarily lowering a threshold: the job turned red, then green again after restoring it.

## CI pipeline

`.github/workflows/load-test.yml` runs two jobs in parallel, **Locust** and **k6**:

| Trigger | Profile |
|---|---|
| Pull request / push to `main` | smoke |
| Nightly (02:00 UTC) | stress |
| Manual (Actions → Load tests → Run workflow) | any profile |

Manual runs also accept `expected_peak` (default 200; stress goes up to 3×, soak runs at 70%) and
`soak_duration` (k6 only, default `1h`). For example, a 30-minute soak with 100 players:
profile `soak`, expected_peak `143`, soak_duration `30m`.

The k6 job first runs `typecheck` and `format:check`, then the test. Both jobs upload their reports
(k6 HTML dashboard, Locust HTML/CSV) and the server's `/health` after the run as artifacts.

## Results

**k6 stress test in CI** (GitHub-hosted Ubuntu runner, backend and k6 on the same machine):

| VUs | Requests/s | p95 (all requests) | p99 | `time_to_match` p95 |
|---|---|---|---|---|
| 100 | ~105 | 2–14 ms | ~27 ms | 1.507 s |
| 200 | ~207 | 2–12 ms | ~27 ms | 1.508 s |
| 300 | ~310 | 3–16 ms | ~27 ms | 1.509 s |
| 400 | ~415 | 5–15 ms | ~27 ms | 1.509 s |
| **600** | **~625** | 8–18 ms | ~28 ms | **1.514 s** |
| back to 100 | ~105 | 2–13 ms | ~27 ms | 1.508 s |

Per action (whole run):

| Action | Requests | Errors | p95 | p99 |
|---|---|---|---|---|
| View inventory | 22,759 | 0% | 2.25 ms | 4.03 ms |
| Pick up an item | 7,552 | 0% | 2.39 ms | 4.45 ms |
| Find a match | 76,195 | 0% | 2.32 ms | 4.24 ms |
| **Total** | **118,680** | **0%** | 12.07 ms | 27.62 ms |

**Reading the results:**

- Throughput grew in step with the users (105 → 625 req/s) and errors stayed at 0, so **600 players did not saturate the backend** on the CI runner.
- The overall p95 (12 ms) is higher than every action (~2.3 ms) only because of login's simulated 10–30 ms auth delay. That is why the thresholds are set **per endpoint**.
- After dropping back to 100 users, all values returned to the starting level.

![k6 stress test report: VUs stepping from 100 to 600 and back, with request rate and response times](docs/k6-stress-report.png)

*k6 HTML report of the CI stress run: the request rate follows the VU steps up to 600 and back, while response times stay flat.*

## Findings

- **Input validation bugs:** `POST /inventory/items` without a `name` field returns 200 and adds an `"unknown"` item, and `POST /login` accepts any password (both confirmed manually in Postman).
- **Unbounded growth:** inventories are never trimmed. In a Locust soak run, the average `/inventory` response grew from 94 to 424 bytes, a slow leak that short tests miss.
- **Polling dominates traffic:** matchmaking was **64% of all requests** in the stress test (status polls alone ~51%). A push channel (WebSockets) would remove most of it.
- **Latency thresholds alone are not enough:** with the server stopped, every latency threshold still *passed*, because failed connections return instantly. The error-rate and checks thresholds caught it.
- **Results depend on the environment:** the same smoke test gave an inventory p95 of ~10 ms on a Windows laptop and ~0.5 ms on the CI runner. CI is used as the baseline, and runs are only compared within the same environment.

## Locust vs k6

| | Locust | k6 |
|---|---|---|
| Language | Python | JavaScript / TypeScript |
| User behaviour | `@task(n)` weights | Weighted picker (`pickWeighted`) |
| Load shape | `LoadTestShape.tick()` in code | Declarative `scenarios` / executors |
| Pass/fail | Custom `quitting` listener | Built-in `thresholds` |
| Per-endpoint stats | `name=` parameter | Request tags |
| Reports | HTML + CSV | Terminal summary + HTML web dashboard |
| Good fit | Python teams, complex custom logic | CI quality gates, JS/TS teams |

## Soak-test demo: catching a memory leak

Start the API with a built-in leak and watch `rss_mb` grow:

```bash
LEAK=1 uvicorn api.main:app --port 8000 &
LOAD_PROFILE=soak SOAK_HOURS=0.25 locust -f locustfile.py --host http://localhost:8000 --headless
watch -n 10 curl -s localhost:8000/health
```

Response times stay fine, but memory keeps rising: exactly what a short load test misses and a soak test catches.

## Next steps

- **Breakpoint test:** an arrival-rate scenario (`ramping-arrival-rate`) that increases requests per second until a threshold breaks, to find the real limit
- **Realistic gameplay:** replace HTTP calls for gameplay with headless game clients or bots (for example Unreal Gauntlet)
- **Server-side metrics:** send k6 results to Grafana and add CPU, memory and connection metrics from the server
